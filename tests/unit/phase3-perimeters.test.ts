import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/core/blocks';
import { VoxelChunk } from '../../src/core/chunk';
import { CHUNK_VOLUME } from '../../src/core/coords';
import { FloorLayerStore } from '../../src/core/floor-layers';
import { FACILITY_FLOOR_Y } from '../../src/core/scene-loader';
import { validateTapePerimeter } from '../../src/core/tools/tape-validator';
import { WorldStore } from '../../src/core/world-store';

function createFlatWorld(): WorldStore {
  const world = new WorldStore();
  for (let cz = -1; cz <= 2; cz++) {
    for (let cx = -1; cx <= 2; cx++) {
      world.setChunk(new VoxelChunk(cx, cz, new Uint8Array(CHUNK_VOLUME)));
    }
  }
  for (let z = 0; z <= 25; z++) {
    for (let x = 0; x <= 25; x++) {
      world.setWorldBlock(x, FACILITY_FLOOR_Y, z, BlockId.Concrete);
    }
  }
  return world;
}

describe('Phase 3: 5S Tape Perimeter Validator', () => {
  it('validates a closed rectangular loop enclosing a floor hazard', () => {
    const world = createFlatWorld();
    const floors = new FloorLayerStore();
    floors.set({
      id: 'haz-box',
      wx: 6,
      wy: FACILITY_FLOOR_Y,
      wz: 6,
      kind: 'oil_spill',
      inspected: true,
      controlled: false,
      sourceControlled: false,
      hasWetSign: false,
      zone: 'bodega'
    });

    const posts = [
      { x: 5, z: 5 },
      { x: 7, z: 5 },
      { x: 7, z: 7 },
      { x: 5, z: 7 }
    ];
    const res = validateTapePerimeter(posts, world, floors, FACILITY_FLOOR_Y, true);
    expect(res.valid).toBe(true);
    expect(res.issues).toHaveLength(0);
    expect(res.enclosedHazardsCount).toBe(1);
  });

  it('rejects an open perimeter loop or self-intersecting bowtie', () => {
    const world = createFlatWorld();
    const floors = new FloorLayerStore();

    const openRes = validateTapePerimeter(
      [
        { x: 5, z: 5 },
        { x: 7, z: 5 },
        { x: 7, z: 7 }
      ],
      world,
      floors,
      FACILITY_FLOOR_Y,
      false
    );
    expect(openRes.valid).toBe(false);
    expect(openRes.issues.some((i) => i.code === 'open_loop')).toBe(true);

    const bowtie = validateTapePerimeter(
      [
        { x: 4, z: 4 },
        { x: 8, z: 8 },
        { x: 8, z: 4 },
        { x: 4, z: 8 }
      ],
      world,
      floors,
      FACILITY_FLOOR_Y,
      true
    );
    expect(bowtie.valid).toBe(false);
    expect(bowtie.issues.some((i) => i.code === 'self_intersection')).toBe(true);
  });

  it('flags blocking an EmergencyExit cell inside or along the perimeter', () => {
    const world = createFlatWorld();
    const floors = new FloorLayerStore();
    world.setWorldBlock(6, FACILITY_FLOOR_Y + 2, 6, BlockId.EmergencyExit);

    const posts = [
      { x: 5, z: 5 },
      { x: 7, z: 5 },
      { x: 7, z: 7 },
      { x: 5, z: 7 }
    ];
    const res = validateTapePerimeter(posts, world, floors, FACILITY_FLOOR_Y, true);
    expect(res.valid).toBe(false);
    expect(res.issues.some((i) => i.code === 'blocks_exit')).toBe(true);
  });
});
