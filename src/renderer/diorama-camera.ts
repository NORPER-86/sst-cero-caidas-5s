import * as THREE from 'three';

export const DIORAMA_DEFAULT_DISTANCE = 11.8;
export const DIORAMA_MIN_DISTANCE = 7.5;
export const DIORAMA_MAX_DISTANCE = 17.5;
export const DIORAMA_PITCH_RAD = (46 * Math.PI) / 180;

/**
 * Smooth 3/4 isometric-style follow camera (Two Point Hospital style)
 * with 90-degree snap rotation, smooth damping, zoom, and floor raycasting.
 */
export class DioramaCameraController {
  private readonly targetPos = new THREE.Vector3();
  private readonly currentLookAt = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -11);

  private yawIndex = 0; // 0..3 => -135°, -45°, 45°, 135°
  private currentYaw = -Math.PI * 0.75;
  private targetYaw = -Math.PI * 0.75;
  private distance = DIORAMA_DEFAULT_DISTANCE;
  private targetDistance = DIORAMA_DEFAULT_DISTANCE;
  private shakeTimer = 0;
  private shakeMagnitude = 0;
  private inspectPulseTimer = 0;
  private initialized = false;

  constructor(private readonly camera: THREE.PerspectiveCamera, floorSurfaceY = 11) {
    this.camera.fov = 42;
    this.camera.updateProjectionMatrix();
    this.floorPlane.constant = -floorSurfaceY;
  }

  rotate90(step: 1 | -1): void {
    this.yawIndex = (this.yawIndex + step + 4) % 4;
    this.targetYaw += step * (Math.PI * 0.5);
  }

  zoomBy(deltaY: number): void {
    const step = Math.sign(deltaY) * 1.1;
    this.targetDistance = Math.max(
      DIORAMA_MIN_DISTANCE,
      Math.min(DIORAMA_MAX_DISTANCE, this.targetDistance + step)
    );
  }

  triggerImpact(magnitude = 0.35, durationSec = 0.45): void {
    this.shakeMagnitude = magnitude;
    this.shakeTimer = durationSec;
  }

  pulseInspect(durationSec = 0.55): void {
    this.inspectPulseTimer = durationSec;
  }

  getMovementYaw(): number {
    // Player forward should point into the screen away from the camera
    return this.currentYaw;
  }

  getViewForwardXZ(): readonly [number, number] {
    return [-Math.sin(this.currentYaw), -Math.cos(this.currentYaw)];
  }

  snapTo(x: number, y: number, z: number): void {
    this.targetPos.set(x, y + 0.85, z);
    this.currentLookAt.copy(this.targetPos);
    this.initialized = true;
    this.applyCameraTransform(0);
  }

  update(x: number, y: number, z: number, dt: number): void {
    this.targetPos.set(x, y + 0.85, z);
    if (!this.initialized) {
      this.currentLookAt.copy(this.targetPos);
      this.initialized = true;
    }

    const posAlpha = 1 - Math.exp(-8.5 * dt);
    const rotAlpha = 1 - Math.exp(-10.0 * dt);
    this.currentLookAt.lerp(this.targetPos, posAlpha);
    this.currentYaw += (this.targetYaw - this.currentYaw) * rotAlpha;
    this.distance += (this.targetDistance - this.distance) * rotAlpha;

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.inspectPulseTimer > 0) {
      this.inspectPulseTimer = Math.max(0, this.inspectPulseTimer - dt);
    }

    this.applyCameraTransform(dt);
  }

  private applyCameraTransform(_dt: number): void {
    const inspectZoom = this.inspectPulseTimer > 0 ? Math.sin((this.inspectPulseTimer / 0.55) * Math.PI) * 1.15 : 0;
    const effectiveDist = Math.max(DIORAMA_MIN_DISTANCE - 0.5, this.distance - inspectZoom);
    const horizDist = Math.cos(DIORAMA_PITCH_RAD) * effectiveDist;
    const vertDist = Math.sin(DIORAMA_PITCH_RAD) * effectiveDist;

    // Camera sits behind currentYaw direction looking toward currentLookAt
    const offsetX = Math.sin(this.currentYaw) * horizDist;
    const offsetZ = Math.cos(this.currentYaw) * horizDist;

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      const decay = this.shakeTimer / 0.45;
      shakeX = Math.sin(performance.now() * 0.05) * this.shakeMagnitude * decay;
      shakeY = Math.cos(performance.now() * 0.06) * this.shakeMagnitude * 0.6 * decay;
    }

    this.camera.position.set(
      this.currentLookAt.x + offsetX + shakeX,
      this.currentLookAt.y + vertDist + shakeY,
      this.currentLookAt.z + offsetZ
    );
    this.camera.lookAt(this.currentLookAt);
  }

  /**
   * Intersects pointer screen coordinates (clientX, clientY) against the playable floor plane (y = 11)
   * and returns the world intersection + integer cell (wx, wz).
   */
  pickFloorCell(
    clientX: number,
    clientY: number,
    viewportWidth: number,
    viewportHeight: number
  ): { x: number; z: number; wx: number; wz: number } | null {
    if (viewportWidth <= 0 || viewportHeight <= 0) {
      return null;
    }
    const ndc = new THREE.Vector2(
      (clientX / viewportWidth) * 2 - 1,
      -(clientY / viewportHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.floorPlane, hit)) {
      return null;
    }
    return {
      x: hit.x,
      z: hit.z,
      wx: Math.floor(hit.x),
      wz: Math.floor(hit.z)
    };
  }
}
