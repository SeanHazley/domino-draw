import * as THREE from "three";
import * as CANNON from "cannon-es";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { TILE_GROUP } from "./domino.js";

/** How bright the pool of light under a bonus orb is. */
export const ORB_GLOW = 0.3;

let glowMap = null;

/** A soft round light, shared by every glow in the game. */
function glowTexture() {
  if (glowMap) return glowMap;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d");
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [stop, alpha] of [[0, 1], [0.25, 0.62], [0.5, 0.26], [0.75, 0.07], [1, 0]]) {
    fade.addColorStop(stop, `rgba(255, 255, 255, ${alpha})`);
  }
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  glowMap = new THREE.CanvasTexture(canvas);
  return glowMap;
}

/** Baked scenery keeps each part's own colour, roughness and shine. */
function bakedMaterial(flatShading) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 surface;\nvarying vec2 vSurface;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSurface = surface;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vSurface;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vSurface.x;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vSurface.y;");
  };
  return material;
}

export class WorldBuilder {
  constructor({ scene, world, groundMat, ballMat }) {
    this.scene = scene;
    this.world = world;
    this.groundMat = groundMat;
    this.ballMat = ballMat || groundMat;
    this.drawables = [];
    this.obstacles = [];
    this.extras = [];
    this.materials = [];
    this.geometries = [];
    this.updaters = [];
    this.constraints = [];
    this.gadgets = [];
    this.scoreOrbs = [];
    this.marbleBody = null;
    this.goalButton = null;
    this.goalButtons = [];
    this.traps = [];
    this.carves = [];
    this.terrainSpec = null;
    this.marbles = [];
    this.switches = [];
    // Fraction of a physics step to blend when drawing (set by the game).
    this.alpha = 1;
    // Things that can move, watched so shadows are only redrawn when they do.
    this.movers = [];
    this.group = new THREE.Group();
    scene.add(this.group);
  }

  /** Mark something that moves or vanishes, so it is never baked in place. */
  moves(object, { shadow = true } = {}) {
    object.userData.moving = true;
    if (shadow) this.movers.push({ object, was: [] });
    return object;
  }

  /** True if anything that casts a shadow has moved since the last call. */
  stirred() {
    let moved = false;
    for (const { object, was } of this.movers) {
      const { position: p, quaternion: q, scale } = object;
      const now = [p.x, p.y, p.z, q.x, q.y, q.z, q.w, scale.x, object.visible ? 1 : 0];
      // A hundredth of a unit is a quarter of one shadow pixel: nobody can see it.
      if (now.some((v, i) => !(Math.abs(v - was[i]) < 0.01))) {
        now.forEach((v, i) => (was[i] = v));
        moved = true;
      }
    }
    // Orbs bob all the time; their shadow only has to go when they do.
    const orbs = this.scoreOrbs.reduce((n, orb) => n + (orb.mesh.visible ? 1 : 0), 0);
    if (orbs !== this.orbShadows) moved = true;
    this.orbShadows = orbs;
    return moved;
  }

