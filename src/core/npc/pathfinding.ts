import { isBlockSolid } from '../blocks';

export interface WalkabilityView {
  getWorldBlock(wx: number, wy: number, wz: number): number;
}

export interface GridCell {
  readonly x: number;
  readonly z: number;
}

export interface GridBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export const DEFAULT_FACILITY_BOUNDS: GridBounds = {
  minX: -14,
  maxX: 40,
  minZ: -12,
  maxZ: 32
};

export function isWalkableCell(
  world: WalkabilityView,
  wx: number,
  wz: number,
  floorY: number,
  isBlockedExtra?: (x: number, z: number) => boolean
): boolean {
  if (isBlockedExtra && isBlockedExtra(wx, wz)) {
    return false;
  }
  const floor = world.getWorldBlock(wx, floorY, wz);
  const feet = world.getWorldBlock(wx, floorY + 1, wz);
  const head = world.getWorldBlock(wx, floorY + 2, wz);
  return isBlockSolid(floor) && !isBlockSolid(feet) && !isBlockSolid(head);
}

interface AStarNode {
  x: number;
  z: number;
  g: number;
  f: number;
  parentKey: string | null;
}

function cellKey(x: number, z: number): string {
  return `${x},${z}`;
}

const DIRECTIONS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2]
];

/**
 * Deterministic 8-way grid A* without diagonal corner-cutting.
 * Returns a path of cell centers (excluding the start cell, including goal cell).
 */
export function findGridPath(
  world: WalkabilityView,
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  floorY: number,
  bounds: GridBounds = DEFAULT_FACILITY_BOUNDS,
  isBlockedExtra?: (x: number, z: number) => boolean
): GridCell[] {
  const sx = Math.floor(startX);
  const sz = Math.floor(startZ);
  const gx = Math.floor(goalX);
  const gz = Math.floor(goalZ);

  if (sx === gx && sz === gz) {
    return [{ x: gx, z: gz }];
  }

  if (!isWalkableCell(world, gx, gz, floorY, isBlockedExtra)) {
    return [];
  }

  const startKey = cellKey(sx, sz);
  const goalKey = cellKey(gx, gz);
  const open = new Map<string, AStarNode>();
  const closed = new Map<string, AStarNode>();

  const heuristic = (x: number, z: number): number => {
    const dx = Math.abs(x - gx);
    const dz = Math.abs(z - gz);
    return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
  };

  open.set(startKey, {
    x: sx,
    z: sz,
    g: 0,
    f: heuristic(sx, sz),
    parentKey: null
  });

  let iterations = 0;
  const maxIterations = 4096;

  while (open.size > 0 && iterations < maxIterations) {
    iterations += 1;

    // Deterministic minimum selection (tie-break by coordinate key)
    let bestKey = '';
    let bestNode: AStarNode | null = null;
    for (const [k, node] of open) {
      if (
        !bestNode ||
        node.f < bestNode.f - 1e-6 ||
        (Math.abs(node.f - bestNode.f) <= 1e-6 && k < bestKey)
      ) {
        bestKey = k;
        bestNode = node;
      }
    }

    if (!bestNode) {
      break;
    }

    open.delete(bestKey);
    closed.set(bestKey, bestNode);

    if (bestKey === goalKey) {
      const reversed: GridCell[] = [];
      let cursor: AStarNode | undefined = bestNode;
      while (cursor && cursor.parentKey !== null) {
        reversed.push({ x: cursor.x, z: cursor.z });
        cursor = closed.get(cursor.parentKey);
      }
      reversed.reverse();
      return reversed;
    }

    for (const [dx, dz, stepCost] of DIRECTIONS) {
      const nx = bestNode.x + dx;
      const nz = bestNode.z + dz;

      if (nx < bounds.minX || nx > bounds.maxX || nz < bounds.minZ || nz > bounds.maxZ) {
        continue;
      }

      const nKey = cellKey(nx, nz);
      if (closed.has(nKey)) {
        continue;
      }

      if (!isWalkableCell(world, nx, nz, floorY, isBlockedExtra)) {
        continue;
      }

      if (dx !== 0 && dz !== 0) {
        if (
          !isWalkableCell(world, bestNode.x + dx, bestNode.z, floorY, isBlockedExtra) ||
          !isWalkableCell(world, bestNode.x, bestNode.z + dz, floorY, isBlockedExtra)
        ) {
          continue;
        }
      }

      const tentativeG = bestNode.g + stepCost;
      const existing = open.get(nKey);
      if (!existing || tentativeG < existing.g - 1e-6) {
        open.set(nKey, {
          x: nx,
          z: nz,
          g: tentativeG,
          f: tentativeG + heuristic(nx, nz),
          parentKey: bestKey
        });
      }
    }
  }

  return [];
}
