import { describe, expect, it } from 'vitest';
import { FloorLayerStore } from '../../src/core/floor-layers';
import { createDefaultNpcs, NPC_FLOOR_Y, stepNpcs } from '../../src/core/npc/npc-system';
import { Mulberry32 } from '../../src/core/rng';
import { buildCompanyFacility, FACILITY_FLOOR_Y } from '../../src/core/scene-loader';
import {
  applySstToolInteractive,
  MOP_WASH_STATION_POS
} from '../../src/core/tools/tool-belt';
import { WorldStore } from '../../src/core/world-store';
import { VoxelChunk } from '../../src/core/chunk';
import { CHUNK_VOLUME } from '../../src/core/coords';

function createFacilityWorld(): { world: WorldStore; floors: FloorLayerStore } {
  const world = new WorldStore();
  for (let cz = -1; cz <= 2; cz++) {
    for (let cx = -1; cx <= 2; cx++) {
      const vox = new Uint8Array(CHUNK_VOLUME);
      world.setChunk(new VoxelChunk(cx, cz, vox));
    }
  }
  const floors = new FloorLayerStore();
  buildCompanyFacility(world, floors, 20260420, false);
  return { world, floors };
}

describe('Phase 2: Progressive Mop, Oil Contamination Penalty & NPC Detours', () => {
  it('allows mopping oil spill, penalizes health/score, damages mop, and requires wash station remediation', () => {
    const store = new FloorLayerStore();
    store.set({
      id: 'h-oil',
      wx: 25,
      wy: FACILITY_FLOOR_Y,
      wz: 22,
      kind: 'oil_spill',
      inspected: false,
      controlled: false,
      sourceControlled: false,
      hasWetSign: false,
      zone: 'taller'
    });

    const badMop = applySstToolInteractive('mop', store, 25, FACILITY_FLOOR_Y, 22, 'taller', 'clean');
    expect(badMop.applied).toBe(true);
    expect(badMop.pointsDelta).toBeLessThan(0);
    expect(badMop.healthDelta).toBeLessThan(0);
    expect(badMop.nextMopCondition).toBe('oil_contaminated');
    expect(badMop.whyReason).toBeTruthy();
    expect(badMop.extraTask).toBeTruthy();
    expect(store.getAt(25, FACILITY_FLOOR_Y, 22)?.smearedByMop).toBe(true);

    // Using contaminated mop on water puddle is rejected/penalized until washed
    store.set({
      id: 'h-water',
      wx: -5,
      wy: FACILITY_FLOOR_Y,
      wz: 5,
      kind: 'water_puddle',
      inspected: true,
      controlled: false,
      sourceControlled: true,
      hasWetSign: true,
      zone: 'induccion'
    });
    const blocked = applySstToolInteractive('mop', store, -5, FACILITY_FLOOR_Y, 5, 'induccion', 'oil_contaminated');
    expect(blocked.healthDelta).toBeLessThan(0);
    expect(blocked.nextMopCondition).toBe('oil_contaminated');

    // Washing at Mop Station restores mop to clean
    const [wx, wz] = MOP_WASH_STATION_POS;
    const washed = applySstToolInteractive('mop', store, wx, FACILITY_FLOOR_Y, wz, 'induccion', 'oil_contaminated');
    expect(washed.applied).toBe(true);
    expect(washed.nextMopCondition).toBe('clean');
    expect(washed.pointsDelta).toBeGreaterThan(0);
  });

  it('requires 3 progressive mop sweeps to fully dry a water puddle', () => {
    const store = new FloorLayerStore();
    store.set({
      id: 'h-water',
      wx: -5,
      wy: FACILITY_FLOOR_Y,
      wz: 5,
      kind: 'water_puddle',
      inspected: true,
      controlled: false,
      sourceControlled: true,
      hasWetSign: true,
      zone: 'induccion'
    });

    const p1 = applySstToolInteractive('mop', store, -5, FACILITY_FLOOR_Y, 5, 'induccion', 'clean');
    expect(p1.hazardResolvedId).toBeUndefined();
    expect(store.getAt(-5, FACILITY_FLOOR_Y, 5)?.remainingVolume).toBeCloseTo(0.64, 2);

    const p2 = applySstToolInteractive('mop', store, -5, FACILITY_FLOOR_Y, 5, 'induccion', 'clean');
    expect(p2.hazardResolvedId).toBeUndefined();
    expect(store.getAt(-5, FACILITY_FLOOR_Y, 5)?.remainingVolume).toBeCloseTo(0.28, 2);

    const p3 = applySstToolInteractive('mop', store, -5, FACILITY_FLOOR_Y, 5, 'induccion', 'clean');
    expect(p3.hazardResolvedId).toBe('h-water');
    expect(store.getAt(-5, FACILITY_FLOOR_Y, 5)).toBeUndefined();
  });

  it('neutralizes oil spills in 2 steps with granular absorbent + source drip tray', () => {
    const store = new FloorLayerStore();
    store.set({
      id: 'h-oil',
      wx: 25,
      wy: FACILITY_FLOOR_Y,
      wz: 22,
      kind: 'oil_spill',
      inspected: true,
      controlled: false,
      sourceControlled: false,
      hasWetSign: false,
      zone: 'taller'
    });

    const step1 = applySstToolInteractive('spill_kit', store, 25, FACILITY_FLOOR_Y, 22, 'taller', 'clean');
    expect(step1.applied).toBe(true);
    expect(store.getAt(25, FACILITY_FLOOR_Y, 22)?.controlled).toBe(false);

    const step2 = applySstToolInteractive('spill_kit', store, 25, FACILITY_FLOOR_Y, 22, 'taller', 'clean');
    expect(step2.applied).toBe(true);
    expect(step2.controlLevel).toBe('root_cause');
    expect(store.getAt(25, FACILITY_FLOOR_Y, 22)?.kind).toBe('drip_tray');
    expect(store.getAt(25, FACILITY_FLOOR_Y, 22)?.controlled).toBe(true);
  });

  it('routes NPCs around cells marked with a wet_floor_sign', () => {
    const { world, floors } = createFacilityWorld();
    const npcs = createDefaultNpcs();
    const sofia = npcs.find((n) => n.id === 'npc-induccion')!;
    // Place wet sign along Sofia's path in Inducción at (-5, 13)
    floors.set({
      id: 'sign-test',
      wx: -5,
      wy: NPC_FLOOR_Y,
      wz: 13,
      kind: 'wet_floor_sign',
      inspected: true,
      controlled: false,
      sourceControlled: true,
      hasWetSign: true,
      zone: 'induccion'
    });

    const rng = new Mulberry32(42);
    for (let i = 0; i < 60; i++) {
      stepNpcs(npcs, floors, 0.05, rng, world);
      expect(Math.floor(sofia.x) === -5 && Math.floor(sofia.z) === 13).toBe(false);
    }
  });
});
