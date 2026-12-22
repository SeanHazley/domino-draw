import * as THREE from "three";
import * as CANNON from "cannon-es";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export const TILE = {
  w: 0.44,
  h: 0.9,
  t: 0.15,
  spacing: 0.52,
};

/** Collision group for tiles; everything else stays in cannon's group 1. */
export const TILE_GROUP = 2;

const PALETTES = {
  ivory: { body: 0xf4ead2, pip: 0x1a130c, line: 0xcbbd98 },
  onyx: { body: 0x22201e, pip: 0xf4ead2, line: 0x4a4540 },
  cherry: { body: 0x9b2b2b, pip: 0xf7ece0, line: 0x6d1818 },
  cobalt: { body: 0x2a4d8f, pip: 0xf4ead2, line: 0x1c3566 },
  // The one tile per level that starts the wave.
  starter: { body: 0xe9a820, pip: 0x3a2404, line: 0x9a6a08, glow: 0.22 },
};

function pipTexture(pips, colors) {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  g.fillStyle = `#${colors.body.toString(16).padStart(6, "0")}`;
  g.fillRect(0, 0, size, size);
  g.fillStyle = `#${colors.pip.toString(16).padStart(6, "0")}`;
  const spots = {
    0: [],
    1: [[0.5, 0.5]],
    2: [
      [0.28, 0.28],
      [0.72, 0.72],
    ],
    3: [
      [0.28, 0.28],
      [0.5, 0.5],
      [0.72, 0.72],
    ],
    4: [
      [0.28, 0.28],
      [0.72, 0.28],
      [0.28, 0.72],
      [0.72, 0.72],
    ],
    5: [
      [0.28, 0.28],
      [0.72, 0.28],
      [0.5, 0.5],
      [0.28, 0.72],
      [0.72, 0.72],
    ],
    6: [
      [0.28, 0.25],
      [0.72, 0.25],
      [0.28, 0.5],
      [0.72, 0.5],
      [0.28, 0.75],
      [0.72, 0.75],
    ],
  };
  const r = 9;
  for (const [x, y] of spots[pips] || []) {
    g.beginPath();
    g.arc(x * size, y * size, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function sideTexture(colors) {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = `#${colors.body.toString(16).padStart(6, "0")}`;
  g.fillRect(0, 0, 64, 128);
  g.fillStyle = `#${colors.line.toString(16).padStart(6, "0")}`;
  g.fillRect(0, 60, 64, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Tiles share materials: a long run would otherwise build three canvas
// textures per tile, which made fast strokes stutter.
const materialCache = new Map();

function cached(key, make) {
  if (!materialCache.has(key)) materialCache.set(key, make());
  return materialCache.get(key);
}

function makeMaterials(style) {
  const name = PALETTES[style] ? style : "ivory";
  const colors = PALETTES[name];
  const glow = colors.glow ? { emissive: colors.body, emissiveIntensity: colors.glow } : {};
  const face = (pips) =>
    cached(`${name}:${pips}`, () =>
      new THREE.MeshStandardMaterial({ map: pipTexture(pips, colors), roughness: 0.38, metalness: 0.04, ...glow }),
    );
  const side = cached(`${name}:side`, () =>
    new THREE.MeshStandardMaterial({
      map: sideTexture(colors),
      roughness: 0.42,
      metalness: 0.04,
      color: colors.body,
      ...glow,
    }),
  );
  const a = Math.floor(Math.random() * 7);
  const b = Math.floor(Math.random() * 7);
  return [side, side, side, side, face(a), face(b)];
}

const geo = new RoundedBoxGeometry(TILE.w, TILE.h, TILE.t, 2, 0.045);
const shape = new CANNON.Box(new CANNON.Vec3(TILE.w / 2, TILE.h / 2, TILE.t / 2));

export function createDomino(world, tileMat, style, position, quaternion) {
  const materials = style === "mix" ? makeMaterials(pickMix()) : makeMaterials(style);
  const mesh = new THREE.Mesh(geo, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.copy(position);
  mesh.quaternion.copy(quaternion);
  mesh.userData.kind = "domino";
  mesh.scale.setScalar(0.01);

  const body = new CANNON.Body({
    mass: 0.12,
    material: tileMat,
    allowSleep: true,
    sleepSpeedLimit: 0.18,
    sleepTimeLimit: 0.35,
    linearDamping: 0.08,
    angularDamping: 0.12,
  });
  body.addShape(shape);
  body.collisionFilterGroup = TILE_GROUP;
  body.position.set(position.x, position.y, position.z);
  body.quaternion.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
  body.previousPosition.copy(body.position);
  body.previousQuaternion.copy(body.quaternion);
  body.sleep();
  world.addBody(body);

  const tile = { mesh, body, born: performance.now(), style, nudges: 0, live: false };
  // Lets contact handling get from a physics body back to its tile.
  body.owner = tile;
  return tile;
}

function pickMix() {
  const keys = ["ivory", "onyx", "cherry", "cobalt"];
  return keys[Math.floor(Math.random() * keys.length)];
}

export function disposeDomino(world, scene, tile) {
  world.removeBody(tile.body);
  scene.remove(tile.mesh);
}

export const COLOR_OPTIONS = [
  { id: "ivory", label: "Ivory", color: "#f4ead2" },
  { id: "onyx", label: "Onyx", color: "#2a2724" },
  { id: "cherry", label: "Cherry", color: "#9b2b2b" },
  { id: "cobalt", label: "Cobalt", color: "#2a4d8f" },
  { id: "mix", label: "Mix", color: "linear-gradient(135deg,#f4ead2,#2a4d8f,#9b2b2b)" },
];
