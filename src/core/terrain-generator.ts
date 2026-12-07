import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import { BlockId } from './blocks';
import { VoxelChunk } from './chunk';
import {
  CHUNK_SIZE_X,
  CHUNK_SIZE_Y,
  CHUNK_SIZE_Z,
  localBlockIndex
} from './coords';
import { createMulberry32, hashCoords2D } from './rng';

export const DEFAULT_WORLD_SEED = 20260420;
const SAND_HEIGHT_THRESHOLD = 18;
const BASE_HEIGHT = 20;
const HEIGHT_AMPLITUDE = 14;
const NOISE_SCALE = 0.018;
const TREE_SEARCH_MARGIN = 2;

export class TerrainGenerator {
  readonly seed: number;
  private readonly noise2D: NoiseFunction2D;

  constructor(seed: number = DEFAULT_WORLD_SEED) {
    this.seed = seed | 0;
    this.noise2D = createNoise2D(createMulberry32(this.seed));
  }

  sampleSurfaceHeight(wx: number, wz: number): number {
    let amplitude = 1.0;
    let frequency = NOISE_SCALE;
    let total = 0;
    let maxAmplitude = 0;

    // 3-octave FBM
    for (let octave = 0; octave < 3; octave++) {
      total += this.noise2D(wx * frequency, wz * frequency) * amplitude;
      maxAmplitude += amplitude;
      amplitude *= 0.5;
      frequency *= 2.0;
    }

    const normalized = total / maxAmplitude; // roughly [-1, 1]
    const rawHeight = Math.round(BASE_HEIGHT + normalized * HEIGHT_AMPLITUDE);
    const clampedRaw = Math.max(4, Math.min(CHUNK_SIZE_Y - 12, rawHeight));

    // Smoothly taper terrain around the company campus into a gentle landscaped valley
    const dxCampus = wx < -16 ? -16 - wx : wx > 48 ? wx - 48 : 0;
    const dzCampus = wz < -16 ? -16 - wz : wz > 48 ? wz - 48 : 0;
    const campusDist = Math.max(dxCampus, dzCampus);
    if (campusDist > 0) {
      const t = Math.min(1, campusDist / 26);
      const smoothT = t * t * (3 - 2 * t);
      const gentleHill = 10 + Math.max(0, (clampedRaw - 12) * 0.48);
      return Math.round(10 + (gentleHill - 10) * smoothT);
    }

    return clampedRaw;
  }

  private getTreeSpecAt(wx: number, wz: number): { trunkHeight: number; surfaceY: number } | null {
    // Deterministic spacing grid: at most 1 tree candidate per 5x5 cell
    const cellX = Math.floor(wx / 5);
    const cellZ = Math.floor(wz / 5);
    const cellHash = hashCoords2D(this.seed ^ 0x51f15e, cellX, cellZ);
    const targetLx = cellHash % 5;
    const targetLz = (cellHash >>> 4) % 5;

    const localInCellX = wx - cellX * 5;
    const localInCellZ = wz - cellZ * 5;
    if (localInCellX !== targetLx || localInCellZ !== targetLz) {
      return null;
    }

    // ~38% of 5x5 cells spawn a tree if terrain is Grass above sand level
    const spawnRoll = (cellHash >>> 8) & 0xff;
    if (spawnRoll > 98) {
      return null;
    }

    // Avoid spawning procedural voxel trees directly inside/against the facility perimeter
    if (wx >= -22 && wx <= 54 && wz >= -22 && wz <= 38) {
      return null;
    }

    const surfaceY = this.sampleSurfaceHeight(wx, wz);
    if (surfaceY <= SAND_HEIGHT_THRESHOLD || surfaceY + 7 >= CHUNK_SIZE_Y) {
      return null;
    }

    const trunkHeight = 4 + ((cellHash >>> 16) & 1); // 4 or 5 blocks
    return { trunkHeight, surfaceY };
  }

