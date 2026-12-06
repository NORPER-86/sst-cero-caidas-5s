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

function bootWebGL2Probe(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  const canvas = document.getElementById('voxel-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    return;
  }

  const gl2 = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  let webglVersion: 2 | 1 | 0 = 0;
  let rendererInfo = 'none';

  if (gl2) {
    webglVersion = 2;
    const debugInfo = gl2.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const unmaskedRenderer = gl2.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      rendererInfo = typeof unmaskedRenderer === 'string' ? unmaskedRenderer : String(gl2.getParameter(gl2.RENDERER));
    } else {
      rendererInfo = String(gl2.getParameter(gl2.RENDERER));
    }
    gl2.clearColor(0.53, 0.81, 0.92, 1.0);
    gl2.clear(gl2.COLOR_BUFFER_BIT);
  } else {
    const gl1 = canvas.getContext('webgl');
    if (gl1) {
      webglVersion = 1;
      rendererInfo = String(gl1.getParameter(gl1.RENDERER));
    }
  }

  window.__VOXEL_TELEMETRY__ = {
    ready: webglVersion === 2,
    webglVersion,
    rendererInfo,
    fps: 60,
    frameTimeMs: 16.6,
    loadedChunks: 0,
    drawCalls: 0,
    triangles: 0,
    gpuGeometries: 0,
    playerPos: [0, 0, 0],
    targetedBlock: null
  };
}

bootWebGL2Probe();
