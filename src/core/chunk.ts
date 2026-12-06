import { BlockId } from './blocks';
import {
  CHUNK_SIZE_X,
  CHUNK_SIZE_Y,
  CHUNK_SIZE_Z,
  CHUNK_VOLUME,
  localBlockIndex
} from './coords';

export class VoxelChunk {
  readonly cx: number;
  readonly cz: number;
  readonly voxels: Uint8Array;

  constructor(cx: number, cz: number, initialVoxels?: Uint8Array) {
    this.cx = cx | 0;
    this.cz = cz | 0;
    if (initialVoxels) {
      if (initialVoxels.byteLength !== CHUNK_VOLUME) {
        throw new Error(
          `Invalid VoxelChunk buffer size: expected ${CHUNK_VOLUME}, got ${initialVoxels.byteLength}`
        );
      }
      this.voxels = initialVoxels;
    } else {
      this.voxels = new Uint8Array(CHUNK_VOLUME);
    }
  }

  getBlock(x: number, y: number, z: number): BlockId {
    if (y < 0) {
      return BlockId.Bedrock;
    }
    if (y >= CHUNK_SIZE_Y) {
      return BlockId.Air;
    }
    if (x < 0 || x >= CHUNK_SIZE_X || z < 0 || z >= CHUNK_SIZE_Z) {
      return BlockId.Air;
    }
    const idx = localBlockIndex(x, y, z);
    return (this.voxels[idx] ?? BlockId.Air) as BlockId;
  }

  setBlock(x: number, y: number, z: number, id: BlockId): boolean {
    if (
      x < 0 ||
      x >= CHUNK_SIZE_X ||
      y < 0 ||
      y >= CHUNK_SIZE_Y ||
      z < 0 ||
      z >= CHUNK_SIZE_Z
    ) {
      return false;
    }
    const idx = localBlockIndex(x, y, z);
    if (this.voxels[idx] === id) {
      return false;
    }
    this.voxels[idx] = id;
    return true;
  }
}
