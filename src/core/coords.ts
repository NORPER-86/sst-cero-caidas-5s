export const CHUNK_SIZE_X = 16;
export const CHUNK_SIZE_Y = 64;
export const CHUNK_SIZE_Z = 16;
export const CHUNK_ACTIVE_VOLUME = CHUNK_SIZE_X * CHUNK_SIZE_Y * CHUNK_SIZE_Z; // 16384
export const CHUNK_VOLUME = 65536; // 64 KB fixed chunk buffer contract

export const PADDED_SIZE_X = CHUNK_SIZE_X + 2; // 18
export const PADDED_SIZE_Y = CHUNK_SIZE_Y;     // 64
export const PADDED_SIZE_Z = CHUNK_SIZE_Z + 2; // 18
export const PADDED_VOLUME = PADDED_SIZE_X * PADDED_SIZE_Y * PADDED_SIZE_Z; // 20736

/**
 * Euclidean division to map a world integer coordinate to a chunk coordinate.
 * Ensures negative coordinates don't mirror around 0 (e.g. -1 -> chunk -1, -16 -> chunk -1, -17 -> chunk -2).
 */
export function worldToChunkCoord(worldCoord: number): number {
  return Math.floor(worldCoord / CHUNK_SIZE_X);
}

/**
 * Euclidean modulo to map a world integer coordinate to a local [0..15] coordinate.
 * Normalizes -0 to +0.
 */
export function worldToLocalCoord(worldCoord: number): number {
  const mod = ((worldCoord % CHUNK_SIZE_X) + CHUNK_SIZE_X) % CHUNK_SIZE_X;
  return mod === 0 ? 0 : mod;
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx | 0},${cz | 0}`;
}

export function parseChunkKey(key: string): { cx: number; cz: number } {
  const comma = key.indexOf(',');
  if (comma === -1) {
    return { cx: 0, cz: 0 };
  }
  return {
    cx: Number(key.slice(0, comma)),
    cz: Number(key.slice(comma + 1))
  };
}

export function localBlockIndex(x: number, y: number, z: number): number {
  return (y * CHUNK_SIZE_Z + z) * CHUNK_SIZE_X + x;
}

export function paddedBlockIndex(px: number, py: number, pz: number): number {
  return (py * PADDED_SIZE_Z + pz) * PADDED_SIZE_X + px;
}
