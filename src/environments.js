import * as THREE from "three";
import { WorldBuilder, noise } from "./builder.js";

function surfaceFrom(heightFn, platforms) {
  return (x, z) => {
    let y = heightFn(x, z);
    for (const p of platforms) {
      if (x >= p.x - p.w / 2 && x <= p.x + p.w / 2 && z >= p.z - p.d / 2 && z <= p.z + p.d / 2) {
        y = Math.max(y, p.top);
      }
    }
    return y;
  };
}

export const ENVIRONMENTS = [
  {
    id: "garden",
    name: "Terrace Garden",
    tagline: "Terraces, marble run, a pond",
    camera: { pos: [16, 12, 18], target: [0, 1.2, 1] },
    swatch: ["#6f9a4e", "#d7c4a3", "#8ec5c0"],
    fog: 0xa8c9a0,
    fogNear: 50,
    fogFar: 115,
    sky: { turbidity: 3.5, rayleigh: 2.4, elevation: 18, azimuth: 160, mie: 0.004 },
    hemi: { sky: 0xcfe4ff, ground: 0x4f7a38, intensity: 0.72 },
    sun: { color: 0xffe6c0, intensity: 1.7, pos: [22, 32, 12] },
    build(ctx) {
      const b = new WorldBuilder(ctx);
      const heightFn = (x, z) => 0.12 + noise(x * 0.9, z * 0.9) * 0.4 + Math.max(0, Math.abs(x) - 26) * 0.1 + Math.max(0, Math.abs(z) - 26) * 0.08;
      b.addTerrain(heightFn, { color: 0x4f8a3a, size: 72 });
      const platforms = [
        { x: 0, z: 9.0, top: 0.38, w: 17, d: 10.5, h: 0.48, color: 0xc4a878 },
        { x: 0.3, z: 0.6, top: 1.4, w: 14.5, d: 9, h: 1.22, color: 0xb99768 },
        { x: -1.0, z: -8.2, top: 2.6, w: 11.5, d: 8, h: 2.35, color: 0xb08c5c },
      ];
      for (const p of platforms) b.addPlatform(p);
      b.addRamp({ x: 3.5, z: 10.1, y0: 0.38, y1: 1.4, length: 5.0, width: 2.6, yaw: Math.PI, color: 0xa98458 });
      b.addRamp({ x: -2.3, z: 0.4, y0: 1.4, y1: 2.6, length: 4.6, width: 2.4, yaw: Math.PI, color: 0xa98458 });
      const y = surfaceFrom(heightFn, platforms);
      b.addWater({ x: -11.5, z: 13.2, y: 0.18, size: 7.4, color: 0x2e8f96 });
      b.addFountain(-5.1, 2.6, 1.4);
      b.addRailRun({ x: 0.3, z: -2.3, y: 1.42, length: 5.1, drop: 0.88, yaw: 0 });
      // Plank from the top terrace onto the rail's launch pad
      b.addPlatform({ x: 0.3, z: -3.95, top: 2.46, w: 1.45, d: 1.1, h: 0.1, color: 0xa98458, edge: false });
      for (const t of [
        [8.8, 6.2, 1.1],
        [7.6, 14.0, 1.0],
        [-12.2, 6.4, 1.25],
        [7.0, -11.8, 0.95],
        [-11.4, -8.8, 1.15],
        [18.2, -8.4, 0.9],
        [17.4, 12.6, 1.05],
        [-18.0, 10.2, 1.15],
        [-16.6, -13.4, 1.0],
        [16.8, 4.2, 0.85],
      ])
        b.addTree(t[0], t[1], y, t[2]);
      b.addBench(4.4, 12.2, 0.38, -0.4);
      b.addBench(-2.6, 12.9, 0.38, 0.2);
      b.addBench(-3.4, -10.6, 2.6, 0.2);
      b.box(5.2, 0.7, 0.35, -7.4, 0.73, 7.4, 0x3d6b2c, { radius: 0.8 });
      b.box(0.35, 0.7, 4.2, 7.2, 1.75, 0.4, 0x3d6b2c, { radius: 0.7 });
      b.addLantern(5.2, 0.2, 1.4);
      b.addLantern(-4.8, -10.0, 2.6);
      b.addRock(12.4, 13.4, y, 1.1, 0x7a7468);
      b.addRock(-15.4, 1.2, y, 0.9, 0x6f6a60);
      b.addRock(20.2, 1.6, y, 1.25, 0x7a7468);
      b.box(0.9, 0.55, 0.9, 2.4, 2.88, -11.2, 0xa85a3a, { radius: 0.55 });
      b.box(0.7, 0.45, 0.7, 3.1, 2.82, -10.7, 0xbb6a48, { radius: 0.45 });
      b.addFlowerPatch(4.8, 13.4, 0.38, 1.1);
      b.addFlowerPatch(-5.4, -1.8, 1.4, 0.95);
      b.addFlowerPatch(-8.4, -4.6, y(-8.4, -4.6), 1.2);
      b.addFlowerPatch(16.2, 8.4, y(16.2, 8.4), 1.15);
      b.addCampfire(8.6, -4.8, y(8.6, -4.8), 0.8);
      b.rimWalls(72);
      return b;
    },
  },
  {
    id: "desert",
    name: "Desert Mesas",
    tagline: "Sand, stone bridges, ruined pillars",
    camera: { pos: [18, 14, 20], target: [0, 1.6, 1] },
    swatch: ["#d2a46a", "#c45a32", "#f0d9a8"],
    fog: 0xe0b87a,
    fogNear: 48,
    fogFar: 112,
    sky: { turbidity: 6, rayleigh: 1.2, elevation: 14, azimuth: 190, mie: 0.006 },
    hemi: { sky: 0xffd9a0, ground: 0xb07838, intensity: 0.62 },
    sun: { color: 0xffc078, intensity: 1.85, pos: [26, 22, 10] },
    build(ctx) {
      const b = new WorldBuilder(ctx);
      const heightFn = (x, z) => {
        const dunes = Math.sin(x * 0.16 + 0.4) * Math.cos(z * 0.13) * 0.55 + Math.sin(x * 0.08 - z * 0.09) * 0.4;
        return 0.12 + dunes + Math.max(0, Math.hypot(x, z) - 28) * 0.12;
      };
      b.addTerrain(heightFn, { color: 0xd2a46a, size: 72 });
      const platforms = [
        { x: -6.5, z: 4.5, top: 2.55, w: 10.5, d: 9, h: 2.5, color: 0xc47a48 },
        { x: 6.2, z: 3.2, top: 1.7, w: 9.4, d: 8, h: 1.65, color: 0xce8a55 },
        { x: 1.2, z: -7.4, top: 0.55, w: 16, d: 10.5, h: 0.5, color: 0xe0b67a },
      ];
      for (const p of platforms) b.addPlatform(p);
      // Stone bridge sloping from the high mesa down to the ruin mesa
      b.addRamp({ x: -1.35, z: 3.8, y0: 2.57, y1: 1.72, length: 3.2, width: 1.9, yaw: Math.PI / 2, color: 0xb86b3c });
      b.addRamp({ x: 6.2, z: -5.4, y0: 0.55, y1: 1.7, length: 4.6, width: 2.3, yaw: 0, color: 0xc48a55 });
      b.addRamp({ x: -6.5, z: -5.8, y0: 0.55, y1: 2.55, length: 5.8, width: 2.2, yaw: 0, color: 0xc47a48 });
      const y = surfaceFrom(heightFn, platforms);
      for (const c of [
        [10.5, -2],
        [14, 8],
        [-14, -6],
        [-13.5, 12],
        [6.5, 14.5],
        [-4, 16],
        [18, -8],
        [-18, 4],
        [16, 14],
        [-16, -14],
      ])
        b.addCactus(c[0], c[1], y, 0.9 + Math.random() * 0.4);
      b.cyl(0.38, 2.4, -4.6, 3.75, 6.4, 0xe8d2b0, { radius: 0.6, seg: 8 });
      b.cyl(0.38, 1.6, -8.2, 3.35, 2.8, 0xe0c7a4, { radius: 0.55, seg: 8 });
      b.box(3.4, 1.3, 0.38, 1.4, 1.2, -4.8, 0xd9b48a, { radius: 1.2 });
      b.box(0.4, 1.8, 2.2, -3.4, 1.45, -8.8, 0xd0aa80, { radius: 0.9 });
      // Arch
      b.box(0.45, 2.2, 0.45, 4.6, 2.8, 3.4, 0xe6d0ae, { radius: 0.5 });
      b.box(0.45, 2.2, 0.45, 7.6, 2.8, 3.4, 0xe6d0ae, { radius: 0.5 });
      b.box(3.6, 0.4, 0.5, 6.1, 4.05, 3.4, 0xe6d0ae, { radius: 1.1 });
      b.addRock(14, 1.5, y, 1.4, 0xb88858);
      b.addRock(-15.5, 2.2, y, 1.2, 0xc49660);
      b.addRock(18.4, -12.2, y, 1.5, 0xb88858);
      b.addLantern(-7.8, 5.8, 2.55);
      b.addCampfire(-12.2, -10.6, y(-12.2, -10.6), 1.0);
      b.addCrate(3.8, -9.4, 0.55, 0.9, 0.25);
      b.addBarrel(4.6, -9.5, 0.55);
      b.cyl(0.24, 1.2, 11.2, y(11.2, 11.6) + 0.6, 11.6, 0xd8b27c, { radius: 0.35, seg: 7 });
      b.rimWalls(72);
      return b;
    },
  },
  {
    id: "alpine",
    name: "Alpine Village",
    tagline: "Snow slope, cabins, frozen lake",
    camera: { pos: [16, 14, 18], target: [0, 1.6, -1] },
    swatch: ["#e9f2f6", "#3f6b46", "#8b4a32"],
    fog: 0x9bb4c6,
    fogNear: 46,
    fogFar: 110,
    sky: { turbidity: 2.2, rayleigh: 2.8, elevation: 12, azimuth: 130, mie: 0.003 },
    hemi: { sky: 0xd4e6f5, ground: 0x8fa4b3, intensity: 0.7 },
    sun: { color: 0xf3f6ff, intensity: 1.65, pos: [16, 26, 24] },
    build(ctx) {
      const b = new WorldBuilder(ctx);
      const heightFn = (x, z) => {
        const slope = THREE.MathUtils.clamp((-z + 2) * 0.16, 0.05, 3.8);
        const ridge = Math.exp(-(x - 14) * (x - 14) / 36) * 1.8;
        return 0.1 + slope + ridge + noise(x * 1.1, z * 1.1) * 0.28 + Math.max(0, Math.abs(x) - 24) * 0.18;
      };
      b.addTerrain(heightFn, { color: 0xc5d4e0, size: 72 });
      const platforms = [
        { x: -5.5, z: 8.4, top: 0.42, w: 12, d: 9, h: 0.38, color: 0x7fb7cc },
        { x: 0.5, z: -0.6, top: 1.45, w: 13, d: 7, h: 0.4, color: 0x9a6a3c },
        { x: 4.8, z: -10.2, top: 2.9, w: 10.5, d: 8, h: 0.45, color: 0x9a6a3c },
      ];
      for (const p of platforms) b.addPlatform({ ...p, edge: true });
      b.addRamp({ x: -1.8, z: 6.7, y0: 0.42, y1: 1.45, length: 3.8, width: 2.2, yaw: Math.PI, color: 0x9a6a3e });
      b.addRamp({ x: 2.6, z: -1.6, y0: 1.45, y1: 2.9, length: 4.6, width: 2.2, yaw: Math.PI, color: 0x9a6a3e });
      const y = surfaceFrom(heightFn, platforms);
      b.addCabin(5.4, -10.6, 2.9, 0.15, { wall: 0x9b5a38, roof: 0x6e2c2c });
      b.addCabin(-2.6, -0.2, 1.45, -0.2, { wall: 0x8d5334, roof: 0x5c3a2a });
      for (const t of [
        [-14, -2, 1.3],
        [-12.5, -10, 1.5],
        [14, -5, 1.2],
        [13.4, 6, 1.1],
        [-16, 8, 1.0],
        [11.8, -14, 1.35],
        [-5, -15, 1.4],
        [16.5, -11, 0.95],
        [-18, -8, 1.2],
        [18, 10, 1.05],
        [-10, 14, 1.15],
      ])
        b.addPine(t[0], t[1], y, t[2]);
      b.addRock(-13, 2.2, y, 1.3, 0x8a9098);
      b.addRock(12.6, 11.4, y, 1.1, 0x7b838c);
      b.addLantern(2.2, -0.8, 1.45);
      b.addLantern(1.8, -10.4, 2.9);
      b.addBench(-2.2, 8.0, 0.42, 0.4);
      b.box(5.4, 0.55, 0.16, 2.2, 1.72, 2.4, 0x6b4428, { radius: 0.8 });
      b.addSnowman(-8.8, 10.0, 0.42, 0.9);
      b.addSnowman(11.5, 3.0, y(11.5, 3.0), 0.72);
      b.addCampfire(-4.0, -1.5, 1.45, 0.78);
      b.addCrate(8.8, -12.4, 2.9, 0.75, 0.18);
      b.rimWalls(72);
      return b;
    },
  },
  {
    id: "harbor",
    name: "Harbor Wharf",
    tagline: "Docks, crates, and a warehouse loft",
    camera: { pos: [18, 14, 16], target: [2, 1.4, 0] },
    swatch: ["#1d5d74", "#b88958", "#c45532"],
    fog: 0x7ea8b8,
    fogNear: 48,
    fogFar: 112,
    sky: { turbidity: 3.2, rayleigh: 2.2, elevation: 16, azimuth: 110, mie: 0.004 },
    hemi: { sky: 0xc5dce8, ground: 0x3d6a78, intensity: 0.68 },
    sun: { color: 0xffe0b0, intensity: 1.7, pos: [20, 28, 18] },
    build(ctx) {
      const b = new WorldBuilder(ctx);
      const heightFn = (x, z) => {
        const beach = THREE.MathUtils.smoothstep(-6, 12, z) * 0.45;
        return -0.05 + beach + noise(x, z) * 0.08;
      };
      b.addTerrain(heightFn, { color: 0xcbb07a, size: 72 });
      b.addWater({ x: 0, z: -12, y: 0.02, size: 42, color: 0x1d6f88 });
      const platforms = [
        { x: -2.5, z: 4.2, top: 0.55, w: 16, d: 9, h: 0.45, color: 0xa8753f },
        { x: 8.6, z: 3.0, top: 1.45, w: 10.5, d: 8, h: 1.3, color: 0x9a6a38 },
        { x: 8.4, z: -5.4, top: 2.55, w: 9.2, d: 6.5, h: 2.4, color: 0x8d5f34 },
      ];
      for (const p of platforms) b.addPlatform({ ...p, edge: true });
      b.addRamp({ x: -1.45, z: 1.2, y0: 0.55, y1: 1.45, length: 4.8, width: 2.4, yaw: Math.PI / 2, color: 0x8d5f34 });
      b.addRamp({ x: 8.5, z: 1.85, y0: 1.45, y1: 2.55, length: 4.0, width: 2.2, yaw: Math.PI, color: 0x8d5f34 });
      const y = surfaceFrom(heightFn, platforms);
      b.box(4.6, 3.0, 3.4, -13.4, 1.85, 11.2, 0x8fa0aa, { radius: 2.6, roughness: 0.55 });
      b.box(1.1, 1.4, 0.1, -11.05, 1.35, 11.2, 0x1d3340, { radius: 0.5, roughness: 0.3 });
      b.addCrate(-8.2, 7.2, 0.55, 1, 0.2);
      b.addCrate(-7.4, 7.4, 0.55, 0.85, -0.3);
      b.addCrate(12.0, 5.2, 1.45, 1.05, 0.1);
      b.addCrate(12.2, 0.8, 1.45, 1, 0.4);
      b.addCrate(11.2, -7.2, 2.55, 1, 0);
      b.addBarrel(-8.6, 1.8, 0.55);
      b.addBarrel(-7.9, 1.5, 0.55);
      b.addBarrel(12.4, 4.8, 1.45);
      b.box(0.35, 4.4, 0.35, 11.4, 4.75, -7.2, 0xc45532, { radius: 0.5 });
      b.box(4.2, 0.22, 0.22, 9.4, 6.8, -7.2, 0xc45532, { radius: 1.2 });
      // Boat
      b.box(1.6, 0.5, 4.2, -14.5, 0.28, -8.5, 0x8d3a2a, { radius: 1.5 });
      b.box(1.1, 0.7, 1.4, -14.5, 0.85, -9.4, 0xf0e6d2, { radius: 0.8 });
      b.addLantern(9.4, 4.4, 1.45);
      b.addLantern(4.6, -7.4, 2.55);
      b.addTree(16, 11.5, y, 1.0, { leaf: 0x3f7a3a, trunk: 0x6a4a32 });
      b.addTree(-16, 13.2, y, 1.15);
      b.addTree(18, -2, y, 1.05);
      b.addTree(-18, 4, y, 1.2);
      b.addRock(16.5, 4.4, y, 1.0, 0x7a756c);
      b.addBuoy(-8.8, -13.5, 0.02, 0xe45b3b, 1.0);
      b.addBuoy(-1.0, -16.2, 0.02, 0xe8bb43, 0.9);
      b.addBuoy(6.2, -14.0, 0.02, 0x3d78a8, 1.05);
      b.addBuoy(12.4, -17.2, 0.02, 0xe45b3b, 0.85);
      b.addCrate(-5.2, 7.0, 0.55, 0.8, -0.2);
      b.addBarrel(6.2, 5.6, 1.45);
      b.rimWalls(72);
      return b;
    },
  },
  {
    id: "bloom",
    name: "Bloom Garden",
    tagline: "Pinwheels, watering cans, bloom buttons",
    camera: { pos: [16, 12, 18], target: [0, 1.0, 0] },
    swatch: ["#72a653", "#e8c95f", "#9ed6cf"],
    fog: 0xb8d8ae,
    fogNear: 50,
    fogFar: 118,
    sky: { turbidity: 2.8, rayleigh: 2.6, elevation: 22, azimuth: 145, mie: 0.0035 },
    hemi: { sky: 0xd8edff, ground: 0x5d8b45, intensity: 0.76 },
    sun: { color: 0xffe9b8, intensity: 1.8, pos: [20, 32, 16] },
    build(ctx) {
      const b = new WorldBuilder(ctx);
      const heightFn = (x, z) =>
        0.1 + noise(x * 0.8, z * 0.8) * 0.18 + Math.max(0, Math.hypot(x, z) - 28) * 0.08;
      b.addTerrain(heightFn, { color: 0x68a64d, size: 72 });
      const platforms = [
        { x: 0, z: 3.4, top: 0.45, w: 19, d: 10.5, h: 0.42, color: 0xcab98d },
        { x: 5.8, z: -7.4, top: 1.35, w: 12, d: 8, h: 1.18, color: 0xbda978 },
        { x: -8.2, z: -8.2, top: 0.28, w: 9.5, d: 8, h: 0.3, color: 0xd2c399 },
      ];
      for (const p of platforms) b.addPlatform(p);
      b.addRamp({ x: 4.8, z: 1.2, y0: 0.45, y1: 1.35, length: 4.6, width: 2.4, yaw: Math.PI, color: 0xac986b });
      b.addRamp({ x: -5.4, z: -5.05, y0: 0.28, y1: 0.45, length: 3.2, width: 2.1, yaw: 0, color: 0xbbaa7f });
      const y = surfaceFrom(heightFn, platforms);

      b.addWater({ x: -14.5, z: 11.5, y: 0.12, size: 6.4, color: 0x3b929a });
      b.addGardenGate(0, 1.4, 0.45, 0, 0x6f9148, 2.8);
      b.addGardenGate(6.0, -7.4, 1.35, Math.PI / 2, 0x769c50, 2.5);
      b.addWateringCan(-5.0, 6.0, 0.45, -0.25, 0x77a895);
      b.addWateringCan(8.4, -8.4, 1.35, Math.PI + 0.25, 0xd6a85d);
      b.addWateringCan(-9.2, -8.6, 0.28, 0.4, 0x79a7bb);
      b.addPinwheel(-5.6, 2.4, 0.45, 0xe66d5c, 1.0);
      b.addPinwheel(8.8, 6.2, 0.45, 0x8b73c8, 0.92);
      b.addPinwheel(3.2, -8.8, 1.35, 0xefb94f, 0.82);
      b.addBloomButton(3.4, 5.6, 0.45, 0xe56f91);
      b.addBloomButton(-7.2, -7.4, 0.28, 0x8d79d8);
      b.addBloomButton(6.4, -6.2, 1.35, 0xf09b56);

      b.addFlowerPatch(-6.4, 7.4, 0.45, 1.1);
      b.addFlowerPatch(6.8, 7.2, 0.45, 1.0);
      b.addFlowerPatch(12.4, -2.6, y(12.4, -2.6), 1.25);
      b.addFlowerPatch(-14.2, -2.0, y(-14.2, -2.0), 1.1);
      b.addBench(-2.2, 7.2, 0.45, 0.05, 0x7e5836);
      b.addBench(-9.4, -10.0, 0.28, -0.2, 0x795333);
      b.addLantern(7.6, -9.8, 1.35);
      b.addLantern(-7.4, 0.6, 0.45);
      for (const t of [
        [-14, -1, 1.1], [-14, -13, 1.25], [14, 4, 1.0], [13, 13, 1.15],
        [-4, 14, 1.0], [14, -10, 1.2], [18, 8, 0.95], [-18, 8, 1.1],
      ]) b.addTree(t[0], t[1], y, t[2], { leaf: 0x4f913f, trunk: 0x735036 });
      b.addRock(-16.0, 5.0, y, 0.9, 0x817d72);
      b.addRock(13.5, -4.8, y, 0.8, 0x8e887d);
      b.rimWalls(72);
      return b;
    },
  },
];

export function envById(id) {
  return ENVIRONMENTS.find((e) => e.id === id) || ENVIRONMENTS[0];
}
