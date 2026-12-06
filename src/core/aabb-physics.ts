import { isBlockSolid } from './blocks';
import { CHUNK_SIZE_Y } from './coords';
import type { WorldStore } from './world-store';

export const PLAYER_WIDTH = 0.6;
export const PLAYER_HALF_WIDTH = PLAYER_WIDTH * 0.5; // 0.3
export const PLAYER_HEIGHT = 1.8;
export const PLAYER_EYE_HEIGHT = 1.62;

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.05;
export const GRAVITY = -28.0;
export const JUMP_IMPULSE = 9.2;
export const WALK_SPEED = 5.2;
export const SPRINT_SPEED = 7.8;
export const PHYSICS_EPSILON = 1e-4;
export const COYOTE_TIME_SECONDS = 0.1;

export interface PlayerPhysicsState {
  x: number;
  y: number; // feet Y
  z: number;
  vx: number;
  vy: number;
  vz: number;
  onGround: boolean;
  coyoteTimer: number;
}

export interface PlayerMoveInput {
  readonly forward: number;
  readonly strafe: number;
  readonly yaw: number;
  readonly jump: boolean;
  readonly sprint: boolean;
}

export function createPlayerState(x = 0.5, y = 40, z = 0.5): PlayerPhysicsState {
  return {
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    onGround: false,
    coyoteTimer: 0
  };
}

export function findSafeSpawn(worldStore: WorldStore, wx = 0, wz = 0): [number, number, number] {
  const ix = Math.floor(wx);
  const iz = Math.floor(wz);
  for (let y = CHUNK_SIZE_Y - 1; y >= 0; y--) {
    if (isBlockSolid(worldStore.getWorldBlock(ix, y, iz))) {
      return [ix + 0.5, y + 1, iz + 0.5];
    }
  }
  return [ix + 0.5, 32, iz + 0.5];
}

export function aabbIntersectsBlock(
  px: number,
  py: number,
  pz: number,
  bx: number,
  by: number,
  bz: number
): boolean {
  const minX = px - PLAYER_HALF_WIDTH + PHYSICS_EPSILON;
  const maxX = px + PLAYER_HALF_WIDTH - PHYSICS_EPSILON;
  const minY = py + PHYSICS_EPSILON;
  const maxY = py + PLAYER_HEIGHT - PHYSICS_EPSILON;
  const minZ = pz - PLAYER_HALF_WIDTH + PHYSICS_EPSILON;
  const maxZ = pz + PLAYER_HALF_WIDTH - PHYSICS_EPSILON;

  return (
    maxX > bx &&
    minX < bx + 1 &&
    maxY > by &&
    minY < by + 1 &&
    maxZ > bz &&
    minZ < bz + 1
  );
}

function hasSolidCollision(worldStore: WorldStore, px: number, py: number, pz: number): boolean {
  const minBx = Math.floor(px - PLAYER_HALF_WIDTH + PHYSICS_EPSILON);
  const maxBx = Math.floor(px + PLAYER_HALF_WIDTH - PHYSICS_EPSILON);
  const minBy = Math.floor(py + PHYSICS_EPSILON);
  const maxBy = Math.floor(py + PLAYER_HEIGHT - PHYSICS_EPSILON);
  const minBz = Math.floor(pz - PLAYER_HALF_WIDTH + PHYSICS_EPSILON);
  const maxBz = Math.floor(pz + PLAYER_HALF_WIDTH - PHYSICS_EPSILON);

  for (let by = minBy; by <= maxBy; by++) {
    for (let bz = minBz; bz <= maxBz; bz++) {
      for (let bx = minBx; bx <= maxBx; bx++) {
        if (isBlockSolid(worldStore.getWorldBlock(bx, by, bz))) {
          return true;
        }
      }
    }
  }
  return false;
}

