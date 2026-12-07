import * as THREE from 'three';
import type { ParticleEffectId } from '../core/interaction/interaction-engine';

const MAX_PARTICLES = 160;

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  age: number;
  life: number;
  r: number;
  g: number;
  b: number;
}

function createSoftParticleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.8)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
  }
  return new THREE.CanvasTexture(canvas);
}

/**
 * Single-draw-call pooled 3D particle system for water splashes, sparks,
 * absorbent granules, sprint dust, and success sparkles.
 */
export class ParticlePool {
  readonly points: THREE.Points;

  private readonly positions = new Float32Array(MAX_PARTICLES * 3);
  private readonly colors = new Float32Array(MAX_PARTICLES * 3);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.PointsMaterial;
  private readonly slots: ParticleSlot[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.slots.push({
        active: false,
        x: 0,
        y: -99,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 9.8,
        age: 0,
        life: 0.5,
        r: 1,
        g: 1,
        b: 1
      });
      this.positions[i * 3 + 1] = -99;
    }

    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    this.material = new THREE.PointsMaterial({
      size: 0.22,
      map: createSoftParticleTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = 'sst-particle-pool';
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  getActiveCount(): number {
    let n = 0;
    for (const s of this.slots) if (s.active) n++;
    return n;
  }

  emit(effect: ParticleEffectId, x: number, y: number, z: number): void {
    if (effect === 'none') return;

    const palette: Record<Exclude<ParticleEffectId, 'none'>, readonly [number, number, number, number, number]> = {
      water_splash: [0.22, 0.74, 0.97, 12, 7.5],
      oil_granules: [0.96, 0.62, 0.04, 14, 9.0],
      spark: [0.98, 0.80, 0.08, 12, 10.5],
      sprint_dust: [0.85, 0.87, 0.90, 5, 1.5],
      success_sparkle: [0.20, 0.83, 0.55, 14, -1.8],
      warning_puff: [0.94, 0.27, 0.27, 12, 2.0]
    };

    const [r, g, b, count, gravity] = palette[effect];
    for (let i = 0; i < count; i++) {
      const slot = this.slots[this.cursor]!;
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;

      const angle = Math.random() * Math.PI * 2;
      const spd = 0.6 + Math.random() * 1.9;
      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.28;
      slot.y = y + 0.12 + Math.random() * 0.18;
      slot.z = z + (Math.random() - 0.5) * 0.28;
      slot.vx = Math.cos(angle) * spd;
      slot.vy = effect === 'success_sparkle' ? 1.0 + Math.random() * 1.4 : 1.4 + Math.random() * 2.0;
      slot.vz = Math.sin(angle) * spd;
      slot.gravity = gravity;
      slot.age = 0;
      slot.life = 0.35 + Math.random() * 0.32;
      slot.r = r;
      slot.g = g;
      slot.b = b;
    }
  }

  update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const s = this.slots[i]!;
      if (!s.active) continue;
      dirty = true;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        this.positions[i * 3 + 1] = -99;
        continue;
      }

      s.vy -= s.gravity * dt;
      s.x += s.vx * dt;
      s.y = Math.max(11.02, s.y + s.vy * dt);
      s.z += s.vz * dt;

      const fade = 1 - s.age / s.life;
      this.positions[i * 3] = s.x;
      this.positions[i * 3 + 1] = s.y;
      this.positions[i * 3 + 2] = s.z;
      this.colors[i * 3] = s.r * fade;
      this.colors[i * 3 + 1] = s.g * fade;
      this.colors[i * 3 + 2] = s.b * fade;
    }

    if (dirty) {
      this.geometry.attributes.position!.needsUpdate = true;
      this.geometry.attributes.color!.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
    this.points.removeFromParent();
  }
}
