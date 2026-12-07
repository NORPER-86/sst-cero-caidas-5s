import { BlockId, isBlockSolid } from '../blocks';
import type { FloorLayerStore } from '../floor-layers';
import type { GridCell, WalkabilityView } from '../npc/pathfinding';

export type TapeIssueCode =
  | 'too_few_posts'
  | 'open_loop'
  | 'segment_too_long'
  | 'self_intersection'
  | 'blocks_solid'
  | 'blocks_exit'
  | 'no_target_enclosed';

export interface TapeIssue {
  readonly code: TapeIssueCode;
  readonly message: string;
}

export interface TapeValidationResult {
  readonly valid: boolean;
  readonly issues: readonly TapeIssue[];
  readonly perimeterCells: readonly GridCell[];
  readonly enclosedCells: readonly GridCell[];
  readonly enclosedHazardsCount: number;
  readonly message: string;
}

function cellKey(x: number, z: number): string {
  return `${x},${z}`;
}

/**
 * Bresenham grid rasterization between two integer cells.
 */
export function rasterizeGridSegment(a: GridCell, b: GridCell): GridCell[] {
  const cells: GridCell[] = [];
  let x0 = a.x;
  let z0 = a.z;
  const x1 = b.x;
  const z1 = b.z;

  const dx = Math.abs(x1 - x0);
  const dz = Math.abs(z1 - z0);
  const sx = x0 < x1 ? 1 : -1;
  const sz = z0 < z1 ? 1 : -1;
  let err = dx - dz;

  while (true) {
    cells.push({ x: x0, z: z0 });
    if (x0 === x1 && z0 === z1) break;
    const e2 = 2 * err;
    if (e2 > -dz) {
      err -= dz;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      z0 += sz;
    }
  }
  return cells;
}

