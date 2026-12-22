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

const STYLES = Object.keys(PALETTES);

const SPOTS = [
  [],
  [[0.5, 0.5]],
  [[0.28, 0.28], [0.72, 0.72]],
  [[0.28, 0.28], [0.5, 0.5], [0.72, 0.72]],
  [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
  [[0.28, 0.28], [0.72, 0.28], [0.5, 0.5], [0.28, 0.72], [0.72, 0.72]],
  [[0.28, 0.25], [0.72, 0.25], [0.28, 0.5], [0.72, 0.5], [0.28, 0.75], [0.72, 0.75]],
];

// Every face of every tile lives in one texture: a row per colour, holding the
// side and then the seven pip counts. PAD keeps neighbours from bleeding in.
const CELL = 128;
const PAD = 24;
const STRIDE = CELL + PAD * 2;
const COLUMNS = 1 + SPOTS.length;
const ATLAS_W = STRIDE * COLUMNS;
const ATLAS_H = STRIDE * STYLES.length;

function paintAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const g = canvas.getContext("2d");
  STYLES.forEach((style, row) => {
    const { body, pip, line } = PALETTES[style];
    const top = row * STRIDE;
    // Sides are the body colour laid over itself, a shade deeper than the face.
    const deep = (hex) => new THREE.Color(hex).multiply(new THREE.Color(body)).getStyle();
    g.fillStyle = deep(body);
    g.fillRect(0, top, STRIDE, STRIDE);
    g.fillStyle = deep(line);
    g.fillRect(0, top + PAD + 60, STRIDE, 8);
    SPOTS.forEach((spots, pips) => {
      const left = (1 + pips) * STRIDE;
      g.fillStyle = new THREE.Color(body).getStyle();
      g.fillRect(left, top, STRIDE, STRIDE);
      g.fillStyle = new THREE.Color(pip).getStyle();
      for (const [x, y] of spots) {
        g.beginPath();
        g.arc(left + PAD + x * CELL, top + PAD + y * CELL, 9, 0, Math.PI * 2);
        g.fill();
      }
    });
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** Tile shape, with each corner marked as side (0), front (1) or back (2). */
function tileGeometry() {
  const geo = new RoundedBoxGeometry(TILE.w, TILE.h, TILE.t, 2, 0.045);
  const face = new Float32Array(geo.attributes.position.count);
  for (const { start, count, materialIndex } of geo.groups) {
    if (materialIndex >= 4) face.fill(materialIndex - 3, start, start + count);
  }
  geo.setAttribute("face", new THREE.BufferAttribute(face, 1));
  geo.clearGroups();
  return geo;
}

function tileMaterial() {
  const material = new THREE.MeshStandardMaterial({ map: paintAtlas(), roughness: 0.4, metalness: 0.04 });
  const glowRow = STYLES.findIndex((style) => PALETTES[style].glow);
  const glow = new THREE.Color(PALETTES[STYLES[glowRow]].body).multiplyScalar(PALETTES[STYLES[glowRow]].glow);
  const f = (n) => n.toFixed(5);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float face;\nattribute vec3 look;\nvarying float vGlow;")
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
        float column = face < 0.5 ? 0.0 : 1.0 + (face < 1.5 ? look.y : look.z);
        vMapUv = vec2(
          (column * ${f(STRIDE)} + ${f(PAD)} + uv.x * ${f(CELL)}) / ${f(ATLAS_W)},
          1.0 - (look.x * ${f(STRIDE)} + ${f(PAD)} + (1.0 - uv.y) * ${f(CELL)}) / ${f(ATLAS_H)}
        );
        vGlow = abs(look.x - ${f(glowRow)}) < 0.5 ? 1.0 : 0.0;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vGlow;")
      .replace(
        "#include <emissivemap_fragment>",
        `totalEmissiveRadiance += vGlow * vec3(${f(glow.r)}, ${f(glow.g)}, ${f(glow.b)});`,
      );
  };
  return material;
}

const geo = tileGeometry();
// Tiles are picked with the mouse through this stand-in; TileBatch draws them.
const pickMaterial = new THREE.MeshBasicMaterial();

/** Draws every tile in the level with a single call to the graphics card. */
export class TileBatch {
  constructor(scene, capacity = 256) {
    this.capacity = capacity;
    this.mesh = new THREE.InstancedMesh(geo.clone(), tileMaterial(), capacity);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.userData.skipRay = true;
    this.mesh.count = 0;
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.mesh.geometry.setAttribute("look", this.look);
    scene.add(this.mesh);
  }

  /** Copy the tiles across. Returns true if any of them changed. */
  sync(tiles) {
    const count = Math.min(tiles.length, this.capacity);
    const { instanceMatrix } = this.mesh;
    let moved = count !== this.mesh.count;
    let restyled = false;
    for (let i = 0; i < count; i++) {
      const { mesh, look } = tiles[i];
      mesh.updateMatrixWorld();
      const from = mesh.matrixWorld.elements;
      const at = i * 16;
      for (let k = 0; k < 16; k++) {
        if (Math.abs(instanceMatrix.array[at + k] - from[k]) > 1e-5) {
          instanceMatrix.array.set(from, at);
          moved = true;
          break;
        }
      }
      for (let k = 0; k < 3; k++) {
        if (this.look.array[i * 3 + k] === look[k]) continue;
        this.look.array[i * 3 + k] = look[k];
        restyled = true;
      }
    }
    this.mesh.count = count;
    if (moved) {
      instanceMatrix.clearUpdateRanges();
      instanceMatrix.addUpdateRange(0, count * 16);
      instanceMatrix.needsUpdate = true;
    }
    if (restyled) this.look.needsUpdate = true;
    return moved || restyled;
  }
}

const shape = new CANNON.Box(new CANNON.Vec3(TILE.w / 2, TILE.h / 2, TILE.t / 2));

export function createDomino(world, tileMat, style, position, quaternion) {
  const colour = style === "mix" ? pickMix() : style;
  const pips = () => Math.floor(Math.random() * SPOTS.length);
  const look = [Math.max(0, STYLES.indexOf(colour)), pips(), pips()];
  const mesh = new THREE.Mesh(geo, pickMaterial);
  mesh.position.copy(position);
  mesh.quaternion.copy(quaternion);
  mesh.userData.kind = "domino";
  mesh.scale.setScalar(0.01);
  mesh.updateMatrixWorld();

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

  const tile = { mesh, look, body, born: performance.now(), style, nudges: 0, live: false };
  // Lets contact handling get from a physics body back to its tile.
  body.owner = tile;
  return tile;
}

function pickMix() {
  const keys = ["ivory", "onyx", "cherry", "cobalt"];
  return keys[Math.floor(Math.random() * keys.length)];
}

export function disposeDomino(world, tile) {
  world.removeBody(tile.body);
}

export const COLOR_OPTIONS = [
  { id: "ivory", label: "Ivory", color: "#f4ead2" },
  { id: "onyx", label: "Onyx", color: "#2a2724" },
  { id: "cherry", label: "Cherry", color: "#9b2b2b" },
  { id: "cobalt", label: "Cobalt", color: "#2a4d8f" },
  { id: "mix", label: "Mix", color: "linear-gradient(135deg,#f4ead2,#2a4d8f,#9b2b2b)" },
];
