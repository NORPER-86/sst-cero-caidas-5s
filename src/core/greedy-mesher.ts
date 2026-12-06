import { getBlockFaceLayer, isBlockOpaque } from './blocks';
import {
  CHUNK_SIZE_X,
  CHUNK_SIZE_Y,
  CHUNK_SIZE_Z,
  PADDED_SIZE_X,
  PADDED_SIZE_Z,
  PADDED_VOLUME,
  paddedBlockIndex
} from './coords';

export interface GreedyMeshResult {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly texLayers: Float32Array;
  readonly colors: Float32Array;
  readonly indices: Uint32Array;
  readonly vertexCount: number;
  readonly triangleCount: number;
}

const AO_CURVE: readonly [number, number, number, number] = [0.42, 0.62, 0.8, 1.0];

interface FaceDescriptor {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  /** Size along slice depth, U axis, V axis */
  readonly depthSize: number;
  readonly uSize: number;
  readonly vSize: number;
}

const FACES: readonly FaceDescriptor[] = [
  // 0: +Y (u = X, v = Z)
  { nx: 0, ny: 1, nz: 0, depthSize: CHUNK_SIZE_Y, uSize: CHUNK_SIZE_X, vSize: CHUNK_SIZE_Z },
  // 1: -Y (u = X, v = Z)
  { nx: 0, ny: -1, nz: 0, depthSize: CHUNK_SIZE_Y, uSize: CHUNK_SIZE_X, vSize: CHUNK_SIZE_Z },
  // 2: +X (u = Z, v = Y)
  { nx: 1, ny: 0, nz: 0, depthSize: CHUNK_SIZE_X, uSize: CHUNK_SIZE_Z, vSize: CHUNK_SIZE_Y },
  // 3: -X (u = Z, v = Y)
  { nx: -1, ny: 0, nz: 0, depthSize: CHUNK_SIZE_X, uSize: CHUNK_SIZE_Z, vSize: CHUNK_SIZE_Y },
  // 4: +Z (u = X, v = Y)
  { nx: 0, ny: 0, nz: 1, depthSize: CHUNK_SIZE_Z, uSize: CHUNK_SIZE_X, vSize: CHUNK_SIZE_Y },
  // 5: -Z (u = X, v = Y)
  { nx: 0, ny: 0, nz: -1, depthSize: CHUNK_SIZE_Z, uSize: CHUNK_SIZE_X, vSize: CHUNK_SIZE_Y }
];

function isOpaquePadded(padded: Uint8Array, px: number, py: number, pz: number): boolean {
  if (py < 0) {
    return true; // Solid Bedrock below y = 0
  }
  if (py >= CHUNK_SIZE_Y) {
    return false; // Air above y = 63
  }
  if (px < 0 || px >= PADDED_SIZE_X || pz < 0 || pz >= PADDED_SIZE_Z) {
    return false;
  }
  const id = padded[paddedBlockIndex(px, py, pz)] ?? 0;
  return isBlockOpaque(id);
}

function vertexAO(side1: boolean, side2: boolean, corner: boolean): number {
  if (side1 && side2) {
    return 0;
  }
  return 3 - ((side1 ? 1 : 0) + (side2 ? 1 : 0) + (corner ? 1 : 0));
}

function getCoordsForFace(
  faceIdx: number,
  d: number,
  u: number,
  v: number
): [number, number, number] {
  switch (faceIdx) {
    case 0:
    case 1:
      return [u, d, v]; // ±Y: depth=Y, u=X, v=Z
    case 2:
    case 3:
      return [d, v, u]; // ±X: depth=X, u=Z, v=Y
    default:
      return [u, v, d]; // ±Z: depth=Z, u=X, v=Y
  }
}

/**
 * Computes the 4 corner AO values (matching p0, p1, p2, p3 vertex order)
 * for a face at chunk-local (lx, ly, lz).
 */
