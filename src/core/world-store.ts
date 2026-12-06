import { BlockId } from './blocks';
import { VoxelChunk } from './chunk';
import {
  CHUNK_SIZE_X,
  CHUNK_SIZE_Y,
  CHUNK_SIZE_Z,
  PADDED_SIZE_X,
  PADDED_SIZE_Z,
  PADDED_VOLUME,
  chunkKey,
  localBlockIndex,
  paddedBlockIndex,
  worldToChunkCoord,
  worldToLocalCoord
} from './coords';

export interface ChunkCoord {
  readonly cx: number;
  readonly cz: number;
}

export interface WorldBlockEditResult {
  readonly changed: boolean;
  readonly affectedChunks: readonly ChunkCoord[];
}

export class WorldStore {
  private readonly chunks = new Map<string, VoxelChunk>();

  hasChunk(cx: number, cz: number): boolean {
    return this.chunks.has(chunkKey(cx, cz));
  }

  getChunk(cx: number, cz: number): VoxelChunk | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  setChunk(chunk: VoxelChunk): void {
    this.chunks.set(chunkKey(chunk.cx, chunk.cz), chunk);
  }

  deleteChunk(cx: number, cz: number): boolean {
    return this.chunks.delete(chunkKey(cx, cz));
  }

  getLoadedChunkCount(): number {
    return this.chunks.size;
  }

  clear(): void {
    this.chunks.clear();
  }

  *entries(): IterableIterator<VoxelChunk> {
    yield* this.chunks.values();
  }

  getWorldBlock(wx: number, wy: number, wz: number): BlockId {
    if (wy < 0) {
      return BlockId.Bedrock;
    }
    if (wy >= CHUNK_SIZE_Y) {
      return BlockId.Air;
    }
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) {
      return BlockId.Air;
    }
    return chunk.getBlock(worldToLocalCoord(wx), wy, worldToLocalCoord(wz));
  }

  /**
   * Writes a block at world coordinates and returns all chunks whose padded mesh
   * is affected (the owning chunk plus up to 3 neighbor chunks on edges/corners).
   */
  setWorldBlock(wx: number, wy: number, wz: number, id: BlockId): WorldBlockEditResult {
    if (wy < 0 || wy >= CHUNK_SIZE_Y) {
      return { changed: false, affectedChunks: [] };
    }
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) {
      return { changed: false, affectedChunks: [] };
    }

    const lx = worldToLocalCoord(wx);
    const lz = worldToLocalCoord(wz);
    const changed = chunk.setBlock(lx, wy, lz, id);
    if (!changed) {
      return { changed: false, affectedChunks: [] };
    }

    const affected: ChunkCoord[] = [{ cx, cz }];
    const dx = lx === 0 ? -1 : lx === CHUNK_SIZE_X - 1 ? 1 : 0;
    const dz = lz === 0 ? -1 : lz === CHUNK_SIZE_Z - 1 ? 1 : 0;

    if (dx !== 0) {
      affected.push({ cx: cx + dx, cz });
    }
    if (dz !== 0) {
      affected.push({ cx, cz: cz + dz });
    }
    if (dx !== 0 && dz !== 0) {
      affected.push({ cx: cx + dx, cz: cz + dz });
    }

    return { changed: true, affectedChunks: affected };
  }

  /**
   * Extracts an 18x64x18 (20,736 bytes) padded volume centered on chunk (cx, cz).
   * Padded coordinates px, pz in [0..17] map to local [-1..16] around the chunk.
   */
  extractPaddedChunk(cx: number, cz: number, outBuffer?: Uint8Array): Uint8Array {
    const padded = outBuffer && outBuffer.byteLength === PADDED_VOLUME
      ? outBuffer
      : new Uint8Array(PADDED_VOLUME);
    if (outBuffer) {
      padded.fill(0);
    }

    const center = this.getChunk(cx, cz);
    if (center) {
      const src = center.voxels;
      for (let y = 0; y < CHUNK_SIZE_Y; y++) {
        for (let z = 0; z < CHUNK_SIZE_Z; z++) {
          const srcRowStart = localBlockIndex(0, y, z);
          const dstRowStart = paddedBlockIndex(1, y, z + 1);
          padded.set(src.subarray(srcRowStart, srcRowStart + CHUNK_SIZE_X), dstRowStart);
        }
      }
    }

    const west = this.getChunk(cx - 1, cz);
    if (west) {
      for (let y = 0; y < CHUNK_SIZE_Y; y++) {
        for (let z = 0; z < CHUNK_SIZE_Z; z++) {
          padded[paddedBlockIndex(0, y, z + 1)] = west.voxels[localBlockIndex(CHUNK_SIZE_X - 1, y, z)] ?? 0;
        }
      }
    }

    const east = this.getChunk(cx + 1, cz);
    if (east) {
      for (let y = 0; y < CHUNK_SIZE_Y; y++) {
        for (let z = 0; z < CHUNK_SIZE_Z; z++) {
          padded[paddedBlockIndex(PADDED_SIZE_X - 1, y, z + 1)] = east.voxels[localBlockIndex(0, y, z)] ?? 0;
        }
      }
    }

    const north = this.getChunk(cx, cz - 1);
    if (north) {
      for (let y = 0; y < CHUNK_SIZE_Y; y++) {
        const srcRowStart = localBlockIndex(0, y, CHUNK_SIZE_Z - 1);
        const dstRowStart = paddedBlockIndex(1, y, 0);
        padded.set(north.voxels.subarray(srcRowStart, srcRowStart + CHUNK_SIZE_X), dstRowStart);
      }
    }

    const south = this.getChunk(cx, cz + 1);
    if (south) {
      for (let y = 0; y < CHUNK_SIZE_Y; y++) {
        const srcRowStart = localBlockIndex(0, y, 0);
        const dstRowStart = paddedBlockIndex(1, y, PADDED_SIZE_Z - 1);
        padded.set(south.voxels.subarray(srcRowStart, srcRowStart + CHUNK_SIZE_X), dstRowStart);
      }
    }

    // 4 diagonal corners for accurate vertex Ambient Occlusion across chunk corners
    const nw = this.getChunk(cx - 1, cz - 1);
    if (nw) {
      for (let y = 0; y < CHUNK_SIZE_Y; y++) {
        padded[paddedBlockIndex(0, y, 0)] = nw.voxels[localBlockIndex(CHUNK_SIZE_X - 1, y, CHUNK_SIZE_Z - 1)] ?? 0;
      }
    }

    const ne = this.getChunk(cx + 1, cz - 1);
    if (ne) {
      for (let y = 0; y < CHUNK_SIZE_Y; y++) {
        padded[paddedBlockIndex(PADDED_SIZE_X - 1, y, 0)] = ne.voxels[localBlockIndex(0, y, CHUNK_SIZE_Z - 1)] ?? 0;
      }
    }

    const sw = this.getChunk(cx - 1, cz + 1);
    if (sw) {
      for (let y = 0; y < CHUNK_SIZE_Y; y++) {
        padded[paddedBlockIndex(0, y, PADDED_SIZE_Z - 1)] = sw.voxels[localBlockIndex(CHUNK_SIZE_X - 1, y, 0)] ?? 0;
      }
    }

    const se = this.getChunk(cx + 1, cz + 1);
    if (se) {
      for (let y = 0; y < CHUNK_SIZE_Y; y++) {
        padded[paddedBlockIndex(PADDED_SIZE_X - 1, y, PADDED_SIZE_Z - 1)] = se.voxels[localBlockIndex(0, y, 0)] ?? 0;
      }
    }

    return padded;
  }
}
