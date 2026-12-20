import * as THREE from "three";
import * as CANNON from "cannon-es";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export const TILE = {
  w: 0.44,
  h: 0.9,
  t: 0.15,
  spacing: 0.52,
};

const PALETTES = {
  ivory: { body: 0xf4ead2, pip: 0x1a130c, line: 0xcbbd98 },
  onyx: { body: 0x22201e, pip: 0xf4ead2, line: 0x4a4540 },
  cherry: { body: 0x9b2b2b, pip: 0xf7ece0, line: 0x6d1818 },
  cobalt: { body: 0x2a4d8f, pip: 0xf4ead2, line: 0x1c3566 },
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

function makeMaterials(style) {
  const colors = PALETTES[style] || PALETTES.ivory;
  const a = Math.floor(Math.random() * 7);
  const b = Math.floor(Math.random() * 7);
  const faceA = new THREE.MeshStandardMaterial({
    map: pipTexture(a, colors),
    roughness: 0.38,
    metalness: 0.04,
  });
  const faceB = new THREE.MeshStandardMaterial({
    map: pipTexture(b, colors),
    roughness: 0.38,
    metalness: 0.04,
  });
  const side = new THREE.MeshStandardMaterial({
    map: sideTexture(colors),
    roughness: 0.42,
    metalness: 0.04,
    color: colors.body,
  });
  return [side, side, side, side, faceA, faceB];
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
  body.position.set(position.x, position.y, position.z);
  body.quaternion.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
  body.sleep();
  world.addBody(body);

  return { mesh, body, materials, born: performance.now(), style };
}

function pickMix() {
  const keys = ["ivory", "onyx", "cherry", "cobalt"];
  return keys[Math.floor(Math.random() * keys.length)];
}

export function disposeDomino(world, scene, tile) {
  world.removeBody(tile.body);
  scene.remove(tile.mesh);
  for (const mat of tile.materials) {
    if (mat.map) mat.map.dispose();
    mat.dispose();
  }
}

export const COLOR_OPTIONS = [
  { id: "ivory", label: "Ivory", color: "#f4ead2" },
  { id: "onyx", label: "Onyx", color: "#2a2724" },
  { id: "cherry", label: "Cherry", color: "#9b2b2b" },
  { id: "cobalt", label: "Cobalt", color: "#2a4d8f" },
  { id: "mix", label: "Mix", color: "linear-gradient(135deg,#f4ead2,#2a4d8f,#9b2b2b)" },
];
