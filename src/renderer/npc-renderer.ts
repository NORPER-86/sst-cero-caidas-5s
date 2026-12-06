import * as THREE from 'three';
import type { NpcWorker } from '../core/npc/npc-system';

/**
 * Renders stylized 3D coworker characters (hard hat, high-vis vest, torso, legs)
 * with smooth movement and visible fall/recovery poses.
 */
export class NpcRenderer {
  private readonly group = new THREE.Group();
  private readonly meshes = new Map<string, THREE.Group>();

  constructor(scene: THREE.Scene) {
    this.group.name = 'sst-npcs';
    scene.add(this.group);
  }

  sync(npcs: readonly NpcWorker[]): void {
    for (const npc of npcs) {
      let charGroup = this.meshes.get(npc.id);
      if (!charGroup) {
        charGroup = this.createWorkerMesh(npc.vestColor);
        this.group.add(charGroup);
        this.meshes.set(npc.id, charGroup);
      }

      charGroup.position.set(npc.x, npc.y, npc.z);
      charGroup.rotation.y = npc.yaw;

      if (npc.state === 'fallen') {
        charGroup.rotation.x = Math.PI / 2;
        charGroup.position.y = npc.y + 0.25;
      } else {
        charGroup.rotation.x = 0;
        const bob = Math.sin(performance.now() * 0.008 + npc.x) * 0.04;
        charGroup.position.y = npc.y + Math.abs(bob);
      }
    }
  }

  private createWorkerMesh(vestColor: number): THREE.Group {
    const g = new THREE.Group();

    const legs = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.72, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.8 })
    );
    legs.position.y = 0.36;
    legs.castShadow = true;

    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.62, 0.3),
      new THREE.MeshStandardMaterial({ color: vestColor, roughness: 0.5 })
    );
    torso.position.y = 1.03;
    torso.castShadow = true;

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.34, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.7 })
    );
    head.position.y = 1.52;
    head.castShadow = true;

    const helmet = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.16, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 })
    );
    helmet.position.y = 1.72;
    helmet.castShadow = true;

    g.add(legs, torso, head, helmet);
    return g;
  }

  dispose(): void {
    for (const g of this.meshes.values()) {
      g.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.geometry.dispose();
          if (c.material instanceof THREE.Material) {
            c.material.dispose();
          }
        }
      });
    }
    this.meshes.clear();
    this.group.removeFromParent();
  }
}
