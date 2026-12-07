import * as THREE from 'three';
import { CHUNK_SIZE_X } from '../core/coords';
import type { DayNightState } from '../core/day-night';
import {
  createChunkMaterial,
  updateChunkMaterialLighting,
  updateChunkMaterialShadowMatrix
} from './chunk-material';
import { ChunkMeshManager } from './chunk-mesh-manager';
import { LightingRig } from './lighting-rig';
import { ShadowPass } from './shadow-pass';
import { SkyDome } from './sky-dome';
import { createVoxelTextureArray } from './texture-array';

export const SKY_COLOR_HEX = 0x87ceeb;
export const DEFAULT_RENDER_DISTANCE = 6;

export interface VoxelRendererOptions {
  readonly renderDistance?: number;
  readonly shadowMapSize?: number;
  readonly enablePostProcessing?: boolean;
  readonly pixelRatioCap?: number;
}

export interface RenderStats {
  readonly webglVersion: 2 | 1 | 0;
  readonly rendererInfo: string;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly gpuGeometries: number;
}

export class VoxelRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly textureArray: THREE.DataArrayTexture;
  readonly chunkMaterial: THREE.ShaderMaterial;
  readonly meshManager: ChunkMeshManager;
  readonly skyDome: SkyDome;
  readonly shadowPass: ShadowPass;
  readonly lightingRig: LightingRig;
  readonly webglVersion: 2 | 1 | 0;
  readonly rendererInfo: string;

  private readonly shadowExcludedGroups: THREE.Object3D[] = [];
  private activeLightDirection: readonly [number, number, number] = [0.55, 0.78, 0.32];
  private focusPosition: readonly [number, number, number] = [0, 10, 0];
  private contextLost = false;
  private readonly onResizeBound: () => void;
  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;

  constructor(canvas: HTMLCanvasElement, options: number | VoxelRendererOptions = DEFAULT_RENDER_DISTANCE) {
    const opts: VoxelRendererOptions =
      typeof options === 'number' ? { renderDistance: options } : options;
    const renderDistance = opts.renderDistance ?? DEFAULT_RENDER_DISTANCE;
    const shadowMapSize = opts.shadowMapSize ?? 1536;
    const enablePostProcessing = opts.enablePostProcessing ?? true;
    const pixelRatioCap = opts.pixelRatioCap ?? 2;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !enablePostProcessing,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.info.autoReset = false;

    const gl = this.renderer.getContext();
    this.webglVersion =
      gl instanceof WebGL2RenderingContext ? 2 : gl instanceof WebGLRenderingContext ? 1 : 0;

    let gpuName = String(gl.getParameter(gl.RENDERER));
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugExt) {
      const unmasked = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
      if (typeof unmasked === 'string' && unmasked.length > 0) {
        gpuName = unmasked;
      }
    }
    this.rendererInfo = gpuName;

    const skyColor = new THREE.Color(SKY_COLOR_HEX);
    const fogFar = renderDistance * CHUNK_SIZE_X;
    const fogNear = fogFar * 0.78;

    this.scene = new THREE.Scene();
    this.scene.background = skyColor;
    this.scene.fog = new THREE.Fog(SKY_COLOR_HEX, fogNear, fogFar);

    this.camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
      0.1,
      fogFar + 72
    );
    this.camera.rotation.order = 'YXZ';

    this.textureArray = createVoxelTextureArray();
    this.shadowPass = new ShadowPass();
    this.chunkMaterial = createChunkMaterial({
      textureArray: this.textureArray,
      shadowMap: this.shadowPass.depthTexture,
      shadowTexelSize: this.shadowPass.texelSize,
      fogColor: skyColor,
      fogNear,
      fogFar
    });

    this.meshManager = new ChunkMeshManager(this.scene, this.chunkMaterial);
    this.skyDome = new SkyDome(this.scene, fogFar + 48);
    this.lightingRig = new LightingRig({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      shadowMapSize,
      enablePostProcessing
    });

    this.onResizeBound = () => this.resize(window.innerWidth, window.innerHeight);
    window.addEventListener('resize', this.onResizeBound);

    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
    };
    canvas.addEventListener('webglcontextlost', this.onContextLostBound, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);
  }

  registerShadowPassExclude(obj: THREE.Object3D): void {
    this.shadowExcludedGroups.push(obj);
  }

  setFocusPosition(x: number, y: number, z: number): void {
    this.focusPosition = [x, y, z];
  }

  resize(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(safeW, safeH, false);
    this.lightingRig.resize(safeW, safeH);
  }

  updateDayNight(state: DayNightState): void {
    this.activeLightDirection = state.activeLightDirection;
    this.skyDome.update(this.camera.position, state);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.setRGB(state.fogColor[0], state.fogColor[1], state.fogColor[2]);
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setRGB(state.fogColor[0], state.fogColor[1], state.fogColor[2]);
    }
    updateChunkMaterialLighting(this.chunkMaterial, state);
    this.lightingRig.update(
      state,
      this.focusPosition[0],
      this.focusPosition[1],
      this.focusPosition[2]
    );
  }

  render(): void {
    if (this.contextLost) {
      return;
    }

    const prevVisibilities = this.shadowExcludedGroups.map((g) => g.visible);
    this.shadowPass.render(
      this.renderer,
      this.scene,
      this.camera.position,
      this.activeLightDirection,
      (cx, cz, radius) => {
        this.skyDome.mesh.visible = false;
        for (const g of this.shadowExcludedGroups) {
          g.visible = false;
        }
        this.meshManager.setShadowCullBounds(cx, cz, radius);
      },
      () => {
        this.meshManager.restoreAllVisibility();
        for (let i = 0; i < this.shadowExcludedGroups.length; i++) {
          this.shadowExcludedGroups[i]!.visible = prevVisibilities[i] ?? true;
        }
        this.skyDome.mesh.visible = true;
      }
    );
    updateChunkMaterialShadowMatrix(this.chunkMaterial, this.shadowPass.shadowMatrix);

    // Measure exact draw calls and triangles of the main render + postprocess pass
    this.renderer.info.reset();
    this.lightingRig.render();
  }

  getStats(): RenderStats {
    return {
      webglVersion: this.webglVersion,
      rendererInfo: this.rendererInfo,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      gpuGeometries: this.renderer.info.memory.geometries
    };
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResizeBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.lightingRig.dispose();
    this.meshManager.disposeAll();
    this.skyDome.dispose();
    this.shadowPass.dispose();
    this.chunkMaterial.dispose();
    this.textureArray.dispose();
    this.renderer.dispose();
  }
}
