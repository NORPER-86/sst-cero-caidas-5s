import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { FloorLayerStore } from '../../src/core/floor-layers';
import { SST_MISSIONS, getShuffledChallenge } from '../../src/core/missions/mission-engine';
import {
  NPC_FLOOR_Y,
  createDefaultNpcs,
  stepNpcs,
  validateNpcWaypoints
} from '../../src/core/npc/npc-system';
import { findGridPath, isWalkableCell } from '../../src/core/npc/pathfinding';
import { Mulberry32 } from '../../src/core/rng';
import { buildCompanyFacility } from '../../src/core/scene-loader';
import { WorldStore } from '../../src/core/world-store';

describe('SST Missions and NPC System', () => {
  it('provides 4 missions and deterministic challenge option shuffling', () => {
    expect(SST_MISSIONS).toHaveLength(4);
    const c1 = getShuffledChallenge('ch-bodega', 12345);
    const c2 = getShuffledChallenge('ch-bodega', 12345);
    expect(c1?.options.map((o) => o.id)).toEqual(c2?.options.map((o) => o.id));
    expect(c1?.options.some((o) => o.isCorrect)).toBe(true);
  });

  it('validates all NPC spawns and waypoints sit on walkable cells inside facility', () => {
    const world = new WorldStore();
    const floors = new FloorLayerStore();
    buildCompanyFacility(world, floors, 2026);
    const npcs = createDefaultNpcs();

    expect(() => validateNpcWaypoints(world, npcs)).not.toThrow();
  });

  it('finds A* path around bodega shelves without crossing solid blocks', () => {
    const world = new WorldStore();
    const floors = new FloorLayerStore();
    buildCompanyFacility(world, floors, 2026);

    // Path from west side of shelf (x=6) to east side (x=9) must route through aisle, never through x=6 shelf
    const path = findGridPath(world, 3, 4, 9, 4, NPC_FLOOR_Y);
    expect(path.length).toBeGreaterThan(0);
    for (const cell of path) {
      expect(isWalkableCell(world, cell.x, cell.z, NPC_FLOOR_Y)).toBe(true);
      expect(world.getWorldBlock(cell.x, NPC_FLOOR_Y + 1, cell.z)).toBe(BlockId.Air);
    }
  });

  it('moves NPCs safely around obstacles and detects fall on uncontrolled hazard', () => {
    const world = new WorldStore();
    const npcs = createDefaultNpcs();
    const floors = new FloorLayerStore();
    buildCompanyFacility(world, floors, 2026);
    floors.clear();

    const firstNpc = npcs[0]!;
    floors.set({
      id: 'h-test',
      wx: Math.floor(firstNpc.x),
      wy: NPC_FLOOR_Y,
      wz: Math.floor(firstNpc.z),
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
      const outcome = stepNpcs(npcs, floors, 0.25, rng, world);
      for (const npc of npcs) {
        expect(isWalkableCell(world, Math.floor(npc.x), Math.floor(npc.z), NPC_FLOOR_Y)).toBe(true);
      }
      if (outcome.fallenNpc) {
        fell = true;
        expect(outcome.fallenNpc.hazardInspected).toBe(true);
        break;
      }
    }
    expect(fell).toBe(true);
  });
});
