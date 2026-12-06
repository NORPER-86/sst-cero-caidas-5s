import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ChunkMeshManager, type ChunkMeshPayload } from '../../src/renderer/chunk-mesh-manager';

function makeDummyPayload(cx: number, cz: number, vertexCount = 4): ChunkMeshPayload {
  return {
    chunkX: cx,
    chunkZ: cz,
    positions: new Float32Array(vertexCount * 3),
    normals: new Float32Array(vertexCount * 3),
    uvs: new Float32Array(vertexCount * 2),
    texLayers: new Float32Array(vertexCount),
    colors: new Float32Array(vertexCount * 3),
    indices: vertexCount === 0 ? new Uint32Array(0) : new Uint32Array([0, 1, 2, 0, 2, 3]),
    vertexCount
  };
}

describe('ChunkMeshManager VRAM lifecycle', () => {
  it('disposes old BufferGeometry on updates and removals across 100 chunk cycles', () => {
    const scene = new THREE.Scene();
    const material = new THREE.MeshBasicMaterial();
    let created = 0;
    let disposed = 0;

    const manager = new ChunkMeshManager(scene, material, {
      onCreate: () => created++,
      onDispose: () => disposed++
    });

    // Insert and update 100 chunks twice, then remove them
    for (let i = 0; i < 100; i++) {
      manager.upsertChunkMesh(makeDummyPayload(i, 0, 4));
      manager.upsertChunkMesh(makeDummyPayload(i, 0, 4));
    }

    expect(manager.getLoadedMeshCount()).toBe(100);
    expect(manager.getActiveGeometryCount()).toBe(100);
    expect(created).toBe(200);
    expect(disposed).toBe(100);

    for (let i = 0; i < 100; i++) {
      expect(manager.removeChunkMesh(i, 0)).toBe(true);
    }

    expect(manager.getLoadedMeshCount()).toBe(0);
    expect(manager.getActiveGeometryCount()).toBe(0);
    expect(disposed).toBe(200);

    material.dispose();
  });

  it('skips creating a Mesh when vertexCount === 0 and disposes any previous mesh', () => {
    const scene = new THREE.Scene();
    const material = new THREE.MeshBasicMaterial();
    const manager = new ChunkMeshManager(scene, material);

    manager.upsertChunkMesh(makeDummyPayload(0, 0, 4));
    expect(manager.getLoadedMeshCount()).toBe(1);
    expect(manager.getActiveGeometryCount()).toBe(1);

    manager.upsertChunkMesh(makeDummyPayload(0, 0, 0));
    expect(manager.getLoadedMeshCount()).toBe(0);
    expect(manager.getActiveGeometryCount()).toBe(0);

    material.dispose();
  });
});