  generateChunkVoxels(cx: number, cz: number): Uint8Array {
    const chunk = new VoxelChunk(cx, cz);
    const voxels = chunk.voxels;
    const baseWx = (cx | 0) * CHUNK_SIZE_X;
    const baseWz = (cz | 0) * CHUNK_SIZE_Z;

    // 1. Base terrain columns
    for (let lz = 0; lz < CHUNK_SIZE_Z; lz++) {
      const wz = baseWz + lz;
      for (let lx = 0; lx < CHUNK_SIZE_X; lx++) {
        const wx = baseWx + lx;
        const surfaceY = this.sampleSurfaceHeight(wx, wz);
        const isSandy = surfaceY <= SAND_HEIGHT_THRESHOLD;
        const topBlock = isSandy ? BlockId.Sand : BlockId.Grass;
        const subBlock = isSandy ? BlockId.Sand : BlockId.Dirt;

        voxels[localBlockIndex(lx, 0, lz)] = BlockId.Bedrock;

        const stoneTop = Math.max(1, surfaceY - 3);
        for (let y = 1; y < stoneTop; y++) {
          voxels[localBlockIndex(lx, y, lz)] = BlockId.Stone;
        }
        for (let y = stoneTop; y < surfaceY; y++) {
          voxels[localBlockIndex(lx, y, lz)] = subBlock;
        }
        voxels[localBlockIndex(lx, surfaceY, lz)] = topBlock;
      }
    }

    // 2. Deterministic trees (checking a 2-block margin outside chunk borders so canopies never clip)
    for (let dz = -TREE_SEARCH_MARGIN; dz < CHUNK_SIZE_Z + TREE_SEARCH_MARGIN; dz++) {
      const wz = baseWz + dz;
      for (let dx = -TREE_SEARCH_MARGIN; dx < CHUNK_SIZE_X + TREE_SEARCH_MARGIN; dx++) {
        const wx = baseWx + dx;
        const spec = this.getTreeSpecAt(wx, wz);
        if (!spec) {
          continue;
        }

        const { trunkHeight, surfaceY } = spec;
        const trunkTopY = surfaceY + trunkHeight;

        // Place trunk if inside chunk
        if (dx >= 0 && dx < CHUNK_SIZE_X && dz >= 0 && dz < CHUNK_SIZE_Z) {
          // Convert grass beneath trunk to dirt
          voxels[localBlockIndex(dx, surfaceY, dz)] = BlockId.Dirt;
          for (let y = surfaceY + 1; y <= trunkTopY; y++) {
            voxels[localBlockIndex(dx, y, dz)] = BlockId.Wood;
          }
        }

        // Place canopy layers
        for (let ly = trunkTopY - 2; ly <= trunkTopY + 1; ly++) {
          if (ly <= 0 || ly >= CHUNK_SIZE_Y) {
            continue;
          }
          const radius = ly >= trunkTopY ? 1 : 2;
          for (let czOff = -radius; czOff <= radius; czOff++) {
            const lz = dz + czOff;
            if (lz < 0 || lz >= CHUNK_SIZE_Z) {
              continue;
            }
            for (let cxOff = -radius; cxOff <= radius; cxOff++) {
              const lx = dx + cxOff;
              if (lx < 0 || lx >= CHUNK_SIZE_X) {
                continue;
              }
              // Round off outer corners on lower canopy layers
              if (
                radius === 2 &&
                Math.abs(cxOff) === 2 &&
                Math.abs(czOff) === 2 &&
                ly === trunkTopY - 2
              ) {
                continue;
              }
              const idx = localBlockIndex(lx, ly, lz);
              if (voxels[idx] === BlockId.Air) {
                voxels[idx] = BlockId.Leaves;
              }
            }
          }
        }
      }
    }

    return voxels;
  }

  generateChunk(cx: number, cz: number): VoxelChunk {
    return new VoxelChunk(cx, cz, this.generateChunkVoxels(cx, cz));
  }
}
