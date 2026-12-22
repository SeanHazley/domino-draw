import * as THREE from "three";
import * as CANNON from "cannon-es";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Sky } from "three/addons/objects/Sky.js";
import { envById } from "./environments.js";
import { ORB_GLOW } from "./builder.js";
import { TILE, TileBatch, createDomino, disposeDomino } from "./domino.js";
import { placeSound, tipSound, clearSound, collectSound, winSound, buttonSound, fireworkSound, trapSound, switchSound, clackSound, deadSound } from "./audio.js";
import { Celebration } from "./celebrate.js";
import { Pacer } from "./pace.js";
import {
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
const blendTarget = new THREE.Quaternion();

/** Physics always advances in steps of this size, whatever the frame rate. */
const STEP = 1 / 60;

/** Shortest gap between drawn frames, in ms, while nothing is happening. */
const IDLE_FRAME = 30;

// --- Drawing feel -------------------------------------------------------
/** Pressing within this distance of a standing tile continues from it. */
const SNAP_START = 0.72;
/** Letting go within this distance of another line closes the join. */
const SNAP_END = 1.0;
/** The pen trails the pointer on a short leash, which irons out hand jitter. */
const LEASH = 0.2;
/** Pull back over the line this close to its path to erase it. */
const ERASE_RADIUS = 0.3;

// --- Wave ---------------------------------------------------------------
/** Furthest a falling tile can knock the next one. */
const REACH = TILE.spacing * 1.25;
/** Ledges stop a wave; ramps carry it. Heights are between tile bases. */
const MAX_CLIMB = 0.32;
const MAX_DROP = 0.7;

/** Distance over the ground plane; tiles are spaced by this, not by slope. */
function flatDistance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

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
  /** `start` is the level to open with. */
  constructor(canvas, onStats, start) {
    this.canvas = canvas;
    this.onStats = onStats;
    this.mode = "camera";
    this.color = "ivory";
    this.envId = start.areaId;
    this.puzzleId = null;
    this.level = null;
    this.maxDraw = 0;
    this.puzzleSolved = false;
    this.worldBuild = null;
    this.strokes = [];
    this.current = null;
    this.straight = false;
    this.fixtures = [];
    this.fixtureStroke = { tiles: this.fixtures };
    this.startPrompt = null;
    this.run = null;
    this.waveCount = 0;
    this.accumulator = 0;
    this.fastForward = false;
    this.fireworkTimers = new Set();
    this._stockToastAt = 0;
    this.orbitKeys = new Set();
    this.paused = false;
    this.pointer = new THREE.Vector2();
    this.hover = null;

    this.scene = new THREE.Scene();
    this.clock = new THREE.Clock();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    // Asking for shader errors stalls startup, so only do it while developing.
    this.renderer.debug.checkShaderErrors = Boolean(import.meta.env?.DEV);
    this.pacer = new Pacer(this.renderer);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Shadows are redrawn only when something that casts one has moved.
    this.renderer.shadowMap.autoUpdate = false;
    this.ready = false;
    this.redraw = true;
    this.lastTick = 0;
    this.drawnAt = 0;
    this.inputAt = 0;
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
    this.snapRing = this.makeRing(0x7ed0ff, 0.36);
    this.stopRing = this.makeRing(0xff6a4a, 0.5);
    this.celebration = new Celebration(this.scene);
    this.tileBatch = new TileBatch(this.scene);

    this.bind();
    this.loadEnvironment(start.areaId, start.id);
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
    this.prepare();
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

  makeRing(color, radius) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.035, 8, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false })
    );
    ring.rotation.x = Math.PI / 2;
    ring.renderOrder = 15;
    ring.visible = false;
    ring.userData.skipRay = true;
    this.scene.add(ring);
    return ring;
  }

  bind() {
    window.addEventListener("resize", () => this.resize());
    const awake = () => (this.inputAt = performance.now());
    for (const type of ["pointermove", "pointerdown", "wheel", "keydown", "touchmove"]) {
      window.addEventListener(type, awake, { passive: true });
    }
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
    this.canvas.style.cursor = "";
    if (mode !== "pen") {
      this.ghost.visible = false;
      this.snapRing.visible = false;
      this.endStroke();
    }
  }

  setPaused(paused) {
    this.paused = paused;
    this.redraw = true;
    this.controls.enabled = !paused;
    if (paused) {
      this.clearOrbitKeys();
      this.fastForward = false;
      this.ghost.visible = false;
      this.snapRing.visible = false;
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

    if (this.ready) this.bakeSky();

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
      this.worldBuild.addScoreOrb(this.grounded(spec, 0.46), this.surfaceBelow({ x: spec.x, y: 20, z: spec.z }));
    }
    this.worldBuild.bakeStatic();
    this.redraw = true;
    this.spawnFixtures();
    this.frameLevel();
    this.emit();
  }

  /** The sky as the shiny things reflect it; the same for a whole area. */
  bakeSky() {
    if (this.skyFor === this.envId) return;
    // Free the old one first; otherwise each new area leaks a render target.
    this.envTarget?.dispose();
    this.envTarget = null;
    this.scene.environment = null;
    this.skyFor = this.envId;
    try {
      this.envTarget = this.pmrem.fromScene(this.sky, 0.04);
      this.scene.environment = this.envTarget.texture;
    } catch {
      // No reflections on this graphics card; everything else still works.
    }
  }

  /**
   * Get the graphics card ready while the title is already on screen. Its
   * programs are built side by side in the background; drawing right away
   * would build them one at a time and freeze the page for over a second.
   */
  async prepare() {
    const pause = () => new Promise((done) => setTimeout(done, 12));
    await pause();
    this.bakeSky();
    this.renderer.compile(this.scene, this.camera);
    // Chrome only reports progress when it is sent work, hence the flush. The
    // time limit is a safety net: drawing early is slower but always works.
    const gl = this.renderer.getContext();
    const giveUp = performance.now() + 4000;
    while (performance.now() < giveUp) {
      gl.flush();
      if (this.renderer.info.programs.every((program) => program.isReady())) break;
      await pause();
    }
    this.ready = true;
    // The player may have picked another area in the meantime.
    this.bakeSky();
    this.redraw = true;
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
    const starterIndex = this.level.layout.starter ?? 0;
    for (const [index, spec] of specs.entries()) {
      const yaw = spec.yaw ?? 0;
      const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const hint = new THREE.Vector3(spec.x, spec.y, spec.z);
      const support = this.surfaceBelow(hint) || { point: hint, normal: new THREE.Vector3(0, 1, 0) };
      const n = support.normal;
      const foot = support.point;
      const quat = plantedQuaternion(forward, n);
      const pos = foot.clone().addScaledVector(n, TILE.h / 2);
      const starter = index === starterIndex;
      const tile = createDomino(this.world, this.tileMat, starter ? "starter" : "onyx", pos, quat);
      tile.mesh.scale.setScalar(1);
      tile.fixture = true;
      tile.starter = starter;
      tile.forward = forward.clone();
      tile.surfaceNormal = n.clone();
      tile.startPos = pos.clone();
      tile.startQuat = quat.clone();
      tile.born = now - 500;
      this.fixtures.push(tile);
    }
    this.showStartPrompt();
  }

  starterTile() {
    return this.fixtures.find((tile) => tile.starter) || null;
  }

  resetTile(tile) {
    if (!tile.startPos || !tile.startQuat) return;
    tile.body.velocity.setZero();
    tile.body.angularVelocity.setZero();
    tile.body.force.setZero();
    tile.body.torque.setZero();
    tile.body.position.set(tile.startPos.x, tile.startPos.y, tile.startPos.z);
    tile.body.quaternion.set(tile.startQuat.x, tile.startQuat.y, tile.startQuat.z, tile.startQuat.w);
    tile.body.previousPosition.copy(tile.body.position);
    tile.body.previousQuaternion.copy(tile.body.quaternion);
    tile.body.sleep();
    tile.nudges = 0;
    tile.live = false;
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
    this.showStartPrompt();
    this.worldBuild?.resetGadgets?.();
    this.worldBuild?.resetOrbs?.();
    this.puzzleSolved = false;
    clearSound();
    this.emit();
  }

  disposeFixtures() {
    this.removeStartPrompt();
    for (const tile of this.fixtures) disposeDomino(this.world, tile);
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
      orderBroken: Boolean(this.worldBuild?.orderBroken),
      syncBroken: Boolean(this.worldBuild?.syncBroken),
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
    this.run = null;
    this.stopRing.visible = false;
  }

  /**
   * Judge the run once everything has come to rest, however long the wave
   * takes, instead of after a fixed delay (long lines used to be called a
   * miss while they were still falling).
   */
  updateVerdict() {
    const run = this.run;
    if (!run || this.puzzleSolved) return;
    if (this.marbleRolling()) run.progressAt = this.world.time;
    const busy = this.allTiles().some(
      ({ body }) =>
        body.sleepState !== CANNON.Body.SLEEPING &&
        (body.angularVelocity.lengthSquared() > 0.6 || body.velocity.lengthSquared() > 0.12),
    );
    if (busy) run.quietSince = this.world.time;
    // Leaning tiles can shiver for ages, so a wave that has not knocked
    // anything over for a while is finished even if something still twitches.
    const idle = this.world.time - run.progressAt;
    if (idle < 1 || (this.world.time - run.quietSince < 0.8 && idle < 3)) return;
    const last = run.last;
    this.run = null;
    const result = this.checkPuzzle({ toast: true });
    if (result && !result.success && last) {
      // Show where the wave died so it is clear what to fix.
      const p = last.body.position;
      const floor = this.surfaceBelow(p)?.point.y ?? p.y;
      this.stopRing.position.set(p.x, floor + 0.06, p.z);
      this.stopRing.visible = true;
    }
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
    this.pacer.apply();
    this.renderer.setSize(w, h);
    this.redraw = true;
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
    const build = this.worldBuild;
    const targets = build.drawables.filter((mesh) => !mesh.userData.terrain);
    for (const ob of build.obstacles) {
      if (ob.object?.isObject3D) targets.push(ob.object);
    }
    if (includeDominoes) for (const tile of this.allTiles()) targets.push(tile.mesh);
    const ground = build.rayTerrain(this.raycaster.ray);
    for (const hit of this.raycaster.intersectObjects(targets, true)) {
      if (ground && ground.distance < hit.distance) return ground;
      if (hit.object.userData.skipRay) continue;
      const kind = flagOf(hit.object);
      if (kind === "obstacle") return null;
      if (kind === "domino" || kind === "drawable") return hit;
    }
    return ground;
  }

  surfaceBelow(point) {
    if (!this.worldBuild?.drawables.length) return null;
    const ground = this.worldBuild.terrainAt(point.x, point.z);
    const origin = new THREE.Vector3(point.x, Math.max(point.y + 8, 24), point.z);
    this.surfaceRaycaster.set(origin, new THREE.Vector3(0, -1, 0));
    this.surfaceRaycaster.far = 60;
    const built = this.worldBuild.drawables.filter((mesh) => !mesh.userData.terrain);
    for (const hit of this.surfaceRaycaster.intersectObjects(built, false)) {
      if (ground && ground.point.y > hit.point.y) break;
      const normal = worldNormal(hit);
      if (normal.y > 0.35) return { point: hit.point.clone(), normal };
    }
    return ground;
  }

  onDown(e) {
    if (this.paused) return;
    if (e.button !== 0) return;
    this.downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (this.mode !== "pen") return;
    this.canvas.setPointerCapture(e.pointerId);
    this.straight = e.shiftKey;
    const target = this.penTarget(e);
    // Pressed on a hedge or a rock: the line starts once the pen is off it.
    this.penWaiting = !target;
    if (target) this.beginStroke(target.point, target.tile);
  }

  onMove(e) {
    if (this.paused) return;
    if (this.mode !== "pen") {
      // Tiles can be clicked in Hand mode; let the cursor say so.
      if (!e.buttons) this.canvas.style.cursor = this.tileAt(e) ? "pointer" : "";
      return;
    }
    const target = this.penTarget(e);
    this.straight = e.shiftKey;
    if (this.penWaiting && target && e.buttons & 1) {
      this.penWaiting = false;
      this.beginStroke(target.point, target.tile);
    }
    if (this.current) {
      // Over another tile the line waits: let go to join it, or carry on past.
      this.current.aim = target?.tile || null;
      if (target && !target.tile) this.extendStroke(target.point);
    }
    this.updateGhost(target);
  }

  /** What the pen is pointing at: a spot on the ground, or a standing tile. */
  penTarget(e) {
    const found = this.tileAt(e);
    const ours = found && (found.tile === this.current?.anchor || this.current?.tiles.includes(found.tile));
    if (found && !ours && this.isStanding(found.tile)) {
      return { point: this.footOf(found.tile), tile: found.tile };
    }
    const hit = this.hitAt(e);
    return hit ? { point: hit.point.clone(), tile: null } : null;
  }

  tileAt(e) {
    this.ndc(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.allTiles().map((tile) => tile.mesh), false)[0];
    if (!hit) return null;
    const found = this.findTile(hit.object);
    return found ? { ...found, hit } : null;
  }

  footOf(tile) {
    const n = tile.surfaceNormal || new THREE.Vector3(0, 1, 0);
    return tile.startPos.clone().addScaledVector(n, -TILE.h / 2);
  }

  /** Nearest standing tile to a ground point, optionally skipping some. */
  nearestTile(point, radius, skip = null) {
    let best = null;
    let bestD = radius;
    for (const tile of this.allTiles()) {
      if (skip?.has(tile) || !this.isStanding(tile)) continue;
      if (Math.abs(tile.startPos.y - TILE.h / 2 - point.y) > 0.8) continue;
      const d = flatDistance(tile.startPos, point);
      if (d < bestD) {
        best = tile;
        bestD = d;
      }
    }
    return best;
  }

  /** Preview the next tile, and ring the tile a new line would snap to. */
  updateGhost(target) {
    const ghost = this.ghost;
    this.snapRing.visible = false;
    if (!target) {
      ghost.visible = false;
      return;
    }
    const drawing = this.current;
    const snap = drawing
      ? this.nearestTile(target.point, SNAP_END, new Set([...drawing.tiles, drawing.anchor]))
      : target.tile || this.nearestTile(target.point, SNAP_START);
    if (snap) {
      this.snapRing.position.copy(this.footOf(snap));
      this.snapRing.position.y += 0.05;
      this.snapRing.visible = true;
    }
    if (snap && !drawing) {
      ghost.visible = false;
      return;
    }
    const support = this.surfaceBelow(target.point);
    if (!support) {
      ghost.visible = false;
      return;
    }
    const from = drawing?.path[Math.max(0, drawing.path.length - 3)];
    const forward = from ? target.point.clone().sub(from) : new THREE.Vector3(0, 0, 1);
    forward.y = 0;
    const atCap = this.remaining() <= 0;
    ghost.visible = true;
    ghost.position.copy(support.point).addScaledVector(support.normal, TILE.h / 2);
    ghost.quaternion.copy(plantedQuaternion(forward, support.normal));
    ghost.material.color.setHex(atCap || this.blocked(support.point) || this.forbiddenAt(support.point) ? 0xc45a3a : 0xf3ead3);
    ghost.material.opacity = atCap ? 0.22 : 0.38;
  }

  forbiddenAt(foot) {
    const zone = this.level?.layout?.forbidden;
    return Boolean(zone && inRadius(foot, zone));
  }

  /**
   * Start a line at a ground point. Starting on (or right beside) a standing
   * tile continues from that tile with exact spacing, so joins and forks never
   * have a gap. Starting on the end of your newest line picks that line back
   * up, which also lets you pull it back to erase.
   */
  beginStroke(point, tile = null) {
    if (this.current) this.endStroke();
    this.stopRing.visible = false;
    const anchor = tile || this.nearestTile(point, SNAP_START);
    const newest = this.strokes[this.strokes.length - 1];
    if (anchor && newest && newest.tiles[newest.tiles.length - 1] === anchor) {
      this.strokes.pop();
      this.current = newest;
      newest.joined = null;
      this.relayStroke();
      return true;
    }
    if (this.remaining() <= 0) {
      this.toastStock();
      return false;
    }
    const maxStrokes = this.level?.maxStrokes;
    if (maxStrokes != null && this.strokes.length >= maxStrokes) {
      this.emit({ toastLines: maxStrokes });
      return false;
    }
    const start = anchor ? this.footOf(anchor) : point.clone();
    const trail = this.makeTrail();
    this.current = { path: [start], tiles: [], trail, anchor, joined: null, spacing: TILE.spacing };
    this.scene.add(trail);
    this.relayStroke();
    return true;
  }

  /** Move the pen to a new ground point. */
  extendStroke(point) {
    const stroke = this.current;
    if (!stroke) return;
    const path = stroke.path;
    if (this.straight) {
      // Shift: one straight, freely swinging segment from where it was pressed.
      if (stroke.straightFrom == null) stroke.straightFrom = path.length;
      path.length = stroke.straightFrom;
      if (flatDistance(path[path.length - 1], point) > 0.05) path.push(point.clone());
      this.relayStroke();
      return;
    }
    stroke.straightFrom = null;
    const kept = this.eraseIndex(path, point);
    if (kept >= 0) {
      path.length = kept + 1;
    } else {
      let end = path[path.length - 1];
      let gap = flatDistance(end, point) - LEASH;
      if (gap < 0.04) return;
      while (gap > 0) {
        const move = Math.min(gap, 0.16);
        const total = flatDistance(end, point);
        end = end.clone().lerp(point, move / total);
        path.push(end);
        gap -= move;
      }
    }
    this.relayStroke();
  }

  /**
   * If the pointer has been pulled back over the recent part of the line,
   * return the path index to keep up to; otherwise -1. Only the last couple of
   * tiles count, so a line may still loop across itself.
   */
  eraseIndex(path, point) {
    let behind = 0;
    let best = -1;
    let bestD = ERASE_RADIUS;
    for (let i = path.length - 2; i >= 0; i--) {
      behind += flatDistance(path[i], path[i + 1]);
      if (behind > 2.2) break;
      if (behind < LEASH + 0.2) continue;
      const d = flatDistance(path[i], point);
      if (d < bestD) {
        best = i;
        bestD = d;
      }
    }
    return best;
  }

  /** Evenly spaced tile spots along a path, measured over the ground plane. */
  samplePath(path, spacing, skipFirst) {
    const spots = [];
    let want = skipFirst ? spacing : 0;
    let walked = 0;
    if (!skipFirst) {
      spots.push(path[0].clone());
      want = spacing;
    }
    for (let i = 1; i < path.length; i++) {
      const seg = flatDistance(path[i - 1], path[i]);
      while (seg > 0 && walked + seg >= want - 1e-6) {
        spots.push(path[i - 1].clone().lerp(path[i], (want - walked) / seg));
        want += spacing;
      }
      walked += seg;
    }
    return spots;
  }

  /**
   * Make the current stroke's tiles match its path: add, remove or turn only
   * what changed. Every spot is dropped onto the ground below it, so a quick
   * stroke never builds a bridge through the air between terraces.
   */
  relayStroke() {
    const stroke = this.current;
    if (!stroke) return;
    const spots = this.samplePath(stroke.path, stroke.spacing, Boolean(stroke.anchor));
    if (stroke.joined && spots.length) {
      // The last spot is the joined tile itself.
      const last = spots[spots.length - 1];
      if (flatDistance(last, stroke.joined.startPos) < stroke.spacing * 0.6) spots.pop();
    }
    const old = stroke.tiles;
    const kept = [];
    let changed = false;
    // Tiles already standing on an unchanged spot stay; the rest go first so
    // they do not block their own replacements.
    let same = 0;
    while (same < old.length && old[same].spot < spots.length && flatDistance(old[same].want, spots[old[same].spot]) < 0.02) same++;
    for (let i = same; i < old.length; i++) {
      disposeDomino(this.world, old[i]);
      changed = true;
    }
    kept.push(...old.slice(0, same));
    stroke.tiles = kept;
    let next = same ? kept[same - 1].spot + 1 : 0;
    let outOfStock = false;
    for (; next < spots.length; next++) {
      if (this.remaining() <= 0) {
        outOfStock = true;
        break;
      }
      if (this.placeTile(spots[next], next)) changed = true;
    }
    if (outOfStock) this.toastStock();
    this.faceTiles(stroke, same - 1);
    this.updateTrail(stroke);
    if (changed) this.emit();
  }

  /** Turn tiles (from index `from`) to the average of the way in and out. */
  faceTiles(stroke, from = stroke.tiles.length - 3) {
    const { tiles, anchor, joined } = stroke;
    for (let i = Math.max(0, from); i < tiles.length; i++) {
      const tile = tiles[i];
      const before = i > 0 ? tiles[i - 1].startPos : anchor?.startPos || tile.startPos;
      const after = i < tiles.length - 1 ? tiles[i + 1].startPos : joined?.startPos || tile.startPos;
      const forward = after.clone().sub(before);
      forward.y = 0;
      if (forward.lengthSq() < 1e-6) forward.set(0, 0, 1);
      forward.normalize();
      if (tile.forward && tile.forward.dot(forward) > 0.9995) continue;
      tile.forward = forward;
      const q = plantedQuaternion(forward, tile.surfaceNormal);
      tile.startQuat = q.clone();
      tile.body.quaternion.set(q.x, q.y, q.z, q.w);
      tile.body.previousQuaternion.copy(tile.body.quaternion);
      tile.mesh.quaternion.copy(q);
    }
  }

  /** Draw a whole line from ground points (used by the level tests). */
  drawLine(points, { straight = true } = {}) {
    const at = ([x, z]) => {
      const support = this.surfaceBelow({ x, y: 20, z });
      return support ? support.point : new THREE.Vector3(x, 0, z);
    };
    this.straight = false;
    if (!this.beginStroke(at(points[0]))) return null;
    const stroke = this.current;
    for (const p of points.slice(1)) {
      if (straight) {
        stroke.path.push(at(p));
        this.relayStroke();
      } else this.extendStroke(at(p));
    }
    this.endStroke();
    return stroke;
  }

  onUp(e) {
    const wasPen = this.mode === "pen";
    this.penWaiting = false;
    this.endStroke();
    const down = this.downAt;
    this.downAt = null;
    if (wasPen || !down || this.paused || e.type !== "pointerup") return;
    // A quick click (not an orbit drag) on a tile in Hand mode tips that tile.
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved > 6 || performance.now() - down.t > 450) return;
    this.tipAt(e);
  }

  /** Click a tile to push it away from the side you clicked. */
  tipAt(e) {
    const found = this.tileAt(e);
    if (!found || !this.isStanding(found.tile)) return false;
    const tile = found.tile;
    let sign = 1;
    if (!tile.starter) {
      const facing = worldNormal(found.hit).applyQuaternion(tile.mesh.quaternion).dot(tile.forward);
      if (facing > 0.4) sign = -1;
    }
    return this.startCascade(found.stroke, found.index, sign);
  }

  endStroke() {
    const stroke = this.current;
    if (!stroke) return;
    this.joinStroke(stroke);
    this.current = null;
    this.snapRing.visible = false;
    if (stroke.tiles.length) {
      this.strokes.push(stroke);
      this.emit({ toastGap: this.hasGap(stroke) });
      return;
    }
    this.scene.remove(stroke.trail);
    stroke.trail.geometry.dispose();
    this.emit();
  }

  /**
   * When a line is let go close to another standing tile, run it right up to
   * that tile and spread the spacing evenly so the wave carries across.
   */
  joinStroke(stroke) {
    if (!stroke.tiles.length || stroke.joined) return;
    const end = stroke.path[stroke.path.length - 1];
    const skip = new Set([...stroke.tiles, stroke.anchor]);
    const target = stroke.aim || this.nearestTile(end, SNAP_END, skip);
    if (!target) return;
    const foot = this.footOf(target);
    const tail = stroke.tiles[stroke.tiles.length - 1];
    // Only join tiles ahead of the line, not ones it has just passed.
    const ahead = foot.clone().sub(tail.startPos);
    ahead.y = 0;
    const gap = ahead.length();
    if (gap < 1e-3 || ahead.normalize().dot(tail.forward) < 0.1) return;
    const path = [...stroke.path.slice(0, -1), end, foot];
    let length = 0;
    for (let i = 1; i < path.length; i++) length += flatDistance(path[i - 1], path[i]);
    // Prefer stretching the tiles already laid over spending another one.
    const steps = stroke.tiles[stroke.tiles.length - 1].spot + (stroke.anchor ? 2 : 1);
    let count = length / steps <= REACH * 0.94 ? steps : Math.ceil(length / TILE.spacing - 0.08);
    const spend = count - steps;
    if (spend > this.remaining() || length / count > REACH * 0.94 || length / count < 0.4) return;
    stroke.path = path;
    stroke.joined = target;
    stroke.spacing = length / count;
    this.relayStroke();
  }

  /** "gap" or "ledge" if the wave cannot run the whole line, else null. */
  hasGap(stroke) {
    const chain = stroke.anchor ? [stroke.anchor, ...stroke.tiles] : stroke.tiles;
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1].startPos;
      const b = chain[i].startPos;
      if (b.y - a.y > MAX_CLIMB || a.y - b.y > MAX_DROP) return "ledge";
      if (flatDistance(a, b) > REACH) return "gap";
    }
    return null;
  }

  /** The floating label over the gold starter tile. */
  showStartPrompt() {
    const tile = this.starterTile();
    if (!tile || this.startPrompt) return;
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
    ctx.fillStyle = "#ffd76a";
    ctx.font = "800 42px Figtree, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Start · Space", 160, 44, 268);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(1.55, 0.46, 1);
    sprite.center.set(0.5, 0);
    sprite.renderOrder = 20;
    sprite.userData.skipRay = true;
    this.scene.add(sprite);
    this.startPrompt = { sprite, material, texture };
    this.updateStartPrompt();
  }

  updateStartPrompt() {
    const tile = this.starterTile();
    if (!this.startPrompt || !tile) return;
    if (!this.isStanding(tile)) {
      this.removeStartPrompt();
      return;
    }
    const bob = Math.sin(this.clock.elapsedTime * 3.2) * 0.05;
    this.startPrompt.sprite.position.set(tile.startPos.x, tile.startPos.y + TILE.h * 0.62 + 0.16 + bob, tile.startPos.z);
  }

  removeStartPrompt() {
    if (!this.startPrompt) return;
    this.scene.remove(this.startPrompt.sprite);
    this.startPrompt.texture.dispose();
    this.startPrompt.material.dispose();
    this.startPrompt = null;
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
    const pts = stroke.path.map((p) => p.clone().add(new THREE.Vector3(0, 0.04, 0)));
    stroke.trail.geometry.dispose();
    stroke.trail.geometry = new THREE.BufferGeometry().setFromPoints(pts);
  }

  /** Too close to the foot of a ledge or a ramp's side for a tile to fit. */
  cramped(foot) {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const side = this.surfaceBelow({ x: foot.x + Math.cos(a) * 0.23, y: foot.y, z: foot.z + Math.sin(a) * 0.23 });
      if (side && side.point.y - foot.y > 0.22) return true;
    }
    return false;
  }

  blocked(pos) {
    if (!this.worldBuild) return true;
    if (this.cramped(pos)) return true;
    for (const pad of [...this.worldBuild.goalButtons, ...this.worldBuild.traps, ...this.worldBuild.switches]) {
      const dx = pos.x - pad.x;
      const dz = pos.z - pad.z;
      if (dx * dx + dz * dz < pad.radius * pad.radius) return true;
    }
    for (const ob of this.worldBuild.obstacles) {
      if (this.worldBuild.inObstacle(ob, pos.x, pos.y, pos.z)) return true;
    }
    const occupy = TILE.spacing * 0.7;
    const occupy2 = occupy * occupy;
    for (const tile of this.allTiles()) {
      const dx = tile.body.position.x - pos.x;
      const dz = tile.body.position.z - pos.z;
      if (dx * dx + dz * dz < occupy2) return true;
    }
    return false;
  }

  /** Stand one tile of the current stroke at a path spot, if it fits there. */
  placeTile(spot, index) {
    const support = this.surfaceBelow(spot);
    if (!support) return null;
    const n = support.normal;
    const foot = support.point;
    if (this.forbiddenAt(foot) || this.blocked(foot)) return null;
    const pos = foot.clone().addScaledVector(n, TILE.h / 2);
    const quat = plantedQuaternion(new THREE.Vector3(0, 0, 1), n);
    const tile = createDomino(this.world, this.tileMat, this.color, pos, quat);
    tile.spot = index;
    tile.want = spot.clone();
    tile.forward = null;
    tile.surfaceNormal = n.clone();
    tile.startPos = pos.clone();
    tile.startQuat = quat.clone();
    this.current.tiles.push(tile);
    const now = performance.now();
    if (!this._lastPlaceSound || now - this._lastPlaceSound > 45) {
      placeSound();
      this._lastPlaceSound = now;
    }
    return tile;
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

  /**
   * Tip one tile. Only the gold starter begins the live wave that buttons and
   * switches answer to; any other tile can still be knocked over for fun.
   */
  startCascade(stroke, startIndex = 0, dirSign = 1) {
    if (!stroke?.tiles.length) return false;
    const tile = stroke.tiles[Math.max(0, Math.min(startIndex, stroke.tiles.length - 1))];
    if (!this.isStanding(tile)) return false;
    this.stopRing.visible = false;
    this.impulse(tile, true, dirSign);
    tile.nudges = 1;
    tile.nudgedAt = this.world.time;
    this.waveCount = 0;
    if (tile.starter) {
      tile.live = true;
      this.removeStartPrompt();
      this.run = { quietSince: this.world.time, progressAt: this.world.time, last: tile };
    }
    return true;
  }

  /** Tip the gold starter. Returns "tipped", or "spent" if it is already down. */
  tipFirst() {
    const index = this.fixtures.findIndex((tile) => tile.starter);
    if (index === -1) return "none";
    return this.startCascade(this.fixtureStroke, index) ? "tipped" : "spent";
  }

  undo() {
    this.cancelCascade();
    this.clearPuzzleCheck();
    const stroke = this.strokes.pop();
    if (!stroke) return;
    for (const tile of stroke.tiles) disposeDomino(this.world, tile);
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
      for (const tile of stroke.tiles) disposeDomino(this.world, tile);
      if (stroke.trail) {
        this.scene.remove(stroke.trail);
        stroke.trail.geometry.dispose();
      }
    }
    this.strokes = [];
    if (this.current) {
      for (const tile of this.current.tiles) disposeDomino(this.world, tile);
      if (this.current.trail) this.scene.remove(this.current.trail);
      this.current = null;
    }
    this.resetFixtures();
    this.showStartPrompt();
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
      if (!tile.live || this.isStanding(tile)) continue;
      if (hitPoint(tile.body.position)) return true;
    }
    return this.worldBuild.marbles.some((m) => m.live && !m.held && hitPoint(m.body.position));
  }

  /** What is lying on a pad: "live" (part of the wave), "dead", or null. */
  padHit(pad) {
    const r2 = pad.radius * pad.radius;
    const near = (p) => {
      const dx = p.x - pad.x;
      const dz = p.z - pad.z;
      const dy = p.y - pad.y;
      return dx * dx + dz * dz <= r2 && dy < TILE.h + 0.55 && dy > -0.4;
    };
    if (this.worldBuild.marbles.some((m) => !m.held && m.live && near(m.body.position))) return "live";
    let dead = false;
    for (const tile of this.allTiles()) {
      if (this.isStanding(tile) || !near(tile.body.position)) continue;
      if (tile.live) return "live";
      dead = true;
    }
    return dead ? "dead" : null;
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
      const hit = this.padHit(zone);
      if (hit === "dead") this.warnDead(zone);
      if (hit === "live" && build.triggerSwitch(zone)) {
        switchSound();
        this.emit({ switchReleased: true });
        if (this.run) this.run.progressAt = this.world.time;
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
        build.releaseMarble(marble, { x: (up.x / lean) * 2.0, y: 0, z: (up.z / lean) * 2.0 }, tile.live);
        break;
      }
    }
  }

  /** Say why nothing happened, once per run, when a stray tile hits a pad. */
  warnDead(pad) {
    if (pad.warned) return;
    pad.warned = true;
    deadSound();
    this.emit({ deadWave: true });
  }

  updateButton() {
    const build = this.worldBuild;
    if (!build || this.puzzleSolved) return;
    this.updateMarbles();
    for (const trap of build.traps || []) {
      if (trap.triggered || !this.padHit(trap)) continue;
      build.triggerTrap(trap);
      this.failRun("trap-touched");
    }
    const buttons = build.goalButtons || [];
    let pressedNow = null;
    for (const btn of buttons) {
      if (btn.pressed) continue;
      const hit = btn.contact ? "live" : this.padHit(btn);
      if (hit === "dead") this.warnDead(btn);
      if (hit !== "live") continue;
      if (this.level?.keyOrbs && this.collectedCount() < build.scoreOrbs.length) {
        // The tile stays on the pad, so it presses as soon as it unlocks.
        if (!btn.warned) {
          btn.warned = true;
          deadSound();
          this.emit({ locked: true });
        }
        continue;
      }
      if (this.level?.ordered && !build.orderBroken && buttons.slice(0, buttons.indexOf(btn)).some((b) => !b.pressed)) {
        build.orderBroken = true;
        this.failRun("wrong-order");
      }
      if (build.pressGoalButton(btn)) pressedNow = btn;
    }
    if (this.level?.syncWindow && buttons.some((b) => b.pressed) && !build.syncBroken) {
      build.syncStart ??= this.world.time;
      if (this.world.time - build.syncStart > this.level.syncWindow && buttons.some((b) => !b.pressed)) {
        build.syncBroken = true;
        this.failRun("out-of-sync");
      }
    }
    if (!pressedNow) return;
    buttonSound();
    const left = buttons.filter((btn) => !btn.pressed).length;
    if (left > 0) {
      if (!build.orderBroken) this.emit({ buttonsLeft: left });
      return;
    }
    if (build.orderBroken || build.syncBroken) return;
    const result = this.checkPuzzle({ toast: true });
    if (result && !result.success) return;
    this.celebration.start(new THREE.Vector3(pressedNow.x, pressedNow.y + 0.12, pressedNow.z));
    fireworkSound();
    this.queueFirework(160);
    this.queueFirework(340);
  }

  /** A rule was broken: say so now rather than waiting for the wave to end. */
  failRun(reason) {
    trapSound();
    this.clearPuzzleCheck();
    this.emit({ result: { success: false, reason }, toast: true });
  }

  /** Tiles physically knocked over by the wave are part of it too. */
  spreadLive() {
    for (const { bi, bj } of this.world.contacts) {
      const a = bi.owner;
      const b = bj.owner;
      if (!a || !b || a.live === b.live) continue;
      const from = a.live ? a : b;
      const to = a.live ? b : a;
      if (to.held || !to.mesh || from.body.sleepState === CANNON.Body.SLEEPING) continue;
      if (to.startPos && this.isStanding(to)) continue;
      if (to.body.velocity.lengthSquared() < 0.09) continue;
      this.markLive(to);
    }
  }

  markLive(tile) {
    tile.live = true;
    if (!this.run) return;
    this.run.progressAt = this.world.time;
    if (tile.startPos) this.run.last = tile;
  }

  /**
   * Keeps a domino wave going. Pure collision runs are fragile in cannon: tiles
   * often come to rest leaning on the next one at ~30 degrees and the chain
   * jams. So a tile that has fallen far enough to be touching the next upright
   * tile in its path hands the wave on to it.
   * Tiles that fell earlier and are lying flat at rest never push, so a fresh
   * line drawn beside an old run is not knocked over.
   */
  nudgeFromFallen() {
    const pushers = [];
    const upright = [];
    for (const tile of this.allTiles()) {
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
      if (moving || leaning) pushers.push({ tile, lean, lx: up.x / lean, lz: up.z / lean, reach: REACH });
    }
    // A rolling marble knocks over the tiles it runs into.
    for (const marble of this.worldBuild?.marbles || []) {
      if (marble.held) continue;
      const v = marble.body.velocity;
      const speed = Math.hypot(v.x, v.z);
      if (speed < 0.5) continue;
      pushers.push({ tile: marble, lean: 1, lx: v.x / speed, lz: v.z / speed, reach: marble.radius + 0.3, marble: true });
    }
    if (!pushers.length || !upright.length) return;
    for (const tile of upright) {
      const p = tile.body.position;
      for (const push of pushers) {
        const q = push.tile.body.position;
        const dx = p.x - q.x;
        const dz = p.z - q.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > push.reach * push.reach) continue;
        const climb = p.y - (push.tile.startPos?.y ?? q.y);
        if (climb > MAX_CLIMB || climb < -MAX_DROP) continue;
        // Only a tile leaning towards this one can push it.
        const d = Math.sqrt(d2) || 1;
        if ((push.lx * dx + push.lz * dz) / d < 0.2) continue;
        // Wait until the falling tile has swung most of the way to touching,
        // so tiles are seen being knocked rather than falling on their own.
        if (push.lean < Math.min(0.42, ((d - TILE.t) / TILE.h) * 0.75)) continue;
        // Fall away from whatever did the pushing. At a corner or a fork the
        // way the wave arrives matters more than where the pusher is leaning.
        const f = tile.forward || new THREE.Vector3(0, 0, 1);
        const along = push.marble
          ? f.x * push.lx + f.z * push.lz
          : f.x * (dx / d + push.lx * 0.4) + f.z * (dz / d + push.lz * 0.4);
        const sign = along >= 0 ? 1 : -1;
        if (tile.nudges) this.forceTip(tile, sign);
        else {
          this.impulse(tile, false, sign, 2.2);
          clackSound(this.waveCount++);
        }
        tile.nudges = (tile.nudges || 0) + 1;
        tile.nudgedAt = this.world.time;
        if (push.tile.live) this.markLive(tile);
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
          if (orb.glow) orb.glow.material.opacity = ORB_GLOW * (1 - k);
          if (k >= 1) {
            orb.mesh.visible = false;
            if (orb.halo) orb.halo.visible = false;
            if (orb.glow) orb.glow.material.opacity = 0;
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

  /** One fixed physics step plus every rule that depends on it. */
  stepOnce() {
    this.world.step(STEP);
    this.nudgeFromFallen();
    this.spreadLive();
    this.updateButton();
    this.updateOrbs();
    this.updateVerdict();
  }

  tick() {
    if (!this.ready) return;
    const now = performance.now();
    const gap = now - this.lastTick;
    this.lastTick = now;
    const dt = Math.min(this.clock.getDelta(), 1 / 15);
    if (this.paused) {
      // Menus sit over a still picture, so draw it once and rest.
      if (this.redraw) this.draw(now, this.syncTiles(this.allTiles(), Infinity));
      return;
    }
    const speed = this.fastForward ? 3 : 1;
    this.accumulator = Math.min(this.accumulator + dt * speed, STEP * 4 * speed);
    while (this.accumulator >= STEP) {
      this.stepOnce();
      this.accumulator -= STEP;
    }
    // Draw between the last two physics steps so motion stays smooth on any
    // refresh rate.
    this.alpha = this.accumulator / STEP;
    this.updateKeyboardOrbit(dt);
    const turned = this.controls.update();
    this.worldBuild.alpha = this.alpha;
    this.worldBuild.update(this.clock.elapsedTime);
    this.celebration.update(dt);
    const tilesMoved = this.syncTiles(this.allTiles(), now);
    const moved = this.worldBuild.stirred() || tilesMoved;
    this.updateStartPrompt();
    const pulse = 1 + Math.sin(now / 180) * 0.08;
    this.snapRing.scale.setScalar(pulse);
    this.stopRing.scale.setScalar(pulse);

    // While you sit and think only the orbs and water stir, and half the
    // frames are plenty for those.
    const busy = moved || turned || this.run || this.current || this.celebration.active || now - this.inputAt < 500;
    if (!busy && !this.redraw && now - this.drawnAt < IDLE_FRAME) return;
    this.pacer.frame(busy ? gap : null);
    this.draw(now, moved);
  }

  draw(now, moved) {
    if (moved || this.redraw) this.renderer.shadowMap.needsUpdate = true;
    this.redraw = false;
    this.drawnAt = now;
    this.renderer.render(this.scene, this.camera);
  }

  /** Move the drawn tiles to match the physics. True if any changed. */
  syncTiles(tiles, now) {
    for (const tile of tiles) {
      const { body, mesh } = tile;
      mesh.position.copy(body.previousPosition).lerp(body.position, this.alpha);
      mesh.quaternion.copy(body.previousQuaternion).slerp(blendTarget.copy(body.quaternion), this.alpha);
      const k = Math.min(1, (now - tile.born) / 110);
      const s = 1 - Math.pow(1 - k, 3);
      mesh.scale.setScalar(0.2 + 0.8 * s);
    }
    return this.tileBatch.sync(tiles);
  }
}