function computeFaceCornerAO(
  padded: Uint8Array,
  faceIdx: number,
  lx: number,
  ly: number,
  lz: number
): [number, number, number, number] {
  const px = lx + 1;
  const py = ly;
  const pz = lz + 1;

  // Sample in the air-side plane of the face
  switch (faceIdx) {
    case 0: {
      // +Y: p0=(x,y+1,z+1), p1=(x+1,y+1,z+1), p2=(x+1,y+1,z), p3=(x,y+1,z)
      const ny = py + 1;
      const mx = isOpaquePadded(padded, px - 1, ny, pz);
      const pxo = isOpaquePadded(padded, px + 1, ny, pz);
      const mz = isOpaquePadded(padded, px, ny, pz - 1);
      const pzo = isOpaquePadded(padded, px, ny, pz + 1);
      const mxpz = isOpaquePadded(padded, px - 1, ny, pz + 1);
      const pxpz = isOpaquePadded(padded, px + 1, ny, pz + 1);
      const pxmz = isOpaquePadded(padded, px + 1, ny, pz - 1);
      const mxmz = isOpaquePadded(padded, px - 1, ny, pz - 1);
      return [
        vertexAO(mx, pzo, mxpz),
        vertexAO(pxo, pzo, pxpz),
        vertexAO(pxo, mz, pxmz),
        vertexAO(mx, mz, mxmz)
      ];
    }
    case 1: {
      // -Y: p0=(x,y,z), p1=(x+1,y,z), p2=(x+1,y,z+1), p3=(x,y,z+1)
      const ny = py - 1;
      const mx = isOpaquePadded(padded, px - 1, ny, pz);
      const pxo = isOpaquePadded(padded, px + 1, ny, pz);
      const mz = isOpaquePadded(padded, px, ny, pz - 1);
      const pzo = isOpaquePadded(padded, px, ny, pz + 1);
      const mxmz = isOpaquePadded(padded, px - 1, ny, pz - 1);
      const pxmz = isOpaquePadded(padded, px + 1, ny, pz - 1);
      const pxpz = isOpaquePadded(padded, px + 1, ny, pz + 1);
      const mxpz = isOpaquePadded(padded, px - 1, ny, pz + 1);
      return [
        vertexAO(mx, mz, mxmz),
        vertexAO(pxo, mz, pxmz),
        vertexAO(pxo, pzo, pxpz),
        vertexAO(mx, pzo, mxpz)
      ];
    }
    case 2: {
      // +X: p0=(x+1,y,z+1), p1=(x+1,y,z), p2=(x+1,y+1,z), p3=(x+1,y+1,z+1)
      const nx = px + 1;
      const my = isOpaquePadded(padded, nx, py - 1, pz);
      const pyo = isOpaquePadded(padded, nx, py + 1, pz);
      const mz = isOpaquePadded(padded, nx, py, pz - 1);
      const pzo = isOpaquePadded(padded, nx, py, pz + 1);
      const mypz = isOpaquePadded(padded, nx, py - 1, pz + 1);
      const mymz = isOpaquePadded(padded, nx, py - 1, pz - 1);
      const pymz = isOpaquePadded(padded, nx, py + 1, pz - 1);
      const pypz = isOpaquePadded(padded, nx, py + 1, pz + 1);
      return [
        vertexAO(my, pzo, mypz),
        vertexAO(my, mz, mymz),
        vertexAO(pyo, mz, pymz),
        vertexAO(pyo, pzo, pypz)
      ];
    }
    case 3: {
      // -X: p0=(x,y,z), p1=(x,y,z+1), p2=(x,y+1,z+1), p3=(x,y+1,z)
      const nx = px - 1;
      const my = isOpaquePadded(padded, nx, py - 1, pz);
      const pyo = isOpaquePadded(padded, nx, py + 1, pz);
      const mz = isOpaquePadded(padded, nx, py, pz - 1);
      const pzo = isOpaquePadded(padded, nx, py, pz + 1);
      const mymz = isOpaquePadded(padded, nx, py - 1, pz - 1);
      const mypz = isOpaquePadded(padded, nx, py - 1, pz + 1);
      const pypz = isOpaquePadded(padded, nx, py + 1, pz + 1);
      const pymz = isOpaquePadded(padded, nx, py + 1, pz - 1);
      return [
        vertexAO(my, mz, mymz),
        vertexAO(my, pzo, mypz),
        vertexAO(pyo, pzo, pypz),
        vertexAO(pyo, mz, pymz)
      ];
    }
    case 4: {
      // +Z: p0=(x,y,z+1), p1=(x+1,y,z+1), p2=(x+1,y+1,z+1), p3=(x,y+1,z+1)
      const nz = pz + 1;
      const mx = isOpaquePadded(padded, px - 1, py, nz);
      const pxo = isOpaquePadded(padded, px + 1, py, nz);
      const my = isOpaquePadded(padded, px, py - 1, nz);
      const pyo = isOpaquePadded(padded, px, py + 1, nz);
      const mxmy = isOpaquePadded(padded, px - 1, py - 1, nz);
      const pxmy = isOpaquePadded(padded, px + 1, py - 1, nz);
      const pxpy = isOpaquePadded(padded, px + 1, py + 1, nz);
      const mxpy = isOpaquePadded(padded, px - 1, py + 1, nz);
      return [
        vertexAO(mx, my, mxmy),
        vertexAO(pxo, my, pxmy),
        vertexAO(pxo, pyo, pxpy),
        vertexAO(mx, pyo, mxpy)
      ];
    }
    default: {
      // -Z: p0=(x+1,y,z), p1=(x,y,z), p2=(x,y+1,z), p3=(x+1,y+1,z)
      const nz = pz - 1;
      const mx = isOpaquePadded(padded, px - 1, py, nz);
      const pxo = isOpaquePadded(padded, px + 1, py, nz);
      const my = isOpaquePadded(padded, px, py - 1, nz);
      const pyo = isOpaquePadded(padded, px, py + 1, nz);
      const pxmy = isOpaquePadded(padded, px + 1, py - 1, nz);
      const mxmy = isOpaquePadded(padded, px - 1, py - 1, nz);
      const mxpy = isOpaquePadded(padded, px - 1, py + 1, nz);
      const pxpy = isOpaquePadded(padded, px + 1, py + 1, nz);
      return [
        vertexAO(pxo, my, pxmy),
        vertexAO(mx, my, mxmy),
        vertexAO(mx, pyo, mxpy),
        vertexAO(pxo, pyo, pxpy)
      ];
    }
  }
}

