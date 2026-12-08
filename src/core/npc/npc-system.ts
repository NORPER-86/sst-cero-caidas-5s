import { FLOOR_LAYER_META, type FloorLayerStore } from '../floor-layers';
import type { CarryItemKind } from '../interaction/interaction-engine';
import { Mulberry32 } from '../rng';
import type { FacilityZone } from '../scene-loader';
import { CellReservationTable } from './cell-reservation';
import { findGridPath, isWalkableCell, type GridCell, type WalkabilityView } from './pathfinding';

export type NpcState = 'walking' | 'working' | 'cluttering' | 'at_risk' | 'fallen' | 'recovering';
export type NpcBehavior = 'patrol' | 'desk_worker' | 'carrier' | 'machine_op';

export interface NpcWorker {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly zone: FacilityZone;
  readonly vestColor: number;
  readonly helmetColor: number;
  readonly modelVariant: 'male_a' | 'male_b' | 'female_a' | 'female_b';
  readonly behavior?: NpcBehavior;
  readonly carrying?: CarryItemKind;
  readonly workFacingYaw?: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: NpcState;
  stateTimer: number;
  waypointIndex: number;
  readonly waypoints: ReadonlyArray<readonly [number, number]>;
  path?: GridCell[];
  pathStep?: number;
}

export interface NpcStepOutcome {
  readonly fallenNpc?: {
    readonly id: string;
    readonly name: string;
    readonly hazardInspected: boolean;
    readonly hazardLabel: string;
  };
}

export const NPC_FLOOR_Y = 10;

export function createDefaultNpcs(): NpcWorker[] {
  return [
    {
      id: 'npc-bodega',
      name: 'Carlos (Bodega)',
      role: 'Auxiliar de Bodega',
      zone: 'bodega',
      vestColor: 0xf97316,
      helmetColor: 0xfacc15,
      modelVariant: 'male_a',
      behavior: 'carrier',
      carrying: 'box',
      x: 3.5,
      y: 11,
      z: 4.5,
      yaw: 0,
      state: 'walking',
      stateTimer: 0,
      waypointIndex: 0,
      waypoints: [
        [3.5, 4.5],
        [4.5, 2.5],
        [15.5, 2.5],
        [15.5, 7.5],
        [9.5, 7.5],
        [9.5, 14.5],
        [3.5, 14.5]
      ]
    },
    {
      id: 'npc-bodega-2',
      name: 'Diego (Logística)',
      role: 'Movilizador de Carga',
      zone: 'bodega',
      vestColor: 0xea580c,
      helmetColor: 0xffffff,
      modelVariant: 'male_b',
      behavior: 'carrier',
      carrying: 'hazard_crate',
      x: 21.5,
      y: 11,
      z: 4.5,
      yaw: 0,
      state: 'walking',
      stateTimer: 0,
      waypointIndex: 0,
      waypoints: [
        [21.5, 4.5],
        [21.5, 11.5],
        [15.5, 11.5],
        [15.5, 4.5]
      ]
    },
    {
      id: 'npc-oficina',
      name: 'Laura (Oficina)',
      role: 'Auxiliar Administrativa',
      zone: 'oficina',
      vestColor: 0x0284c7,
      helmetColor: 0xffffff,
      modelVariant: 'female_a',
      behavior: 'desk_worker',
      carrying: 'none',
      workFacingYaw: Math.PI,
      x: 4.0,
      y: 11,
      z: 21.5,
      yaw: Math.PI,
      state: 'working',
      stateTimer: 5.0,
      waypointIndex: 0,
      waypoints: [
        [4.0, 21.5],
        [8.5, 27.5],
        [14.5, 22.5],
        [4.0, 21.5]
      ]
    },
    {
      id: 'npc-oficina-2',
      name: 'Mateo (Sistemas)',
      role: 'Analista Administrativo',
      zone: 'oficina',
      vestColor: 0x0369a1,
      helmetColor: 0x38bdf8,
      modelVariant: 'male_a',
      behavior: 'desk_worker',
      carrying: 'none',
      workFacingYaw: Math.PI,
      x: 13.0,
      y: 11,
      z: 25.5,
      yaw: Math.PI,
      state: 'working',
      stateTimer: 6.0,
      waypointIndex: 0,
      waypoints: [
        [13.0, 25.5],
        [3.5, 27.5],
        [5.5, 22.5]
      ]
    },
    {
      id: 'npc-taller',
      name: 'Andrés (Taller)',
      role: 'Operario de Máquina',
      zone: 'taller',
      vestColor: 0xeab308,
      helmetColor: 0x0ea5e9,
      modelVariant: 'male_b',
      behavior: 'machine_op',
      carrying: 'none',
      workFacingYaw: Math.PI,
      x: 26.5,
      y: 11,
      z: 22.5,
      yaw: Math.PI,
      state: 'working',
      stateTimer: 4.5,
      waypointIndex: 0,
      waypoints: [
        [26.5, 22.5],
        [31.5, 20.5],
        [34.5, 22.5],
        [34.5, 27.5],
        [24.5, 27.5]
      ]
    },
    {
      id: 'npc-taller-2',
      name: 'Valeria (Mantenimiento)',
      role: 'Inspección de Residuos',
      zone: 'taller',
      vestColor: 0x16a34a,
      helmetColor: 0xffffff,
      modelVariant: 'female_a',
      behavior: 'patrol',
      carrying: 'none',
      x: 32.5,
      y: 11,
      z: 26.5,
      yaw: 0,
      state: 'walking',
      stateTimer: 0,
      waypointIndex: 0,
      waypoints: [
        [32.5, 26.5],
        [35.5, 26.5],
        [35.5, 20.5],
        [29.5, 24.5]
      ]
    },
    {
      id: 'npc-induccion',
      name: 'Sofía (Recepción)',
      role: 'Auxiliar de Inducción',
      zone: 'induccion',
      vestColor: 0x0d9488,
      helmetColor: 0xffffff,
      modelVariant: 'female_b',
      behavior: 'desk_worker',
      carrying: 'none',
      workFacingYaw: -Math.PI / 2,
      x: -7.5,
      y: 11,
      z: 12.5,
      yaw: -Math.PI / 2,
      state: 'working',
      stateTimer: 4.5,
      waypointIndex: 0,
      waypoints: [
        [-7.5, 12.5],
        [-3.5, 12.5],
        [-3.5, 4.5],
        [-7.5, 4.5]
      ]
    },
    {
      id: 'npc-induccion-2',
      name: 'Elena (Supervisora SST)',
      role: 'Líder de Seguridad',
      zone: 'induccion',
      vestColor: 0x0033a0,
      helmetColor: 0xffffff,
      modelVariant: 'female_a',
      behavior: 'carrier',
      carrying: 'box',
      x: -2.5,
      y: 11,
      z: 3.5,
      yaw: 0,
      state: 'walking',
      stateTimer: 0,
      waypointIndex: 0,
      waypoints: [
        [-2.5, 3.5],
        [-2.5, 8.5],
        [2.5, 8.5],
        [-2.5, 8.5]
      ]
    }
  ];
}

