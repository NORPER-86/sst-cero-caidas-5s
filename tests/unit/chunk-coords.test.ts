import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { VoxelChunk } from '../../src/core/chunk';
import {
  CHUNK_SIZE_X,
  CHUNK_SIZE_Y,
  CHUNK_SIZE_Z,
  CHUNK_VOLUME,
  chunkKey,
  localBlockIndex,
  worldToChunkCoord,
  worldToLocalCoord
} from '../../src/core/coords';

describe('Euclidean coordinate conversions', () => {
  it('handles positive, zero, and negative coordinates without mirroring around 0', () => {
    expect(worldToChunkCoord(0)).toBe(0);
    expect(worldToLocalCoord(0)).toBe(0);

    expect(worldToChunkCoord(15)).toBe(0);
    expect(worldToLocalCoord(15)).toBe(15);

    expect(worldToChunkCoord(16)).toBe(1);
    expect(worldToLocalCoord(16)).toBe(0);

    expect(worldToChunkCoord(-1)).toBe(-1);
    expect(worldToLocalCoord(-1)).toBe(15);

    expect(worldToChunkCoord(-16)).toBe(-1);
    expect(worldToLocalCoord(-16)).toBe(0);

    expect(worldToChunkCoord(-17)).toBe(-2);
    expect(worldToLocalCoord(-17)).toBe(15);
  });

  it('produces canonical chunk keys', () => {
    expect(chunkKey(0, 0)).toBe('0,0');
    expect(chunkKey(-3, 7)).toBe('-3,7');
  });
});

describe('VoxelChunk', () => {
  it('allocates exactly 65536 bytes (64 KB)', () => {
    const chunk = new VoxelChunk(0, 0);
    expect(CHUNK_VOLUME).toBe(65536);
    expect(chunk.voxels.byteLength).toBe(65536);
  });

  it('enforces Y boundary rules (< 0 Bedrock, >= 64 Air) and local 0..15 bounds', () => {
    const chunk = new VoxelChunk(1, -2);
    expect(chunk.getBlock(0, -1, 0)).toBe(BlockId.Bedrock);
    expect(chunk.getBlock(5, -10, 5)).toBe(BlockId.Bedrock);
    expect(chunk.getBlock(0, 64, 0)).toBe(BlockId.Air);
    expect(chunk.getBlock(15, 100, 15)).toBe(BlockId.Air);

    expect(chunk.setBlock(0, 0, 0, BlockId.Bedrock)).toBe(true);
    expect(chunk.setBlock(15, 63, 15, BlockId.Grass)).toBe(true);
    expect(chunk.getBlock(0, 0, 0)).toBe(BlockId.Bedrock);
    expect(chunk.getBlock(15, 63, 15)).toBe(BlockId.Grass);

    // Out-of-bounds writes are safely ignored
    expect(chunk.setBlock(-1, 10, 0, BlockId.Stone)).toBe(false);
    expect(chunk.setBlock(16, 10, 0, BlockId.Stone)).toBe(false);
    expect(chunk.setBlock(0, -1, 0, BlockId.Stone)).toBe(false);
    expect(chunk.setBlock(0, 64, 0, BlockId.Stone)).toBe(false);
  });

  it('uses the invariant linear index formula (y * Z + z) * X + x', () => {
    const chunk = new VoxelChunk(0, 0);
    chunk.setBlock(3, 12, 7, BlockId.Sand);
    const expectedIdx = (12 * CHUNK_SIZE_Z + 7) * CHUNK_SIZE_X + 3;
    expect(localBlockIndex(3, 12, 7)).toBe(expectedIdx);
    expect(chunk.voxels[expectedIdx]).toBe(BlockId.Sand);
    expect(CHUNK_SIZE_Y).toBe(64);
  });
});
