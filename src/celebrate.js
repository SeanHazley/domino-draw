import * as THREE from "three";

const PALETTE = [
  [1.0, 0.84, 0.38],
  [1.0, 0.95, 0.78],
  [1.0, 0.42, 0.28],
  [0.48, 0.82, 1.0],
  [0.95, 0.55, 0.82],
];

/**
 * Button-slam celebration: a ground shockwave plus three firework bursts
 * from the pad. Reads from a top-down puzzle camera and from orbit.
 */
export class Celebration {
  constructor(scene) {
    this.scene = scene;
    this.active = false;
    this.t = 0;
    this.origin = new THREE.Vector3();
    this.count = 120;
    this.vel = Array.from({ length: this.count }, () => new THREE.Vector3());
    this.life = new Float32Array(this.count);
    this.maxLife = new Float32Array(this.count);
    this.needSecond = false;
    this.needThird = false;

    this.positions = new Float32Array(this.count * 3);
    this.colors = new Float32Array(this.count * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.2,
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.visible = false;
    this.points.frustumCulled = false;
    this.points.userData.skipRay = true;
    scene.add(this.points);

    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.05, 8, 48),
      new THREE.MeshBasicMaterial({
        color: 0xf3d56a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.ring.userData.skipRay = true;
    scene.add(this.ring);

    // The light stays in the scene at zero intensity. Toggling its visibility
    // would change the light count and force every material to recompile,
    // causing a hitch exactly when the button is slammed.
    this.light = new THREE.PointLight(0xffe08a, 0, 20, 2);
    scene.add(this.light);
  }

  burst(offset, n) {
    for (let i = 0; i < n; i++) {
      const id = offset + i;
      const theta = Math.random() * Math.PI * 2;
      const pitch = 0.35 + Math.random() * 1.05;
      const speed = 3.4 + Math.random() * 6.8;
      this.vel[id].set(Math.cos(theta) * Math.cos(pitch), Math.sin(pitch) + 0.45, Math.sin(theta) * Math.cos(pitch));
      this.vel[id].normalize().multiplyScalar(speed);
      const life = 0.65 + Math.random() * 0.75;
      this.life[id] = life;
      this.maxLife[id] = life;
      this.positions[id * 3] = this.origin.x;
      this.positions[id * 3 + 1] = this.origin.y + 0.18;
      this.positions[id * 3 + 2] = this.origin.z;
      const c = PALETTE[i % PALETTE.length];
      this.colors[id * 3] = c[0];
      this.colors[id * 3 + 1] = c[1];
      this.colors[id * 3 + 2] = c[2];
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  start(origin) {
    this.origin.copy(origin);
    this.active = true;
    this.t = 0;
    this.needSecond = true;
    this.needThird = true;
    this.points.visible = true;
    this.ring.visible = true;
    this.light.position.set(origin.x, origin.y + 0.7, origin.z);
    this.ring.position.set(origin.x, origin.y + 0.05, origin.z);
    this.ring.scale.setScalar(0.35);
    this.life.fill(0);
    this.burst(0, 40);
  }

  update(dt) {
    if (!this.active) return;
    this.t += dt;
    if (this.needSecond && this.t > 0.16) {
      this.burst(40, 40);
      this.needSecond = false;
    }
    if (this.needThird && this.t > 0.34) {
      this.burst(80, 40);
      this.needThird = false;
    }

    const pos = this.positions;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.vel[i].y -= 11 * dt;
      pos[i * 3] += this.vel[i].x * dt;
      pos[i * 3 + 1] += this.vel[i].y * dt;
      pos[i * 3 + 2] += this.vel[i].z * dt;
      const fade = Math.max(0, this.life[i] / this.maxLife[i]);
      const c = PALETTE[i % PALETTE.length];
      this.colors[i * 3] = c[0] * fade;
      this.colors[i * 3 + 1] = c[1] * fade;
      this.colors[i * 3 + 2] = c[2] * fade;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;

    const ringK = Math.min(1, this.t / 1.15);
    this.ring.scale.setScalar(0.35 + ringK * 4.6);
    this.ring.material.opacity = 0.8 * (1 - ringK);
    this.light.intensity = 5.2 * Math.max(0, 1 - this.t / 0.95);

    if (this.t > 2.2) this.reset();
  }

  reset() {
    this.active = false;
    this.t = 0;
    this.points.visible = false;
    this.ring.visible = false;
    this.light.intensity = 0;
    this.ring.material.opacity = 0;
  }

  dispose() {
    this.scene.remove(this.points);
    this.scene.remove(this.ring);
    this.scene.remove(this.light);
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
  }
}