export function greedyMeshChunk(paddedVoxels: Uint8Array): GreedyMeshResult {
  if (paddedVoxels.byteLength !== PADDED_VOLUME) {
    throw new Error(
      `Invalid paddedVoxels size: expected ${PADDED_VOLUME}, got ${paddedVoxels.byteLength}`
    );
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const texLayers: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  // Reusable slice mask: -1 means empty/culled, otherwise packed (texLayer << 8) | (ao0 << 6) | (ao1 << 4) | (ao2 << 2) | ao3
  const mask = new Int32Array(CHUNK_SIZE_Y * CHUNK_SIZE_X); // max slice area is 64 * 16 = 1024

  let vertexCount = 0;

  for (let faceIdx = 0; faceIdx < FACES.length; faceIdx++) {
    const face = FACES[faceIdx]!;
    const { nx, ny, nz, depthSize, uSize, vSize } = face;

    for (let d = 0; d < depthSize; d++) {
      let anyVisible = false;

      // 1. Build 2D mask for slice d
      for (let v = 0; v < vSize; v++) {
        const rowOffset = v * uSize;
        for (let u = 0; u < uSize; u++) {
          const [lx, ly, lz] = getCoordsForFace(faceIdx, d, u, v);
          const blockId = paddedVoxels[paddedBlockIndex(lx + 1, ly, lz + 1)] ?? 0;

          if (blockId === 0 || !isBlockOpaque(blockId)) {
            mask[rowOffset + u] = -1;
            continue;
          }

          if (isOpaquePadded(paddedVoxels, lx + 1 + nx, ly + ny, lz + 1 + nz)) {
            mask[rowOffset + u] = -1;
            continue;
          }

          const layer = getBlockFaceLayer(blockId, ny);
          const [ao0, ao1, ao2, ao3] = computeFaceCornerAO(paddedVoxels, faceIdx, lx, ly, lz);
          mask[rowOffset + u] = (layer << 8) | (ao0 << 6) | (ao1 << 4) | (ao2 << 2) | ao3;
          anyVisible = true;
        }
      }

      if (!anyVisible) {
        continue;
      }

      // 2. Greedy merge across (u, v)
      for (let v = 0; v < vSize; v++) {
        for (let u = 0; u < uSize; u++) {
          const key = mask[v * uSize + u]!;
          if (key === -1) {
            continue;
          }

          // Expand width along U
          let w = 1;
          while (u + w < uSize && mask[v * uSize + (u + w)] === key) {
            w++;
          }

          // Expand height along V
          let h = 1;
          outer: while (v + h < vSize) {
            const rowBase = (v + h) * uSize;
            for (let k = 0; k < w; k++) {
              if (mask[rowBase + u + k] !== key) {
                break outer;
              }
            }
            h++;
          }

          // Clear merged cells in mask
          for (let dv = 0; dv < h; dv++) {
            const rowBase = (v + dv) * uSize;
            for (let du = 0; du < w; du++) {
              mask[rowBase + u + du] = -1;
            }
          }

          // Decode layer and corner AO values
          const layer = key >>> 8;
          const ao0 = (key >>> 6) & 3;
          const ao1 = (key >>> 4) & 3;
          const ao2 = (key >>> 2) & 3;
          const ao3 = key & 3;

          const c0 = AO_CURVE[ao0] ?? 1.0;
          const c1 = AO_CURVE[ao1] ?? 1.0;
          const c2 = AO_CURVE[ao2] ?? 1.0;
          const c3 = AO_CURVE[ao3] ?? 1.0;

          // Emit 4 vertices in CCW order matching face normal
          let x0 = 0, y0 = 0, z0 = 0;
          let x1 = 0, y1 = 0, z1 = 0;
          let x2 = 0, y2 = 0, z2 = 0;
          let x3 = 0, y3 = 0, z3 = 0;

          switch (faceIdx) {
            case 0: // +Y: u=X, v=Z
              x0 = u;     y0 = d + 1; z0 = v + h;
              x1 = u + w; y1 = d + 1; z1 = v + h;
              x2 = u + w; y2 = d + 1; z2 = v;
              x3 = u;     y3 = d + 1; z3 = v;
              break;
            case 1: // -Y: u=X, v=Z
              x0 = u;     y0 = d; z0 = v;
              x1 = u + w; y1 = d; z1 = v;
              x2 = u + w; y2 = d; z2 = v + h;
              x3 = u;     y3 = d; z3 = v + h;
              break;
            case 2: // +X: u=Z, v=Y
              x0 = d + 1; y0 = v;     z0 = u + w;
              x1 = d + 1; y1 = v;     z1 = u;
              x2 = d + 1; y2 = v + h; z2 = u;
              x3 = d + 1; y3 = v + h; z3 = u + w;
              break;
            case 3: // -X: u=Z, v=Y
              x0 = d; y0 = v;     z0 = u;
              x1 = d; y1 = v;     z1 = u + w;
              x2 = d; y2 = v + h; z2 = u + w;
              x3 = d; y3 = v + h; z3 = u;
              break;
            case 4: // +Z: u=X, v=Y
              x0 = u;     y0 = v;     z0 = d + 1;
              x1 = u + w; y1 = v;     z1 = d + 1;
              x2 = u + w; y2 = v + h; z2 = d + 1;
              x3 = u;     y3 = v + h; z3 = d + 1;
              break;
            default: // -Z: u=X, v=Y
              x0 = u + w; y0 = v;     z0 = d;
              x1 = u;     y1 = v;     z1 = d;
              x2 = u;     y2 = v + h; z2 = d;
              x3 = u + w; y3 = v + h; z3 = d;
              break;
          }

          positions.push(
            x0, y0, z0,
            x1, y1, z1,
            x2, y2, z2,
            x3, y3, z3
          );
          normals.push(
            nx, ny, nz,
            nx, ny, nz,
            nx, ny, nz,
            nx, ny, nz
          );
          uvs.push(
            0, 0,
            w, 0,
            w, h,
            0, h
          );
          texLayers.push(layer, layer, layer, layer);
          colors.push(
            c0, c0, c0,
            c1, c1, c1,
            c2, c2, c2,
            c3, c3, c3
          );

          // Anisotropy-aware diagonal flip to prevent AO interpolation artifacts
          if (ao0 + ao2 > ao1 + ao3) {
            indices.push(
              vertexCount, vertexCount + 1, vertexCount + 2,
              vertexCount, vertexCount + 2, vertexCount + 3
            );
          } else {
            indices.push(
              vertexCount + 1, vertexCount + 2, vertexCount + 3,
              vertexCount + 1, vertexCount + 3, vertexCount
            );
          }

          vertexCount += 4;
          u += w - 1;
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    texLayers: new Float32Array(texLayers),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
    vertexCount,
    triangleCount: indices.length / 3
  };
}
