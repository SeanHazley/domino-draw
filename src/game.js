import * as THREE from "three";
import * as CANNON from "cannon-es";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Sky } from "three/addons/objects/Sky.js";
import { ENVIRONMENTS, envById } from "./environments.js";
import { TILE, createDomino, disposeDomino } from "./domino.js";
import { placeSound, tipSound, clearSound, collectSound, winSound, buttonSound, fireworkSound, trapSound, switchSound } from "./audio.js";
import { Celebration } from "./celebrate.js";
import {
  FIRST_AREA_ID,
  puzzleById,
  evaluatePuzzle,
  orbsForLevel,
  scoreForRun,
  bestScoreKey,
  levelFor,
} from "./puzzles.js";

function worldNormal(hit) {
  if (hit.normal) return hit.normal.clone().normalize();
  if (!hit.face) return new THREE.Vector3(0, 1, 0);
  const n = hit.face.normal.clone();
  const mat = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
  return n.applyMatrix3(mat).normalize();
}

const UP = new CANNON.Vec3(0, 1, 0);

function flagOf(object) {
  let o = object;
  while (o) {
    if (o.userData?.kind === "domino") return "domino";
    if (o.userData?.drawable) return "drawable";
    if (o.userData?.obstacle) return "obstacle";
    o = o.parent;
  }
  return null;
}

function plantedQuaternion(forward, normal) {
  const up = normal.clone().normalize();
  let surfaceForward = forward.clone().sub(up.clone().multiplyScalar(forward.dot(up)));
  if (surfaceForward.lengthSq() < 1e-6) {
    surfaceForward = new THREE.Vector3(0, 0, 1).sub(up.clone().multiplyScalar(up.z));
  }
  surfaceForward.normalize();
  const right = up.clone().cross(surfaceForward).normalize();
  surfaceForward = right.clone().cross(up).normalize();
  const basis = new THREE.Matrix4().makeBasis(right, up, surfaceForward);
  return new THREE.Quaternion().setFromRotationMatrix(basis);
}

function inRadius(point, zone) {
  if (!point || !zone) return false;
  const dx = point.x - zone.x;
  const dy = (point.y ?? zone.y) - zone.y;
  const dz = point.z - zone.z;
  return dx * dx + dy * dy + dz * dz <= zone.radius * zone.radius;
}

export class Game {
  constructor(canvas, onStats) {
    this.canvas = canvas;
    this.onStats = onStats;
    this.mode = "camera";
    this.color = "ivory";
    this.envId = ENVIRONMENTS[0].id;
    this.puzzleId = null;
    this.level = null;
    this.maxDraw = 0;
    this.puzzleSolved = false;
    this.puzzleCheckTimer = null;
    this.worldBuild = null;
    this.strokes = [];
    this.current = null;
    this.fixtures = [];
    this.fixtureStroke = { tiles: this.fixtures };
    this.fireworkTimers = new Set();
    this._stockToastAt = 0;
    this.orbitKeys = new Set();
    this.paused = false;
    this.pointer = new THREE.Vector2();
    this.hover = null;

    this.scene = new THREE.Scene();
    this.clock = new THREE.Clock();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.62;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 280);
    this.camera.position.set(24, 18, 26);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 62;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 1.05;
    this.controls.target.set(0, 1.4, 0);
    this.applyControlScheme("camera");

