import { BlockId } from './blocks';
import { VoxelChunk } from './chunk';
import { FloorLayerStore, type FloorLayerKind } from './floor-layers';
import { Mulberry32 } from './rng';
import type { WorldStore } from './world-store';

export type FacilityZone = 'patio' | 'induccion' | 'bodega' | 'oficina' | 'taller';

export interface HazardCandidate {
  readonly id: string;
  readonly zone: FacilityZone;
  readonly wx: number;
  readonly wy: number;
  readonly wz: number;
  readonly kind: FloorLayerKind;
  readonly isSourceLeak?: boolean;
}

export const FACILITY_FLOOR_Y = 10;
export const FACILITY_CEILING_Y = 15;
export const FACILITY_SPAWN_POS: readonly [number, number, number] = [-6.5, FACILITY_FLOOR_Y + 1, 2.5];

/**
 * 14 candidate hazard locations across Inducción, Bodega, Oficina and Taller.
 * Each run selects a deterministic subset (default 8) + 3 guided hazards in Inducción.
 */
export const HAZARD_CANDIDATES: readonly HazardCandidate[] = Object.freeze([
  // Bodega (x: 0..24, z: 0..16)
  { id: 'h-bod-1', zone: 'bodega', wx: 5, wy: FACILITY_FLOOR_Y, wz: 4, kind: 'oil_spill', isSourceLeak: true },
  { id: 'h-bod-2', zone: 'bodega', wx: 10, wy: FACILITY_FLOOR_Y, wz: 7, kind: 'plastic_wrap' },
  { id: 'h-bod-3', zone: 'bodega', wx: 15, wy: FACILITY_FLOOR_Y, wz: 4, kind: 'water_puddle' },
  { id: 'h-bod-4', zone: 'bodega', wx: 19, wy: FACILITY_FLOOR_Y, wz: 11, kind: 'loose_cable' },
  // Oficina (x: 0..20, z: 18..30)
  { id: 'h-ofi-1', zone: 'oficina', wx: 4, wy: FACILITY_FLOOR_Y, wz: 21, kind: 'loose_cable' },
  { id: 'h-ofi-2', zone: 'oficina', wx: 9, wy: FACILITY_FLOOR_Y, wz: 23, kind: 'coffee_spill' },
  { id: 'h-ofi-3', zone: 'oficina', wx: 14, wy: FACILITY_FLOOR_Y, wz: 21, kind: 'raised_mat' },
  { id: 'h-ofi-4', zone: 'oficina', wx: 17, wy: FACILITY_FLOOR_Y, wz: 26, kind: 'water_puddle' },
  { id: 'h-ofi-5', zone: 'oficina', wx: 6, wy: FACILITY_FLOOR_Y, wz: 27, kind: 'loose_trash' },
  // Taller (x: 22..38, z: 18..30)
  { id: 'h-tal-1', zone: 'taller', wx: 26, wy: FACILITY_FLOOR_Y, wz: 21, kind: 'oil_spill', isSourceLeak: true },
  { id: 'h-tal-2', zone: 'taller', wx: 30, wy: FACILITY_FLOOR_Y, wz: 24, kind: 'air_hose' },
  { id: 'h-tal-3', zone: 'taller', wx: 34, wy: FACILITY_FLOOR_Y, wz: 22, kind: 'open_grate' },
  { id: 'h-tal-4', zone: 'taller', wx: 28, wy: FACILITY_FLOOR_Y, wz: 27, kind: 'metal_shavings' },
  { id: 'h-tal-5', zone: 'taller', wx: 33, wy: FACILITY_FLOOR_Y, wz: 27, kind: 'loose_trash' }
]);

export const INDUCTION_HAZARDS: readonly HazardCandidate[] = Object.freeze([
  { id: 'h-ind-1', zone: 'induccion', wx: -5, wy: FACILITY_FLOOR_Y, wz: 6, kind: 'water_puddle' },
  { id: 'h-ind-2', zone: 'induccion', wx: -5, wy: FACILITY_FLOOR_Y, wz: 10, kind: 'loose_cable' },
  { id: 'h-ind-3', zone: 'induccion', wx: -3, wy: FACILITY_FLOOR_Y, wz: 12, kind: 'plastic_wrap' }
]);

export function selectActiveHazards(seed: number, count = 8): HazardCandidate[] {
  const rng = new Mulberry32(seed ^ 0x9e3779b9);
  const pool = [...HAZARD_CANDIDATES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = rng.nextInt(0, i);
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  return [...INDUCTION_HAZARDS, ...pool.slice(0, Math.min(count, pool.length))];
}

function fillBox(
  world: WorldStore,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  id: BlockId
): void {
  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        world.setWorldBlock(x, y, z, id);
      }
    }
  }
}

