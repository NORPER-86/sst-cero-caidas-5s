import * as THREE from 'three';
import type { NpcState, NpcWorker } from '../core/npc/npc-system';
import { CharacterRig, type CharacterAnimState } from './character-rig';
import { HeldToolRenderer } from './held-tool-renderer';
import type { ModelCache } from './model-cache';

const MODEL_BY_VARIANT: Record<NpcWorker['modelVariant'], string> = {
  male_a: 'char_male_a.glb',
  male_b: 'char_male_b.glb',
  female_a: 'char_female_a.glb',
  female_b: 'char_female_b.glb'
};

interface NpcInstance {
  readonly rig: CharacterRig;
  readonly heldTool: HeldToolRenderer;
  readonly badgeSprite: THREE.Sprite;
  lastBadgeState: NpcState | null;
  smoothYaw: number;
}

const badgeTextureCache = new Map<string, THREE.CanvasTexture>();

function getBadgeTexture(state: NpcState): THREE.CanvasTexture {
  const key =
    state === 'fallen'
      ? 'fallen'
      : state === 'at_risk'
        ? 'at_risk'
        : state === 'recovering'
          ? 'recovering'
          : 'ok';
  const cached = badgeTextureCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 96, 96);

    const bg =
      key === 'fallen'
        ? '#ef4444'
        : key === 'at_risk'
          ? '#f59e0b'
          : key === 'recovering'
            ? '#3b82f6'
            : '#10b981';

    // White border + circular badge (Two Point style floating status icon)
    ctx.beginPath();
    ctx.arc(48, 48, 36, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(48, 48, 31, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const glyph =
      key === 'fallen' ? '!' : key === 'at_risk' ? '⚠' : key === 'recovering' ? '+' : '✓';
    ctx.fillText(glyph, 48, 50);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  badgeTextureCache.set(key, tex);
  return tex;
}

/**
 * Renders animated 3D coworker characters (Kenney skeletal rigs + SST helmet + vest)
 * with smooth movement, fall poses, and Two Point-style floating status icons.
 */
export class NpcRenderer {
  readonly group = new THREE.Group();
  private readonly instances = new Map<string, NpcInstance>();

  constructor(
    scene: THREE.Scene,
    private readonly modelCache: ModelCache
  ) {
    this.group.name = 'sst-npcs';
    scene.add(this.group);
  }

  sync(npcs: readonly NpcWorker[], dt = 1 / 60): void {
    const now = performance.now() * 0.004;

    for (const npc of npcs) {
      let entry = this.instances.get(npc.id);
      if (!entry) {
        const modelFile = MODEL_BY_VARIANT[npc.modelVariant] ?? 'char_male_a.glb';
        const rig = new CharacterRig(this.modelCache, modelFile, npc.vestColor, npc.helmetColor);
        const heldTool = new HeldToolRenderer(this.modelCache);
        rig.attachHeldTool(heldTool);
        if (npc.carrying && npc.carrying !== 'none') {
          heldTool.setState('hand', npc.carrying, 'clean');
        }
        const spriteMat = new THREE.SpriteMaterial({
          map: getBadgeTexture(npc.state),
          transparent: true,
          depthTest: true
        });
        const badgeSprite = new THREE.Sprite(spriteMat);
        badgeSprite.scale.set(0.62, 0.62, 1);
        badgeSprite.position.set(0, 2.15, 0);
        rig.group.add(badgeSprite);
        this.group.add(rig.group);

        entry = {
          rig,
          heldTool,
          badgeSprite,
          lastBadgeState: npc.state,
          smoothYaw: npc.yaw
        };
        this.instances.set(npc.id, entry);
      }

      entry.rig.group.position.set(npc.x, npc.y, npc.z);

      let diff = npc.yaw - entry.smoothYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      entry.smoothYaw += diff * Math.min(1, 12 * dt);
      entry.rig.group.rotation.y = entry.smoothYaw;

      const animState: CharacterAnimState =
        npc.state === 'fallen'
          ? 'fall'
          : npc.state === 'working'
            ? 'interact'
            : npc.state === 'recovering'
              ? 'idle'
              : 'walk';
      entry.rig.setState(animState);
      entry.rig.update(dt);

      if (entry.lastBadgeState !== npc.state) {
        entry.lastBadgeState = npc.state;
        entry.badgeSprite.material.map = getBadgeTexture(npc.state);
        entry.badgeSprite.material.needsUpdate = true;
      }

      // Gentle float & urgency pulse on badge
      const baseHeight = npc.state === 'fallen' ? 1.15 : 2.15;
      entry.badgeSprite.position.y = baseHeight + Math.sin(now + npc.x) * 0.06;
      const pulse =
        npc.state === 'fallen' || npc.state === 'at_risk'
          ? 0.68 + Math.sin(now * 2.4) * 0.08
          : 0.52;
      entry.badgeSprite.scale.set(pulse, pulse, 1);
    }
  }

  dispose(): void {
    for (const entry of this.instances.values()) {
      entry.badgeSprite.material.dispose();
      entry.heldTool.dispose();
      entry.rig.dispose();
    }
    this.instances.clear();
    for (const tex of badgeTextureCache.values()) {
      tex.dispose();
    }
    badgeTextureCache.clear();
    this.group.removeFromParent();
  }
}
