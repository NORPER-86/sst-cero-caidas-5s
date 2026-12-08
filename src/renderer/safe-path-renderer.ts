import * as THREE from 'three';
import type { SafeDepositRoute } from '../core/world/safe-pathfinder';

const MAX_PATH_MARKERS = 96;

/**
 * Renders an emerald-green safe-walk floor path and a pulsing destination beacon
 * whenever the player is carrying an object to a shelf or Res. 2184 bin.
 */
export class SafePathRenderer {
  readonly group = new THREE.Group();
  private readonly dotsMesh: THREE.InstancedMesh;
  private readonly ringMesh: THREE.Mesh;
  private readonly beaconMesh: THREE.Mesh;
  private readonly dummy = new THREE.Object3D();
  private readonly dotMat: THREE.MeshStandardMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly beaconMat: THREE.MeshStandardMaterial;

  private activeRoute: SafeDepositRoute | null = null;
  private floorY = 0;

  constructor() {
    this.group.name = 'SafePathGuide';
    this.group.visible = false;

    const dotGeo = new THREE.CylinderGeometry(0.16, 0.19, 0.03, 12);
    this.dotMat = new THREE.MeshStandardMaterial({
      color: 0x059669,
      emissive: 0x10b981,
      emissiveIntensity: 0.75,
      roughness: 0.35
    });
    this.dotsMesh = new THREE.InstancedMesh(dotGeo, this.dotMat, MAX_PATH_MARKERS);
    this.dotsMesh.count = 0;
    this.dotsMesh.frustumCulled = false;
    this.group.add(this.dotsMesh);

    const ringGeo = new THREE.RingGeometry(0.32, 0.48, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0x059669,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide
    });
    this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
    this.group.add(this.ringMesh);

    const beaconGeo = new THREE.ConeGeometry(0.24, 0.45, 4);
    beaconGeo.rotateX(Math.PI);
    this.beaconMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x34d399,
      emissiveIntensity: 0.85,
      roughness: 0.25
    });
    this.beaconMesh = new THREE.Mesh(beaconGeo, this.beaconMat);
    this.group.add(this.beaconMesh);
  }

  setRoute(route: SafeDepositRoute | null, floorY: number): void {
    this.activeRoute = route;
    this.floorY = floorY;

    if (!route) {
      this.group.visible = false;
      this.dotsMesh.count = 0;
      return;
    }

    this.group.visible = true;
    const y = floorY + 1 + 0.025;
    const path = route.path;
    const count = Math.min(path.length, MAX_PATH_MARKERS);
    for (let i = 0; i < count; i++) {
      const cell = path[i]!;
      this.dummy.position.set(cell.x + 0.5, y, cell.z + 0.5);
      const isLast = i === count - 1;
      const s = isLast ? 1.25 : 0.9;
      this.dummy.scale.set(s, 1, s);
      this.dummy.updateMatrix();
      this.dotsMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.dotsMesh.count = count;
    this.dotsMesh.instanceMatrix.needsUpdate = true;

    this.ringMesh.position.set(route.destinationCell.x + 0.5, y + 0.01, route.destinationCell.z + 0.5);
    this.beaconMesh.position.set(
      route.anchorBlockCell.x + 0.5,
      floorY + 2.55,
      route.anchorBlockCell.z + 0.5
    );
  }

  update(nowSec: number): void {
    if (!this.group.visible || !this.activeRoute) return;

    const pulse = 1 + Math.sin(nowSec * 5.2) * 0.14;
    this.ringMesh.scale.set(pulse, 1, pulse);
    this.ringMat.opacity = this.activeRoute.isAtDestination ? 0.95 : 0.72;

    this.beaconMesh.position.y = this.floorY + 2.55 + Math.sin(nowSec * 4.5) * 0.14;
    this.beaconMesh.rotation.y = nowSec * 1.8;

    this.dotMat.emissiveIntensity = 0.65 + Math.sin(nowSec * 4.0) * 0.2;
  }

  dispose(): void {
    this.dotsMesh.geometry.dispose();
    this.dotMat.dispose();
    this.ringMesh.geometry.dispose();
    this.ringMat.dispose();
    this.beaconMesh.geometry.dispose();
    this.beaconMat.dispose();
  }
}
