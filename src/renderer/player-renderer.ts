import * as THREE from 'three';
import { CharacterRig, type CharacterAnimState } from './character-rig';
import type { ModelCache } from './model-cache';

/**
 * Renders the player's own 3D animated worker avatar (SURA teal vest + white helmet)
 * for the 3/4 diorama perspective.
 */
export class PlayerRenderer {
  private readonly rig: CharacterRig;
  private facingYaw = 0;

  get group(): THREE.Group {
    return this.rig.group;
  }

  constructor(scene: THREE.Scene, modelCache: ModelCache) {
    this.rig = new CharacterRig(modelCache, 'char_male_a.glb', 0x0d9488, 0xffffff);
    this.rig.group.name = 'sst-player-avatar';
    scene.add(this.rig.group);
  }

  triggerToolUse(): void {
    this.rig.triggerInteract(0.45);
  }

  sync(
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
    onGround: boolean,
    isSprinting: boolean,
    isFallen: boolean,
    dt: number
  ): void {
    this.rig.group.position.set(x, y, z);

    const speed = Math.hypot(vx, vz);
    if (speed > 0.25 && !isFallen) {
      const targetYaw = Math.atan2(vx, vz);
      let diff = targetYaw - this.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.facingYaw += diff * Math.min(1, 14 * dt);
    }
    this.rig.group.rotation.y = this.facingYaw;

    let anim: CharacterAnimState = 'idle';
    if (isFallen) {
      anim = 'fall';
    } else if (!onGround) {
      anim = 'jump';
    } else if (speed > 5.8 || (isSprinting && speed > 1.2)) {
      anim = 'sprint';
    } else if (speed > 0.3) {
      anim = 'walk';
    }

    this.rig.setState(anim);
    this.rig.update(dt);
  }

  dispose(): void {
    this.rig.dispose();
  }
}