function buildPerimeterRoom(
  world: WorldStore,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  floorId: BlockId,
  nightShift: boolean
): void {
  // Solid ground foundation + floor
  fillBox(world, x0, 0, z0, x1, 0, z1, BlockId.Bedrock);
  fillBox(world, x0, 1, z0, x1, FACILITY_FLOOR_Y - 1, z1, BlockId.Stone);
  fillBox(world, x0, FACILITY_FLOOR_Y, z0, x1, FACILITY_FLOOR_Y, z1, floorId);
  // Clear interior air
  fillBox(world, x0, FACILITY_FLOOR_Y + 1, z0, x1, FACILITY_CEILING_Y - 1, z1, BlockId.Air);
  // Walls
  fillBox(world, x0, FACILITY_FLOOR_Y + 1, z0, x1, FACILITY_CEILING_Y, z0, BlockId.WallBlock);
  fillBox(world, x0, FACILITY_FLOOR_Y + 1, z1, x1, FACILITY_CEILING_Y, z1, BlockId.WallBlock);
  fillBox(world, x0, FACILITY_FLOOR_Y + 1, z0, x0, FACILITY_CEILING_Y, z1, BlockId.WallBlock);
  fillBox(world, x1, FACILITY_FLOOR_Y + 1, z0, x1, FACILITY_CEILING_Y, z1, BlockId.WallBlock);
  // Ceiling with skylights or luminaires
  fillBox(world, x0, FACILITY_CEILING_Y, z0, x1, FACILITY_CEILING_Y, z1, BlockId.WallBlock);
  for (let z = z0 + 3; z <= z1 - 3; z += 5) {
    for (let x = x0 + 3; x <= x1 - 3; x += 5) {
      const isFaulty = nightShift && (x + z) % 2 === 0;
      world.setWorldBlock(
        x,
        FACILITY_CEILING_Y,
        z,
        isFaulty ? BlockId.LuminaireOff : nightShift ? BlockId.LuminaireOn : BlockId.Glass
      );
    }
  }
}

function carveDoorway(world: WorldStore, x0: number, z0: number, x1: number, z1: number): void {
  fillBox(world, x0, FACILITY_FLOOR_Y + 1, z0, x1, FACILITY_FLOOR_Y + 3, z1, BlockId.Air);
}

/**
 * Builds the connected SST Company Facility inside WorldStore and populates FloorLayerStore.
 * Zones: Patio -> Inducción -> Bodega -> Oficina -> Taller.
 */