    this.hemi = new THREE.HemisphereLight(0xe8f0ff, 0x6b8f4e, 0.8);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d0, 2.3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 110;
    this.sun.shadow.camera.left = -42;
    this.sun.shadow.camera.right = 42;
    this.sun.shadow.camera.top = 42;
    this.sun.shadow.camera.bottom = -42;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.sky = new Sky();
    this.sky.scale.setScalar(450000);
    this.sky.userData.skipRay = true;
    this.scene.add(this.sky);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -13, 0) });
    this.world.allowSleep = true;
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.solver.iterations = 12;
    this.groundMat = new CANNON.Material("ground");
    this.tileMat = new CANNON.Material("tile");
    this.ballMat = new CANNON.Material("ball");
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.groundMat, this.tileMat, { friction: 0.48, restitution: 0.02 })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.tileMat, this.tileMat, { friction: 0.18, restitution: 0.04 })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.groundMat, this.ballMat, { friction: 0.32, restitution: 0.06 })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.tileMat, this.ballMat, { friction: 0.16, restitution: 0.28 })
    );

    this.raycaster = new THREE.Raycaster();
    this.surfaceRaycaster = new THREE.Raycaster();
    this.ghost = this.makeGhost();
    this.scene.add(this.ghost);
    this.celebration = new Celebration(this.scene);

    this.bind();
    this.loadEnvironment(this.envId);
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  makeGhost() {
    const g = new THREE.Mesh(
      new THREE.BoxGeometry(TILE.w, TILE.h, TILE.t),
      new THREE.MeshBasicMaterial({
        color: 0xf3ead3,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
      })
    );
    g.visible = false;
    g.userData.skipRay = true;
    return g;
  }

  bind() {
    window.addEventListener("resize", () => this.resize());
    const el = this.canvas;
    el.addEventListener("pointerdown", (e) => this.onDown(e));
    el.addEventListener("pointermove", (e) => this.onMove(e));
    el.addEventListener("pointerup", (e) => this.onUp(e));
    el.addEventListener("pointerleave", (e) => this.onUp(e));
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  applyControlScheme(mode) {
    this.controls.enabled = !this.paused;
    this.controls.enableZoom = true;
    this.controls.enablePan = true;
    this.controls.enableRotate = true;
    if (mode === "pen") {
      // Left button draws. Keep zoom and let right-drag orbit so you can
      // frame a line without leaving the pen.
      this.controls.mouseButtons.LEFT = -1;
      this.controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
      this.controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
      this.controls.touches.ONE = -1;
      this.controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    } else {
      this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
      this.controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
      this.controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
      this.controls.touches.ONE = THREE.TOUCH.ROTATE;
      this.controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    }
  }

  setMode(mode) {
    this.mode = mode;
    this.applyControlScheme(mode);
    document.body.classList.toggle("mode-pen", mode === "pen");
    document.body.classList.toggle("mode-camera", mode === "camera");
    if (mode !== "pen") {
      this.ghost.visible = false;
      this.endStroke();
    }
  }

  setPaused(paused) {
    this.paused = paused;
    this.controls.enabled = !paused;
    if (paused) {
      this.clearOrbitKeys();
      this.ghost.visible = false;
      this.endStroke();
    } else {
      this.applyControlScheme(this.mode);
    }
    // Drop accumulated time so resuming never advances physics in one jump.
    this.clock.getDelta();
  }

  setOrbitKey(key, pressed) {
    const normalized = key.length === 1 ? key.toLowerCase() : key;
    const valid = ["w", "a", "s", "d", "q", "e", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    if (!valid.includes(normalized)) return;
    if (pressed) this.orbitKeys.add(normalized);
    else this.orbitKeys.delete(normalized);
  }

  clearOrbitKeys() {
    this.orbitKeys.clear();
  }

  updateKeyboardOrbit(dt) {
    if (!this.orbitKeys.size) return;
    const upAmount =
      (this.orbitKeys.has("w") || this.orbitKeys.has("ArrowUp") ? 1 : 0) -
      (this.orbitKeys.has("s") || this.orbitKeys.has("ArrowDown") ? 1 : 0);
    const rightAmount =
      (this.orbitKeys.has("d") || this.orbitKeys.has("e") || this.orbitKeys.has("ArrowRight") ? 1 : 0) -
      (this.orbitKeys.has("a") || this.orbitKeys.has("q") || this.orbitKeys.has("ArrowLeft") ? 1 : 0);
    const radians = 1.35 * dt;
    if (rightAmount) this.controls._rotateLeft(-rightAmount * radians);
    if (upAmount) this.controls._rotateUp(upAmount * radians);
  }

  setColor(id) {
    this.color = id;
  }

  loadEnvironment(id, puzzleId = null) {
    this.clear(false);
    this.clearPuzzleCheck();
    this.disposeFixtures();
    this.cancelFireworks();
    this.celebration?.reset();
    if (this.worldBuild) this.worldBuild.dispose();
    const env = envById(id);
    this.envId = env.id;
    this.level = levelFor(env.id, puzzleId);
    this.puzzleId = this.level?.id || null;
    this.maxDraw = this.level?.maxDraw ?? 0;
    this.scene.fog = new THREE.Fog(env.fog, env.fogNear, env.fogFar);
    this.scene.background = new THREE.Color(env.fog);
    this.hemi.color.set(env.hemi.sky);
    this.hemi.groundColor.set(env.hemi.ground);
    this.hemi.intensity = env.hemi.intensity;
    this.sun.color.set(env.sun.color);
    this.sun.intensity = env.sun.intensity;
    this.sun.position.set(...env.sun.pos);
    this.sun.target.position.set(0, 0.5, 0);

    const uniforms = this.sky.material.uniforms;
    uniforms["turbidity"].value = env.sky.turbidity;
    uniforms["rayleigh"].value = env.sky.rayleigh;
    uniforms["mieCoefficient"].value = env.sky.mie;
    uniforms["mieDirectionalG"].value = 0.8;
    const sunPos = new THREE.Vector3();
    const phi = THREE.MathUtils.degToRad(90 - env.sky.elevation);
    const theta = THREE.MathUtils.degToRad(env.sky.azimuth);
    sunPos.setFromSphericalCoords(1, phi, theta);
    uniforms["sunPosition"].value.copy(sunPos);

    // Free the previous level's environment map before baking a new one;
    // otherwise every level load or restart leaks a render target.
    this.envTarget?.dispose();
    this.envTarget = null;
    this.scene.environment = null;
    try {
      this.envTarget = this.pmrem.fromScene(this.sky, 0.04);
      this.scene.environment = this.envTarget.texture;
    } catch {
      this.scene.environment = null;
    }

    this.worldBuild = env.build({
      scene: this.scene,
      world: this.world,
      groundMat: this.groundMat,
      ballMat: this.ballMat,
    });
    this.worldBuild.finishTerrain();
    this.puzzleSolved = false;
    if (this.level) this.worldBuild.addPuzzleOverlay({ ...this.level, layout: this.groundedLayout(this.level.layout) });
    for (const spec of orbsForLevel(this.envId, this.puzzleId)) {
      this.worldBuild.addScoreOrb(this.grounded(spec, 0.46));
    }
    this.spawnFixtures();
    this.frameLevel();
    this.emit();
  }

  /** Fill in a missing `y` from the ground under (x, z), plus an offset. */
  grounded(zone, lift = 0) {
    if (!zone || zone.y != null) return zone;
    const support = this.surfaceBelow({ x: zone.x, y: 20, z: zone.z });
    return { ...zone, y: (support?.point.y ?? 0) + lift };
  }

  groundedLayout(layout) {
    if (!layout) return layout;
    return {
      ...layout,
      button: this.grounded(layout.button),
      buttons: layout.buttons?.map((zone) => this.grounded(zone)),
      traps: layout.traps?.map((zone) => this.grounded(zone)),
      switches: layout.switches?.map((zone) => this.grounded(zone)),
      tracks: layout.tracks?.map((zone) => this.grounded(zone)),
    };
  }

  frameLevel() {
    const puzzle = this.level || (this.puzzleId ? puzzleById(this.puzzleId) : null);
    const shot = puzzle?.camera || envById(this.envId).camera;
    if (shot?.pos && shot?.target) {
      this.camera.position.set(...shot.pos);
      this.controls.target.set(...shot.target);
    } else {
      this.camera.position.set(16, 12, 18);
      this.controls.target.set(0, 1.4, 0);
    }
    this.controls.update();
  }

  restart() {
    this.loadEnvironment(this.envId, this.puzzleId);
  }

  collectedCount() {
    return this.worldBuild?.scoreOrbs?.filter((orb) => orb.collected).length || 0;
  }

  currentScore() {
    return scoreForRun({ success: this.puzzleSolved, collectedCount: this.collectedCount() });
  }

  readBest() {
    try {
      return Number(localStorage.getItem(bestScoreKey(this.envId, this.puzzleId))) || 0;
    } catch {
      return 0;
    }
  }

  saveBest() {
    const score = this.currentScore();
    const best = Math.max(this.readBest(), score);
    try {
      localStorage.setItem(bestScoreKey(this.envId, this.puzzleId), String(best));
    } catch {
      /* private mode */
    }
    return best;
  }

  drawnCount() {
    let n = this.current?.tiles.length || 0;
    for (const stroke of this.strokes) n += stroke.tiles.length;
    return n;
  }

  remaining() {
    return Math.max(0, this.maxDraw - this.drawnCount());
  }

  allTiles() {
    const tiles = this.fixtures.slice();
    for (const stroke of this.strokes) tiles.push(...stroke.tiles);
    if (this.current) tiles.push(...this.current.tiles);
    return tiles;
  }

  spawnFixtures() {
    this.disposeFixtures();
    const specs = this.level?.layout?.fixtures;
    if (!Array.isArray(specs) || !specs.length) return;
    const now = performance.now();
    for (const spec of specs) {
      const yaw = spec.yaw ?? 0;
      const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const hint = new THREE.Vector3(spec.x, spec.y, spec.z);
      const support = this.surfaceBelow(hint) || { point: hint, normal: new THREE.Vector3(0, 1, 0) };
      const n = support.normal;
      const foot = support.point;
      const quat = plantedQuaternion(forward, n);
      const pos = foot.clone().addScaledVector(n, TILE.h / 2);
      const tile = createDomino(this.world, this.tileMat, "onyx", pos, quat);
      tile.mesh.scale.setScalar(1);
      tile.fixture = true;
      tile.forward = forward.clone();
      tile.surfaceNormal = n.clone();
      tile.startPos = pos.clone();
      tile.startQuat = quat.clone();
      tile.born = now - 500;
      tile.nudges = 0;
      this.scene.add(tile.mesh);
      this.fixtures.push(tile);
    }
  }

  resetTile(tile) {
    if (!tile.startPos || !tile.startQuat) return;
    tile.body.velocity.setZero();
    tile.body.angularVelocity.setZero();
    tile.body.force.setZero();
    tile.body.torque.setZero();
    tile.body.position.set(tile.startPos.x, tile.startPos.y, tile.startPos.z);
    tile.body.quaternion.set(tile.startQuat.x, tile.startQuat.y, tile.startQuat.z, tile.startQuat.w);
    tile.body.sleep();
    tile.nudges = 0;
    tile.mesh.position.copy(tile.startPos);
    tile.mesh.quaternion.copy(tile.startQuat);
    tile.mesh.scale.setScalar(1);
  }

  resetFixtures() {
    for (const tile of this.fixtures) this.resetTile(tile);
  }

  /**
   * Stand every tile back up where it was placed, keeping the player's lines,
   * and reset the button, marble and orbs so the run can be tried again.
   */
  resetRun() {
    this.endStroke();
    this.cancelCascade();
    this.clearPuzzleCheck();
    this.cancelFireworks();
    this.celebration?.reset();
    for (const tile of this.allTiles()) this.resetTile(tile);
    for (const stroke of this.strokes) {
      if (!stroke.prompt) this.addStartPrompt(stroke);
    }
    this.worldBuild?.resetGadgets?.();
    this.worldBuild?.resetOrbs?.();
    this.puzzleSolved = false;
    clearSound();
    this.emit();
  }

  disposeFixtures() {
    for (const tile of this.fixtures) disposeDomino(this.world, this.scene, tile);
    this.fixtures = [];
    this.fixtureStroke = { tiles: this.fixtures };
  }

  collectSnapshot() {
    const tiles = [];
    for (const stroke of this.strokes) {
      for (const tile of stroke.tiles) {
        tiles.push({
          x: tile.body.position.x,
          y: tile.body.position.y,
          z: tile.body.position.z,
          fallen: !this.isStanding(tile),
        });
      }
    }
    const body = this.worldBuild?.marbleBody;
    const marble = body ? { x: body.position.x, y: body.position.y, z: body.position.z } : null;
    return {
      tiles,
      marble,
      drawnCount: this.drawnCount(),
      buttonPressed: Boolean(this.worldBuild?.goalButtons?.length) && this.worldBuild.goalButtons.every((btn) => btn.pressed),
      trapTriggered: Boolean(this.worldBuild?.traps?.some((trap) => trap.triggered)),
      strokeCount: this.strokes.length,
    };
  }

  checkPuzzle({ toast = false } = {}) {
    if (!this.puzzleId) return null;
    const result = evaluatePuzzle(this.puzzleId, this.collectSnapshot());
    let celebrate = false;
    if (result.success && !this.puzzleSolved) {
      this.puzzleSolved = true;
      celebrate = true;
      winSound();
      this.saveBest();
    }
    this.emit({
      result,
      toast: toast && !result.success && !this.puzzleSolved,
      celebrate,
    });
    return result;
  }

  clearPuzzleCheck() {
    if (this.puzzleCheckTimer != null) {
      window.clearTimeout(this.puzzleCheckTimer);
      this.puzzleCheckTimer = null;
    }
  }

  schedulePuzzleCheck(delay = 2400) {
    if (!this.puzzleId) return;
    this.clearPuzzleCheck();
    this.puzzleCheckTimer = window.setTimeout(() => {
      this.puzzleCheckTimer = null;
      // Hold the verdict while a released marble is still on its way.
      if (this.marbleRolling()) {
        this.schedulePuzzleCheck(1000);
        return;
      }
      this.checkPuzzle({ toast: true });
    }, delay);
  }

  marbleRolling() {
    return (this.worldBuild?.marbles || []).some((m) => !m.held && m.body.velocity.lengthSquared() > 0.04 && m.body.position.y > -5);
  }

  cancelFireworks() {
    for (const timer of this.fireworkTimers) window.clearTimeout(timer);
    this.fireworkTimers.clear();
  }

  queueFirework(ms) {
    const timer = window.setTimeout(() => {
      this.fireworkTimers.delete(timer);
      fireworkSound();
    }, ms);
    this.fireworkTimers.add(timer);
  }

  toastStock() {
    const now = performance.now();
    if (now - this._stockToastAt < 900) return;
    this._stockToastAt = now;
    this.emit({ toastStock: true });
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  ndc(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  hitAt(e, includeDominoes = false) {
    this.ndc(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    // Only test what can matter for drawing instead of walking the whole
    // scene on every pointer move.
    const targets = this.worldBuild ? [...this.worldBuild.drawables] : [];
    for (const ob of this.worldBuild?.obstacles || []) {
      if (ob.object?.isObject3D) targets.push(ob.object);
    }
    for (const tile of this.allTiles()) targets.push(tile.mesh);
    const hits = this.raycaster.intersectObjects(targets, true);
    for (const hit of hits) {
      if (hit.object.userData.skipRay) continue;
      const kind = flagOf(hit.object);
      if (kind === "domino") {
        if (includeDominoes) return hit;
        continue;
      }
      if (kind === "obstacle") return null;
      if (kind === "drawable") return hit;
    }
    return null;
  }

  surfaceBelow(point) {
    if (!this.worldBuild?.drawables.length) return null;
    const origin = new THREE.Vector3(point.x, Math.max(point.y + 8, 24), point.z);
    this.surfaceRaycaster.set(origin, new THREE.Vector3(0, -1, 0));
    this.surfaceRaycaster.far = 60;
    const hits = this.surfaceRaycaster.intersectObjects(this.worldBuild.drawables, false);
    for (const hit of hits) {
      const normal = worldNormal(hit);
      if (normal.y > 0.35) return { point: hit.point.clone(), normal };
    }
    return null;
  }

  onDown(e) {
    if (this.paused) return;
    if (e.button !== 0) return;
    this.downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (this.mode !== "pen") return;
    if (this.remaining() <= 0) {
      this.toastStock();
      return;
    }
    const maxStrokes = this.level?.maxStrokes;
    if (maxStrokes != null && this.strokes.length >= maxStrokes) {
      this.emit({ toastLines: maxStrokes });
      return;
    }
    const hit = this.hitAt(e);
    if (!hit) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.current = {
      points: [hit.point.clone()],
      tiles: [],
      trail: this.makeTrail(),
      last: hit.point.clone(),
    };
    this.scene.add(this.current.trail);
    this.tryPlace(hit.point, worldNormal(hit));
    this.current.last = hit.point.clone();
  }

  onMove(e) {
    if (this.mode === "pen") {
      const hit = this.hitAt(e);
      if (hit) {
        const n = worldNormal(hit);
        const foot = hit.point;
        const forbidden = this.level?.layout?.forbidden && inRadius(foot, this.level.layout.forbidden);
        const atCap = this.remaining() <= 0;
        const blocked = this.blocked(foot);
        this.ghost.visible = true;
        this.ghost.position.copy(foot).addScaledVector(n, TILE.h / 2);
        this.ghost.quaternion.copy(plantedQuaternion(new THREE.Vector3(0, 0, 1), n));
        this.ghost.material.color.setHex(atCap || blocked || forbidden ? 0xc45a3a : 0xf3ead3);
        this.ghost.material.opacity = atCap ? 0.22 : 0.38;
      } else {
        this.ghost.visible = false;
      }
      if (this.current && hit) {
        const p = hit.point;
        const last = this.current.points[this.current.points.length - 1];
        if (last.distanceTo(p) > 0.08) {
          this.current.points.push(p.clone());
          this.updateTrail(this.current);
          this.fillFrom(this.current.last, p, worldNormal(hit));
        }
      }
    }
  }

  onUp(e) {
    const wasPen = this.mode === "pen";
    this.endStroke();
    const down = this.downAt;
    this.downAt = null;
    if (wasPen || !down || this.paused || e.type !== "pointerup") return;
    // A quick click (not an orbit drag) on a tile in Hand mode tips that tile.
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved > 6 || performance.now() - down.t > 450) return;
    this.tipAt(e);
  }

  tipAt(e) {
    this.ndc(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.allTiles().map((tile) => tile.mesh), false);
    if (!hits.length) return false;
    const found = this.findTile(hits[0].object);
    if (!found || !this.isStanding(found.tile)) return false;
    return this.startCascade(found.stroke, found.index);
  }

  endStroke() {
    if (this.current) {
      if (this.current.tiles.length) {
        this.strokes.push(this.current);
        this.addStartPrompt(this.current);
      }
      else if (this.current.trail) this.scene.remove(this.current.trail);
      this.current = null;
      this.emit();
    }
  }

  addStartPrompt(stroke) {
    if (!stroke?.tiles.length || stroke.prompt) return;
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 96;
    const ctx = canvas.getContext("2d");
    ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = "rgba(22, 17, 13, 0.92)";
    ctx.beginPath();
    ctx.moveTo(28, 10);
    ctx.lineTo(292, 10);
    ctx.quadraticCurveTo(308, 10, 308, 26);
    ctx.lineTo(308, 58);
    ctx.quadraticCurveTo(308, 74, 292, 74);
    ctx.lineTo(172, 74);
    ctx.lineTo(160, 88);
    ctx.lineTo(148, 74);
    ctx.lineTo(28, 74);
    ctx.quadraticCurveTo(12, 74, 12, 58);
    ctx.lineTo(12, 26);
    ctx.quadraticCurveTo(12, 10, 28, 10);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#f4eee4";
    ctx.font = "700 28px Figtree, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Space to tip", 160, 43);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(1.55, 0.46, 1);
    sprite.center.set(0.5, 0);
    sprite.renderOrder = 20;
    sprite.userData.skipRay = true;
    this.scene.add(sprite);
    stroke.prompt = { sprite, material, texture };
    this.updateStartPrompt(stroke);
  }

  updateStartPrompt(stroke) {
    if (!stroke.prompt || !stroke.tiles.length) return;
    const first = stroke.tiles[0];
    if (!this.isStanding(first)) {
      this.removeStartPrompt(stroke);
      return;
    }
    const bob = Math.sin(this.clock.elapsedTime * 3.2) * 0.05;
    stroke.prompt.sprite.position.set(
      first.mesh.position.x,
      first.mesh.position.y + TILE.h * 0.62 + 0.16 + bob,
      first.mesh.position.z,
    );
  }

  removeStartPrompt(stroke) {
    if (!stroke?.prompt) return;
    this.scene.remove(stroke.prompt.sprite);
    stroke.prompt.texture.dispose();
    stroke.prompt.material.dispose();
    stroke.prompt = null;
  }

  makeTrail() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
    const line = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({ color: 0xe8c56b, transparent: true, opacity: 0.9 })
    );
    line.frustumCulled = false;
    return line;
  }

  updateTrail(stroke) {
    const pts = stroke.points.map((p) => p.clone().add(new THREE.Vector3(0, 0.04, 0)));
    stroke.trail.geometry.dispose();
    stroke.trail.geometry = new THREE.BufferGeometry().setFromPoints(pts);
  }

  fillFrom(from, to, normal) {
    const dist = from.distanceTo(to);
    if (dist < TILE.spacing) return;
    const dir = to.clone().sub(from).normalize();
    let acc = TILE.spacing;
    let last = from;
    while (acc <= dist + 1e-6) {
      const p = from.clone().addScaledVector(dir, acc);
      this.tryPlace(p, normal, dir);
      last = p;
      acc += TILE.spacing;
    }
    this.current.last = last;
  }

  blocked(pos) {
    if (!this.worldBuild) return true;
    for (const pad of [...this.worldBuild.goalButtons, ...this.worldBuild.traps, ...this.worldBuild.switches]) {
      const dx = pos.x - pad.x;
      const dz = pos.z - pad.z;
      if (dx * dx + dz * dz < pad.radius * pad.radius) return true;
    }
    for (const ob of this.worldBuild.obstacles) {
      const dx = pos.x - ob.object.position.x;
      const dz = pos.z - ob.object.position.z;
      if (dx * dx + dz * dz < ob.radius * ob.radius) return true;
    }
    const occupy = TILE.spacing * 0.72;
    const occupy2 = occupy * occupy;
    for (const tile of this.allTiles()) {
      const dx = tile.mesh.position.x - pos.x;
      const dz = tile.mesh.position.z - pos.z;
      if (dx * dx + dz * dz < occupy2) return true;
    }
    return false;
  }

  tryPlace(point, normal, tangent) {
    if (!this.current) return false;
    if (this.drawnCount() >= this.maxDraw) {
      this.toastStock();
      return false;
    }
    // Every interpolated stroke sample is re-projected vertically. This keeps
    // quick strokes from building a bridge of tiles through the air between
    // terraces or across terrain height changes.
    const support = this.surfaceBelow(point);
    if (!support) return false;
    const n = support.normal;
    if (n.y < 0.45) return false;
    const foot = support.point;
    if (this.level?.layout?.forbidden && inRadius(foot, this.level.layout.forbidden)) return false;
    if (this.blocked(foot)) return false;
    let forward = tangent
      ? tangent.clone()
      : this.current.tiles.length
        ? foot.clone().sub(this.current.tiles[this.current.tiles.length - 1].mesh.position)
        : new THREE.Vector3(0, 0, 1);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, 1);
    forward.normalize();
    const quat = plantedQuaternion(forward, n);
    const pos = foot.clone().addScaledVector(n, TILE.h / 2);
    const tile = createDomino(this.world, this.tileMat, this.color, pos, quat);
    this.scene.add(tile.mesh);
    tile.forward = forward.clone();
    tile.surfaceNormal = n.clone();
    tile.startPos = pos.clone();
    tile.startQuat = quat.clone();
    this.current.tiles.push(tile);
    if (this.current.tiles.length === 2) {
      const a = this.current.tiles[0];
      const f = tile.mesh.position.clone().sub(a.mesh.position);
      f.y = 0;
      if (f.lengthSq() > 1e-6) {
        f.normalize();
        a.forward = f.clone();
        const q = plantedQuaternion(f, a.surfaceNormal || new THREE.Vector3(0, 1, 0));
        a.mesh.quaternion.copy(q);
        a.body.quaternion.set(q.x, q.y, q.z, q.w);
        a.startQuat = q.clone();
      }
    }
    const now = performance.now();
    if (!this._lastPlaceSound || now - this._lastPlaceSound > 45) {
      placeSound();
      this._lastPlaceSound = now;
    }
    this.emit();
    return true;
  }

  findTile(mesh) {
    for (const stroke of this.strokes) {
      const index = stroke.tiles.findIndex((tile) => tile.mesh === mesh);
      if (index !== -1) return { tile: stroke.tiles[index], stroke, index };
    }
    const fixtureIndex = this.fixtures.findIndex((tile) => tile.mesh === mesh);
    if (fixtureIndex !== -1) {
      return { tile: this.fixtures[fixtureIndex], stroke: this.fixtureStroke, index: fixtureIndex };
    }
    return null;
  }

  /**
   * Start a tile rotating over its bottom edge in its forward direction
   * (dirSign -1 tips it backwards). A real domino only needs a gentle roll past
   * its ~10 degree tipping angle, so instead of shoving the body (which made
   * tiles skate, rebound and wedge against each other) this sets the motion
   * of a rigid tile pivoting about that edge.
   */
  impulse(tile, playAudio = true, dirSign = 1, spin = 2.2) {
    const body = tile.body;
    body.wakeUp();
    const up = body.quaternion.vmult(UP);
    const f = tile.forward || new THREE.Vector3(0, 0, 1);
    // Push direction on the tile's own face plane (works on ramps too).
    const dir = new CANNON.Vec3(f.x * dirSign, f.y * dirSign, f.z * dirSign);
    dir.vsub(up.scale(dir.dot(up)), dir);
    if (dir.lengthSquared() < 1e-6) return;
    dir.normalize();
    const omega = up.cross(dir).scale(spin);
    // Centre of mass relative to the bottom edge it rolls over. A tile that
    // was bumped and leans slightly backwards rests on its back edge, so it
    // must pivot there or the ground contact cancels the motion.
    const n = tile.surfaceNormal || UP;
    const backwards = up.vsub(new CANNON.Vec3(n.x, n.y, n.z)).dot(dir) < -0.004;
    const r = up.scale(TILE.h / 2).vsub(dir.scale(backwards ? -TILE.t / 2 : TILE.t / 2));
    body.angularVelocity.vadd(omega, body.angularVelocity);
    body.velocity.vadd(omega.cross(r), body.velocity);
    if (playAudio) tipSound();
  }

  /**
   * Last-resort tip for a tile that a nudge could not move (typically wedged
   * slightly backwards against a leaning neighbour): rotate it about its
   * front bottom edge just past the ~10 degree tipping angle so gravity takes
   * over, then add a little spin.
   */
  forceTip(tile, dirSign = 1) {
    const body = tile.body;
    body.wakeUp();
    const up = body.quaternion.vmult(UP);
    const f = tile.forward || new THREE.Vector3(0, 0, 1);
    const dir = new CANNON.Vec3(f.x * dirSign, f.y * dirSign, f.z * dirSign);
    dir.vsub(up.scale(dir.dot(up)), dir);
    if (dir.lengthSquared() < 1e-6) return;
    dir.normalize();
    const axis = up.cross(dir);
    axis.normalize();
    const n = tile.surfaceNormal || UP;
    const tiltBack = Math.max(0, -up.vsub(new CANNON.Vec3(n.x, n.y, n.z)).dot(dir));
    const dq = new CANNON.Quaternion();
    dq.setFromAxisAngle(axis, 0.2 + tiltBack);
    const pivot = body.position.vsub(up.scale(TILE.h / 2)).vadd(dir.scale(TILE.t / 2));
    const rotated = dq.vmult(body.position.vsub(pivot));
    body.position.copy(pivot.vadd(rotated));
    dq.mult(body.quaternion, body.quaternion);
    body.quaternion.normalize();
    body.velocity.setZero();
    body.angularVelocity.setZero();
    this.impulse(tile, false, dirSign, 1.0);
  }

  isStanding(tile) {
    const up = tile.body.quaternion.vmult(new CANNON.Vec3(0, 1, 0));
    return up.y > 0.82;
  }

  cancelCascade() {
    for (const tile of this.allTiles()) tile.nudges = 0;
  }

  startCascade(stroke, startIndex = 0) {
    if (!stroke?.tiles.length) return false;
    this.cancelCascade();
    this.removeStartPrompt(stroke);
    const first = Math.max(0, Math.min(startIndex, stroke.tiles.length - 1));
    this.impulse(stroke.tiles[first], true);
    this.schedulePuzzleCheck(this.level?.gimmick === "marble" ? 3600 : 2400);
    return true;
  }

  tipFirst() {
    const stroke = this.strokes[this.strokes.length - 1];
    if (stroke) return this.startCascade(stroke, 0);
    if (this.fixtures.length) return this.startCascade(this.fixtureStroke, 0);
    return false;
  }

  undo() {
    this.cancelCascade();
    this.clearPuzzleCheck();
    const stroke = this.strokes.pop();
    if (!stroke) return;
    this.removeStartPrompt(stroke);
    for (const tile of stroke.tiles) disposeDomino(this.world, this.scene, tile);
    if (stroke.trail) {
      this.scene.remove(stroke.trail);
      stroke.trail.geometry.dispose();
    }
    clearSound();
    this.emit();
  }

  clear(sound = true) {
    this.cancelCascade();
    this.clearPuzzleCheck();
    this.cancelFireworks();
    for (const stroke of this.strokes) {
      this.removeStartPrompt(stroke);
      for (const tile of stroke.tiles) disposeDomino(this.world, this.scene, tile);
      if (stroke.trail) {
        this.scene.remove(stroke.trail);
        stroke.trail.geometry.dispose();
      }
    }
    this.strokes = [];
    if (this.current) {
      for (const tile of this.current.tiles) disposeDomino(this.world, this.scene, tile);
      if (this.current.trail) this.scene.remove(this.current.trail);
      this.current = null;
    }
    this.resetFixtures();
    this.celebration?.reset();
    if (sound) {
      this.worldBuild?.resetGadgets?.();
      this.worldBuild?.resetOrbs?.();
      this.puzzleSolved = false;
      clearSound();
    }
    this.emit();
  }

  emit(extra = {}) {
    const tiles = this.drawnCount();
    this.onStats?.({
      tiles,
      lines: this.strokes.length + (this.current?.tiles.length ? 1 : 0),
      puzzle: this.level,
      collected: this.collectedCount(),
      score: this.currentScore(),
      best: Math.max(this.readBest(), this.currentScore()),
      puzzleSolved: this.puzzleSolved,
      remaining: this.remaining(),
      maxDraw: this.maxDraw,
      maxStrokes: this.level?.maxStrokes ?? null,
      buttonCount: this.worldBuild?.goalButtons?.length || 0,
      drawnCount: tiles,
      ...extra,
    });
  }

  orbTouched(orb) {
    const r2 = orb.radius * orb.radius;
    const ox = orb.mesh.position.x;
    const oy = orb.mesh.position.y;
    const oz = orb.mesh.position.z;
    const hitPoint = (p) => {
      const dx = p.x - ox;
      const dy = p.y - oy;
      const dz = p.z - oz;
      return dx * dx + dy * dy + dz * dz <= r2;
    };
    for (const tile of this.allTiles()) {
      if (this.isStanding(tile)) continue;
      if (hitPoint(tile.body.position)) return true;
    }
    return false;
  }

  /** True when a fallen tile or the marble is resting on/over a pad. */
  padHit(pad, contact = false) {
    if (contact) return true;
    const r2 = pad.radius * pad.radius;
    const near = (p) => {
      const dx = p.x - pad.x;
      const dz = p.z - pad.z;
      const dy = p.y - pad.y;
      return dx * dx + dz * dz <= r2 && dy < TILE.h + 0.55 && dy > -0.4;
    };
    for (const tile of this.allTiles()) {
      if (!this.isStanding(tile) && near(tile.body.position)) return true;
    }
    return this.worldBuild.marbles.some((m) => !m.held && near(m.body.position));
  }

  /**
   * Held marbles wait until a falling tile leans into them, then roll off in
   * the direction they were struck. A tile landing on a release switch frees
   * every marble waiting at the top of a track.
   */
  updateMarbles() {
    const build = this.worldBuild;
    if (!build) return;
    for (const zone of build.switches) {
      if (zone.triggered) continue;
      let hit = false;
      for (const tile of this.allTiles()) {
        if (this.isStanding(tile)) continue;
        const p = tile.body.position;
        const dx = p.x - zone.x;
        const dz = p.z - zone.z;
        if (dx * dx + dz * dz <= zone.radius * zone.radius && Math.abs(p.y - zone.y) < TILE.h + 0.55) hit = true;
      }
      if (hit && build.triggerSwitch(zone)) {
        switchSound();
        this.emit({ switchReleased: true });
        // The marble takes a while to come down the tower.
        if (this.puzzleCheckTimer != null) this.schedulePuzzleCheck(2400);
      }
    }
    for (const marble of build.marbles) {
      if (!marble.held) continue;
      const mp = marble.body.position;
      for (const tile of this.allTiles()) {
        const body = tile.body;
        const up = body.quaternion.vmult(UP);
        const lean = Math.hypot(up.x, up.z);
        if (lean < 0.17) continue;
        // Top of the tile, where it would strike the marble.
        const tip = body.position.vadd(up.scale(TILE.h * 0.4));
        const dx = mp.x - tip.x;
        const dz = mp.z - tip.z;
        const dist = Math.hypot(dx, dz);
        if (dist > marble.radius + 0.34 || Math.abs(mp.y - tip.y) > 0.5) continue;
        if ((up.x * dx + up.z * dz) / (lean * Math.max(dist, 1e-3)) < 0.2) continue;
        build.releaseMarble(marble, { x: (up.x / lean) * 2.0, y: 0, z: (up.z / lean) * 2.0 });
        break;
      }
    }
  }

  updateButton() {
    const build = this.worldBuild;
    if (!build || this.puzzleSolved) return;
    this.updateMarbles();
    for (const trap of build.traps || []) {
      if (trap.triggered || !this.padHit(trap)) continue;
      build.triggerTrap(trap);
      trapSound();
      this.clearPuzzleCheck();
      this.emit({ result: { success: false, reason: "trap-touched" }, toast: true });
    }
    const buttons = build.goalButtons || [];
    let pressedNow = null;
    for (const btn of buttons) {
      if (btn.pressed || !this.padHit(btn, btn.contact)) continue;
      if (build.pressGoalButton(btn)) pressedNow = btn;
    }
    if (!pressedNow) return;
    buttonSound();
    const left = buttons.filter((btn) => !btn.pressed).length;
    if (left > 0) {
      this.emit({ buttonsLeft: left });
      return;
    }
    const result = this.checkPuzzle({ toast: true });
    if (result && !result.success) return;
    this.celebration.start(new THREE.Vector3(pressedNow.x, pressedNow.y + 0.12, pressedNow.z));
    fireworkSound();
    this.queueFirework(160);
    this.queueFirework(340);
  }

  /**
   * Keeps a domino wave going. Pure collision runs are fragile in cannon: tiles
   * often come to rest leaning on the next one at ~30 degrees and the chain
   * jams. A tile that is visibly falling, or leaning, passes the wave to the
   * upright tile it leans towards, pushing it the same way the wave travels.
   * Tiles that fell earlier and are lying flat at rest never push, so a fresh
   * line drawn beside an old run is not knocked over.
   */
  nudgeFromFallen() {
    const tiles = this.allTiles();
    const pushers = [];
    const upright = [];
    for (const tile of tiles) {
      const body = tile.body;
      const up = body.quaternion.vmult(UP);
      const lean = Math.hypot(up.x, up.z);
      if (lean < 0.17) {
        // Allow a retry if a nudged tile is still upright half a second later,
        // but cap it so nothing jitters forever against an immovable object.
        const nudges = tile.nudges || 0;
        if (nudges < 3 && (!nudges || this.world.time - tile.nudgedAt > 0.5)) upright.push(tile);
        continue;
      }
      const moving =
        body.sleepState !== CANNON.Body.SLEEPING &&
        (body.angularVelocity.lengthSquared() > 0.36 || body.velocity.lengthSquared() > 0.09);
      const leaning = up.y > 0.3;
      if (moving || leaning) pushers.push({ tile, lx: up.x / lean, lz: up.z / lean });
    }
    // A rolling marble knocks over the tiles it runs into.
    for (const marble of this.worldBuild?.marbles || []) {
      if (marble.held) continue;
      const v = marble.body.velocity;
      const speed = Math.hypot(v.x, v.z);
      if (speed < 0.5) continue;
      pushers.push({ tile: marble, lx: v.x / speed, lz: v.z / speed, reach2: (marble.radius + 0.3) ** 2 });
    }
    if (!pushers.length || !upright.length) return;
    const reach = TILE.spacing * 1.18;
    const reach2 = reach * reach;
    for (const tile of upright) {
      const p = tile.body.position;
      for (const push of pushers) {
        const q = push.tile.body.position;
        const dx = p.x - q.x;
        const dz = p.z - q.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > (push.reach2 ?? reach2) || Math.abs(p.y - q.y) > TILE.h) continue;
        // Only a tile leaning towards this one can push it.
        const d = Math.sqrt(d2) || 1;
        if ((push.lx * dx + push.lz * dz) / d < 0.2) continue;
        const f = tile.forward || new THREE.Vector3(0, 0, 1);
        const sign = f.x * push.lx + f.z * push.lz >= 0 ? 1 : -1;
        if (tile.nudges) this.forceTip(tile, sign);
        else this.impulse(tile, false, sign, 1.6);
        tile.nudges = (tile.nudges || 0) + 1;
        tile.nudgedAt = this.world.time;
        break;
      }
    }
  }

  updateOrbs() {
    const orbs = this.worldBuild?.scoreOrbs;
    if (!orbs?.length) return;
    let collectedNow = false;
    const now = performance.now();
    for (const orb of orbs) {
      if (orb.collected) {
        if (orb.mesh.visible) {
          const k = Math.min(1, (now - orb.collectAt) / 240);
          orb.mesh.scale.setScalar(1 + k * 1.35);
          orb.mat.opacity = 0.92 * (1 - k);
          if (orb.glow) orb.glow.intensity = 0.85 * (1 - k);
          if (k >= 1) {
            orb.mesh.visible = false;
            if (orb.halo) orb.halo.visible = false;
            if (orb.glow) orb.glow.intensity = 0;
          }
        }
        continue;
      }
      if (this.orbTouched(orb)) {
        orb.collected = true;
        orb.collectAt = now;
        collectedNow = true;
        collectSound();
      }
    }
    if (collectedNow) {
      this.saveBest();
      this.emit({ orb: true });
    }
  }

  tick() {
    const dt = Math.min(this.clock.getDelta(), 1 / 30);
    if (this.paused) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.world.step(1 / 60, dt, 4);
    this.updateKeyboardOrbit(dt);
    this.controls.update();
    this.worldBuild?.update(this.clock.elapsedTime);
    this.nudgeFromFallen();
    this.updateButton();
    this.updateOrbs();
    this.celebration.update(dt);
    const now = performance.now();
    for (const stroke of this.strokes) {
      this.syncTiles(stroke.tiles, now);
      this.updateStartPrompt(stroke);
    }
    if (this.current) this.syncTiles(this.current.tiles, now);
    if (this.fixtures.length) this.syncTiles(this.fixtures, now);
    this.renderer.render(this.scene, this.camera);
  }

  syncTiles(tiles, now) {
    for (const tile of tiles) {
      tile.mesh.position.copy(tile.body.position);
      tile.mesh.quaternion.copy(tile.body.quaternion);
      const k = Math.min(1, (now - tile.born) / 110);
      const s = 1 - Math.pow(1 - k, 3);
      tile.mesh.scale.setScalar(0.2 + 0.8 * s);
    }
  }
}

export { ENVIRONMENTS, FIRST_AREA_ID };
export {
  GARDEN_SUBLEVELS,
  gardenSublevels,
  evaluatePuzzle,
  puzzleById,
  orbsForLevel,
  scoreForRun,
  bestScoreKey,
  ORB_COUNT,
  levelFor,
  levelsForArea,
  WORLD_LEVELS,
  allLevels,
} from "./puzzles.js";
