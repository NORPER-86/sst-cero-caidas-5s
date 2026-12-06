import {
  FIXED_DT,
  MAX_FRAME_DT,
  PLAYER_EYE_HEIGHT,
  aabbIntersectsBlock,
  createPlayerState,
  findSafeSpawn,
  stepPlayerPhysics
} from './core/aabb-physics';
import { BlockId, isBlockDestructible } from './core/blocks';
import { CHUNK_SIZE_Y, worldToChunkCoord } from './core/coords';
import {
  DEFAULT_DAY_DURATION_SECONDS,
  DEFAULT_START_TIME_OF_DAY,
  evaluateDayNightCycle,
  normalizeTimeOfDay
} from './core/day-night';
import { getCameraForwardVector, raycastVoxelDDA, type VoxelRaycastHit } from './core/dda-raycast';
import { DEFAULT_WORLD_SEED } from './core/terrain-generator';
import { WorldStore } from './core/world-store';
import { ChunkStreamer } from './game/chunk-streamer';
import { InputManager } from './game/input-manager';
import { SoundEngine } from './game/sound-engine';
import { WorldDeltaStore, WorldStorage } from './game/world-storage';
import { BlockHighlight } from './renderer/block-highlight';
import { DEFAULT_RENDER_DISTANCE, VoxelRenderer } from './renderer/voxel-renderer';
import { HudOverlay } from './ui/hud';
import { WorkerPool } from './workers/worker-pool';

export const ENGINE_VERSION = '0.1.0';

export interface VoxelTelemetry {
  ready: boolean;
  webglVersion: 2 | 1 | 0;
  rendererInfo: string;
  fps: number;
  frameTimeMs: number;
  loadedChunks: number;
  drawCalls: number;
  triangles: number;
  gpuGeometries: number;
  playerPos: [number, number, number];
  targetedBlock: { x: number; y: number; z: number; id: number } | null;
}

export interface VoxelTestApi {
  breakBlockAt: (wx: number, wy: number, wz: number) => Promise<boolean>;
  placeBlockAt: (wx: number, wy: number, wz: number, id: BlockId) => Promise<boolean>;
  getBlockAt: (wx: number, wy: number, wz: number) => BlockId;
  flushStorage: () => Promise<void>;
  setTimeOfDay: (t: number) => void;
}

declare global {
  interface Window {
    __VOXEL_TELEMETRY__?: VoxelTelemetry;
    __VOXEL_API__?: VoxelTestApi;
  }
}