  /**
   * Fold all the scenery that never moves into a handful of meshes. A level
   * has up to 200 parts, and drawing them one by one was most of the work of
   * a frame. The parts stay behind, hidden, for the mouse to be tested against.
   */
  bakeStatic() {
    const buckets = new Map();
    const still = (o) => {
      for (let at = o; at && at !== this.group; at = at.parent) if (at.userData.moving) return false;
      return true;
    };
    this.group.updateMatrixWorld(true);
    this.group.traverse((o) => {
      const m = o.material;
      if (!o.isMesh || !m?.isMeshStandardMaterial || o.children.length || !o.visible) return;
      if (m.transparent || m.map || (m.emissiveIntensity > 0 && m.emissive.getHex()) || !still(o)) return;
      const key = `${m.flatShading}|${o.castShadow}|${o.receiveShadow}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(o);
    });
    for (const parts of buckets.values()) {
      const pieces = parts.map((o) => {
        const { position, normal } = o.geometry.attributes;
        const n = position.count;
        const piece = new THREE.BufferGeometry();
        piece.setAttribute("position", position.clone());
        piece.setAttribute("normal", normal.clone());
        const { r, g, b } = o.material.color;
        const colours = new Float32Array(n * 3);
        const surface = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) {
          colours.set([r, g, b], i * 3);
          surface.set([o.material.roughness, o.material.metalness], i * 2);
        }
        piece.setAttribute("color", new THREE.BufferAttribute(colours, 3));
        piece.setAttribute("surface", new THREE.BufferAttribute(surface, 2));
        piece.setIndex(o.geometry.index ? o.geometry.index.clone() : Array.from({ length: n }, (_, i) => i));
        return piece.applyMatrix4(o.matrixWorld);
      });
      const [first] = parts;
      const material = bakedMaterial(first.material.flatShading);
      this.materials.push(material);
      const mesh = new THREE.Mesh(this.geo(mergeGeometries(pieces)), material);
      mesh.castShadow = first.castShadow;
      mesh.receiveShadow = first.receiveShadow;
      mesh.userData.skipRay = true;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      for (const piece of pieces) piece.dispose();
      for (const part of parts) {
        part.visible = false;
        part.matrixAutoUpdate = false;
      }
    }
    // Nothing moved yet: remember where everything starts.
    this.stirred();
  }

  /** A halo around a lamp or a fire. Far cheaper than a real light. */
  addHalo(x, y, z, color, size, strength) {
    const material = new THREE.SpriteMaterial({
      map: glowTexture(),
      color,
      opacity: strength,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.materials.push(material);
    const halo = new THREE.Sprite(material);
    halo.position.set(x, y, z);
    halo.scale.setScalar(size);
    halo.userData.skipRay = true;
    this.group.add(halo);
    return halo;
  }

  /** A pool of light lying on the ground at `point`, tilted to match it. */
  addPool(point, normal, color, size, strength) {
    const material = new THREE.MeshBasicMaterial({
      map: glowTexture(),
      color,
      opacity: strength,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.materials.push(material);
    const pool = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(size, size)), material);
    pool.position.copy(point).addScaledVector(normal, 0.05);
    pool.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    pool.userData.skipRay = true;
    this.group.add(pool);
    return pool;
  }

  mat(color, roughness = 0.86, extras = {}) {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness: extras.metalness ?? 0.04,
      transparent: extras.transparent ?? false,
      opacity: extras.opacity ?? 1,
      flatShading: extras.flat !== false,
      emissive: extras.emissive ?? 0x000000,
      emissiveIntensity: extras.emissiveIntensity ?? 0,
    });
    this.materials.push(m);
    return m;
  }

  geo(g) {
    this.geometries.push(g);
    return g;
  }

  /**
   * True if a tile standing at (x, y, z) would touch this obstacle. Boxes use
   * their real footprint, and anything overhead (an arch beam) is ignored.
   */
  inObstacle(ob, x, y, z, margin = 0) {
    const dx = x - ob.object.position.x;
    const dz = z - ob.object.position.z;
    if (!ob.rect) return dx * dx + dz * dz < (ob.radius + margin) ** 2;
    const { hw, hd, yaw, bottom } = ob.rect;
    if (bottom > y + 1.1) return false;
    const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    return Math.abs(lx) < hw + 0.22 + margin && Math.abs(lz) < hd + 0.22 + margin;
  }

  addMesh(mesh, { drawable = false, obstacle = false, radius = 0.6, cast = true, receive = true } = {}) {
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    if (drawable) {
      mesh.userData.drawable = true;
      this.drawables.push(mesh);
    }
    if (obstacle) {
      mesh.userData.obstacle = true;
      this.obstacles.push({ object: mesh, radius, position: mesh.position.clone() });
    }
    this.group.add(mesh);
    mesh.updateMatrixWorld();
    return mesh;
  }

  staticBox(w, h, d, x, y, z, quat = null) {
    const body = new CANNON.Body({ mass: 0, material: this.groundMat });
    body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
    body.position.set(x, y, z);
    if (quat) body.quaternion.set(quat.x, quat.y, quat.z, quat.w);
    this.world.addBody(body);
    this.extras.push(body);
    return body;
  }

  /**
   * Terrain is built last (see finishTerrain) so it can be flattened under
   * every platform and ramp. Otherwise the bumpy ground pokes up through thin
   * platforms and tiles standing there cannot tip over.
   */
  addTerrain(heightFn, options = {}) {
    this.terrainSpec = { heightFn, options };
  }

  carvedHeight(heightFn, x, z) {
    let y = heightFn(x, z);
    const margin = 0.8;
    for (const c of this.carves) {
      let top;
      if (c.kind === "ramp") {
        const rx = x - c.x;
        const rz = z - c.z;
        const along = rx * Math.sin(c.yaw) + rz * Math.cos(c.yaw);
        const across = rx * Math.cos(c.yaw) - rz * Math.sin(c.yaw);
        if (along < -margin || along > c.length + margin || Math.abs(across) > c.width / 2 + margin) continue;
        const t = THREE.MathUtils.clamp(along / c.length, 0, 1);
        top = c.y0 + (c.y1 - c.y0) * t;
      } else {
        if (Math.abs(x - c.x) > c.w / 2 + margin || Math.abs(z - c.z) > c.d / 2 + margin) continue;
        top = c.top;
      }
      y = Math.min(y, top - 0.12);
    }
    return y;
  }

  finishTerrain() {
    if (!this.terrainSpec) return null;
    const { heightFn, options } = this.terrainSpec;
    this.terrainSpec = null;
    const { size = 72, seg = 96, color = 0x6b8f4e } = options;
    const height = (x, z) => this.carvedHeight(heightFn, x, z);
    const geo = this.geo(new THREE.PlaneGeometry(size, size, seg, seg));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, height(pos.getX(i), pos.getZ(i)));
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.mat(color, 0.92));
    mesh.userData.terrain = true;
    this.addMesh(mesh, { drawable: true, cast: false });
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      low = Math.min(low, pos.getY(i));
      high = Math.max(high, pos.getY(i));
    }
    this.terrain = { size, seg, pos, low, high, mesh };

    // The physics heightfield uses the same grid as the visible mesh, so
    // tiles stand on the ground you can see rather than on hidden bumps.
    const n = seg + 1;
    const elementSize = size / seg;
    const matrix = [];
    for (let i = 0; i < n; i++) {
      matrix[i] = [];
      for (let j = 0; j < n; j++) {
        matrix[i][j] = height(-size / 2 + i * elementSize, size / 2 - j * elementSize);
      }
    }
    const hf = new CANNON.Heightfield(matrix, { elementSize });
    const body = new CANNON.Body({ mass: 0, material: this.groundMat });
    body.addShape(hf);
    body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    body.position.set(-size / 2, 0, size / 2);
    this.world.addBody(body);
    this.extras.push(body);
    return mesh;
  }

  /**
   * Ground height and normal straight from the terrain grid. Much cheaper than
   * ray-testing its 18,000 triangles, and drawing asks for it constantly.
   */
  terrainAt(x, z) {
    if (!this.terrain) return null;
    const { size, seg, pos } = this.terrain;
    const cell = size / seg;
    const gx = (x + size / 2) / cell;
    const gz = (z + size / 2) / cell;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    if (ix < 0 || iz < 0 || ix >= seg || iz >= seg) return null;
    const u = gx - ix;
    const v = gz - iz;
    const h = (i, j) => pos.getY(j * (seg + 1) + i);
    const a = h(ix, iz);
    const b = h(ix, iz + 1);
    const c = h(ix + 1, iz + 1);
    const d = h(ix + 1, iz);
    // Same diagonal as PlaneGeometry, so this matches the visible surface.
    const near = u + v <= 1;
    const y = near ? a + u * (d - a) + v * (b - a) : c + (1 - u) * (b - c) + (1 - v) * (d - c);
    const sx = (near ? d - a : c - b) / cell;
    const sz = (near ? b - a : c - d) / cell;
    return { point: new THREE.Vector3(x, y, z), normal: new THREE.Vector3(-sx, 1, -sz).normalize() };
  }

  /** Where a ray from the camera first meets the terrain, or null. */
  rayTerrain({ origin, direction }) {
    if (!this.terrain || direction.y > -1e-4) return null;
    const { low, high, mesh } = this.terrain;
    const at = (t) => this.terrainAt(origin.x + direction.x * t, origin.z + direction.z * t);
    const above = (t, hit) => origin.y + direction.y * t - hit.point.y;
    const last = (low - 0.1 - origin.y) / direction.y;
    let from = Math.max(0, (high + 0.1 - origin.y) / direction.y);
    // Step in half-cell strides until the ray dips under, then close in on it.
    for (let t = from; t <= last + 0.35; t += 0.35) {
      const hit = at(t);
      if (hit && above(t, hit) <= 0) {
        let to = t;
        for (let i = 0; i < 14; i++) {
          const mid = (from + to) / 2;
          const here = at(mid);
          if (here && above(mid, here) <= 0) to = mid;
          else from = mid;
        }
        const end = at(to) || hit;
        return { point: end.point, normal: end.normal, distance: to, object: mesh };
      }
      from = t;
    }
    return null;
  }

  addPlatform({ x, z, top, w, d, h = 0.55, color = 0xc4b49a, edge = true }) {
    this.carves.push({ kind: "box", x, z, w, d, top });
    const cy = top - h / 2;
    const geo = this.geo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, this.mat(color, 0.78));
    mesh.position.set(x, cy, z);
    this.addMesh(mesh, { drawable: true });
    this.staticBox(w, h, d, x, cy, z);
    if (edge) {
      const lip = this.mat(new THREE.Color(color).multiplyScalar(0.72).getHex(), 0.8);
      const strip = new THREE.Mesh(this.geo(new THREE.BoxGeometry(w + 0.06, 0.08, d + 0.06)), lip);
      strip.position.set(x, top + 0.01, z);
      this.addMesh(strip, { drawable: true, cast: false });
      // The raised decorative cap is also a drawable surface, so give it an
      // exactly matching collider instead of leaving placed tiles above air.
      this.staticBox(w + 0.06, 0.08, d + 0.06, x, top + 0.01, z);
    }
    return mesh;
  }

  addRamp({ x, z, y0, y1, length, width, yaw = 0, color = 0xb7a48a }) {
    this.carves.push({ kind: "ramp", x, z, y0, y1, length, width, yaw });
    const dy = y1 - y0;
    const hyp = Math.hypot(length, dy);
    const pitch = Math.atan2(dy, length);
    const thickness = 0.32;
    const geo = this.geo(new THREE.BoxGeometry(width, thickness, hyp));
    const mesh = new THREE.Mesh(geo, this.mat(color, 0.76));
    mesh.rotation.order = "YXZ";
    mesh.rotation.y = yaw;
    mesh.rotation.x = -pitch;
    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);
    mesh.position.set(x + dirX * (length / 2), (y0 + y1) / 2, z + dirZ * (length / 2));
    const normal = new THREE.Vector3(
      Math.sin(yaw) * Math.sin(pitch),
      Math.cos(pitch),
      Math.cos(yaw) * Math.sin(pitch)
    );
    mesh.position.addScaledVector(normal, -thickness / 2);
    this.addMesh(mesh, { drawable: true });
    mesh.updateMatrixWorld();
    this.staticBox(width, thickness, hyp, mesh.position.x, mesh.position.y, mesh.position.z, mesh.quaternion);
    return mesh;
  }

  addWater({ y = 0.05, size = 18, color = 0x1d6f86, x = 0, z = 0 }) {
    const geo = this.geo(new THREE.PlaneGeometry(size, size, 24, 24));
    geo.rotateX(-Math.PI / 2);
    const mat = this.mat(color, 0.18, { metalness: 0.35, transparent: true, opacity: 0.82, flat: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    this.addMesh(mesh, { drawable: false, cast: false });
    this.staticBox(size, 0.2, size, x, y - 0.12, z);
    const pos = geo.attributes.position;
    this.updaters.push((t) => {
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const pz = pos.getZ(i);
        pos.setY(i, Math.sin(px * 0.6 + t * 1.4) * 0.05 + Math.cos(pz * 0.55 + t * 1.1) * 0.04);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    });
    return mesh;
  }

  box(w, h, d, x, y, z, color, opts = {}) {
    const mesh = new THREE.Mesh(this.geo(new THREE.BoxGeometry(w, h, d)), this.mat(color, opts.roughness ?? 0.8));
    mesh.position.set(x, y, z);
    if (opts.rotY) mesh.rotation.y = opts.rotY;
    this.addMesh(mesh, { obstacle: opts.obstacle !== false, radius: opts.radius ?? Math.max(w, d) * 0.55, drawable: false });
    mesh.updateMatrixWorld();
    if (opts.obstacle !== false) {
      this.obstacles[this.obstacles.length - 1].rect = { hw: w / 2, hd: d / 2, yaw: opts.rotY || 0, bottom: y - h / 2 };
    }
    if (opts.physics !== false) this.staticBox(w, h, d, x, y, z, mesh.quaternion);
    return mesh;
  }

  cyl(r, h, x, y, z, color, opts = {}) {
    const mesh = new THREE.Mesh(
      this.geo(new THREE.CylinderGeometry(opts.rTop ?? r, r, h, opts.seg ?? 8)),
      this.mat(color, opts.roughness ?? 0.8)
    );
    mesh.position.set(x, y, z);
    this.addMesh(mesh, { obstacle: opts.obstacle !== false, radius: r + 0.15 });
    if (opts.physics !== false) this.staticBox(r * 1.6, h, r * 1.6, x, y, z);
    return mesh;
  }

  addTree(x, z, surfaceY, scale = 1, palette = {}) {
    const trunkC = palette.trunk ?? 0x6a4a32;
    const leafC = palette.leaf ?? 0x3f7a3a;
    const y = surfaceY(x, z);
    const trunk = this.cyl(0.16 * scale, 0.9 * scale, x, y + 0.45 * scale, z, trunkC, { radius: 0.4 * scale, seg: 6 });
    const canopy = new THREE.Mesh(
      this.geo(new THREE.IcosahedronGeometry(0.85 * scale, 0)),
      this.mat(leafC, 0.78)
    );
    canopy.position.set(x, y + 1.25 * scale, z);
    canopy.scale.y = 0.9;
    this.addMesh(canopy, { obstacle: true, radius: 0.9 * scale });
    return trunk;
  }

  addPine(x, z, surfaceY, scale = 1) {
    const y = surfaceY(x, z);
    this.cyl(0.14 * scale, 0.8 * scale, x, y + 0.4 * scale, z, 0x5a3b28, { radius: 0.35 * scale, seg: 6 });
    const shades = [0x2f6b3c, 0x3a7d45, 0x2a5c34];
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(
        this.geo(new THREE.ConeGeometry((1.05 - i * 0.22) * scale, 1.15 * scale, 7)),
        this.mat(shades[i], 0.82)
      );
      cone.position.set(x, y + 1.0 * scale + i * 0.7 * scale, z);
      this.addMesh(cone, { obstacle: true, radius: 0.8 * scale });
    }
  }

  addRock(x, z, surfaceY, scale = 1, color = 0x8a8478) {
    const y = surfaceY(x, z);
    const mesh = new THREE.Mesh(this.geo(new THREE.DodecahedronGeometry(0.55 * scale, 0)), this.mat(color, 0.9));
    mesh.position.set(x, y + 0.28 * scale, z);
    mesh.rotation.set(0.3, 0.7, 0.1);
    mesh.scale.set(1.2, 0.7, 1);
    this.addMesh(mesh, { obstacle: true, radius: 0.7 * scale });
    this.staticBox(0.9 * scale, 0.5 * scale, 0.8 * scale, x, y + 0.25 * scale, z);
    return mesh;
  }

  addCactus(x, z, surfaceY, scale = 1) {
    const y = surfaceY(x, z);
    const green = 0x4d8a52;
    this.cyl(0.18 * scale, 1.4 * scale, x, y + 0.7 * scale, z, green, { radius: 0.4 * scale, seg: 7 });
    const arm = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.1 * scale, 0.1 * scale, 0.7 * scale, 6)), this.mat(green));
    arm.position.set(x + 0.32 * scale, y + 0.85 * scale, z);
    arm.rotation.z = Math.PI / 2;
    this.addMesh(arm, { obstacle: true, radius: 0.5 * scale, physics: false });
  }

  addBench(x, z, y, yaw = 0, color = 0x7a5533) {
    const g = new THREE.Group();
    const seat = new THREE.Mesh(this.geo(new THREE.BoxGeometry(1.4, 0.1, 0.42)), this.mat(color));
    seat.position.y = 0.42;
    const back = new THREE.Mesh(this.geo(new THREE.BoxGeometry(1.4, 0.4, 0.08)), this.mat(color));
    back.position.set(0, 0.68, -0.18);
    const leg1 = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.1, 0.42, 0.38)), this.mat(0x5c4026));
    const leg2 = leg1.clone();
    leg1.position.set(-0.55, 0.21, 0);
    leg2.position.set(0.55, 0.21, 0);
    g.add(seat, back, leg1, leg2);
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    g.userData.obstacle = true;
    this.group.add(g);
    this.obstacles.push({ object: g, radius: 0.9, position: g.position.clone() });
    this.staticBox(1.4, 0.7, 0.42, x, y + 0.35, z);
  }

  addCabin(x, z, y, yaw = 0, palette = {}) {
    const wall = palette.wall ?? 0x8d5a3a;
    const roof = palette.roof ?? 0x6b2d2d;
    this.box(2.6, 1.8, 2.1, x, y + 0.9, z, wall, { rotY: yaw, radius: 1.7 });
    const roofMesh = new THREE.Mesh(this.geo(new THREE.ConeGeometry(2.05, 1.1, 4)), this.mat(roof, 0.72));
    roofMesh.position.set(x, y + 2.25, z);
    roofMesh.rotation.y = yaw + Math.PI / 4;
    // Radius 0: the pen cannot pass through it, but it is overhead for tiles.
    this.addMesh(roofMesh, { obstacle: true, radius: 0 });
  }

  addFountain(x, z, y) {
    this.cyl(0.9, 0.28, x, y + 0.14, z, 0xcfc3b0, { radius: 1.0, seg: 10 });
    this.cyl(0.18, 0.9, x, y + 0.7, z, 0xd9d0c0, { radius: 0.45, seg: 8 });
    const bowl = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.55, 0.4, 0.16, 10)), this.mat(0x1d6f86, 0.2, { metalness: 0.3 }));
    bowl.position.set(x, y + 1.15, z);
    this.addMesh(bowl, { obstacle: true, radius: 0.7 });
  }

  addLantern(x, z, y) {
    this.cyl(0.08, 1.3, x, y + 0.65, z, 0x4a4038, { radius: 0.25, seg: 6 });
    const lamp = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.28, 0.28, 0.28)), this.mat(0xf0d48a, 0.4, { emissive: 0xf0d48a, emissiveIntensity: 0.6 }));
    lamp.position.set(x, y + 1.4, z);
    this.addMesh(lamp, { obstacle: true, radius: 0.3 });
    this.addHalo(x, y + 1.4, z, 0xffd9a0, 1.7, 0.34);
  }

  addCrate(x, z, y, scale = 1, yaw = 0) {
    this.box(0.7 * scale, 0.7 * scale, 0.7 * scale, x, y + 0.35 * scale, z, 0xb08958, { rotY: yaw, radius: 0.5 * scale });
  }

  addBarrel(x, z, y) {
    this.cyl(0.32, 0.7, x, y + 0.35, z, 0x8a5a32, { radius: 0.42, seg: 10 });
  }

  addFlowerPatch(x, z, y, scale = 1) {
    const stemGeo = this.geo(new THREE.CylinderGeometry(0.025 * scale, 0.035 * scale, 0.34 * scale, 5));
    const bloomGeo = this.geo(new THREE.IcosahedronGeometry(0.09 * scale, 0));
    const stemMat = this.mat(0x3f7a3a, 0.9);
    const bloomMats = [this.mat(0xf3cf52, 0.72), this.mat(0xe66d7a, 0.72), this.mat(0x9d72d8, 0.72)];
    const offsets = [
      [0, 0], [-0.22, 0.1], [0.2, 0.17], [-0.12, -0.2], [0.25, -0.16], [-0.34, -0.13], [0.36, 0.02],
    ];
    offsets.forEach(([dx, dz], i) => {
      const height = (0.28 + (i % 3) * 0.06) * scale;
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.set(x + dx * scale, y + height / 2, z + dz * scale);
      this.addMesh(stem, { cast: false, receive: false });
      const bloom = new THREE.Mesh(bloomGeo, bloomMats[i % bloomMats.length]);
      bloom.position.set(stem.position.x, y + height + 0.04 * scale, stem.position.z);
      this.addMesh(bloom, { cast: false, receive: false });
    });
  }

  addCampfire(x, z, y, scale = 1) {
    const logGeo = this.geo(new THREE.BoxGeometry(1.0 * scale, 0.13 * scale, 0.15 * scale));
    const logMat = this.mat(0x5f3824, 0.92);
    for (const yaw of [-0.65, 0.65]) {
      const log = new THREE.Mesh(logGeo, logMat);
      log.position.set(x, y + 0.12 * scale, z);
      log.rotation.y = yaw;
      this.addMesh(log);
    }
    const flame = new THREE.Mesh(
      this.geo(new THREE.ConeGeometry(0.24 * scale, 0.62 * scale, 7)),
      this.mat(0xf39a32, 0.45, { emissive: 0xff5a18, emissiveIntensity: 1.1 })
    );
    flame.position.set(x, y + 0.48 * scale, z);
    this.addMesh(flame, { cast: false, receive: false });
    this.addHalo(x, y + 0.45 * scale, z, 0xff8a3d, 2.6 * scale, 0.4);
    this.obstacles.push({ object: flame, radius: 0.65 * scale, position: flame.position.clone() });
    this.staticBox(1.0 * scale, 0.25 * scale, 1.0 * scale, x, y + 0.12 * scale, z);
  }

  addSnowman(x, z, y, scale = 1) {
    const snow = this.mat(0xf1f5f6, 0.75);
    const dark = this.mat(0x252b2e, 0.65);
    const base = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.48 * scale, 12, 8)), snow);
    base.position.set(x, y + 0.42 * scale, z);
    this.addMesh(base, { obstacle: true, radius: 0.62 * scale });
    const middle = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.35 * scale, 12, 8)), snow);
    middle.position.set(x, y + 1.0 * scale, z);
    this.addMesh(middle);
    const head = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.25 * scale, 12, 8)), snow);
    head.position.set(x, y + 1.48 * scale, z);
    this.addMesh(head);
    for (const dx of [-0.09, 0.09]) {
      const eye = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.025 * scale, 6, 4)), dark);
      eye.position.set(x + dx * scale, y + 1.54 * scale, z + 0.235 * scale);
      this.addMesh(eye, { cast: false, receive: false });
    }
    const nose = new THREE.Mesh(this.geo(new THREE.ConeGeometry(0.055 * scale, 0.28 * scale, 7)), this.mat(0xe4772e, 0.7));
    nose.position.set(x, y + 1.47 * scale, z + 0.34 * scale);
    nose.rotation.x = Math.PI / 2;
    this.addMesh(nose, { cast: false, receive: false });
    this.staticBox(0.7 * scale, 0.65 * scale, 0.7 * scale, x, y + 0.32 * scale, z);
  }

  addBuoy(x, z, y = 0.05, color = 0xe65b3a, scale = 1) {
    const body = new THREE.Mesh(
      this.geo(new THREE.SphereGeometry(0.3 * scale, 10, 7)),
      this.mat(color, 0.48, { metalness: 0.08 })
    );
    body.scale.y = 1.25;
    body.position.set(x, y + 0.22 * scale, z);
    this.addMesh(body, { cast: false, receive: false });
    const pole = new THREE.Mesh(
      this.geo(new THREE.CylinderGeometry(0.045 * scale, 0.055 * scale, 0.65 * scale, 6)),
      this.mat(0xf1e6cf, 0.65)
    );
    pole.position.set(x, y + 0.68 * scale, z);
    this.addMesh(pole, { cast: false, receive: false });
  }

  addWateringCan(x, z, y, yaw = 0, color = 0x6f9f86) {
    const group = new THREE.Group();
    const metal = this.mat(color, 0.48, { metalness: 0.28, flat: false });
    const dark = this.mat(new THREE.Color(color).multiplyScalar(0.72).getHex(), 0.58, { metalness: 0.18 });
    const can = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.36, 0.42, 0.62, 12)), metal);
    const handle = new THREE.Mesh(this.geo(new THREE.TorusGeometry(0.3, 0.055, 7, 16, Math.PI)), dark);
    handle.position.set(-0.1, 0.26, 0);
    handle.rotation.z = Math.PI / 2;
    const spout = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.1, 0.18, 0.72, 9)), metal);
    spout.position.set(0.55, 0.03, 0);
    spout.rotation.z = Math.PI / 2 - 0.18;
    const rose = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.18, 0.12, 0.12, 10)), dark);
    rose.position.set(0.91, 0.1, 0);
    rose.rotation.z = Math.PI / 2;
    group.add(can, handle, spout, rose);
    group.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    const body = new CANNON.Body({
      mass: 0.55,
      material: this.groundMat,
      linearDamping: 0.16,
      angularDamping: 0.18,
      allowSleep: true,
      sleepSpeedLimit: 0.12,
      sleepTimeLimit: 0.8,
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.5, 0.31, 0.34)));
    body.position.set(x, y + 0.34, z);
    body.quaternion.setFromEuler(0, yaw, 0);
    this.world.addBody(body);
    this.extras.push(body);
    this.group.add(this.moves(group));
    group.position.copy(body.position);
    group.quaternion.copy(body.quaternion);
    group.userData.obstacle = true;
    this.obstacles.push({ object: group, radius: 0.5, position: group.position.clone() });
    this.updaters.push(() => {
      group.position.copy(body.position);
      group.quaternion.copy(body.quaternion);
    });
    return { group, body };
  }

  addPinwheel(x, z, y, color = 0xe66d5c, scale = 1) {
    const postHeight = 1.25 * scale;
    this.box(0.1 * scale, postHeight, 0.1 * scale, x, y + postHeight / 2, z, 0x6e5135, {
      radius: 0.2 * scale,
    });
    const hubY = y + 1.08 * scale;
    const anchor = new CANNON.Body({ mass: 0 });
    anchor.position.set(x, hubY, z);
    this.world.addBody(anchor);
    this.extras.push(anchor);

    const rotorBody = new CANNON.Body({
      mass: 0.16,
      material: this.groundMat,
      angularDamping: 0.08,
      linearDamping: 0.2,
    });
    const bladeShape = new CANNON.Box(new CANNON.Vec3(0.075 * scale, 0.38 * scale, 0.035 * scale));
    for (let i = 0; i < 4; i++) {
      const angle = i * Math.PI / 2;
      const q = new CANNON.Quaternion();
      q.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), angle);
      const offset = new CANNON.Vec3(-Math.sin(angle) * 0.34 * scale, Math.cos(angle) * 0.34 * scale, 0);
      rotorBody.addShape(bladeShape, offset, q);
    }
    rotorBody.position.set(x, hubY, z);
    rotorBody.angularVelocity.set(0, 0, 0.35);
    this.world.addBody(rotorBody);
    this.extras.push(rotorBody);
    const hinge = new CANNON.HingeConstraint(anchor, rotorBody, {
      pivotA: new CANNON.Vec3(0, 0, 0),
      pivotB: new CANNON.Vec3(0, 0, 0),
      axisA: new CANNON.Vec3(0, 0, 1),
      axisB: new CANNON.Vec3(0, 0, 1),
      collideConnected: false,
    });
    this.world.addConstraint(hinge);
    this.constraints.push(hinge);

    const rotor = new THREE.Group();
    const bladeGeo = this.geo(new THREE.BoxGeometry(0.15 * scale, 0.76 * scale, 0.07 * scale));
    const colors = [color, 0xf1c857, 0x74a9d8, 0xf1eee0];
    for (let i = 0; i < 4; i++) {
      const angle = i * Math.PI / 2;
      const blade = new THREE.Mesh(bladeGeo, this.mat(colors[i], 0.58));
      blade.position.set(-Math.sin(angle) * 0.34 * scale, Math.cos(angle) * 0.34 * scale, 0);
      blade.rotation.z = angle + 0.18;
      blade.castShadow = true;
      rotor.add(blade);
    }
    const hub = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.13 * scale, 9, 6)), this.mat(0xf3ead3, 0.5));
    hub.position.z = 0.07 * scale;
    rotor.add(hub);
    this.group.add(this.moves(rotor));
    rotor.position.copy(rotorBody.position);
    rotor.quaternion.copy(rotorBody.quaternion);
    this.updaters.push(() => {
      rotor.position.copy(rotorBody.position);
      rotor.quaternion.copy(rotorBody.quaternion);
    });
    return { rotor, body: rotorBody };
  }

  addBloomButton(x, z, y, flowerColor = 0xe56f91) {
    const buttonMat = this.mat(0xe8c65d, 0.5, { metalness: 0.16 });
    const button = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.38, 0.44, 0.16, 12)), buttonMat);
    button.position.set(x, y + 0.08, z);
    this.addMesh(this.moves(button), { obstacle: true, radius: 0.55 });

    const body = new CANNON.Body({ mass: 0, material: this.groundMat });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.4, 0.08, 0.4)));
    body.position.set(x, y + 0.08, z);
    this.world.addBody(body);
    this.extras.push(body);

    const blooms = [];
    const stemMat = this.mat(0x397b42, 0.9);
    const bloomMat = this.mat(flowerColor, 0.68, { emissive: flowerColor, emissiveIntensity: 0.12 });
    const offsets = [[-0.75, -0.4], [-0.9, 0.22], [-0.55, 0.68], [0.62, -0.62], [0.88, -0.05], [0.64, 0.52]];
    for (const [dx, dz] of offsets) {
      const stem = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.025, 0.035, 0.38, 5)), stemMat);
      stem.position.set(x + dx, y + 0.19, z + dz);
      this.addMesh(stem, { cast: false, receive: false });
      const bloom = new THREE.Mesh(this.geo(new THREE.IcosahedronGeometry(0.14, 0)), bloomMat);
      bloom.position.set(x + dx, y + 0.43, z + dz);
      bloom.scale.setScalar(0.08);
      this.addMesh(bloom, { cast: false, receive: false });
      blooms.push(bloom);
    }
    let triggered = false;
    let progress = 0;
    let lastTime = null;
    body.addEventListener("collide", (event) => {
      if (event.body.mass > 0) triggered = true;
    });
    this.updaters.push((time) => {
      if (lastTime === null) lastTime = time;
      const dt = Math.min(0.05, time - lastTime);
      lastTime = time;
      if (triggered) progress = Math.min(1, progress + dt * 1.8);
      const eased = 1 - Math.pow(1 - progress, 3);
      for (let i = 0; i < blooms.length; i++) {
        const pulse = triggered ? 1 + Math.sin(time * 4 + i) * 0.05 : 1;
        blooms[i].scale.setScalar((0.08 + eased * 0.92) * pulse);
      }
      button.position.y = y + 0.08 - eased * 0.035;
    });
    return { button, body };
  }

  addGardenGate(x, z, y, yaw = 0, color = 0x6f8d48, width = 2.6) {
    const height = 1.05;
    const postColor = 0xe4dcc5;
    const hingeX = x - Math.cos(yaw) * width / 2;
    const hingeZ = z + Math.sin(yaw) * width / 2;
    const farX = x + Math.cos(yaw) * width / 2;
    const farZ = z - Math.sin(yaw) * width / 2;
    this.box(0.18, 1.35, 0.18, hingeX, y + 0.675, hingeZ, postColor, { radius: 0.25 });
    this.box(0.18, 1.35, 0.18, farX, y + 0.675, farZ, postColor, { radius: 0.25 });

    const anchor = new CANNON.Body({ mass: 0 });
    anchor.position.set(hingeX, y + height / 2, hingeZ);
    this.world.addBody(anchor);
    this.extras.push(anchor);
    const gateBody = new CANNON.Body({
      mass: 0.72,
      material: this.groundMat,
      angularDamping: 0.24,
      linearDamping: 0.2,
    });
    gateBody.addShape(new CANNON.Box(new CANNON.Vec3(width / 2, height / 2, 0.075)));
    gateBody.position.set(x, y + height / 2, z);
    gateBody.quaternion.setFromEuler(0, yaw, 0);
    this.world.addBody(gateBody);
    this.extras.push(gateBody);
    const hinge = new CANNON.HingeConstraint(anchor, gateBody, {
      pivotA: new CANNON.Vec3(0, 0, 0),
      pivotB: new CANNON.Vec3(-width / 2, 0, 0),
      axisA: new CANNON.Vec3(0, 1, 0),
      axisB: new CANNON.Vec3(0, 1, 0),
      collideConnected: false,
    });
    this.world.addConstraint(hinge);
    this.constraints.push(hinge);

    const gate = new THREE.Group();
    const railMat = this.mat(color, 0.82);
    for (const railY of [-0.3, 0.3]) {
      const rail = new THREE.Mesh(this.geo(new THREE.BoxGeometry(width, 0.14, 0.14)), railMat);
      rail.position.y = railY;
      gate.add(rail);
    }
    for (const railX of [-width * 0.34, 0, width * 0.34]) {
      const slat = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.13, height, 0.13)), railMat);
      slat.position.x = railX;
      gate.add(slat);
    }
    gate.traverse((obj) => {
      if (obj.isMesh) obj.castShadow = true;
    });
    this.group.add(this.moves(gate));
    this.obstacles.push({
      object: { position: new THREE.Vector3(x, y, z) },
      radius: width / 2,
      rect: { hw: width / 2, hd: 0.08, yaw, bottom: y },
    });
    gate.position.copy(gateBody.position);
    gate.quaternion.copy(gateBody.quaternion);
    this.updaters.push(() => {
      gate.position.copy(gateBody.position);
      gate.quaternion.copy(gateBody.quaternion);
    });
    return { gate, body: gateBody };
  }

  addRailRun({
    x = 0,
    z = 0,
    y = 0.4,
    length = 7.6,
    drop = 1.12,
    yaw = 0,
    padColor = 0xc4a878,
  } = {}) {
    const down = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const pitch = Math.atan2(drop, length);
    const railLen = Math.hypot(length, drop);
    const normal = new THREE.Vector3(
      Math.sin(yaw) * Math.sin(pitch),
      Math.cos(pitch),
      Math.cos(yaw) * Math.sin(pitch)
    );
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ"));
    const qYaw = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0, "YXZ"));

    const high = new THREE.Vector3(x, y + drop, z);
    const low = high.clone().addScaledVector(down, length);
    low.y = y;
    const mid = high.clone().lerp(low, 0.5);

    const railR = 0.022;
    const railOffset = 0.108;
    const ballR = 0.155;
    const sit = Math.sqrt(Math.max(1e-6, (ballR + railR) ** 2 - railOffset ** 2));
    const steel = this.mat(0xa8b0b6, 0.26, { metalness: 0.92, flat: false });
    const chrome = this.mat(0xeef2f4, 0.08, { metalness: 0.98, flat: false });
    const plate = this.mat(padColor, 0.62, { metalness: 0.18, flat: false });

    const along = (t) => high.clone().lerp(low, t);

    for (const side of [-1, 1]) {
      const a = high.clone().addScaledVector(right, side * railOffset);
      const b = low.clone().addScaledVector(right, side * railOffset);
      const rail = new THREE.Mesh(
        this.geo(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 24, railR, 8, false)),
        steel
      );
      this.addMesh(rail);
      const pos = mid.clone().addScaledVector(right, side * railOffset);
      this.staticBox(railR * 2.4, railR * 2.4, railLen, pos.x, pos.y, pos.z, q);
    }

    const spacerGeo = this.geo(new THREE.TorusGeometry(railOffset, 0.011, 6, 12, Math.PI));
    for (let i = 0; i < 7; i++) {
      const spacer = new THREE.Mesh(spacerGeo, steel);
      spacer.position.copy(along((i + 0.7) / 8));
      spacer.quaternion.copy(q);
      spacer.rotateZ(Math.PI);
      this.addMesh(spacer, { cast: false });
    }

    const postR = 0.016;
    for (const t of [0.08, 0.4, 0.72]) {
      const p = along(t);
      const top = p.y - 0.04;
      const h = Math.max(0.28, top - (y - drop * 0.02 - 0.02));
      const cy = top - h / 2;
      for (const side of [-1, 1]) {
        const px = p.x + right.x * side * (railOffset + 0.05);
        const pz = p.z + right.z * side * (railOffset + 0.05);
        const post = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(postR, postR * 1.15, h, 6)), steel);
        post.position.set(px, cy, pz);
        this.addMesh(post);
        this.staticBox(0.036, h, 0.036, px, cy, pz);
      }
      const bar = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.01, 0.01, railOffset * 2 + 0.12, 6)), steel);
      bar.position.copy(p);
      bar.position.y = top + 0.01;
      bar.quaternion.copy(qYaw);
      bar.rotateZ(Math.PI / 2);
      this.addMesh(bar, { cast: false });
    }

    const helixPts = [];
    for (let i = 0; i <= 36; i++) {
      const t = i / 36;
      const a = t * Math.PI * 3.6;
      helixPts.push(new THREE.Vector3(Math.cos(a) * 0.11, t * 0.72, Math.sin(a) * 0.11));
    }
    const helix = new THREE.Mesh(
      this.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 48, 0.011, 5, false)),
      steel
    );
    const helixBase = along(0.04).addScaledVector(right, 0.32);
    helixBase.y = y + drop * 0.12;
    helix.position.copy(helixBase);
    helix.userData.skipRay = true;
    this.addMesh(helix, { cast: false });

    const startDepth = 1.35;
    const startWidth = 1.45;
    const startThick = 0.08;
    const startCenter = high.clone().addScaledVector(down, -startDepth / 2 + 0.12);
    startCenter.y = high.y - startThick / 2;
    const startPad = new THREE.Mesh(this.geo(new THREE.BoxGeometry(startWidth, startThick, startDepth)), plate);
    startPad.position.copy(startCenter);
    startPad.quaternion.copy(qYaw);
    this.addMesh(startPad, { drawable: true });
    this.staticBox(startWidth, startThick, startDepth, startCenter.x, startCenter.y, startCenter.z, qYaw);

    for (const sx of [-0.52, 0.52]) {
      for (const sz of [-0.48, 0.42]) {
        const px = startCenter.x + right.x * sx + down.x * sz;
        const pz = startCenter.z + right.z * sx + down.z * sz;
        const top = high.y - startThick;
        const h = Math.max(0.3, top - y + 0.08);
        const cy = top - h / 2;
        const post = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.018, 0.022, h, 6)), steel);
        post.position.set(px, cy, pz);
        this.addMesh(post);
        this.staticBox(0.04, h, 0.04, px, cy, pz);
      }
    }

    const startBack = startCenter.clone().addScaledVector(down, -startDepth / 2 + 0.04);
    startBack.y = high.y + 0.05;
    const startStop = new THREE.Mesh(this.geo(new THREE.BoxGeometry(startWidth * 0.7, 0.1, 0.045)), steel);
    startStop.position.copy(startBack);
    startStop.quaternion.copy(qYaw);
    this.addMesh(startStop);
    this.staticBox(startWidth * 0.7, 0.1, 0.045, startBack.x, startBack.y, startBack.z, qYaw);

    const chockPos = high.clone().addScaledVector(down, 0.6).addScaledVector(normal, railR);
    const chock = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.014, 0.014, railOffset * 2 + 0.04, 8)), steel);
    chock.position.copy(chockPos);
    chock.quaternion.copy(q);
    chock.rotateZ(Math.PI / 2);
    this.addMesh(chock);

    const chevronMat = this.mat(0xe8c56b, 0.52, { emissive: 0xe8c56b, emissiveIntensity: 0.16, metalness: 0.2 });
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.08, 0.03, 0.32)), chevronMat);
      const p = high.clone().addScaledVector(down, -0.48).addScaledVector(right, side * 0.08);
      p.y = high.y + 0.03;
      arm.position.copy(p);
      arm.quaternion.copy(qYaw);
      arm.rotateY(side * 0.45);
      arm.userData.skipRay = true;
      this.addMesh(arm, { cast: false });
    }

    const endDepth = 2.15;
    const endWidth = 1.65;
    const endThick = 0.08;
    const endTop = y + 0.02;
    const endCenter = low.clone().addScaledVector(down, endDepth / 2 - 0.18);
    endCenter.y = endTop - endThick / 2;
    const endPad = new THREE.Mesh(this.geo(new THREE.BoxGeometry(endWidth, endThick, endDepth)), plate);
    endPad.position.copy(endCenter);
    endPad.quaternion.copy(qYaw);
    this.addMesh(endPad, { drawable: true });
    this.staticBox(endWidth, endThick, endDepth, endCenter.x, endCenter.y, endCenter.z, qYaw);

    for (const side of [-1, 1]) {
      const a = low.clone().addScaledVector(right, side * (endWidth / 2 - 0.04)).addScaledVector(normal, 0.07);
      const b = a.clone().addScaledVector(down, endDepth - 0.25);
      const lip = new THREE.Mesh(
        this.geo(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 8, 0.014, 6, false)),
        steel
      );
      this.addMesh(lip, { cast: false });
      const lipMid = a.clone().lerp(b, 0.5);
      this.staticBox(0.03, 0.08, endDepth - 0.25, lipMid.x, lipMid.y, lipMid.z, qYaw);
    }
    const backA = endCenter.clone().addScaledVector(down, endDepth / 2 - 0.06).addScaledVector(right, -endWidth / 2);
    backA.y = endTop + 0.06;
    const backB = backA.clone().addScaledVector(right, endWidth);
    const backstop = new THREE.Mesh(
      this.geo(new THREE.TubeGeometry(new THREE.LineCurve3(backA, backB), 6, 0.014, 6, false)),
      steel
    );
    this.addMesh(backstop, { cast: false });
    const backMid = backA.clone().lerp(backB, 0.5);
    this.staticBox(endWidth, 0.08, 0.03, backMid.x, backMid.y, backMid.z, qYaw);

    const mark = new THREE.Mesh(
      this.geo(new THREE.CylinderGeometry(0.28, 0.28, 0.02, 20)),
      this.mat(0xe8c56b, 0.5, { emissive: 0xe8c56b, emissiveIntensity: 0.14 })
    );
    const markPos = endCenter.clone().addScaledVector(down, 0.08);
    markPos.y = endTop + 0.018;
    mark.position.copy(markPos);
    this.addMesh(mark, { drawable: true, cast: false });

    const ballPos = high.clone().addScaledVector(down, 0.42).addScaledVector(normal, sit);
    ballPos.y -= (0.42 * drop) / length;
    const marble = this.addMarble(ballPos, { radius: ballR, material: chrome, latch: [chock] });

    for (const t of [0.28, 0.5, 0.72]) {
      const p = along(t);
      this.obstacles.push({ object: { position: p }, radius: 0.42, position: p.clone() });
    }

    return marble;
  }

  /**
   * A marble that waits in place (kinematic, so tiles cannot shove it by
   * accident) until it is released: struck by a falling tile, or by a
   * release switch. `latch` meshes (a chock or gate) disappear on release.
   */
  addMarble(position, { radius = 0.16, material = null, latch = [], track = null } = {}) {
    const mat = material || this.mat(0xf08a24, 0.32, { metalness: 0.1, flat: false });
    const mesh = new THREE.Mesh(this.geo(new THREE.SphereGeometry(radius, 28, 20)), mat);
    mesh.position.copy(position);
    this.addMesh(this.moves(mesh));
    for (const part of latch) this.moves(part);
    const body = new CANNON.Body({
      mass: 0.32,
      material: this.ballMat,
      linearDamping: 0.03,
      angularDamping: 0.03,
      // A sleeping body behaves like a static wall; one awake sphere is cheap.
      allowSleep: false,
      type: CANNON.Body.KINEMATIC,
    });
    body.addShape(new CANNON.Sphere(radius));
    body.position.set(position.x, position.y, position.z);
    body.previousPosition.copy(body.position);
    this.world.addBody(body);
    this.extras.push(body);
    const record = { body, mesh, radius, latch, track, held: true, live: false, start: body.position.clone() };
    body.owner = record;
    this.marbles.push(record);
    if (!this.marbleBody) this.marbleBody = body;
    this.updaters.push(() => {
      if (record.clearAt && this.world.time > record.clearAt) {
        record.clearAt = 0;
        body.collisionFilterMask = -1;
      }
      mesh.position.copy(body.previousPosition).lerp(body.position, this.alpha);
      mesh.quaternion.copy(body.quaternion);
    });
    this.gadgets.push({
      reset: () => {
        record.held = true;
        record.live = false;
        record.clearAt = 0;
        body.collisionFilterMask = -1;
        body.type = CANNON.Body.KINEMATIC;
        body.velocity.setZero();
        body.angularVelocity.setZero();
        body.position.copy(record.start);
        body.previousPosition.copy(record.start);
        body.quaternion.set(0, 0, 0, 1);
        for (const m of latch) m.visible = true;
      },
    });
    return record;
  }

  releaseMarble(record, push = null, live = true) {
    if (!record?.held) return false;
    record.held = false;
    record.live = live;
    const body = record.body;
    body.type = CANNON.Body.DYNAMIC;
    body.velocity.setZero();
    body.angularVelocity.setZero();
    if (push) {
      body.velocity.set(push.x, push.y, push.z);
      // Let it roll out from under the tile that struck it; otherwise that
      // tile lands on top and pins it in place.
      body.collisionFilterMask = ~TILE_GROUP;
      record.clearAt = this.world.time + 0.7;
    }
    body.wakeUp();
    for (const m of record.latch) m.visible = false;
    return true;
  }

  /**
   * A zig-zag steel marble track on a plywood board, like a wall-mounted
   * marble run: n sloped runs, each dropping onto the one below and doubling
   * back. The marble waits behind a gate at the top until a release switch
   * fires, then rolls out of the bottom along the track's axis.
   *   spec: { x, z, y (ground), yaw, levels = 4, length = 2.6, drop = 0.34, gap = 0.44 }
   */
  addMarbleTrack(spec, trackIndex = 0) {
    const { x, z, y, yaw = 0, levels = 4, length = 2.4, drop = 0.44, gap = 0.42 } = spec;
    const ballR = 0.16;
    const railR = 0.02;
    const railOffset = 0.11;
    const sit = Math.sqrt((ballR + railR) ** 2 - railOffset ** 2);
    const overhang = 0.34;
    const axis = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const centre = new THREE.Vector3(x, y, z);
    const steel = this.mat(0x2b2d30, 0.35, { metalness: 0.85, flat: false });
    const ply = this.mat(0xdcc39a, 0.7, { flat: false });
    const plyEdge = this.mat(0xc7a676, 0.7);
    const bottom = y + 0.2;
    const top = bottom + levels * drop + (levels - 1) * gap;
    const at = (along, height, lateral = 0) =>
      centre.clone().addScaledVector(axis, along).addScaledVector(side, lateral).setY(height);

    const rail = (a, b, lateral, radius = railR) => {
      const p = a.clone().addScaledVector(side, lateral);
      const q = b.clone().addScaledVector(side, lateral);
      const mesh = new THREE.Mesh(this.geo(new THREE.TubeGeometry(new THREE.LineCurve3(p, q), 8, radius, 6, false)), steel);
      this.addMesh(mesh, { cast: true });
      const mid = p.clone().lerp(q, 0.5);
      const dir = q.clone().sub(p);
      const len = dir.length();
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
      this.staticBox(radius * 2.4, radius * 2.4, len, mid.x, mid.y, mid.z, quat);
    };

    let lastEnd = null;
    let exitDir = 1;
    for (let i = 0; i < levels; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const high = top - i * (drop + gap);
      const low = high - drop;
      const slope = drop / length;
      // Runs are extended past both ends so a marble dropping from the run
      // above lands on this one, and so the end stop has something to hold.
      const startAlong = -dir * (length / 2 + overhang);
      const endAlong = dir * (length / 2 + (i === levels - 1 ? 0 : 0.12));
      const a = at(startAlong, high + slope * overhang);
      const b = at(endAlong, low - slope * (i === levels - 1 ? 0 : 0.12));
      rail(a, b, railOffset);
      rail(a, b, -railOffset);
      // Guard rails at marble height keep it on the track when it lands.
      const guardUp = new THREE.Vector3(0, sit + 0.04, 0);
      rail(a.clone().add(guardUp), b.clone().add(guardUp), ballR + 0.09, 0.012);
      rail(a.clone().add(guardUp), b.clone().add(guardUp), -(ballR + 0.09), 0.012);
      if (i < levels - 1) {
        // End stop: a steel post the marble bounces off before dropping.
        const stopAlong = dir * (length / 2 + overhang + 0.14);
        const nextHigh = high - drop - gap;
        const h = high - nextHigh + 0.3;
        const stop = at(stopAlong, nextHigh + h / 2);
        const post = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.05, h, 0.05)), steel);
        post.position.copy(stop);
        this.addMesh(post);
        // Thin along the track axis, wide across it (box x maps to `side` under yaw).
        this.staticBox(0.5, h, 0.08, stop.x, stop.y, stop.z, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
      }
      lastEnd = b;
      exitDir = dir;
      if (i === 0) {
        // Back stop behind the waiting marble, and a gate in front of it.
        const back = at(startAlong - dir * 0.08, high + slope * overhang + 0.12);
        this.staticBox(0.08, 0.3, 0.5, back.x, back.y, back.z, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
        const backMesh = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.05, 0.3, 0.3)), steel);
        backMesh.position.copy(back);
        backMesh.rotation.y = yaw;
        this.addMesh(backMesh);
        const ballAt = at(startAlong + dir * 0.22, high + slope * (overhang - 0.22) + sit);
        const gate = new THREE.Mesh(
          this.geo(new THREE.BoxGeometry(0.34, 0.05, 0.05)),
          this.mat(0x2f7fd0, 0.4, { emissive: 0x2f7fd0, emissiveIntensity: 0.3 })
        );
        gate.position.copy(at(startAlong + dir * 0.44, ballAt.y));
        gate.rotation.y = yaw + Math.PI / 2;
        this.addMesh(gate, { cast: false });
        this.addMarble(ballAt, { radius: ballR, latch: [gate], track: trackIndex });
      }
    }

    // Plywood backboard and its thick edge, with a wall collider behind the track.
    const boardH = top - y + 0.5;
    const boardW = length + overhang * 2 + 0.6;
    const boardPos = at(0, y + boardH / 2, 0.3);
    const board = new THREE.Mesh(this.geo(new THREE.BoxGeometry(boardW, boardH, 0.08)), ply);
    board.position.copy(boardPos);
    board.rotation.y = yaw - Math.PI / 2;
    this.addMesh(board);
    this.staticBox(boardW, boardH, 0.08, boardPos.x, boardPos.y, boardPos.z, board.quaternion);
    const cap = new THREE.Mesh(this.geo(new THREE.BoxGeometry(boardW + 0.04, 0.06, 0.14)), plyEdge);
    cap.position.copy(at(0, y + boardH, 0.3));
    cap.rotation.y = yaw - Math.PI / 2;
    this.addMesh(cap, { cast: false });
    // Brackets from the board to each run.
    for (let i = 0; i < levels; i++) {
      const high = top - i * (drop + gap);
      for (const along of [-length / 3, length / 3]) {
        const h = high - (drop * (along + length / 2)) / length;
        const bracket = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.03, 0.03, 0.28)), steel);
        bracket.position.copy(at(along, h - 0.03, 0.16));
        bracket.rotation.y = yaw - Math.PI / 2 + Math.PI / 2;
        bracket.userData.skipRay = true;
        this.addMesh(bracket, { cast: false });
      }
    }
    // Keep drawing clear of the whole tower.
    this.obstacles.push({
      object: { position: centre.clone() },
      radius: length / 2 + overhang + 0.25,
      rect: { hw: 0.42, hd: length / 2 + overhang + 0.3, yaw, bottom: y },
    });
    return { exit: lastEnd.clone().addScaledVector(axis, exitDir * 0.3), exitDir: axis.clone().multiplyScalar(exitDir) };
  }

  /** A blue pad: when a falling tile lands on it, held track marbles are released. */
  addReleaseSwitch(zone) {
    const y = zone.y;
    const radius = zone.radius ?? 0.75;
    const well = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.74, 0.78, 0.08, 28)), this.mat(0x14202c, 0.72));
    well.position.set(zone.x, y + 0.02, zone.z);
    well.userData.skipRay = true;
    this.addMesh(well, { cast: false });
    const padMat = this.mat(0x2f7fd0, 0.4, { emissive: 0x2f7fd0, emissiveIntensity: 0.35, metalness: 0.2, flat: false });
    const pad = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.52, 0.56, 0.1, 28)), padMat);
    pad.position.set(zone.x, y + 0.085, zone.z);
    pad.userData.skipRay = true;
    this.addMesh(this.moves(pad));
    // A ring marks it as a switch rather than a goal.
    const ring = new THREE.Mesh(this.geo(new THREE.TorusGeometry(0.3, 0.035, 8, 24)), this.mat(0xe9f2ff, 0.4, { flat: false }));
    ring.position.set(zone.x, y + 0.145, zone.z);
    ring.rotation.x = Math.PI / 2;
    ring.userData.skipRay = true;
    this.addMesh(this.moves(ring, { shadow: false }), { cast: false });
    const body = new CANNON.Body({ mass: 0, material: this.groundMat });
    body.addShape(new CANNON.Cylinder(0.58, 0.58, 0.12, 12));
    body.position.set(zone.x, y + 0.08, zone.z);
    this.world.addBody(body);
    this.extras.push(body);
    // A switch frees every tower's marble unless it names one with `track`.
    const record = { x: zone.x, y, z: zone.z, radius, pad, ring, padMat, track: zone.track ?? null, triggered: false };
    this.switches.push(record);
    this.updaters.push((time) => {
      if (!record.triggered) ring.rotation.z = time * 1.6;
    });
    this.gadgets.push({
      reset: () => {
        record.triggered = false;
        record.warned = false;
        pad.position.y = y + 0.085;
        padMat.emissiveIntensity = 0.35;
      },
    });
    return record;
  }

  triggerSwitch(record) {
    if (record.triggered) return false;
    record.triggered = true;
    record.pad.position.y = record.y + 0.04;
    record.padMat.emissiveIntensity = 1.3;
    for (const marble of this.marbles) {
      if (marble.track !== null && (record.track === null || record.track === marble.track)) this.releaseMarble(marble);
    }
    return true;
  }

  /** `ground` is the { point, normal } under the orb, for its pool of light. */
  addScoreOrb({ id, x, y, z, radius = 0.7, color = 0xf3d56a }, ground) {
    const mat = this.mat(color, 0.22, {
      metalness: 0.45,
      emissive: color,
      emissiveIntensity: 1.15,
      transparent: true,
      opacity: 0.96,
      flat: false,
    });
    const mesh = new THREE.Mesh(this.geo(new THREE.IcosahedronGeometry(0.32, 1)), mat);
    mesh.position.set(x, y, z);
    mesh.userData.skipRay = true;
    mesh.userData.kind = "orb";
    this.addMesh(mesh, { drawable: false, obstacle: false, cast: true, receive: false });
    const halo = new THREE.Mesh(
      this.geo(new THREE.TorusGeometry(0.42, 0.028, 8, 24)),
      this.mat(0xfff4c8, 0.35, {
        metalness: 0.2,
        emissive: 0xfff4c8,
        emissiveIntensity: 0.7,
        transparent: true,
        opacity: 0.85,
        flat: false,
      })
    );
    halo.rotation.x = Math.PI / 2;
    halo.userData.skipRay = true;
    mesh.add(halo);
    const glow = ground ? this.addPool(ground.point, ground.normal, color, 3.6, ORB_GLOW) : null;
    const record = {
      id,
      x,
      y,
      z,
      radius,
      mesh,
      halo,
      glow,
      mat,
      collected: false,
      collectAt: 0,
      baseY: y,
    };
    this.scoreOrbs.push(record);
    this.updaters.push((t) => {
      if (record.collected) return;
      mesh.position.y = record.baseY + Math.sin(t * 2.4 + x) * 0.08;
      mesh.rotation.y = t * 1.35;
      halo.rotation.z = t * 1.8;
    });
    return record;
  }

  resetOrbs() {
    for (const orb of this.scoreOrbs) {
      orb.collected = false;
      orb.collectAt = 0;
      orb.mesh.visible = true;
      orb.mesh.scale.setScalar(1);
      orb.mesh.position.set(orb.x, orb.baseY, orb.z);
      orb.mat.opacity = 0.96;
      if (orb.halo) orb.halo.visible = true;
      if (orb.glow) orb.glow.material.opacity = ORB_GLOW;
    }
  }

  addPuzzleOverlay(puzzle) {
    if (!puzzle?.layout) return;
    const layout = puzzle.layout;
    const buttons = Array.isArray(layout.buttons) ? layout.buttons : layout.button ? [layout.button] : [];
    this.orderBroken = false;
    this.syncBroken = false;
    this.syncStart = null;
    this.gadgets.push({
      reset: () => {
        this.orderBroken = false;
        this.syncBroken = false;
        this.syncStart = null;
      },
    });
    buttons.forEach((button, index) => {
      const record = this.addGoalButton(button);
      if (puzzle.ordered) this.addPadLabel(record, String(index + 1));
      else if (puzzle.syncWindow) this.addPadLabel(record, "sync");
      else if (puzzle.keyOrbs) this.addPadLabel(record, "3 orbs");
    });
    for (const trap of layout.traps || []) this.addTrapPad(trap);
    (layout.tracks || []).forEach((track, index) => this.addMarbleTrack(track, index));
    for (const zone of layout.switches || []) this.addReleaseSwitch(zone);
    if (layout.forbidden) this.addMarkerRing(layout.forbidden, 0xc45a3a);
  }

  addGoalButton(zone) {
    const y = zone.y;
    const well = new THREE.Mesh(
      this.geo(new THREE.CylinderGeometry(0.78, 0.82, 0.08, 28)),
      this.mat(0x3a3228, 0.72, { metalness: 0.12 })
    );
    well.position.set(zone.x, y + 0.02, zone.z);
    well.userData.skipRay = true;
    this.addMesh(well, { drawable: false, obstacle: false, cast: false });

    const padMat = this.mat(0xe8c56b, 0.38, {
      metalness: 0.28,
      emissive: 0xe8c56b,
      emissiveIntensity: 0.35,
      flat: false,
    });
    const pad = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.55, 0.6, 0.11, 28)), padMat);
    pad.position.set(zone.x, y + 0.09, zone.z);
    pad.userData.kind = "button";
    pad.userData.skipRay = true;
    this.addMesh(this.moves(pad), { drawable: false, obstacle: false, cast: true });

    const gem = new THREE.Mesh(
      this.geo(new THREE.CylinderGeometry(0.18, 0.22, 0.06, 16)),
      this.mat(0xfff4c8, 0.28, { metalness: 0.4, emissive: 0xfff4c8, emissiveIntensity: 0.55, flat: false })
    );
    gem.position.set(zone.x, y + 0.16, zone.z);
    gem.userData.kind = "button";
    gem.userData.skipRay = true;
    this.addMesh(gem, { drawable: false, obstacle: false, cast: false });

    const body = new CANNON.Body({ mass: 0, material: this.groundMat });
    body.addShape(new CANNON.Cylinder(0.62, 0.62, 0.12, 12));
    body.position.set(zone.x, y + 0.08, zone.z);
    this.world.addBody(body);
    this.extras.push(body);

    const record = {
      x: zone.x,
      y,
      z: zone.z,
      radius: zone.radius ?? 0.85,
      pad,
      gem,
      well,
      padMat,
      body,
      pressed: false,
      contact: false,
      warned: false,
    };
    this.goalButtons.push(record);
    if (!this.goalButton) this.goalButton = record;
    body.addEventListener("collide", (event) => {
      if (event.body?.owner?.live) record.contact = true;
    });
    this.updaters.push((time) => {
      if (record.pressed) return;
      const pulse = 0.32 + Math.sin(time * 3.2) * 0.12;
      padMat.emissiveIntensity = pulse;
    });
    this.gadgets.push({
      reset: () => this.resetGoalButton(record),
    });
    return record;
  }

  /** A small floating tag over a pad that has a rule of its own. */
  addPadLabel(record, text) {
    const canvas = document.createElement("canvas");
    canvas.width = 192;
    canvas.height = 96;
    const g = canvas.getContext("2d");
    g.font = "800 58px Figtree, system-ui, sans-serif";
    const w = Math.min(184, Math.max(84, g.measureText(text).width + 40));
    g.fillStyle = "rgba(22, 17, 13, 0.9)";
    g.beginPath();
    g.roundRect(96 - w / 2, 8, w, 80, 26);
    g.fill();
    g.fillStyle = "#ffd76a";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 96, 51, 168);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false });
    this.materials.push(material);
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(1.1, 0.55, 1);
    sprite.position.set(record.x, record.y + 0.95, record.z);
    sprite.renderOrder = 18;
    sprite.userData.skipRay = true;
    this.group.add(sprite);
    record.label = sprite;
  }

  /** A red pad: a falling tile (or the marble) landing on it fails the run. */
  addTrapPad(zone) {
    const y = zone.y;
    const radius = zone.radius ?? 0.75;
    const well = new THREE.Mesh(
      this.geo(new THREE.CylinderGeometry(0.74, 0.78, 0.08, 28)),
      this.mat(0x2a1512, 0.72, { metalness: 0.12 })
    );
    well.position.set(zone.x, y + 0.02, zone.z);
    well.userData.skipRay = true;
    this.addMesh(well, { cast: false });
    const padMat = this.mat(0xc8402e, 0.4, { emissive: 0xc8402e, emissiveIntensity: 0.3, metalness: 0.2, flat: false });
    const pad = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.52, 0.56, 0.1, 28)), padMat);
    pad.position.set(zone.x, y + 0.085, zone.z);
    pad.userData.skipRay = true;
    this.addMesh(this.moves(pad), { cast: true });
    // A dark cross marks it as a "do not touch" pad.
    const crossMat = this.mat(0x2a1512, 0.6);
    for (const angle of [Math.PI / 4, -Math.PI / 4]) {
      const bar = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.62, 0.02, 0.1)), crossMat);
      bar.position.set(zone.x, y + 0.145, zone.z);
      bar.rotation.y = angle;
      bar.userData.skipRay = true;
      pad.attach(bar);
    }
    const body = new CANNON.Body({ mass: 0, material: this.groundMat });
    body.addShape(new CANNON.Cylinder(0.58, 0.58, 0.12, 12));
    body.position.set(zone.x, y + 0.08, zone.z);
    this.world.addBody(body);
    this.extras.push(body);
    const record = { x: zone.x, y, z: zone.z, radius, pad, padMat, triggered: false };
    this.traps.push(record);
    this.updaters.push((time) => {
      if (!record.triggered) padMat.emissiveIntensity = 0.22 + Math.sin(time * 5) * 0.08;
    });
    this.gadgets.push({
      reset: () => {
        record.triggered = false;
        pad.position.y = y + 0.085;
        padMat.emissiveIntensity = 0.3;
      },
    });
    return record;
  }

  triggerTrap(trap) {
    if (trap.triggered) return false;
    trap.triggered = true;
    trap.pad.position.y = trap.y + 0.04;
    trap.padMat.emissiveIntensity = 1.4;
    return true;
  }

  pressGoalButton(btn = this.goalButton) {
    if (!btn || btn.pressed) return false;
    btn.pressed = true;
    btn.pad.position.y = btn.y + 0.045;
    btn.gem.position.y = btn.y + 0.1;
    btn.padMat.emissiveIntensity = 1.15;
    if (btn.label) btn.label.visible = false;
    return true;
  }

  resetGoalButton(btn = this.goalButton) {
    if (!btn) return;
    btn.pressed = false;
    btn.contact = false;
    btn.warned = false;
    btn.pad.position.y = btn.y + 0.09;
    btn.gem.position.y = btn.y + 0.16;
    btn.padMat.emissiveIntensity = 0.35;
    if (btn.label) btn.label.visible = true;
  }

  addMarkerRing(zone, color) {
    const ring = new THREE.Mesh(
      this.geo(new THREE.TorusGeometry(zone.radius, 0.05, 8, 40)),
      this.mat(color, 0.45, { emissive: color, emissiveIntensity: 0.28, transparent: true, opacity: 0.85 })
    );
    ring.position.set(zone.x, zone.y + 0.04, zone.z);
    ring.rotation.x = Math.PI / 2;
    ring.userData.skipRay = true;
    this.addMesh(ring, { obstacle: false, cast: false });
  }

  rimWalls(size = 72, height = 4) {
    const t = 1.2;
    const y = height / 2 - 0.5;
    const half = size / 2 + t / 2;
    this.staticBox(size + t * 2, height, t, 0, y, half);
    this.staticBox(size + t * 2, height, t, 0, y, -half);
    this.staticBox(t, height, size, half, y, 0);
    this.staticBox(t, height, size, -half, y, 0);
  }

  resetGadgets() {
    for (const gadget of this.gadgets) gadget.reset?.();
  }

  update(t) {
    for (const fn of this.updaters) fn(t);
  }

  dispose() {
    this.scene.remove(this.group);
    for (const constraint of this.constraints) this.world.removeConstraint(constraint);
    for (const body of this.extras) this.world.removeBody(body);
    this.group.traverse((obj) => {
      if (obj.isLight) obj.dispose?.();
    });
    for (const m of this.materials) {
      m.map?.dispose();
      m.dispose();
    }
    for (const g of this.geometries) g.dispose();
  }
}

export function noise(x, z) {
  return (
    Math.sin(x * 0.12) * Math.cos(z * 0.11) * 0.85 +
    Math.sin(x * 0.29 + 1.7) * Math.cos(z * 0.23) * 0.32 +
    Math.sin(x * 0.71) * Math.sin(z * 0.63) * 0.08
  );
}
