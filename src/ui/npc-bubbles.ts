import * as THREE from 'three';
import type { FloorLayerStore } from '../core/floor-layers';
import type { NpcWorker } from '../core/npc/npc-system';

const MAX_BUBBLES = 4;

/**
 * Pool of 4 projected DOM speech bubbles above NPCs for live SST reactions
 * without adding any WebGL draw calls.
 */
export class NpcSpeechBubbles {
  private readonly layer: HTMLDivElement;
  private readonly pool: HTMLDivElement[] = [];
  private readonly tmpVec = new THREE.Vector3();

  constructor() {
    this.layer = document.createElement('div');
    this.layer.className = 'sst-npc-bubble-layer';
    for (let i = 0; i < MAX_BUBBLES; i++) {
      const el = document.createElement('div');
      el.className = 'sst-npc-bubble hidden';
      this.layer.appendChild(el);
      this.pool.push(el);
    }
    document.body.appendChild(this.layer);
  }

  update(
    npcs: readonly NpcWorker[],
    floors: FloorLayerStore,
    camera: THREE.Camera,
    viewportW: number,
    viewportH: number,
    hidden: boolean
  ): void {
    if (hidden || viewportW <= 0 || viewportH <= 0) {
      for (const el of this.pool) el.classList.add('hidden');
      return;
    }

    let used = 0;
    for (const npc of npcs) {
      if (used >= MAX_BUBBLES) break;

      let text = '';
      let tone = 'info';

      if (npc.state === 'fallen') {
        text = '¡Me resbalé! Reporta o controla el piso';
        tone = 'danger';
      } else if (npc.state === 'at_risk') {
        text = '¡Cuidado, piso peligroso!';
        tone = 'warning';
      } else if (npc.state === 'recovering') {
        text = '¡Gracias! Revisando el área';
        tone = 'success';
      } else {
        // Check if a wet sign or tape is within 2m of NPC
        const ncx = Math.floor(npc.x);
        const ncz = Math.floor(npc.z);
        for (let dz = -1; dz <= 1 && !text; dz++) {
          for (let dx = -1; dx <= 1 && !text; dx++) {
            const e = floors.getAt(ncx + dx, 10, ncz + dz);
            if (e && (e.hasWetSign || e.kind === 'wet_floor_sign')) {
              text = 'Rodeando zona señalizada ✓';
              tone = 'success';
            }
          }
        }
      }

      if (!text) continue;

      this.tmpVec.set(npc.x, npc.y + 2.3, npc.z).project(camera);
      if (this.tmpVec.z > 1) continue;

      const sx = (this.tmpVec.x * 0.5 + 0.5) * viewportW;
      const sy = (-this.tmpVec.y * 0.5 + 0.5) * viewportH;
      if (sx < 40 || sx > viewportW - 40 || sy < 50 || sy > viewportH - 80) continue;

      const el = this.pool[used++]!;
      el.textContent = text;
      el.className = `sst-npc-bubble sst-npc-bubble-${tone}`;
      el.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, -100%)`;
    }

    for (let i = used; i < MAX_BUBBLES; i++) {
      this.pool[i]!.classList.add('hidden');
    }
  }

  dispose(): void {
    this.layer.remove();
  }
}
