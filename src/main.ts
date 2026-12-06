import { WorldStore } from './core/world-store';
import { DEFAULT_WORLD_SEED } from './core/terrain-generator';
import { ChunkStreamer } from './game/chunk-streamer';
import { DEFAULT_RENDER_DISTANCE, VoxelRenderer } from './renderer/voxel-renderer';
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

declare global {
  interface Window {
    __VOXEL_TELEMETRY__?: VoxelTelemetry;
  }
}

function bootstrapEngine(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  const canvas = document.getElementById('voxel-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    return;
  }

  const voxelRenderer = new VoxelRenderer(canvas, DEFAULT_RENDER_DISTANCE);
  const worldStore = new WorldStore();
  const workerPool = new WorkerPool();
  const chunkStreamer = new ChunkStreamer({
    worldStore,
    meshManager: voxelRenderer.meshManager,
    workerPool,
    renderDistance: DEFAULT_RENDER_DISTANCE,
    seed: DEFAULT_WORLD_SEED
  });

  // Elevated vantage point looking across the procedural terrain
  const cameraPos: [number, number, number] = [8, 36, 8];
  voxelRenderer.camera.position.set(cameraPos[0], cameraPos[1], cameraPos[2]);
  voxelRenderer.camera.lookAt(32, 18, 32);

  let lastTime = performance.now();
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
    playerPos: cameraPos,
    targetedBlock: null
  };

  function frame(now: number): void {
    const dtMs = Math.max(0.1, now - lastTime);
    lastTime = now;

    const instantFps = 1000 / dtMs;
    smoothedFps = smoothedFps * 0.9 + instantFps * 0.1;
    smoothedFrameMs = smoothedFrameMs * 0.9 + dtMs * 0.1;

    chunkStreamer.update(cameraPos[0], cameraPos[2]);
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
      playerPos: cameraPos,
      targetedBlock: null
    };

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    chunkStreamer.dispose();
    workerPool.dispose();
    voxelRenderer.dispose();
  });
}

bootstrapEngine();