export function validateNpcWaypoints(world: WalkabilityView, npcs: readonly NpcWorker[]): void {
  for (const npc of npcs) {
    if (!isWalkableCell(world, Math.floor(npc.x), Math.floor(npc.z), NPC_FLOOR_Y)) {
      throw new Error(
        `Invalid NPC spawn for ${npc.id} (${npc.zone}) at (${npc.x}, ${npc.z}): cell is blocked.`
      );
    }
    for (const [wx, wz] of npc.waypoints) {
      if (!isWalkableCell(world, Math.floor(wx), Math.floor(wz), NPC_FLOOR_Y)) {
        throw new Error(
          `Invalid NPC waypoint for ${npc.id} (${npc.zone}) at (${wx}, ${wz}): cell is blocked.`
        );
      }
    }
  }
}

const sharedReservations = new CellReservationTable();

export function stepNpcs(
  npcs: NpcWorker[],
  floors: FloorLayerStore,
  dt: number,
  rng: Mulberry32,
  world?: WalkabilityView
): NpcStepOutcome {
  let fallenNpc: NpcStepOutcome['fallenNpc'] | undefined;
  sharedReservations.clear();

  // Claim current cells first so stationary/recovering NPCs are avoided
  for (const npc of npcs) {
    sharedReservations.reserve(npc.id, Math.floor(npc.x), Math.floor(npc.z));
  }

  for (const npc of npcs) {
    if (npc.state === 'fallen' || npc.state === 'recovering') {
      npc.stateTimer -= dt;
      if (npc.stateTimer <= 0) {
        npc.state = npc.state === 'fallen' ? 'recovering' : 'walking';
        npc.stateTimer = npc.state === 'recovering' ? 2.0 : 0;
      }
      continue;
    }

    if (npc.state === 'working') {
      npc.stateTimer -= dt;
      if (npc.workFacingYaw !== undefined) {
        npc.yaw = npc.workFacingYaw;
      }
      if (npc.stateTimer <= 0) {
        npc.state = 'walking';
        npc.waypointIndex = (npc.waypointIndex + 1) % npc.waypoints.length;
        npc.path = undefined;
        npc.pathStep = 0;
      }
      continue;
    }

    const goal = npc.waypoints[npc.waypointIndex] ?? [npc.x, npc.z];
    let targetX = goal[0];
    let targetZ = goal[1];

    if (world) {
      const currentCellX = Math.floor(npc.x);
      const currentCellZ = Math.floor(npc.z);
      const goalCellX = Math.floor(goal[0]);
      const goalCellZ = Math.floor(goal[1]);

      const isAvoidedBySign = (x: number, z: number): boolean => {
        const e = floors.getAt(x, NPC_FLOOR_Y, z);
        return Boolean(e && (e.hasWetSign || e.kind === 'wet_floor_sign') && !(x === goalCellX && z === goalCellZ));
      };

      const pathMatchesGoal =
        npc.path &&
        npc.path.length > 0 &&
        npc.path[npc.path.length - 1]!.x === goalCellX &&
        npc.path[npc.path.length - 1]!.z === goalCellZ;

      let pathValid = Boolean(pathMatchesGoal);
      if (pathValid && npc.path) {
        for (const step of npc.path) {
          if (!isWalkableCell(world, step.x, step.z, NPC_FLOOR_Y, isAvoidedBySign)) {
            pathValid = false;
            break;
          }
        }
      }

      if (!pathValid) {
        npc.path = findGridPath(
          world,
          currentCellX,
          currentCellZ,
          goalCellX,
          goalCellZ,
          NPC_FLOOR_Y,
          undefined,
          isAvoidedBySign
        );
        if (npc.path.length === 0) {
          npc.path = findGridPath(world, currentCellX, currentCellZ, goalCellX, goalCellZ, NPC_FLOOR_Y);
        }
        npc.pathStep = 0;
      }

      if (npc.path && npc.path.length > 0) {
        const stepIdx = Math.min(npc.pathStep ?? 0, npc.path.length - 1);
        const stepCell = npc.path[stepIdx]!;
        const isLastStep = stepIdx === npc.path.length - 1;
        targetX = isLastStep ? goal[0] : stepCell.x + 0.5;
        targetZ = isLastStep ? goal[1] : stepCell.z + 0.5;

        const dStep = Math.hypot(targetX - npc.x, targetZ - npc.z);
        if (dStep < 0.18) {
          if (!isLastStep) {
            npc.pathStep = stepIdx + 1;
          } else {
            if ((npc.behavior === 'desk_worker' || npc.behavior === 'machine_op') && npc.waypointIndex === 0) {
              npc.state = 'working';
              npc.stateTimer = 5.5;
              npc.path = undefined;
              npc.pathStep = 0;
              if (npc.workFacingYaw !== undefined) npc.yaw = npc.workFacingYaw;
            } else {
              npc.waypointIndex = (npc.waypointIndex + 1) % npc.waypoints.length;
              npc.path = undefined;
              npc.pathStep = 0;
            }
          }
        }
      } else {
        // Fallback: advance to next waypoint if current waypoint was blocked by player edit
        npc.waypointIndex = (npc.waypointIndex + 1) % npc.waypoints.length;
      }
    } else {
      const distDirect = Math.hypot(targetX - npc.x, targetZ - npc.z);
      if (distDirect < 0.2) {
        npc.waypointIndex = (npc.waypointIndex + 1) % npc.waypoints.length;
      }
    }

    const dx = targetX - npc.x;
    const dz = targetZ - npc.z;
    const dist = Math.hypot(dx, dz);

    if (dist >= 0.05) {
      const speed = 1.65;
      const nx = npc.x + (dx / dist) * speed * dt;
      const nz = npc.z + (dz / dist) * speed * dt;
      const nextCellX = Math.floor(nx);
      const nextCellZ = Math.floor(nz);

      const canEnterCell =
        (!world || isWalkableCell(world, nextCellX, nextCellZ, NPC_FLOOR_Y)) &&
        sharedReservations.reserve(npc.id, nextCellX, nextCellZ);

      if (canEnterCell) {
        npc.x = nx;
        npc.z = nz;
      } else if (world) {
        npc.path = undefined;
      }
      npc.yaw = Math.atan2(dx, dz);
    }

    const footHazard = floors.getAt(Math.floor(npc.x), NPC_FLOOR_Y, Math.floor(npc.z));
    if (footHazard && !footHazard.controlled && !footHazard.hasWetSign) {
      npc.state = 'at_risk';
      const fallProb = 0.28 * dt;
      if (rng.next() < fallProb) {
        npc.state = 'fallen';
        npc.stateTimer = 4.0;
        fallenNpc = {
          id: npc.id,
          name: npc.name,
          hazardInspected: footHazard.inspected,
          hazardLabel: FLOOR_LAYER_META[footHazard.kind].label
        };
      }
    } else {
      npc.state = 'walking';
    }
  }

  return fallenNpc ? { fallenNpc } : {};
}
