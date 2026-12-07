import * as THREE from 'three';
import type { GridCell } from '../core/npc/pathfinding';

export interface CompletedTapeLoop {
  readonly posts: readonly GridCell[];
  readonly valid: boolean;
}

/**
 * Renders interactive 5S yellow-and-black perimeter tape posts and tensioned ribbons
 * in 3D, with live hover preview and valid/invalid top indicator caps.
 */
export class TapePerimeterRenderer {
  readonly group = new THREE.Group();
  private readonly postGeo = new THREE.CylinderGeometry(0.055, 0.07, 0.85, 8);
  private readonly capGeo = new THREE.SphereGeometry(0.075, 8, 6);
  private readonly postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 });
  private readonly tapeMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0x854d0e,
    emissiveIntensity: 0.25,
    roughness: 0.35
  });
  private readonly activeCapMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  private readonly validCapMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  private readonly invalidCapMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  private readonly previewMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.55
  });

  private readonly activeGroup = new THREE.Group();
  private readonly completedGroup = new THREE.Group();
  private lastSignature = '';

  constructor(scene: THREE.Scene) {
    this.group.name = 'sst-tape-perimeters';
    this.group.add(this.completedGroup, this.activeGroup);
    scene.add(this.group);
  }

  syncActive(
    posts: readonly GridCell[],
    hoverCell: GridCell | null,
    floorY: number,
    showPreview: boolean
  ): void {
    const sig = `${posts.map((p) => `${p.x},${p.z}`).join(';')}|${hoverCell ? `${hoverCell.x},${hoverCell.z}` : ''}|${showPreview ? 1 : 0}`;
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    this.clearChildren(this.activeGroup);
    const y = floorY + 1.0;

    for (let i = 0; i < posts.length; i++) {
      const p = posts[i]!;
      this.addPost(this.activeGroup, p.x + 0.5, y, p.z + 0.5, this.activeCapMat);
      if (i > 0) {
        const prev = posts[i - 1]!;
        this.addRibbon(this.activeGroup, prev.x + 0.5, y + 0.62, prev.z + 0.5, p.x + 0.5, p.z + 0.5, this.tapeMat);
      }
    }

    if (showPreview && posts.length > 0 && hoverCell) {
      const last = posts[posts.length - 1]!;
      if (last.x !== hoverCell.x || last.z !== hoverCell.z) {
        this.addRibbon(
          this.activeGroup,
          last.x + 0.5,
          y + 0.62,
          last.z + 0.5,
          hoverCell.x + 0.5,
          hoverCell.z + 0.5,
          this.previewMat
        );
      }
    }
  }

  addCompletedLoop(loop: CompletedTapeLoop, floorY: number): void {
    const y = floorY + 1.0;
    const capMat = loop.valid ? this.validCapMat : this.invalidCapMat;
    for (let i = 0; i < loop.posts.length; i++) {
      const p1 = loop.posts[i]!;
      const p2 = loop.posts[(i + 1) % loop.posts.length]!;
      this.addPost(this.completedGroup, p1.x + 0.5, y, p1.z + 0.5, capMat);
      this.addRibbon(this.completedGroup, p1.x + 0.5, y + 0.62, p1.z + 0.5, p2.x + 0.5, p2.z + 0.5, this.tapeMat);
    }
  }

  clearAll(): void {
    this.lastSignature = '';
    this.clearChildren(this.activeGroup);
    this.clearChildren(this.completedGroup);
  }

  private addPost(parent: THREE.Group, x: number, y: number, z: number, capMat: THREE.Material): void {
    const post = new THREE.Mesh(this.postGeo, this.postMat);
    post.position.set(x, y + 0.425, z);
    parent.add(post);

    const cap = new THREE.Mesh(this.capGeo, capMat);
    cap.position.set(x, y + 0.88, z);
    parent.add(cap);
  }

  private addRibbon(
    parent: THREE.Group,
    x1: number,
    y: number,
    z1: number,
    x2: number,
    z2: number,
    mat: THREE.Material
  ): void {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;

    const geo = new THREE.BoxGeometry(0.05, 0.08, len);
    const ribbon = new THREE.Mesh(geo, mat);
    ribbon.position.set((x1 + x2) * 0.5, y, (z1 + z2) * 0.5);
    ribbon.rotation.y = Math.atan2(dx, dz);
    ribbon.userData['ownedGeo'] = true;
    parent.add(ribbon);
  }

  private clearChildren(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0]!;
      group.remove(child);
      if (child instanceof THREE.Mesh && child.userData['ownedGeo']) {
        child.geometry.dispose();
      }
    }
  }

  dispose(): void {
    this.clearAll();
    this.postGeo.dispose();
    this.capGeo.dispose();
    this.postMat.dispose();
    this.tapeMat.dispose();
    this.activeCapMat.dispose();
    this.validCapMat.dispose();
    this.invalidCapMat.dispose();
    this.previewMat.dispose();
    this.group.removeFromParent();
  }
}
