import { VoxelChunk } from '../core/chunk';
import {
  CHUNK_SIZE_X,
  CHUNK_SIZE_Y,
  CHUNK_SIZE_Z,
  chunkKey,
  paddedBlockIndex,
  parseChunkKey,
  worldToChunkCoord
} from '../core/coords';
import { greedyMeshChunk } from '../core/greedy-mesher';
import { DEFAULT_WORLD_SEED } from '../core/terrain-generator';
import { WorldStore } from '../core/world-store';
import { ChunkMeshManager } from '../renderer/chunk-mesh-manager';
import type { ChunkDeltaEntry } from '../workers/chunk.worker';
import { CancelledChunkJobError, WorkerPool } from '../workers/worker-pool';

export type DeltaProvider = (cx: number, cz: number) => readonly ChunkDeltaEntry[] | undefined;

export interface ChunkStreamerOptions {
  readonly worldStore: WorldStore;
  readonly meshManager: ChunkMeshManager;
  readonly workerPool: WorkerPool;
  readonly renderDistance?: number;
  readonly seed?: number;
  readonly deltaProvider?: DeltaProvider;
  readonly maxInFlight?: number;
  readonly maskFacilityForRender?: boolean;
}

const FACILITY_MASK_MIN_X = -14;
const FACILITY_MASK_MAX_X = 40;
const FACILITY_MASK_MIN_Z = -12;
const FACILITY_MASK_MAX_Z = 32;

function overlapsFacility(cx: number, cz: number): boolean {
  const baseWx = cx * CHUNK_SIZE_X;
  const baseWz = cz * CHUNK_SIZE_Z;
  return !(
    baseWx + CHUNK_SIZE_X < FACILITY_MASK_MIN_X ||
    baseWx - 1 > FACILITY_MASK_MAX_X ||
    baseWz + CHUNK_SIZE_Z < FACILITY_MASK_MIN_Z ||
    baseWz - 1 > FACILITY_MASK_MAX_Z
  );
}

function maskFacilityInPadded(padded: Uint8Array, cx: number, cz: number): Uint8Array {
  if (!overlapsFacility(cx, cz)) {
    return padded;
  }
  const baseWx = cx * CHUNK_SIZE_X;
  const baseWz = cz * CHUNK_SIZE_Z;

  const copy = new Uint8Array(padded);
  for (let lz = -1; lz <= CHUNK_SIZE_Z; lz++) {
    const wz = baseWz + lz;
    if (wz < FACILITY_MASK_MIN_Z || wz > FACILITY_MASK_MAX_Z) continue;
    for (let lx = -1; lx <= CHUNK_SIZE_X; lx++) {
      const wx = baseWx + lx;
      if (wx < FACILITY_MASK_MIN_X || wx > FACILITY_MASK_MAX_X) continue;
      for (let y = 0; y < CHUNK_SIZE_Y; y++) {
        copy[paddedBlockIndex(lx + 1, y, lz + 1)] = 0;
      }
    }
  }
  return copy;
}

export class ChunkStreamer {
  private readonly worldStore: WorldStore;
  private readonly meshManager: ChunkMeshManager;
  private readonly workerPool: WorkerPool;
  private readonly renderDistance: number;
  private readonly unloadDistance: number;
  private seed: number;
  private readonly deltaProvider?: DeltaProvider;
  private readonly maxInFlight: number;
  private readonly maskFacilityForRender: boolean;

  private readonly pendingKeys = new Set<string>();
  private spiralOffsets: Array<{ dx: number; dz: number; distSq: number }> = [];
  private disposed = false;

  constructor(options: ChunkStreamerOptions) {
    this.worldStore = options.worldStore;
    this.meshManager = options.meshManager;
    this.workerPool = options.workerPool;
    this.renderDistance = options.renderDistance ?? 6;
    this.unloadDistance = this.renderDistance + 2;
    this.seed = (options.seed ?? DEFAULT_WORLD_SEED) | 0;
    this.deltaProvider = options.deltaProvider;
    this.maxInFlight = options.maxInFlight ?? 9;
    this.maskFacilityForRender = options.maskFacilityForRender ?? false;

    this.buildSpiralOffsets();
  }

  getSeed(): number {
    return this.seed;
  }

  getRenderDistance(): number {
    return this.renderDistance;
  }

  resetWorld(newSeed: number): void {
    this.seed = newSeed | 0;
    this.pendingKeys.clear();
    this.workerPool.pruneOutOfRange(999999, 999999, 0);
    this.meshManager.disposeAll();
    this.worldStore.clear();
  }

