import * as THREE from 'three';

export class BlockHighlight {
  readonly lineSegments: THREE.LineSegments;
  private readonly geometry: THREE.EdgesGeometry;
  private readonly material: THREE.LineBasicMaterial;

  constructor(scene: THREE.Scene) {
    const box = new THREE.BoxGeometry(1.004, 1.004, 1.004);
    this.geometry = new EdgesGeometryWithDispose(box);
    box.dispose();

    this.material = new THREE.LineBasicMaterial({
      color: 0x101418,
      transparent: true,
      opacity: 0.78
    });

    this.lineSegments = new THREE.LineSegments(this.geometry, this.material);
    this.lineSegments.visible = false;
    this.lineSegments.renderOrder = 10;
    scene.add(this.lineSegments);
  }

  setTarget(bx: number, by: number, bz: number): void {
    this.lineSegments.position.set(bx + 0.5, by + 0.5, bz + 0.5);
    this.lineSegments.visible = true;
  }

  clearTarget(): void {
    this.lineSegments.visible = false;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

class EdgesGeometryWithDispose extends THREE.EdgesGeometry {}
