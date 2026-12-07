import * as THREE from 'three';

/**
 * Sleek pulsing ground selection tile highlight for 3/4 isometric interaction.
 */
export class BlockHighlight {
  readonly mesh: THREE.Group;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly fillGeo: THREE.PlaneGeometry;
  private readonly fillMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.Group();

    this.ringGeo = new THREE.RingGeometry(0.38, 0.48, 4);
    this.ringGeo.rotateZ(Math.PI / 4);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    });
    const ringMesh = new THREE.Mesh(this.ringGeo, this.ringMat);

    this.fillGeo = new THREE.PlaneGeometry(0.82, 0.82);
    this.fillGeo.rotateX(-Math.PI / 2);
    this.fillMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      depthWrite: false
    });
    const fillMesh = new THREE.Mesh(this.fillGeo, this.fillMat);

    this.mesh.add(fillMesh, ringMesh);
    this.mesh.visible = false;
    this.mesh.renderOrder = 10;
    scene.add(this.mesh);
  }

  setTarget(bx: number, by: number, bz: number): void {
    this.mesh.position.set(bx + 0.5, by + 1.03, bz + 0.5);
    const pulse = 0.96 + Math.sin(performance.now() * 0.008) * 0.05;
    this.mesh.scale.set(pulse, 1, pulse);
    this.mesh.visible = true;
  }

  clearTarget(): void {
    this.mesh.visible = false;
  }

  dispose(): void {
    this.ringGeo.dispose();
    this.ringMat.dispose();
    this.fillGeo.dispose();
    this.fillMat.dispose();
    this.mesh.removeFromParent();
  }
}