async function bootstrapEngine(): Promise<void> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  const canvas = document.getElementById('voxel-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    return;
  }

  const storage = new WorldStorage();
  let persisted = null;
  try {
    persisted = await storage.load();
  } catch {
    persisted = null;
  }

  const deltaStore = persisted
    ? WorldDeltaStore.deserialize(persisted)
    : new WorldDeltaStore(DEFAULT_WORLD_SEED);

  const voxelRenderer = new VoxelRenderer(canvas, DEFAULT_RENDER_DISTANCE);
  const blockHighlight = new BlockHighlight(voxelRenderer.scene);
  const worldStore = new WorldStore();
  const workerPool = new WorkerPool();
  const soundEngine = new SoundEngine();
  const inputManager = new InputManager();

  const chunkStreamer = new ChunkStreamer({
    worldStore,
    meshManager: voxelRenderer.meshManager,
    workerPool,
    renderDistance: DEFAULT_RENDER_DISTANCE,
    seed: deltaStore.getSeed(),
    deltaProvider: (cx, cz) => deltaStore.getChunkDeltas(cx, cz)
  });

  const startPos = deltaStore.getPlayerPos();
  const playerState = createPlayerState(startPos[0], startPos[1], startPos[2]);
  let spawnedSafely = persisted !== null;
  let currentHit: VoxelRaycastHit | null = null;
  let lastSavedPos: [number, number, number] = [...startPos];
  let timeOfDay = DEFAULT_START_TIME_OF_DAY;

  const remeshAffected = (affected: ReadonlyArray<{ cx: number; cz: number }>): void => {
    for (const { cx, cz } of affected) {
      chunkStreamer.remeshImmediate(cx, cz);
    }
  };

  const applyWorldEdit = (wx: number, wy: number, wz: number, id: BlockId): boolean => {
    const res = worldStore.setWorldBlock(wx, wy, wz, id);
    if (!res.changed) {
      return false;
    }
    deltaStore.recordBlockEdit(wx, wy, wz, id);
    deltaStore.setPlayerPos(playerState.x, playerState.y, playerState.z);
    storage.scheduleSave(deltaStore.serialize());
    remeshAffected(res.affectedChunks);
    return true;
  };

  const handleBreakBlock = (): void => {
    if (!currentHit || !isBlockDestructible(currentHit.id)) {
      return;
    }
    if (applyWorldEdit(currentHit.x, currentHit.y, currentHit.z, BlockId.Air)) {
      soundEngine.playBreak();
    }
  };

  const handlePlaceBlock = (): void => {
    if (!currentHit) {
      return;
    }
    const tx = currentHit.x + currentHit.hitNormal[0];
    const ty = currentHit.y + currentHit.hitNormal[1];
    const tz = currentHit.z + currentHit.hitNormal[2];
    if (ty < 0 || ty >= CHUNK_SIZE_Y) {
      return;
    }
    if (aabbIntersectsBlock(playerState.x, playerState.y, playerState.z, tx, ty, tz)) {
      return;
    }
    const blockId = inputManager.getSnapshot().selectedBlockId;
    if (applyWorldEdit(tx, ty, tz, blockId)) {
      soundEngine.playPlace();
    }
  };

  window.__VOXEL_API__ = {
    breakBlockAt: async (wx, wy, wz) => {
      const targetId = worldStore.getWorldBlock(wx, wy, wz);
      if (!isBlockDestructible(targetId)) {
        return false;
      }
      const ok = applyWorldEdit(wx, wy, wz, BlockId.Air);
      if (ok) {
        await storage.flush();
      }
      return ok;
    },
    placeBlockAt: async (wx, wy, wz, id) => {
      const ok = applyWorldEdit(wx, wy, wz, id);
      if (ok) {
        await storage.flush();
      }
      return ok;
    },
    getBlockAt: (wx, wy, wz) => worldStore.getWorldBlock(wx, wy, wz),
    flushStorage: () => storage.flush(),
    setTimeOfDay: (t: number) => {
      timeOfDay = normalizeTimeOfDay(t);
    }
  };

  canvas.addEventListener('click', () => {
    soundEngine.unlock();
    if (!inputManager.isPointerLocked()) {
      inputManager.requestPointerLock();
    }
  });

  const hud = new HudOverlay(
    {
      onPlayClick: () => {
        soundEngine.unlock();
        inputManager.requestPointerLock();
      },
      onResetWorld: (newSeed: number) => {
        spawnedSafely = false;
        playerState.x = 0.5;
        playerState.y = 40;
        playerState.z = 0.5;
        playerState.vx = 0;
        playerState.vy = 0;
        playerState.vz = 0;
        deltaStore.clearAll(newSeed, [0.5, 40, 0.5]);
        storage.scheduleSave(deltaStore.serialize());
        chunkStreamer.resetWorld(newSeed);
      }
    },
    deltaStore.getSeed()
  );

  inputManager.attach(canvas, {
    onPointerLockChange: (locked) => hud.setPointerLocked(locked),
    onDebugToggle: () => hud.toggleDebug(),
    onPrimaryAction: handleBreakBlock,
    onSecondaryAction: handlePlaceBlock
  });

  let lastTime = performance.now();
  let accumulator = 0;
  let smoothedFps = 60;
  let smoothedFrameMs = 16.6;

  window.__VOXEL_TELEMETRY__ = {
    ready: voxelRenderer.webglVersion === 2,
    webglVersion: voxelRenderer.webglVersion,
    rendererInfo: voxelRenderer.rendererInfo,
    fps: 60,
    frameTimeMs: 16.6,
    loadedChunks: 0,
    drawCalls: 0,
    triangles: 0,
    gpuGeometries: 0,
    playerPos: [playerState.x, playerState.y, playerState.z],
    targetedBlock: null
  };

  function frame(now: number): void {
    const rawDtSec = Math.max(0.0001, (now - lastTime) / 1000);
    const dtMs = rawDtSec * 1000;
    lastTime = now;

    const instantFps = 1000 / dtMs;
    smoothedFps = smoothedFps * 0.9 + instantFps * 0.1;
    smoothedFrameMs = smoothedFrameMs * 0.9 + dtMs * 0.1;

    chunkStreamer.update(playerState.x, playerState.z);

    if (
      !spawnedSafely &&
      worldStore.hasChunk(worldToChunkCoord(playerState.x), worldToChunkCoord(playerState.z))
    ) {
      const [sx, sy, sz] = findSafeSpawn(worldStore, 0, 0);
      playerState.x = sx;
      playerState.y = sy;
      playerState.z = sz;
      playerState.vy = 0;
      spawnedSafely = true;
      deltaStore.setPlayerPos(sx, sy, sz);
      storage.scheduleSave(deltaStore.serialize());
    }

    if (
      spawnedSafely &&
      worldStore.hasChunk(worldToChunkCoord(playerState.x), worldToChunkCoord(playerState.z))
    ) {
      const clampedDt = Math.min(rawDtSec, MAX_FRAME_DT);
      accumulator += clampedDt;
      inputManager.tickTimers(clampedDt);

      while (accumulator >= FIXED_DT) {
        const snap = inputManager.getSnapshot();
        const result = stepPlayerPhysics(
          playerState,
          {
            forward: snap.forward,
            strafe: snap.strafe,
            yaw: snap.yaw,
            jump: snap.jumpPressed || snap.jumpBuffered,
            sprint: snap.sprint
          },
          worldStore,
          FIXED_DT
        );
        if (result.jumped) {
          inputManager.consumeJumpBuffer();
          soundEngine.playJump();
        }
        if (result.landed) {
          soundEngine.playLand();
        }
        accumulator -= FIXED_DT;
      }

      const movedDist = Math.hypot(
        playerState.x - lastSavedPos[0],
        playerState.y - lastSavedPos[1],
        playerState.z - lastSavedPos[2]
      );
      if (movedDist > 0.5) {
        lastSavedPos = [playerState.x, playerState.y, playerState.z];
        deltaStore.setPlayerPos(playerState.x, playerState.y, playerState.z);
        storage.scheduleSave(deltaStore.serialize());
      }
    }

    const snap = inputManager.getSnapshot();
    const eyeX = playerState.x;
    const eyeY = playerState.y + PLAYER_EYE_HEIGHT;
    const eyeZ = playerState.z;

    voxelRenderer.camera.position.set(eyeX, eyeY, eyeZ);
    voxelRenderer.camera.rotation.set(snap.pitch, snap.yaw, 0, 'YXZ');

    timeOfDay = normalizeTimeOfDay(timeOfDay + rawDtSec / DEFAULT_DAY_DURATION_SECONDS);
    const dayNightState = evaluateDayNightCycle(timeOfDay);
    voxelRenderer.updateDayNight(dayNightState);

    const [dirX, dirY, dirZ] = getCameraForwardVector(snap.yaw, snap.pitch);
    currentHit = raycastVoxelDDA(worldStore, eyeX, eyeY, eyeZ, dirX, dirY, dirZ);
    if (currentHit) {
      blockHighlight.setTarget(currentHit.x, currentHit.y, currentHit.z);
    } else {
      blockHighlight.clearTarget();
    }

    voxelRenderer.render();

    const stats = voxelRenderer.getStats();
    window.__VOXEL_TELEMETRY__ = {
      ready: stats.webglVersion === 2,
      webglVersion: stats.webglVersion,
      rendererInfo: stats.rendererInfo,
      fps: Math.round(smoothedFps),
      frameTimeMs: Number(smoothedFrameMs.toFixed(2)),
      loadedChunks: worldStore.getLoadedChunkCount(),
      drawCalls: stats.drawCalls,
      triangles: stats.triangles,
      gpuGeometries: stats.gpuGeometries,
      playerPos: [
        Number(playerState.x.toFixed(2)),
        Number(playerState.y.toFixed(2)),
        Number(playerState.z.toFixed(2))
      ],
      targetedBlock: currentHit
        ? { x: currentHit.x, y: currentHit.y, z: currentHit.z, id: currentHit.id }
        : null
    };

    hud.update(window.__VOXEL_TELEMETRY__, snap.selectedSlot, now);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    void storage.flush();
    storage.close();
    hud.dispose();
    inputManager.detach();
    soundEngine.dispose();
    blockHighlight.dispose();
    chunkStreamer.dispose();
    workerPool.dispose();
    voxelRenderer.dispose();
  });
}

void bootstrapEngine();
