import * as THREE from 'three';
import type { HeldToolRenderer } from './held-tool-renderer';
import type { ModelCache } from './model-cache';

export type CharacterAnimState = 'idle' | 'walk' | 'sprint' | 'jump' | 'fall' | 'interact';

const CLIP_CANDIDATES: Record<CharacterAnimState, readonly string[]> = {
  idle: ['idle'],
  walk: ['walk'],
  sprint: ['sprint', 'walk'],
  jump: ['jump', 'idle'],
  fall: ['die', 'fall'],
  interact: ['interact-right', 'pick-up', 'idle']
};

let sharedShadowTexture: THREE.CanvasTexture | null = null;

function getContactShadowTexture(): THREE.CanvasTexture {
  if (sharedShadowTexture) return sharedShadowTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.42)');
    grad.addColorStop(0.65, 'rgba(15, 23, 42, 0.16)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  sharedShadowTexture = new THREE.CanvasTexture(canvas);
  return sharedShadowTexture;
}

/**
 * Animated Kenney mini-character rig with SST helmet + high-vis vest attachments
 * and soft ground contact shadow.
 */
export class CharacterRig {
  readonly group = new THREE.Group();

  private mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private activeAction: THREE.AnimationAction | null = null;
  private currentAnim: CharacterAnimState = 'idle';
  private interactTimer = 0;
  private squashTimer = 0;
  private squashTargetY = 1;
  private squashTargetXZ = 1;
  private loaded = false;
  private heldTool: HeldToolRenderer | null = null;
  private characterRoot: THREE.Object3D | null = null;

  constructor(
    private readonly modelCache: ModelCache,
    private readonly modelFile: string,
    private readonly vestColor: number,
    private readonly helmetColor: number
  ) {
    // Ground contact shadow disc so character feels solidly anchored
    const shadowGeo = new THREE.PlaneGeometry(0.92, 0.92);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      depthWrite: false
    });
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.position.y = 0.015;
    this.group.add(shadowDisc);

    void this.initAsync();
  }

  private async initAsync(): Promise<void> {
    try {
      const [{ root, animations }, helmetGroup, vestGroup] = await Promise.all([
        this.modelCache.instantiateCharacter(this.modelFile),
        this.modelCache.cloneStaticModel('sst_helmet.glb'),
        this.modelCache.cloneStaticModel('sst_vest.glb')
      ]);

      // Scale character cleanly to ~1.65m worker height
      root.scale.setScalar(2.45);
      this.characterRoot = root;
      this.group.add(root);
      if (this.heldTool) {
        this.heldTool.attachToCharacter(root);
      }

      // Tint helmet & vest materials cleanly
      helmetGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
          obj.castShadow = false;
          const mat = obj.material.clone();
          if (mat instanceof THREE.MeshStandardMaterial && mat.name.includes('Helmet')) {
            mat.color.setHex(this.helmetColor);
          }
          obj.material = mat;
        }
      });

      vestGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
          obj.castShadow = false;
          const mat = obj.material.clone();
          if (mat instanceof THREE.MeshStandardMaterial && mat.name.includes('Vest')) {
            mat.color.setHex(this.vestColor);
          }
          obj.material = mat;
        }
      });

      const headBone = root.getObjectByName('head');
      if (headBone) {
        helmetGroup.position.set(0, 0.222, 0);
        helmetGroup.scale.setScalar(1.26);
        headBone.add(helmetGroup);
      }
      const torsoBone = root.getObjectByName('torso');
      if (torsoBone) {
        vestGroup.position.set(0, 0.0, 0);
        torsoBone.add(vestGroup);
      }

      const mixer = new THREE.AnimationMixer(root);
      this.mixer = mixer;
      for (const clip of animations) {
        const action = mixer.clipAction(clip);
        if (clip.name === 'die' || clip.name === 'fall') {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        }
        this.actions.set(clip.name, action);
      }

      this.loaded = true;
      this.playState(this.currentAnim, true);
    } catch (err) {
      console.error('CharacterRig failed loading:', err);
    }
  }

  attachHeldTool(heldTool: HeldToolRenderer): void {
    this.heldTool = heldTool;
    if (this.characterRoot) {
      heldTool.attachToCharacter(this.characterRoot);
    }
  }

  triggerSquash(scaleXZ: number, scaleY: number, durationSec = 0.22): void {
    this.squashTargetXZ = scaleXZ;
    this.squashTargetY = scaleY;
    this.squashTimer = durationSec;
  }

  triggerInteract(duration = 0.5): void {
    this.interactTimer = duration;
    this.playState('interact', false);
  }

  setState(state: CharacterAnimState): void {
    if (this.interactTimer > 0 && state !== 'fall') {
      return;
    }
    this.playState(state, false);
  }

  private playState(state: CharacterAnimState, force: boolean): void {
    if (!force && this.currentAnim === state) {
      return;
    }
    this.currentAnim = state;
    if (!this.loaded) return;

    const candidates = CLIP_CANDIDATES[state];
    let nextAction: THREE.AnimationAction | undefined;
    for (const c of candidates) {
      nextAction = this.actions.get(c);
      if (nextAction) break;
    }
    if (!nextAction || nextAction === this.activeAction) {
      return;
    }

    nextAction.reset();
    nextAction.play();
    if (this.activeAction) {
      this.activeAction.crossFadeTo(nextAction, 0.16, true);
    }
    this.activeAction = nextAction;
  }

  update(dt: number): void {
    if (this.interactTimer > 0) {
      this.interactTimer = Math.max(0, this.interactTimer - dt);
    }
    if (this.squashTimer > 0) {
      this.squashTimer = Math.max(0, this.squashTimer - dt);
      const t = this.squashTimer / 0.22;
      const xz = 1 + (this.squashTargetXZ - 1) * t;
      const y = 1 + (this.squashTargetY - 1) * t;
      this.group.scale.set(xz, y, xz);
    } else if (this.group.scale.y !== 1) {
      this.group.scale.set(1, 1, 1);
    }
    if (this.heldTool) {
      this.heldTool.update(dt);
    }
    if (this.mixer) {
      this.mixer.update(dt);
    }
  }

  dispose(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
    }
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (obj.material instanceof THREE.Material) {
          obj.material.dispose();
        }
      }
    });
    this.group.removeFromParent();
  }
}
