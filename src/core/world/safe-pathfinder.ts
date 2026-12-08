import { BlockId } from '../blocks';
import { FLOOR_LAYER_META, type FloorLayerStore } from '../floor-layers';
import type { CarryItemKind } from '../interaction/interaction-engine';
import {
  DEFAULT_FACILITY_BOUNDS,
  isWalkableCell,
  type GridBounds,
  type GridCell,
  type WalkabilityView
} from '../npc/pathfinding';

export interface SafeDepositRoute {
  readonly destinationCell: GridCell;
  readonly anchorBlockCell: GridCell;
  readonly destinationLabel: string;
  readonly path: ReadonlyArray<GridCell>;
  readonly isAtDestination: boolean;
}

const HAZARD_PENALTY_COST = 45;

const NEIGHBORS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2]
];

const ADJACENT_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1]
];

function keyOf(x: number, z: number): string {
  return `${x},${z}`;
}

function getTargetBlockForCarry(
  carrying: CarryItemKind,
  targetBin: 'white' | 'black' | 'green' | 'red' | null | undefined
): { blockId: BlockId; label: string } | null {
  if (carrying === 'none') return null;
  if (carrying === 'trash_bag') {
    if (targetBin === 'white') {
      return { blockId: BlockId.BinWhite, label: 'Caneca Blanca (Aprovechables)' };
    }
    if (targetBin === 'green') {
      return { blockId: BlockId.BinGreen, label: 'Caneca Verde (Orgánicos)' };
    }
    if (targetBin === 'red') {
      return { blockId: BlockId.BinRed, label: 'Caneca Roja (Peligrosos)' };
    }
    return { blockId: BlockId.BinBlack, label: 'Caneca Negra (No aprovechables)' };
  }
  return { blockId: BlockId.Shelf, label: 'Estantería segura' };
}

/**
 * Computes the shortest safe grid path from the player's current cell to the nearest
 * valid deposit spot (shelf for boxes/crates, Res. 2184 bin for trash bags),
 * strongly penalizing uncontrolled floor hazards so the route steers safely around them.
 */
export function findSafeDepositRoute(
  startX: number,
  startZ: number,
  carrying: CarryItemKind,
  targetBin: 'white' | 'black' | 'green' | 'red' | null | undefined,
  world: WalkabilityView,
  floorStore: FloorLayerStore,
  floorY: number,
  bounds: GridBounds = DEFAULT_FACILITY_BOUNDS
): SafeDepositRoute | null {
  const targetSpec = getTargetBlockForCarry(carrying, targetBin);
  if (!targetSpec) return null;

  const depositTargets = new Map<string, GridCell>();
  for (let z = bounds.minZ; z <= bounds.maxZ; z++) {
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      if (world.getWorldBlock(x, floorY + 1, z) !== targetSpec.blockId) {
        continue;
      }
      for (const [dx, dz] of ADJACENT_OFFSETS) {
        const nx = x + dx;
        const nz = z + dz;
        if (nx < bounds.minX || nx > bounds.maxX || nz < bounds.minZ || nz > bounds.maxZ) {
          continue;
        }
        if (!isWalkableCell(world, nx, nz, floorY)) {
          continue;
        }
        const k = keyOf(nx, nz);
        if (!depositTargets.has(k)) {
          depositTargets.set(k, { x, z });
        }
      }
    }
  }

  if (depositTargets.size === 0) return null;

  const sx = Math.floor(startX);
  const sz = Math.floor(startZ);
  const startKey = keyOf(sx, sz);

  const startAnchor = depositTargets.get(startKey);
  if (startAnchor) {
    return {
      destinationCell: { x: sx, z: sz },
      anchorBlockCell: startAnchor,
      destinationLabel: targetSpec.label,
      path: [{ x: sx, z: sz }],
      isAtDestination: true
    };
  }

  const dist = new Map<string, number>([[startKey, 0]]);
  const parent = new Map<string, string | null>([[startKey, null]]);
  const coords = new Map<string, GridCell>([[startKey, { x: sx, z: sz }]]);
  const visited = new Set<string>();
  const queue: Array<{ key: string; cost: number }> = [{ key: startKey, cost: 0 }];

  let bestGoalKey: string | null = null;

  while (queue.length > 0) {
    let minIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (queue[i]!.cost < queue[minIdx]!.cost) {
        minIdx = i;
      }
    }
    const current = queue.splice(minIdx, 1)[0]!;
    if (visited.has(current.key)) continue;
    visited.add(current.key);

    if (depositTargets.has(current.key)) {
      bestGoalKey = current.key;
      break;
    }

    const currCell = coords.get(current.key)!;
    for (const [dx, dz, stepDist] of NEIGHBORS) {
      const nx = currCell.x + dx;
      const nz = currCell.z + dz;
      if (nx < bounds.minX || nx > bounds.maxX || nz < bounds.minZ || nz > bounds.maxZ) {
        continue;
      }
      if (!isWalkableCell(world, nx, nz, floorY)) {
        continue;
      }
      if (
        dx !== 0 &&
        dz !== 0 &&
        (!isWalkableCell(world, currCell.x + dx, currCell.z, floorY) ||
          !isWalkableCell(world, currCell.x, currCell.z + dz, floorY))
      ) {
        continue;
      }

      const nKey = keyOf(nx, nz);
      if (visited.has(nKey)) continue;

      const entry = floorStore.getAt(nx, floorY, nz);
      const isUnsafe =
        entry !== undefined &&
        !entry.controlled &&
        FLOOR_LAYER_META[entry.kind].category !== 'control';
      const nextCost = current.cost + stepDist + (isUnsafe ? HAZARD_PENALTY_COST : 0);

      if (nextCost < (dist.get(nKey) ?? Infinity)) {
        dist.set(nKey, nextCost);
        parent.set(nKey, current.key);
        coords.set(nKey, { x: nx, z: nz });
        queue.push({ key: nKey, cost: nextCost });
      }
    }
  }

  if (!bestGoalKey) return null;

  const path: GridCell[] = [];
  let cursor: string | null = bestGoalKey;
  while (cursor !== null) {
    path.push(coords.get(cursor)!);
    cursor = parent.get(cursor) ?? null;
  }
  path.reverse();

  return {
    destinationCell: coords.get(bestGoalKey)!,
    anchorBlockCell: depositTargets.get(bestGoalKey)!,
    destinationLabel: targetSpec.label,
    path,
    isAtDestination: false
  };
}
