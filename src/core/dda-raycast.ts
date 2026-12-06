import { isBlockSolid, type BlockId } from './blocks';
import type { WorldStore } from './world-store';

export const MAX_RAYCAST_DISTANCE = 6.0;

export interface VoxelRaycastHit {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly id: BlockId;
  readonly hitNormal: readonly [number, number, number];
  readonly distance: number;
}

export function getCameraForwardVector(yaw: number, pitch: number): [number, number, number] {
  const cosPitch = Math.cos(pitch);
  return [
    -Math.sin(yaw) * cosPitch,
    Math.sin(pitch),
    -Math.cos(yaw) * cosPitch
  ];
}

/**
 * Exact Amanatides & Woo 3D DDA voxel traversal.
 * Never uses THREE.Raycaster against triangulated meshes.
 */
export function raycastVoxelDDA(
  worldStore: WorldStore,
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  maxDistance: number = MAX_RAYCAST_DISTANCE
): VoxelRaycastHit | null {
  const len = Math.hypot(dirX, dirY, dirZ);
  if (len < 1e-8) {
    return null;
  }

  const dx = dirX / len;
  const dy = dirY / len;
  const dz = dirZ / len;

  let ix = Math.floor(originX);
  let iy = Math.floor(originY);
  let iz = Math.floor(originZ);

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Infinity;

  let tMaxX =
    stepX > 0
      ? (ix + 1 - originX) * tDeltaX
      : stepX < 0
        ? (originX - ix) * tDeltaX
        : Infinity;
  let tMaxY =
    stepY > 0
      ? (iy + 1 - originY) * tDeltaY
      : stepY < 0
        ? (originY - iy) * tDeltaY
        : Infinity;
  let tMaxZ =
    stepZ > 0
      ? (iz + 1 - originZ) * tDeltaZ
      : stepZ < 0
        ? (originZ - iz) * tDeltaZ
        : Infinity;

  let hitNormalX = 0;
  let hitNormalY = 0;
  let hitNormalZ = 0;
  let distance = 0;

  while (distance <= maxDistance) {
    const blockId = worldStore.getWorldBlock(ix, iy, iz);
    if (isBlockSolid(blockId)) {
      return {
        x: ix,
        y: iy,
        z: iz,
        id: blockId,
        hitNormal: [hitNormalX, hitNormalY, hitNormalZ],
        distance
      };
    }

    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        distance = tMaxX;
        ix += stepX;
        tMaxX += tDeltaX;
        hitNormalX = -stepX;
        hitNormalY = 0;
        hitNormalZ = 0;
      } else {
        distance = tMaxZ;
        iz += stepZ;
        tMaxZ += tDeltaZ;
        hitNormalX = 0;
        hitNormalY = 0;
        hitNormalZ = -stepZ;
      }
    } else {
      if (tMaxY < tMaxZ) {
        distance = tMaxY;
        iy += stepY;
        tMaxY += tDeltaY;
        hitNormalX = 0;
        hitNormalY = -stepY;
        hitNormalZ = 0;
      } else {
        distance = tMaxZ;
        iz += stepZ;
        tMaxZ += tDeltaZ;
        hitNormalX = 0;
        hitNormalY = 0;
        hitNormalZ = -stepZ;
      }
    }
  }

  return null;
}
