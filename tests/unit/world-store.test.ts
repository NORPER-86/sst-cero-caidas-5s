import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { VoxelChunk } from '../../src/core/chunk';
import { PADDED_VOLUME, paddedBlockIndex } from '../../src/core/coords';
import { WorldStore } from '../../src/core/world-store';

describe('WorldStore', () => {
  it('reads and writes world blocks across positive and negative chunks', () => {
    const store = new WorldStore();
    store.setChunk(new VoxelChunk(0, 0));
    store.setChunk(new VoxelChunk(-1, -1));

    const editNeg = store.setWorldBlock(-1, 10, -1, BlockId.Stone);
    expect(editNeg.changed).toBe(true);
    expect(store.getWorldBlock(-1, 10, -1)).toBe(BlockId.Stone);

    expect(store.getWorldBlock(0, -1, 0)).toBe(BlockId.Bedrock);
    expect(store.getWorldBlock(0, 64, 0)).toBe(BlockId.Air);
    expect(store.getWorldBlock(999, 10, 999)).toBe(BlockId.Air);
  });

  it('reports up to 3 neighboring chunks affected when editing a corner block', () => {
    const store = new WorldStore();
    store.setChunk(new VoxelChunk(0, 0));

    // Interior block -> only owning chunk
    const interior = store.setWorldBlock(5, 10, 5, BlockId.Dirt);
    expect(interior.affectedChunks).toEqual([{ cx: 0, cz: 0 }]);

    // Edge block on X=0 -> owning + (-1, 0)
    const edgeX = store.setWorldBlock(0, 10, 5, BlockId.Dirt);
    expect(edgeX.affectedChunks).toEqual([
      { cx: 0, cz: 0 },
      { cx: -1, cz: 0 }
    ]);

    // Corner block (0, 10, 0) -> owning + (-1,0) + (0,-1) + (-1,-1) = 4 total (3 neighbors)
    const cornerNW = store.setWorldBlock(0, 10, 0, BlockId.Grass);
    expect(cornerNW.affectedChunks).toHaveLength(4);
    expect(cornerNW.affectedChunks).toEqual([
      { cx: 0, cz: 0 },
      { cx: -1, cz: 0 },
      { cx: 0, cz: -1 },
      { cx: -1, cz: -1 }
    ]);

    // Opposite corner (15, 10, 15) -> owning + (+1,0) + (0,+1) + (+1,+1)
    const cornerSE = store.setWorldBlock(15, 10, 15, BlockId.Sand);
    expect(cornerSE.affectedChunks).toEqual([
      { cx: 0, cz: 0 },
      { cx: 1, cz: 0 },
      { cx: 0, cz: 1 },
      { cx: 1, cz: 1 }
    ]);
  });

  it('extracts exact 18x64x18 (20736 bytes) padded volume including all 4 borders and 4 corners', () => {
    const store = new WorldStore();
    for (let cx = -1; cx <= 1; cx++) {
      for (let cz = -1; cz <= 1; cz++) {
        store.setChunk(new VoxelChunk(cx, cz));
      }
    }

    store.setWorldBlock(0, 20, 0, BlockId.Grass);
    store.setWorldBlock(-1, 20, 0, BlockId.Stone);   // West border (px=0, pz=1)
    store.setWorldBlock(16, 20, 0, BlockId.Dirt);   // East border (px=17, pz=1)
    store.setWorldBlock(0, 20, -1, BlockId.Sand);   // North border (px=1, pz=0)
    store.setWorldBlock(0, 20, 16, BlockId.Wood);   // South border (px=1, pz=17)
    store.setWorldBlock(-1, 20, -1, BlockId.Leaves); // NW corner (px=0, pz=0)
    store.setWorldBlock(16, 20, 16, BlockId.Bedrock); // SE corner (px=17, pz=17)

    const padded = store.extractPaddedChunk(0, 0);
    expect(padded.byteLength).toBe(PADDED_VOLUME);
    expect(PADDED_VOLUME).toBe(20736);

    expect(padded[paddedBlockIndex(1, 20, 1)]).toBe(BlockId.Grass);
    expect(padded[paddedBlockIndex(0, 20, 1)]).toBe(BlockId.Stone);
    expect(padded[paddedBlockIndex(17, 20, 1)]).toBe(BlockId.Dirt);
    expect(padded[paddedBlockIndex(1, 20, 0)]).toBe(BlockId.Sand);
    expect(padded[paddedBlockIndex(1, 20, 17)]).toBe(BlockId.Wood);
    expect(padded[paddedBlockIndex(0, 20, 0)]).toBe(BlockId.Leaves);
    expect(padded[paddedBlockIndex(17, 20, 17)]).toBe(BlockId.Bedrock);
  });
});
