import type { FloorLayerStore } from '../floor-layers';
import { Mulberry32 } from '../rng';
import type { FacilityZone } from '../scene-loader';

export type NpcState = 'walking' | 'working' | 'cluttering' | 'at_risk' | 'fallen' | 'recovering';

export interface NpcWorker {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly zone: FacilityZone;
  readonly vestColor: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: NpcState;
  stateTimer: number;
  waypointIndex: number;
  readonly waypoints: ReadonlyArray<readonly [number, number]>;
}

export interface NpcStepOutcome {
  readonly fallenNpc?: { readonly id: string; readonly name: string; readonly hazardInspected: boolean; readonly hazardLabel: string };
}

export function createDefaultNpcs(): NpcWorker[] {
  return [
    {
      id: 'npc-bodega',
      name: 'Carlos (Bodega)',
      role: 'Auxiliar de Bodega',
      zone: 'bodega',
      vestColor: 0xf97316,
      x: 4.5,
      y: 11,
      z: 4.5,
      yaw: 0,
      state: 'walking',
      stateTimer: 0,
      waypointIndex: 0,
      waypoints: [
        [4.5, 4.5],
        [15.5, 4.5],
        [15.5, 11.5],
        [4.5, 11.5]
      ]
    },
    {
      id: 'npc-oficina',
      name: 'Laura (Oficina)',
      role: 'Auxiliar Administrativa',
      zone: 'oficina',
      vestColor: 0x38bdf8,
      x: 4.5,
      y: 11,
      z: 21.5,
      yaw: 0,
      state: 'walking',
      stateTimer: 0,
      waypointIndex: 0,
      waypoints: [
        [4.5, 21.5],
        [14.5, 21.5],
        [14.5, 26.5],
        [4.5, 26.5]
      ]
    },
    {
      id: 'npc-taller',
      name: 'Andrés (Taller)',
      role: 'Operario de Máquina',
      zone: 'taller',
      vestColor: 0xeab308,
      x: 26.5,
      y: 11,
      z: 21.5,
      yaw: 0,
      state: 'walking',
      stateTimer: 0,
      waypointIndex: 0,
      waypoints: [
        [26.5, 21.5],
        [34.5, 21.5],
        [34.5, 27.5],
        [26.5, 27.5]
      ]
    }
  ];
}

export function stepNpcs(
  npcs: NpcWorker[],
  floors: FloorLayerStore,
  dt: number,
  rng: Mulberry32
): NpcStepOutcome {
  let fallenNpc: NpcStepOutcome['fallenNpc'] | undefined;

  for (const npc of npcs) {
    if (npc.state === 'fallen' || npc.state === 'recovering') {
      npc.stateTimer -= dt;
      if (npc.stateTimer <= 0) {
        npc.state = npc.state === 'fallen' ? 'recovering' : 'walking';
        npc.stateTimer = npc.state === 'recovering' ? 2.0 : 0;
      }
      continue;
    }

    const target = npc.waypoints[npc.waypointIndex] ?? [npc.x, npc.z];
    const dx = target[0] - npc.x;
    const dz = target[1] - npc.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.2) {
      npc.waypointIndex = (npc.waypointIndex + 1) % npc.waypoints.length;
    } else {
      const speed = 1.65;
      npc.x += (dx / dist) * speed * dt;
      npc.z += (dz / dist) * speed * dt;
      npc.yaw = Math.atan2(dx, dz);
    }

    const footHazard = floors.getAt(Math.floor(npc.x), 10, Math.floor(npc.z));
    if (footHazard && !footHazard.controlled && !footHazard.hasWetSign) {
      const fallProb = 0.25 * dt;
      if (rng.next() < fallProb) {
        npc.state = 'fallen';
        npc.stateTimer = 4.0;
        fallenNpc = {
          id: npc.id,
          name: npc.name,
          hazardInspected: footHazard.inspected,
          hazardLabel: footHazard.kind
        };
      }
    }
  }

  return fallenNpc ? { fallenNpc } : {};
}
