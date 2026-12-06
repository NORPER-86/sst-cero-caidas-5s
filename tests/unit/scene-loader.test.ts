import { describe, expect, it } from 'vitest';
import { BlockId, isBlockSolid } from '../../src/core/blocks';
import { FloorLayerStore } from '../../src/core/floor-layers';
import {
  FACILITY_FLOOR_Y,
  FACILITY_SPAWN_POS,
  buildCompanyFacility,
  getZoneAtPosition
} from '../../src/core/scene-loader';
import { WorldStore } from '../../src/core/world-store';

function canReachZones(world: WorldStore): Set<string> {
  const startX = Math.floor(FACILITY_SPAWN_POS[0]);
  const startZ = Math.floor(FACILITY_SPAWN_POS[2]);
  const visited = new Set<string>();
  const reachedZones = new Set<string>();
  const queue: Array<[number, number]> = [[startX, startZ]];
  visited.add(`${startX},${startZ}`);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ] as const;

  while (queue.length > 0) {
    const [x, z] = queue.shift()!;
    reachedZones.add(getZoneAtPosition(x, z));
    for (const [dx, dz] of dirs) {
      const nx = x + dx;
      const nz = z + dz;
      const key = `${nx},${nz}`;
      if (visited.has(key) || nx < -14 || nx > 40 || nz < -12 || nz > 32) {
        continue;
      }
      const floor = world.getWorldBlock(nx, FACILITY_FLOOR_Y, nz);
      const feet = world.getWorldBlock(nx, FACILITY_FLOOR_Y + 1, nz);
      const head = world.getWorldBlock(nx, FACILITY_FLOOR_Y + 2, nz);
      if (isBlockSolid(floor) && feet === BlockId.Air && head === BlockId.Air) {
        visited.add(key);
        queue.push([nx, nz]);
      }
    }
  }
  return reachedZones;
}

describe('Company Facility Scene Loader', () => {
  it('connects patio, induccion, bodega, oficina and taller with walkable paths', () => {
    const world = new WorldStore();
    const floors = new FloorLayerStore();
    const hazards = buildCompanyFacility(world, floors, 2026);

    expect(hazards).toHaveLength(11); // 3 induction + 8 random
    expect(floors.size()).toBe(11);

    const zones = canReachZones(world);
    expect(zones.has('patio')).toBe(true);
    expect(zones.has('induccion')).toBe(true);
    expect(zones.has('bodega')).toBe(true);
    expect(zones.has('oficina')).toBe(true);
    expect(zones.has('taller')).toBe(true);
  });

  it('produces identical hazard placements for identical seeds', () => {
    const w1 = new WorldStore();
    const f1 = new FloorLayerStore();
    const h1 = buildCompanyFacility(w1, f1, 4242);

    const w2 = new WorldStore();
    const f2 = new FloorLayerStore();
    const h2 = buildCompanyFacility(w2, f2, 4242);

    expect(h1.map((h) => h.id)).toEqual(h2.map((h) => h.id));
  });
});
