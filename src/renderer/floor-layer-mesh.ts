import * as THREE from 'three';
import { FLOOR_LAYER_META, type FloorLayerStore } from '../core/floor-layers';

/**
 * Renders thin 3D floor overlays (puddles, oil spills, cables, yellow tape, wet floor signs)
 * using pooled/cleanly-disposed meshes synced from FloorLayerStore.
 */
export class FloorLayerRenderer {
  private readonly group = new THREE.Group();
  private readonly cellMeshes = new Map<string, THREE.Object3D>();
  private readonly flatGeo = new THREE.BoxGeometry(0.92, 0.04, 0.92);
  private readonly cableGeo = new THREE.BoxGeometry(0.96, 0.06, 0.16);
  private readonly signGeo = new THREE.ConeGeometry(0.22, 0.55, 4);

  constructor(scene: THREE.Scene) {
    this.group.name = 'sst-floor-layers';
    scene.add(this.group);
  }

  sync(store: FloorLayerStore): void {
    const activeKeys = new Set<string>();

    for (const entry of store.values()) {
      const key = `${entry.wx},${entry.wy},${entry.wz}:${entry.kind}:${entry.hasWetSign ? 1 : 0}`;
      activeKeys.add(key);

      if (this.cellMeshes.has(key)) {
        continue;
      }

      const meta = FLOOR_LAYER_META[entry.kind];
      const obj = new THREE.Group();
      obj.position.set(entry.wx + 0.5, entry.wy + 1.02, entry.wz + 0.5);

      const isCable = entry.kind === 'loose_cable' || entry.kind === 'air_hose' || entry.kind === 'cable_cover';
      const baseMat = new THREE.MeshStandardMaterial({
        color: meta.colorHex,
        roughness: entry.kind === 'water_puddle' || entry.kind === 'oil_spill' ? 0.12 : 0.65,
        metalness: entry.kind === 'oil_spill' ? 0.35 : 0.05,
        transparent: entry.kind === 'water_puddle',
        opacity: entry.kind === 'water_puddle' ? 0.78 : 1.0
      });

      const baseMesh = new THREE.Mesh(isCable ? this.cableGeo : this.flatGeo, baseMat);
      baseMesh.castShadow = false;
      baseMesh.receiveShadow = true;
      obj.add(baseMesh);

      if (entry.hasWetSign || entry.kind === 'wet_floor_sign') {
        const signMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
        const signMesh = new THREE.Mesh(this.signGeo, signMat);
        signMesh.position.set(0.22, 0.28, 0.22);
        signMesh.rotation.y = Math.PI / 4;
        obj.add(signMesh);
      }

      this.group.add(obj);
      this.cellMeshes.set(key, obj);
    }

    for (const [key, obj] of this.cellMeshes) {
      if (!activeKeys.has(key)) {
        this.disposeObject(obj);
        this.group.remove(obj);
        this.cellMeshes.delete(key);
      }
    }
  }

  private disposeObject(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
        child.material.dispose();
      }
    });
  }

  dispose(): void {
    for (const obj of this.cellMeshes.values()) {
      this.disposeObject(obj);
      this.group.remove(obj);
    }
    this.cellMeshes.clear();
    this.flatGeo.dispose();
    this.cableGeo.dispose();
    this.signGeo.dispose();
    this.group.removeFromParent();
  }
}
