import { describe, expect, it } from 'vitest';
import {
  FIXED_DT,
  PLAYER_HALF_WIDTH,
  createPlayerState,
  findSafeSpawn,
  stepPlayerPhysics
} from '../../src/core/aabb-physics';
import { BlockId } from '../../src/core/blocks';
import { VoxelChunk } from '../../src/core/chunk';
import { WorldStore } from '../../src/core/world-store';

function createFlatFloorStore(floorY = 10): WorldStore {
  const store = new WorldStore();
  const chunk = new VoxelChunk(0, 0);
  for (let z = 0; z < 16; z++) {
    for (let x = 0; x < 16; x++) {
      chunk.setBlock(x, floorY, z, BlockId.Stone);
    }
  }
  store.setChunk(chunk);
  return store;
}

describe('AABB axis-separated player physics', () => {
  it('lands cleanly on top of y + 1 under gravity', () => {
    const store = createFlatFloorStore(10);
    const player = createPlayerState(5.5, 16.0, 5.5);

    for (let i = 0; i < 120; i++) {
      stepPlayerPhysics(
        player,
        { forward: 0, strafe: 0, yaw: 0, jump: false, sprint: false },
        store,
        FIXED_DT
      );
    }

    expect(player.onGround).toBe(true);
    expect(player.y).toBeCloseTo(11.0, 5);
    expect(player.vy).toBe(0);
  });

  it('prevents clipping through diagonal corners', () => {
    const store = createFlatFloorStore(10);
    // Build an L-shaped corner wall at (6, 11..12, 6), (6, 11..12, 5), (5, 11..12, 6)
    for (let y = 11; y <= 12; y++) {
      store.setWorldBlock(6, y, 6, BlockId.Stone);
      store.setWorldBlock(6, y, 5, BlockId.Stone);
      store.setWorldBlock(5, y, 6, BlockId.Stone);
    }

    const player = createPlayerState(5.3, 11.0, 5.3);
    // Run diagonally towards (+X, +Z) using yaw = -3*PI/4
    const yawTowardsPlusXPlusZ = (-3 * Math.PI) / 4;
    for (let i = 0; i < 90; i++) {
      stepPlayerPhysics(
        player,
        { forward: 1, strafe: 0, yaw: yawTowardsPlusXPlusZ, jump: false, sprint: true },
        store,
        FIXED_DT
      );
    }

    expect(player.x + PLAYER_HALF_WIDTH).toBeLessThanOrEqual(6.0001);
    expect(player.z + PLAYER_HALF_WIDTH).toBeLessThanOrEqual(6.0001);
  });

  it('disallows double jumping in mid-air once coyote time expires', () => {
    const store = createFlatFloorStore(10);
    const player = createPlayerState(5.5, 11.0, 5.5);
    player.onGround = true;

    // Frame 1: jump from ground
    const first = stepPlayerPhysics(
      player,
      { forward: 0, strafe: 0, yaw: 0, jump: true, sprint: false },
      store,
      FIXED_DT
    );
    expect(first.jumped).toBe(true);
    expect(player.onGround).toBe(false);
    expect(player.vy).toBeGreaterThan(0);

    // Advance 12 frames (~200ms) while airborne, then try jumping again
    for (let i = 0; i < 12; i++) {
      const air = stepPlayerPhysics(
        player,
        { forward: 0, strafe: 0, yaw: 0, jump: true, sprint: false },
        store,
        FIXED_DT
      );
      expect(air.jumped).toBe(false);
    }
  });

  it('computes safe spawn directly above the highest solid block at (0, 0)', () => {
    const store = createFlatFloorStore(10);
    store.setWorldBlock(0, 14, 0, BlockId.Grass);

    const [sx, sy, sz] = findSafeSpawn(store, 0, 0);
    expect(sx).toBe(0.5);
    expect(sy).toBe(15);
    expect(sz).toBe(0.5);
  });
});
