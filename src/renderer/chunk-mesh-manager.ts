import * as THREE from 'three';
import { CHUNK_SIZE_X, CHUNK_SIZE_Z, chunkKey } from '../core/coords';

export interface ChunkMeshPayload {
  readonly chunkX: number;
  readonly chunkZ: number;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly texLayers: Float32Array;
  readonly colors: Float32Array;
  readonly indices: Uint32Array;
  readonly vertexCount: number;
}

export interface GeometryLifecycleTracker {
  onCreate?: () => void;
  onDispose?: () => void;
}

export class ChunkMeshManager {
  private readonly meshes = new Map<string, THREE.Mesh>();
  private readonly scene: THREE.Scene;
  private readonly material: THREE.Material;
  private readonly tracker?: GeometryLifecycleTracker;
  private activeGeometries = 0;

  constructor(
    scene: THREE.Scene,
    material: THREE.Material,
    tracker?: GeometryLifecycleTracker
  ) {
    this.scene = scene;
    this.material = material;
    this.tracker = tracker;
  }

  getLoadedMeshCount(): number {
    return this.meshes.size;
  }

  getActiveGeometryCount(): number {
    return this.activeGeometries;
  }

  upsertChunkMesh(payload: ChunkMeshPayload): void {
    const key = chunkKey(payload.chunkX, payload.chunkZ);
    const existing = this.meshes.get(key);

    if (existing) {
      this.scene.remove(existing);
      existing.geometry.dispose();
      this.activeGeometries--;
      this.tracker?.onDispose?.();
      this.meshes.delete(key);
    }

    if (payload.vertexCount === 0) {
      return;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(payload.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(payload.normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(payload.uvs, 2));
    geometry.setAttribute('aTexLayer', new THREE.BufferAttribute(payload.texLayers, 1));
    geometry.setAttribute('color', new THREE.BufferAttribute(payload.colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(payload.indices, 1));
    geometry.computeBoundingSphere();

    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.position.set(payload.chunkX * CHUNK_SIZE_X, 0, payload.chunkZ * CHUNK_SIZE_Z);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.frustumCulled = true;

    this.scene.add(mesh);
    this.meshes.set(key, mesh);
    this.activeGeometries++;
    this.tracker?.onCreate?.();
  }

  removeChunkMesh(cx: number, cz: number): boolean {
    const key = chunkKey(cx, cz);
    const existing = this.meshes.get(key);
    if (!existing) {
      return false;
    }
    this.scene.remove(existing);
    existing.geometry.dispose();
    this.activeGeometries--;
    this.tracker?.onDispose?.();
    this.meshes.delete(key);
    return true;
  }

  disposeAll(): void {
    for (const mesh of this.meshes.values()) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      this.activeGeometries--;
      this.tracker?.onDispose?.();
    }
    this.meshes.clear();
  }

  setShadowCullBounds(centerX: number, centerZ: number, radius: number): void {
    const rSq = radius * radius;
    const halfChunk = CHUNK_SIZE_X * 0.5;
    for (const mesh of this.meshes.values()) {
      const dx = mesh.position.x + halfChunk - centerX;
      const dz = mesh.position.z + halfChunk - centerZ;
      mesh.visible = dx * dx + dz * dz <= rSq;
    }
  }

  restoreAllVisibility(): void {
    for (const mesh of this.meshes.values()) {
      mesh.visible = true;
    }
  }
}
