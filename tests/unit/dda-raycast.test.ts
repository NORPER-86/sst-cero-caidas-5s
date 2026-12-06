import { describe, expect, it } from 'vitest';
import { aabbIntersectsBlock } from '../../src/core/aabb-physics';
import { BlockId } from '../../src/core/blocks';
import { VoxelChunk } from '../../src/core/chunk';
import { raycastVoxelDDA } from '../../src/core/dda-raycast';
import { WorldStore } from '../../src/core/world-store';

describe('DDA Voxel Raycasting', () => {
  it('hits blocks along all 6 cardinal axes and reports exact integer hitNormal', () => {
    const store = new WorldStore();
    store.setChunk(new VoxelChunk(0, 0));
    store.setWorldBlock(8, 20, 8, BlockId.Stone);

    const axes: Array<{
      origin: [number, number, number];
      dir: [number, number, number];
      expectedNormal: [number, number, number];
    }> = [
      { origin: [5.5, 20.5, 8.5], dir: [1, 0, 0], expectedNormal: [-1, 0, 0] },
      { origin: [11.5, 20.5, 8.5], dir: [-1, 0, 0], expectedNormal: [1, 0, 0] },
      { origin: [8.5, 17.5, 8.5], dir: [0, 1, 0], expectedNormal: [0, -1, 0] },
      { origin: [8.5, 23.5, 8.5], dir: [0, -1, 0], expectedNormal: [0, 1, 0] },
      { origin: [8.5, 20.5, 5.5], dir: [0, 0, 1], expectedNormal: [0, 0, -1] },
      { origin: [8.5, 20.5, 11.5], dir: [0, 0, -1], expectedNormal: [0, 0, 1] }
    ];

    for (const testCase of axes) {
      const hit = raycastVoxelDDA(
        store,
        testCase.origin[0],
        testCase.origin[1],
        testCase.origin[2],
        testCase.dir[0],
        testCase.dir[1],
        testCase.dir[2],
        6.0
      );
      expect(hit).not.toBeNull();
      expect(hit?.x).toBe(8);
      expect(hit?.y).toBe(20);
      expect(hit?.z).toBe(8);
      expect(hit?.id).toBe(BlockId.Stone);
      expect(hit?.hitNormal).toEqual(testCase.expectedNormal);
    }
  });

  it('hits blocks along diagonal rays and respects maxDistance = 6.0', () => {
    const store = new WorldStore();
    store.setChunk(new VoxelChunk(0, 0));
    store.setWorldBlock(8, 20, 8, BlockId.Grass);

    const hit = raycastVoxelDDA(store, 5.5, 17.5, 5.5, 1, 1, 1, 6.0);
    expect(hit).not.toBeNull();
    expect(hit?.x).toBe(8);
    expect(hit?.y).toBe(20);
    expect(hit?.z).toBe(8);

    const miss = raycastVoxelDDA(store, 0.5, 20.5, 0.5, 1, 0, 1, 6.0);
    expect(miss).toBeNull();
  });

  it('prevents placing a block intersecting the player AABB', () => {
    // Player standing at (5.5, 10.0, 5.5), AABB covers x:[5.2, 5.8], y:[10.0, 11.8], z:[5.2, 5.8]
    expect(aabbIntersectsBlock(5.5, 10.0, 5.5, 5, 10, 5)).toBe(true);
    expect(aabbIntersectsBlock(5.5, 10.0, 5.5, 5, 11, 5)).toBe(true);
    // Block below feet or adjacent is safe
    expect(aabbIntersectsBlock(5.5, 10.0, 5.5, 5, 9, 5)).toBe(false);
    expect(aabbIntersectsBlock(5.5, 10.0, 5.5, 6, 10, 5)).toBe(false);
  });
});
