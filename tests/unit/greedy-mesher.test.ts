import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { VoxelChunk } from '../../src/core/chunk';
import { CHUNK_SIZE_X, CHUNK_SIZE_Z, PADDED_VOLUME } from '../../src/core/coords';
import { greedyMeshChunk } from '../../src/core/greedy-mesher';
import { WorldStore } from '../../src/core/world-store';

describe('greedyMeshChunk', () => {
  it('produces 0 triangles for an empty chunk', () => {
    const empty = new Uint8Array(PADDED_VOLUME);
    const mesh = greedyMeshChunk(empty);
    expect(mesh.vertexCount).toBe(0);
    expect(mesh.triangleCount).toBe(0);
    expect(mesh.indices.length).toBe(0);
  });

  it('produces 12 triangles and 24 vertices for a single isolated block', () => {
    const store = new WorldStore();
    const chunk = new VoxelChunk(0, 0);
    chunk.setBlock(5, 10, 5, BlockId.Stone);
    store.setChunk(chunk);

    const mesh = greedyMeshChunk(store.extractPaddedChunk(0, 0));
    expect(mesh.vertexCount).toBe(24);
    expect(mesh.triangleCount).toBe(12);
    expect(mesh.positions.length).toBe(24 * 3);
    expect(mesh.normals.length).toBe(24 * 3);
    expect(mesh.uvs.length).toBe(24 * 2);
    expect(mesh.texLayers.length).toBe(24);
    expect(mesh.colors.length).toBe(24 * 3);
  });

  it('culls all 6 faces of an interior block completely surrounded by opaque blocks', () => {
    const store = new WorldStore();
    const chunk = new VoxelChunk(0, 0);
    // Build a 3x3x3 cube at (4..6, 10..12, 4..6)
    for (let y = 10; y <= 12; y++) {
      for (let z = 4; z <= 6; z++) {
        for (let x = 4; x <= 6; x++) {
          chunk.setBlock(x, y, z, BlockId.Stone);
        }
      }
    }
    store.setChunk(chunk);

    const mesh = greedyMeshChunk(store.extractPaddedChunk(0, 0));
    // A greedy-meshed 3x3x3 solid cube has exactly 6 faces = 12 triangles = 24 vertices
    expect(mesh.triangleCount).toBe(12);
    expect(mesh.vertexCount).toBe(24);
  });

  it('merges a flat 16x16 Stone layer into a single +Y quad (2 triangles) with UVs 0..16', () => {
    const store = new WorldStore();
    const chunk = new VoxelChunk(0, 0);
    for (let z = 0; z < CHUNK_SIZE_Z; z++) {
      for (let x = 0; x < CHUNK_SIZE_X; x++) {
        chunk.setBlock(x, 10, z, BlockId.Stone);
      }
    }
    store.setChunk(chunk);

    const mesh = greedyMeshChunk(store.extractPaddedChunk(0, 0));
    // 6 faces total for the 16x1x16 slab: +Y, -Y, +X, -X, +Z, -Z -> 6 quads = 12 triangles
    expect(mesh.triangleCount).toBe(12);
    expect(mesh.vertexCount).toBe(24);

    // Check that +Y quad has UV coordinates reaching (16, 16)
    let maxU = 0;
    let maxV = 0;
    for (let i = 0; i < mesh.uvs.length; i += 2) {
      maxU = Math.max(maxU, mesh.uvs[i] ?? 0);
      maxV = Math.max(maxV, mesh.uvs[i + 1] ?? 0);
    }
    expect(maxU).toBe(16);
    expect(maxV).toBe(16);
  });

  it('splits quads when vertex Ambient Occlusion differs', () => {
    const store = new WorldStore();
    const chunk = new VoxelChunk(0, 0);
    for (let z = 0; z < CHUNK_SIZE_Z; z++) {
      for (let x = 0; x < CHUNK_SIZE_X; x++) {
        chunk.setBlock(x, 10, z, BlockId.Stone);
      }
    }
    // Place an occluder block on top at (8, 11, 8)
    chunk.setBlock(8, 11, 8, BlockId.Dirt);
    store.setChunk(chunk);

    const mesh = greedyMeshChunk(store.extractPaddedChunk(0, 0));
    // Must produce more than 12 triangles because AO shadows around (8, 11, 8) prevent full 16x16 merge
    expect(mesh.triangleCount).toBeGreaterThan(12);

    // Verify darker AO vertex colors (< 1.0) exist
    let minColor = 1.0;
    for (let i = 0; i < mesh.colors.length; i++) {
      minColor = Math.min(minColor, mesh.colors[i] ?? 1.0);
    }
    expect(minColor).toBeLessThan(1.0);
  });
});