  update(playerX: number, playerZ: number): void {
    if (this.disposed) {
      return;
    }

    const centerCx = worldToChunkCoord(playerX);
    const centerCz = worldToChunkCoord(playerZ);

    // 1. Unload chunks beyond renderDistance + 2
    const toDelete: Array<{ cx: number; cz: number }> = [];
    for (const chunk of this.worldStore.entries()) {
      if (
        Math.abs(chunk.cx - centerCx) > this.unloadDistance ||
        Math.abs(chunk.cz - centerCz) > this.unloadDistance
      ) {
        toDelete.push({ cx: chunk.cx, cz: chunk.cz });
      }
    }
    for (const { cx, cz } of toDelete) {
      this.worldStore.deleteChunk(cx, cz);
      this.meshManager.removeChunkMesh(cx, cz);
    }

    // Cancel any queued jobs outside unloadDistance
    this.workerPool.pruneOutOfRange(centerCx, centerCz, this.unloadDistance);

    // 2. Request missing chunks in radial spiral order up to maxInFlight
    if (this.pendingKeys.size >= this.maxInFlight) {
      return;
    }

    for (const offset of this.spiralOffsets) {
      if (this.pendingKeys.size >= this.maxInFlight) {
        break;
      }
      const cx = centerCx + offset.dx;
      const cz = centerCz + offset.dz;
      const key = chunkKey(cx, cz);

      if (this.worldStore.hasChunk(cx, cz) || this.pendingKeys.has(key)) {
        continue;
      }

      this.pendingKeys.add(key);
      const deltas = this.deltaProvider?.(cx, cz);
      const requestSeed = this.seed;

      this.workerPool
        .generateAndMesh(cx, cz, requestSeed, deltas)
        .then((res) => {
          this.pendingKeys.delete(key);
          if (this.disposed || this.seed !== requestSeed) {
            return;
          }
          // Verify chunk is still within unload distance before committing
          if (res.voxels) {
            this.worldStore.setChunk(new VoxelChunk(cx, cz, res.voxels));
          }
          if (this.maskFacilityForRender && overlapsFacility(res.chunkX, res.chunkZ)) {
            this.remeshImmediate(res.chunkX, res.chunkZ);
          } else {
            this.meshManager.upsertChunkMesh({
              chunkX: res.chunkX,
              chunkZ: res.chunkZ,
              positions: res.positions,
              normals: res.normals,
              uvs: res.uvs,
              texLayers: res.texLayers,
              colors: res.colors,
              indices: res.indices,
              vertexCount: res.vertexCount
            });
          }
        })
        .catch((err: unknown) => {
          this.pendingKeys.delete(key);
          if (!(err instanceof CancelledChunkJobError)) {
            // Keep silent on intentional cancellation; unexpected errors surface cleanly
            if (err instanceof Error && !this.disposed) {
              console.error(`Chunk generation failed for ${key}:`, err.message);
            }
          }
        });
    }
  }

  /**
   * Synchronously remeshes a chunk (and optional neighbors) on the main thread
   * for sub-16ms visual response after player block edits.
   */
  remeshImmediate(cx: number, cz: number): void {
    if (!this.worldStore.hasChunk(cx, cz)) {
      return;
    }
    const rawPadded = this.worldStore.extractPaddedChunk(cx, cz);
    const padded = this.maskFacilityForRender ? maskFacilityInPadded(rawPadded, cx, cz) : rawPadded;
    const mesh = greedyMeshChunk(padded);
    this.meshManager.upsertChunkMesh({
      chunkX: cx,
      chunkZ: cz,
      positions: mesh.positions,
      normals: mesh.normals,
      uvs: mesh.uvs,
      texLayers: mesh.texLayers,
      colors: mesh.colors,
      indices: mesh.indices,
      vertexCount: mesh.vertexCount
    });
  }

  getPendingKeys(): string[] {
    return Array.from(this.pendingKeys).map((k) => {
      const { cx, cz } = parseChunkKey(k);
      return `${cx},${cz}`;
    });
  }

  dispose(): void {
    this.disposed = true;
    this.pendingKeys.clear();
  }

  private buildSpiralOffsets(): void {
    const offsets: Array<{ dx: number; dz: number; distSq: number }> = [];
    for (let dz = -this.renderDistance; dz <= this.renderDistance; dz++) {
      for (let dx = -this.renderDistance; dx <= this.renderDistance; dx++) {
        offsets.push({ dx, dz, distSq: dx * dx + dz * dz });
      }
    }
    offsets.sort((a, b) => a.distSq - b.distSq);
    this.spiralOffsets = offsets;
  }
}
