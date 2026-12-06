import { describe, expect, it } from 'vitest';
import {
  BLOCK_COUNT,
  BLOCK_REGISTRY,
  BlockId,
  TextureLayer,
  getBlockFaceLayer,
  getBlockMeta,
  isBlockDestructible,
  isBlockOpaque,
  isBlockSolid
} from '../../src/core/blocks';
import { Mulberry32, createMulberry32, hashCoords2D, hashCoords3D } from '../../src/core/rng';

describe('Mulberry32 PRNG', () => {
  it('produces identical sequences for the same 32-bit seed', () => {
    const a = createMulberry32(1337);
    const b = createMulberry32(1337);

    const seqA = Array.from({ length: 64 }, () => a());
    const seqB = Array.from({ length: 64 }, () => b());

    expect(seqA).toEqual(seqB);
    for (const value of seqA) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('diverges for different seeds and supports deterministic forking', () => {
    const rngA = new Mulberry32(42);
    const rngB = new Mulberry32(43);

    expect(rngA.next()).not.toBe(rngB.next());

    const fork1 = new Mulberry32(999).fork(12);
    const fork2 = new Mulberry32(999).fork(12);
    expect(fork1.nextInt(0, 1000)).toBe(fork2.nextInt(0, 1000));
  });

  it('hashes 2D and 3D coordinates deterministically without collisions on neighbors', () => {
    expect(hashCoords2D(100, -5, 12)).toBe(hashCoords2D(100, -5, 12));
    expect(hashCoords2D(100, -5, 12)).not.toBe(hashCoords2D(100, -5, 13));
    expect(hashCoords3D(100, 1, 2, 3)).toBe(hashCoords3D(100, 1, 2, 3));
  });
});

describe('BlockRegistry', () => {
  it('defines all 8 immutable block types (0..7)', () => {
    expect(BLOCK_REGISTRY).toHaveLength(BLOCK_COUNT);
    expect(Object.isFrozen(BLOCK_REGISTRY)).toBe(true);

    for (let id = 0; id < BLOCK_COUNT; id++) {
      const meta = getBlockMeta(id);
      expect(meta.id).toBe(id);
      expect(Object.isFrozen(meta)).toBe(true);
    }
  });

  it('enforces solidity, opacity and destructibility invariants', () => {
    expect(isBlockSolid(BlockId.Air)).toBe(false);
    expect(isBlockOpaque(BlockId.Air)).toBe(false);
    expect(isBlockDestructible(BlockId.Air)).toBe(false);

    expect(isBlockSolid(BlockId.Bedrock)).toBe(true);
    expect(isBlockOpaque(BlockId.Bedrock)).toBe(true);
    expect(isBlockDestructible(BlockId.Bedrock)).toBe(false);

    for (const id of [
      BlockId.Stone,
      BlockId.Dirt,
      BlockId.Grass,
      BlockId.Sand,
      BlockId.Wood,
      BlockId.Leaves
    ]) {
      expect(isBlockSolid(id)).toBe(true);
      expect(isBlockOpaque(id)).toBe(true);
      expect(isBlockDestructible(id)).toBe(true);
    }
  });

  it('assigns distinct face texture layers for Grass and Wood and falls back safely', () => {
    expect(getBlockFaceLayer(BlockId.Grass, 1)).toBe(TextureLayer.GrassTop);
    expect(getBlockFaceLayer(BlockId.Grass, 0)).toBe(TextureLayer.GrassSide);
    expect(getBlockFaceLayer(BlockId.Grass, -1)).toBe(TextureLayer.Dirt);

    expect(getBlockFaceLayer(BlockId.Wood, 1)).toBe(TextureLayer.WoodTop);
    expect(getBlockFaceLayer(BlockId.Wood, 0)).toBe(TextureLayer.WoodBark);
    expect(getBlockFaceLayer(BlockId.Wood, -1)).toBe(TextureLayer.WoodTop);

    expect(getBlockMeta(999).id).toBe(BlockId.Air);
    expect(getBlockMeta(-1).id).toBe(BlockId.Air);
  });
});