export function stepPlayerPhysics(
  state: PlayerPhysicsState,
  input: PlayerMoveInput,
  worldStore: WorldStore,
  dt: number = FIXED_DT
): { jumped: boolean; landed: boolean } {
  const wasOnGround = state.onGround;
  if (state.onGround) {
    state.coyoteTimer = COYOTE_TIME_SECONDS;
  } else {
    state.coyoteTimer = Math.max(0, state.coyoteTimer - dt);
  }

  // Compute desired horizontal velocity from yaw
  let wishX = 0;
  let wishZ = 0;
  if (input.forward !== 0 || input.strafe !== 0) {
    const sinYaw = Math.sin(input.yaw);
    const cosYaw = Math.cos(input.yaw);
    // Three.js camera forward at yaw=0 looks along -Z, right is +X
    const fwdX = -sinYaw;
    const fwdZ = -cosYaw;
    const rightX = cosYaw;
    const rightZ = -sinYaw;

    const rawX = fwdX * input.forward + rightX * input.strafe;
    const rawZ = fwdZ * input.forward + rightZ * input.strafe;
    const len = Math.hypot(rawX, rawZ);
    if (len > 1e-6) {
      const speed = input.sprint ? SPRINT_SPEED : WALK_SPEED;
      wishX = (rawX / len) * speed;
      wishZ = (rawZ / len) * speed;
    }
  }

  // Smooth horizontal acceleration & friction
  const accel = state.onGround ? 24.0 : 10.0;
  const blend = Math.min(1, accel * dt);
  state.vx += (wishX - state.vx) * blend;
  state.vz += (wishZ - state.vz) * blend;

  if (Math.abs(state.vx) < 1e-4 && wishX === 0) state.vx = 0;
  if (Math.abs(state.vz) < 1e-4 && wishZ === 0) state.vz = 0;

  // Jump (only on ground or within coyote time)
  let jumped = false;
  if (input.jump && (state.onGround || state.coyoteTimer > 0)) {
    state.vy = JUMP_IMPULSE;
    state.onGround = false;
    state.coyoteTimer = 0;
    jumped = true;
  }

  // Gravity
  state.vy += GRAVITY * dt;

  // Axis-separated discrete sweep: Y -> X -> Z
  // 1. Y axis
  const nextY = state.y + state.vy * dt;
  if (hasSolidCollision(worldStore, state.x, nextY, state.z)) {
    if (state.vy < 0) {
      const minBx = Math.floor(state.x - PLAYER_HALF_WIDTH + PHYSICS_EPSILON);
      const maxBx = Math.floor(state.x + PLAYER_HALF_WIDTH - PHYSICS_EPSILON);
      const minBz = Math.floor(state.z - PLAYER_HALF_WIDTH + PHYSICS_EPSILON);
      const maxBz = Math.floor(state.z + PLAYER_HALF_WIDTH - PHYSICS_EPSILON);
      const footBy = Math.floor(nextY + PHYSICS_EPSILON);

      let highestTop = -Infinity;
      for (let bz = minBz; bz <= maxBz; bz++) {
        for (let bx = minBx; bx <= maxBx; bx++) {
          if (isBlockSolid(worldStore.getWorldBlock(bx, footBy, bz))) {
            highestTop = Math.max(highestTop, footBy + 1);
          }
        }
      }
      state.y = highestTop > -Infinity ? highestTop : Math.ceil(nextY);
      state.vy = 0;
      state.onGround = true;
    } else if (state.vy > 0) {
      const headBy = Math.floor(nextY + PLAYER_HEIGHT - PHYSICS_EPSILON);
      state.y = headBy - PLAYER_HEIGHT;
      state.vy = 0;
    }
  } else {
    state.y = nextY;
    state.onGround = false;
  }

  // 2. X axis
  const nextX = state.x + state.vx * dt;
  if (hasSolidCollision(worldStore, nextX, state.y, state.z)) {
    if (state.vx > 0) {
      const wallBx = Math.floor(nextX + PLAYER_HALF_WIDTH - PHYSICS_EPSILON);
      state.x = wallBx - PLAYER_HALF_WIDTH;
    } else if (state.vx < 0) {
      const wallBx = Math.floor(nextX - PLAYER_HALF_WIDTH + PHYSICS_EPSILON);
      state.x = wallBx + 1 + PLAYER_HALF_WIDTH;
    }
    state.vx = 0;
  } else {
    state.x = nextX;
  }

  // 3. Z axis
  const nextZ = state.z + state.vz * dt;
  if (hasSolidCollision(worldStore, state.x, state.y, nextZ)) {
    if (state.vz > 0) {
      const wallBz = Math.floor(nextZ + PLAYER_HALF_WIDTH - PHYSICS_EPSILON);
      state.z = wallBz - PLAYER_HALF_WIDTH;
    } else if (state.vz < 0) {
      const wallBz = Math.floor(nextZ - PLAYER_HALF_WIDTH + PHYSICS_EPSILON);
      state.z = wallBz + 1 + PLAYER_HALF_WIDTH;
    }
    state.vz = 0;
  } else {
    state.z = nextZ;
  }

  const landed = !wasOnGround && state.onGround;
  return { jumped, landed };
}
