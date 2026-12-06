import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { CHUNK_SIZE_X, CHUNK_SIZE_Z, localBlockIndex } from '../../src/core/coords';
import { TerrainGenerator } from '../../src/core/terrain-generator';

describe('TerrainGenerator', () => {
  it('produces byte-for-byte identical chunks for the same (cx, cz, seed)', () => {
    const genA = new TerrainGenerator(987654);
    const genB = new TerrainGenerator(987654);

    const voxelsA = genA.generateChunkVoxels(-2, 3);
    const voxelsB = genB.generateChunkVoxels(-2, 3);

    expect(voxelsA.byteLength).toBe(65536);
    expect(Buffer.compare(Buffer.from(voxelsA), Buffer.from(voxelsB))).toBe(0);
  });

  it('guarantees y = 0 is 100% Bedrock and diverges across different seeds', () => {
    const gen1 = new TerrainGenerator(101);
    const gen2 = new TerrainGenerator(202);

    const v1 = gen1.generateChunkVoxels(0, 0);
    const v2 = gen2.generateChunkVoxels(0, 0);

    for (let z = 0; z < CHUNK_SIZE_Z; z++) {
      for (let x = 0; x < CHUNK_SIZE_X; x++) {
        expect(v1[localBlockIndex(x, 0, z)]).toBe(BlockId.Bedrock);
        expect(v2[localBlockIndex(x, 0, z)]).toBe(BlockId.Bedrock);
      }
    }

    expect(Buffer.compare(Buffer.from(v1), Buffer.from(v2))).not.toBe(0);
  });
});
