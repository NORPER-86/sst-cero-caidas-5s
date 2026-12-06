import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { localBlockIndex } from '../../src/core/coords';
import { TerrainGenerator } from '../../src/core/terrain-generator';
import { WorldDeltaStore, applyDeltasToVoxels } from '../../src/game/world-storage';

describe('WorldDeltaStore & delta merging', () => {
  it('records compact chunk deltas, serializes/deserializes, and merges over procedural terrain', () => {
    const seed = 424242;
    const deltaStore = new WorldDeltaStore(seed, [4.5, 25.0, -3.5]);

    // Edit block in chunk (0, 0) and negative chunk (-1, -1)
    deltaStore.recordBlockEdit(3, 22, 4, BlockId.Air);
    deltaStore.recordBlockEdit(-2, 20, -5, BlockId.Stone);

    const serialized = deltaStore.serialize();
    expect(serialized.seed).toBe(seed);
    expect(serialized.playerPos).toEqual([4.5, 25.0, -3.5]);
    expect(Object.keys(serialized.deltas)).toEqual(['0,0', '-1,-1']);

    const restored = WorldDeltaStore.deserialize(serialized);
    const generator = new TerrainGenerator(restored.getSeed());

    const chunk00 = generator.generateChunkVoxels(0, 0);
    applyDeltasToVoxels(chunk00, restored.getChunkDeltas(0, 0));
    expect(chunk00[localBlockIndex(3, 22, 4)]).toBe(BlockId.Air);

    const chunkNeg = generator.generateChunkVoxels(-1, -1);
    applyDeltasToVoxels(chunkNeg, restored.getChunkDeltas(-1, -1));
    // world (-2, 20, -5) -> local (14, 20, 11) in chunk (-1, -1)
    expect(chunkNeg[localBlockIndex(14, 20, 11)]).toBe(BlockId.Stone);
  });

  it('clears all deltas on world reset', () => {
    const deltaStore = new WorldDeltaStore(100);
    deltaStore.recordBlockEdit(1, 10, 1, BlockId.Dirt);
    expect(deltaStore.getChunkDeltas(0, 0)).toHaveLength(1);

    deltaStore.clearAll(200, [0.5, 30, 0.5]);
    expect(deltaStore.getSeed()).toBe(200);
    expect(deltaStore.getChunkDeltas(0, 0)).toBeUndefined();
  });
});