export function buildCompanyFacility(
  world: WorldStore,
  floors: FloorLayerStore,
  seed: number,
  nightShift = false
): HazardCandidate[] {
  floors.clear();

  for (let cz = -1; cz <= 2; cz++) {
    for (let cx = -1; cx <= 2; cx++) {
      if (!world.hasChunk(cx, cz)) {
        world.setChunk(new VoxelChunk(cx, cz));
      }
    }
  }

  // 0. Outer Patio (x: -14..40, z: -12..0)
  fillBox(world, -14, 0, -12, 40, 0, 32, BlockId.Bedrock);
  fillBox(world, -14, 1, -12, 40, FACILITY_FLOOR_Y - 1, -1, BlockId.Dirt);
  fillBox(world, -14, FACILITY_FLOOR_Y, -12, 40, FACILITY_FLOOR_Y, -1, BlockId.Grass);
  fillBox(world, -9, FACILITY_FLOOR_Y, -10, -2, FACILITY_FLOOR_Y, -1, BlockId.Concrete);
  fillBox(world, -14, FACILITY_FLOOR_Y + 1, -12, 40, FACILITY_CEILING_Y + 4, -1, BlockId.Air);

  // 1. Inducción (x: -10..-1, z: 0..16)
  buildPerimeterRoom(world, -10, 0, -1, 16, BlockId.Concrete, nightShift);
  carveDoorway(world, -7, 0, -4, 0); // Entrance from Patio
  world.setWorldBlock(-9, FACILITY_FLOOR_Y + 1, 12, BlockId.Wood); // Reception desk
  world.setWorldBlock(-9, FACILITY_FLOOR_Y + 1, 5, BlockId.Wood); // Waiting bench

  // 2. Bodega (x: 0..24, z: 0..16)
  buildPerimeterRoom(world, 0, 0, 24, 16, BlockId.Concrete, nightShift);
  carveDoorway(world, -1, 6, 0, 9); // Door from Inducción to Bodega
  // Warehouse shelving aisles + obstacles
  for (const sx of [6, 12, 18]) {
    fillBox(world, sx, FACILITY_FLOOR_Y + 1, 3, sx, FACILITY_FLOOR_Y + 3, 6, BlockId.Shelf);
    fillBox(world, sx, FACILITY_FLOOR_Y + 1, 10, sx, FACILITY_FLOOR_Y + 3, 13, BlockId.Shelf);
  }
  // Boxes obstructing aisle & emergency equipment
  world.setWorldBlock(10, FACILITY_FLOOR_Y + 1, 5, BlockId.CardboardBox);
  world.setWorldBlock(16, FACILITY_FLOOR_Y + 1, 8, BlockId.HazardCrate);
  world.setWorldBlock(21, FACILITY_FLOOR_Y + 1, 1, BlockId.Stone); // Conveyor base along north wall
  world.setWorldBlock(22, FACILITY_FLOOR_Y + 1, 1, BlockId.Stone);
  world.setWorldBlock(23, FACILITY_FLOOR_Y + 2, 14, BlockId.EmergencyExit);
  world.setWorldBlock(22, FACILITY_FLOOR_Y + 1, 14, BlockId.Extinguisher);

  // 3. Oficina (x: 0..20, z: 17..30)
  buildPerimeterRoom(world, 0, 17, 20, 30, BlockId.TileFloor, nightShift);
  carveDoorway(world, 9, 16, 12, 17); // Door Bodega <-> Oficina
  // Office desks / coffee counter / cardboard archive boxes
  fillBox(world, 3, FACILITY_FLOOR_Y + 1, 20, 4, FACILITY_FLOOR_Y + 1, 20, BlockId.Wood);
  fillBox(world, 12, FACILITY_FLOOR_Y + 1, 24, 13, FACILITY_FLOOR_Y + 1, 24, BlockId.Wood);
  fillBox(world, 8, FACILITY_FLOOR_Y + 1, 29, 9, FACILITY_FLOOR_Y + 1, 29, BlockId.Wood);
  world.setWorldBlock(2, FACILITY_FLOOR_Y + 1, 29, BlockId.Shelf); // Bookcase
  world.setWorldBlock(11, FACILITY_FLOOR_Y + 1, 22, BlockId.CardboardBox);
  world.setWorldBlock(1, FACILITY_FLOOR_Y + 2, 28, BlockId.EmergencyExit);

  // 4. Taller (x: 21..38, z: 17..30)
  buildPerimeterRoom(world, 21, 17, 38, 30, BlockId.Concrete, nightShift);
  carveDoorway(world, 20, 21, 21, 24); // Door Oficina <-> Taller
  carveDoorway(world, 22, 16, 23, 17); // Door Bodega <-> Taller
  // Machinery, workbench, ToolBoard & 4 Recycling Bins (Res. 2184)
  fillBox(world, 25, FACILITY_FLOOR_Y + 1, 20, 27, FACILITY_FLOOR_Y + 2, 21, BlockId.Stone);
  fillBox(world, 31, FACILITY_FLOOR_Y + 1, 18, 32, FACILITY_FLOOR_Y + 1, 18, BlockId.Stone);
  world.setWorldBlock(37, FACILITY_FLOOR_Y + 2, 23, BlockId.ToolBoard);
  world.setWorldBlock(36, FACILITY_FLOOR_Y + 1, 28, BlockId.BinWhite);
  world.setWorldBlock(35, FACILITY_FLOOR_Y + 1, 28, BlockId.BinBlack);
  world.setWorldBlock(34, FACILITY_FLOOR_Y + 1, 28, BlockId.BinGreen);
  world.setWorldBlock(33, FACILITY_FLOOR_Y + 1, 28, BlockId.BinRed);
  world.setWorldBlock(37, FACILITY_FLOOR_Y + 2, 19, BlockId.Extinguisher);

  // Place deterministic active hazards
  const activeHazards = selectActiveHazards(seed, 8);
  for (const h of activeHazards) {
    floors.set({
      id: h.id,
      wx: h.wx,
      wy: h.wy,
      wz: h.wz,
      kind: h.kind,
      inspected: false,
      controlled: false,
      sourceControlled: !h.isSourceLeak,
      hasWetSign: false,
      zone: h.zone
    });
  }

  return activeHazards;
}

export function getZoneAtPosition(wx: number, wz: number): FacilityZone {
  if (wz < 0) return 'patio';
  if (wx < 0 && wz <= 16) return 'induccion';
  if (wx >= 0 && wz <= 16) return 'bodega';
  if (wx <= 20 && wz >= 17) return 'oficina';
  return 'taller';
}
