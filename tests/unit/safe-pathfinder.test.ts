import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { FloorLayerStore } from '../../src/core/floor-layers';
import { findSafeDepositRoute } from '../../src/core/world/safe-pathfinder';

function createFlatWorld(shelves: Array<[number, number]>, bins: Array<[number, number, BlockId]> = []) {
  const shelfSet = new Set(shelves.map(([x, z]) => `${x},${z}`));
  const binMap = new Map(bins.map(([x, z, id]) => [`${x},${z}`, id]));
  return {
    getWorldBlock(wx: number, wy: number, wz: number): number {
      if (wy === 0) return BlockId.Stone;
      if (wy === 1) {
        const key = `${wx},${wz}`;
        if (shelfSet.has(key)) return BlockId.Shelf;
        return binMap.get(key) ?? BlockId.Air;
      }
      return BlockId.Air;
    }
  };
}

describe('findSafeDepositRoute', () => {
  const bounds = { minX: 0, maxX: 10, minZ: 0, maxZ: 10 };

  it('returns null when carrying nothing', () => {
    const world = createFlatWorld([[5, 5]]);
    const floors = new FloorLayerStore();
    expect(findSafeDepositRoute(1, 1, 'none', null, world, floors, 0, bounds)).toBeNull();
  });

  it('routes a carried box around an uncontrolled puddle to the nearest shelf', () => {
    const world = createFlatWorld([[5, 2]]);
    const floors = new FloorLayerStore();
    floors.set({
      id: 'puddle-1',
      wx: 3,
      wy: 0,
      wz: 2,
      kind: 'water_puddle',
      inspected: false,
      controlled: false,
      sourceControlled: false,
      hasWetSign: false,
      zone: 'bodega'
    });

    const route = findSafeDepositRoute(1, 2, 'box', null, world, floors, 0, bounds);
    expect(route).not.toBeNull();
    expect(route!.isAtDestination).toBe(false);
    expect(route!.anchorBlockCell).toEqual({ x: 5, z: 2 });
    expect(route!.path.some((c) => c.x === 3 && c.z === 2)).toBe(false);
  });

  it('routes a trash bag to the matching Res. 2184 colored bin', () => {
    const world = createFlatWorld(
      [],
      [
        [2, 5, BlockId.BinBlack],
        [8, 5, BlockId.BinWhite]
      ]
    );
    const floors = new FloorLayerStore();

    const route = findSafeDepositRoute(1, 5, 'trash_bag', 'white', world, floors, 0, bounds);
    expect(route).not.toBeNull();
    expect(route!.anchorBlockCell).toEqual({ x: 8, z: 5 });
    expect(route!.destinationLabel).toContain('Blanca');
  });

  it('marks isAtDestination true when already adjacent to a shelf', () => {
    const world = createFlatWorld([[4, 4]]);
    const floors = new FloorLayerStore();

    const route = findSafeDepositRoute(3, 4, 'box', null, world, floors, 0, bounds);
    expect(route).not.toBeNull();
    expect(route!.isAtDestination).toBe(true);
    expect(route!.destinationCell).toEqual({ x: 3, z: 4 });
  });
});
