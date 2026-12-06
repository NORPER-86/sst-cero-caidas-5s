import { describe, expect, it } from 'vitest';
import { FloorLayerStore } from '../../src/core/floor-layers';
import { SST_MISSIONS, getShuffledChallenge } from '../../src/core/missions/mission-engine';
import { createDefaultNpcs, stepNpcs } from '../../src/core/npc/npc-system';
import { Mulberry32 } from '../../src/core/rng';

describe('SST Missions and NPC System', () => {
  it('provides 4 missions and deterministic challenge option shuffling', () => {
    expect(SST_MISSIONS).toHaveLength(4);
    const c1 = getShuffledChallenge('ch-bodega', 12345);
    const c2 = getShuffledChallenge('ch-bodega', 12345);
    expect(c1?.options.map((o) => o.id)).toEqual(c2?.options.map((o) => o.id));
    expect(c1?.options.some((o) => o.isCorrect)).toBe(true);
  });

  it('moves NPCs along waypoints and detects fall on uncontrolled hazard', () => {
    const npcs = createDefaultNpcs();
    const floors = new FloorLayerStore();
    floors.set({
      id: 'h-test',
      wx: Math.floor(npcs[0]!.x),
      wy: 10,
      wz: Math.floor(npcs[0]!.z),
      kind: 'oil_spill',
      inspected: true,
      controlled: false,
      sourceControlled: false,
      hasWetSign: false,
      zone: 'bodega'
    });

    const rng = new Mulberry32(1);
    let fell = false;
    for (let i = 0; i < 60; i++) {
      const outcome = stepNpcs(npcs, floors, 0.25, rng);
      if (outcome.fallenNpc) {
        fell = true;
        expect(outcome.fallenNpc.hazardInspected).toBe(true);
        break;
      }
    }
    expect(fell).toBe(true);
  });
});