function segmentsIntersect(a1: GridCell, a2: GridCell, b1: GridCell, b2: GridCell): boolean {
  const ccw = (p1: GridCell, p2: GridCell, p3: GridCell): number =>
    (p3.z - p1.z) * (p2.x - p1.x) - (p2.z - p1.z) * (p3.x - p1.x);
  const d1 = ccw(a1, a2, b1);
  const d2 = ccw(a1, a2, b2);
  const d3 = ccw(b1, b2, a1);
  const d4 = ccw(b1, b2, a2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * Validates a closed 5S yellow-tape perimeter loop:
 * - Minimum 3 posts forming a closed polygon without self-intersection
 * - Does not cross solid walls or block EmergencyExit cells
 * - Encloses an area cleanly (and detects enclosed hazards / obstacles)
 */
export function validateTapePerimeter(
  posts: readonly GridCell[],
  world: WalkabilityView,
  floors: FloorLayerStore,
  floorY: number,
  closed = true
): TapeValidationResult {
  const issues: TapeIssue[] = [];

  if (posts.length < 3) {
    issues.push({
      code: 'too_few_posts',
      message: 'Coloca al menos 3 postes de cinta 5S para formar un perímetro cerrado.'
    });
  }
  if (!closed) {
    issues.push({
      code: 'open_loop',
      message: 'El perímetro quedó abierto: vuelve al primer poste para cerrar la cinta 5S.'
    });
  }

  const segCount = closed ? posts.length : Math.max(0, posts.length - 1);
  const perimeterSet = new Map<string, GridCell>();

  for (let i = 0; i < segCount; i++) {
    const p1 = posts[i]!;
    const p2 = posts[(i + 1) % posts.length]!;
    const len = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    if (len > 12) {
      issues.push({
        code: 'segment_too_long',
        message: 'Un tramo de cinta supera 12 m; coloca postes intermedios.'
      });
    }

    for (let j = i + 2; j < segCount; j++) {
      if (i === 0 && j === segCount - 1) continue;
      const q1 = posts[j]!;
      const q2 = posts[(j + 1) % posts.length]!;
      if (segmentsIntersect(p1, p2, q1, q2)) {
        issues.push({
          code: 'self_intersection',
          message: 'La cinta se cruza sobre sí misma; traza un contorno limpio.'
        });
        break;
      }
    }

    for (const c of rasterizeGridSegment(p1, p2)) {
      perimeterSet.set(cellKey(c.x, c.z), c);
      const id1 = world.getWorldBlock(c.x, floorY + 1, c.z);
      const id2 = world.getWorldBlock(c.x, floorY + 2, c.z);
      if (id1 === BlockId.EmergencyExit || id2 === BlockId.EmergencyExit) {
        issues.push({
          code: 'blocks_exit',
          message: '¡Peligro! La cinta bloquea una salida de emergencia.'
        });
      } else if (isBlockSolid(id1) && id1 !== BlockId.CardboardBox && id1 !== BlockId.HazardCrate) {
        issues.push({
          code: 'blocks_solid',
          message: 'La cinta atraviesa una pared o estantería sólida.'
        });
      }
    }
  }

  const perimeterCells = Array.from(perimeterSet.values());
  const enclosedCells: GridCell[] = [];

  if (closed && posts.length >= 3 && perimeterCells.length > 0) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const c of perimeterCells) {
      if (c.x < minX) minX = c.x;
      if (c.x > maxX) maxX = c.x;
      if (c.z < minZ) minZ = c.z;
      if (c.z > maxZ) maxZ = c.z;
    }
    minX -= 1;
    maxX += 1;
    minZ -= 1;
    maxZ += 1;

    const outside = new Set<string>();
    const queue: GridCell[] = [{ x: minX, z: minZ }];
    outside.add(cellKey(minX, minZ));

    while (queue.length > 0) {
      const cur = queue.shift()!;
      const dirs: ReadonlyArray<readonly [number, number]> = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ];
      for (const [dx, dz] of dirs) {
        const nx = cur.x + dx;
        const nz = cur.z + dz;
        if (nx < minX || nx > maxX || nz < minZ || nz > maxZ) continue;
        const k = cellKey(nx, nz);
        if (outside.has(k) || perimeterSet.has(k)) continue;
        outside.add(k);
        queue.push({ x: nx, z: nz });
      }
    }

    for (let z = minZ + 1; z <= maxZ - 1; z++) {
      for (let x = minX + 1; x <= maxX - 1; x++) {
        const k = cellKey(x, z);
        if (!outside.has(k)) {
          enclosedCells.push({ x, z });
        }
      }
    }
  }

  let enclosedHazardsCount = 0;
  for (const c of enclosedCells) {
    const h = floors.getAt(c.x, floorY, c.z);
    const blk = world.getWorldBlock(c.x, floorY + 1, c.z);
    if ((h && !h.controlled) || blk === BlockId.CardboardBox || blk === BlockId.HazardCrate) {
      enclosedHazardsCount += 1;
    }
    if (
      world.getWorldBlock(c.x, floorY + 1, c.z) === BlockId.EmergencyExit ||
      world.getWorldBlock(c.x, floorY + 2, c.z) === BlockId.EmergencyExit
    ) {
      issues.push({
        code: 'blocks_exit',
        message: '¡Error! Encerraste una salida de emergencia dentro de la zona delimitada.'
      });
    }
  }

  const uniqueIssues = Array.from(new Map(issues.map((i) => [i.code, i])).values());
  const valid = uniqueIssues.length === 0 && enclosedCells.length > 0;
  const message = valid
    ? enclosedHazardsCount > 0
      ? `¡Zona delimitada correctamente! (${enclosedHazardsCount} peligro(s) aislado(s) con cinta 5S).`
      : '¡Pasillo delimitado correctamente con cinta 5S!'
    : uniqueIssues[0]?.message ?? 'Delimitación incompleta.';

  return {
    valid,
    issues: uniqueIssues,
    perimeterCells,
    enclosedCells,
    enclosedHazardsCount,
    message
  };
}
