import * as THREE from 'three';
import { CHUNK_SIZE_X } from '../core/coords';
import type { DayNightState } from '../core/day-night';
import {
  createChunkMaterial,
  updateChunkMaterialLighting,
  updateChunkMaterialShadowMatrix
} from './chunk-material';
import { ChunkMeshManager } from './chunk-mesh-manager';
import { ShadowPass } from './shadow-pass';
import { SkyDome } from './sky-dome';
import { createVoxelTextureArray } from './texture-array';

export const SKY_COLOR_HEX = 0x87ceeb;
export const DEFAULT_RENDER_DISTANCE = 6;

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
  readonly webglVersion: 2 | 1 | 0;
  readonly rendererInfo: string;

  private activeLightDirection: readonly [number, number, number] = [0.55, 0.78, 0.32];
  private contextLost = false;
  private readonly onResizeBound: () => void;
  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;

  constructor(canvas: HTMLCanvasElement, renderDistance = DEFAULT_RENDER_DISTANCE) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    const gl = this.renderer.getContext();
    this.webglVersion = gl instanceof WebGL2RenderingContext ? 2 : gl instanceof WebGLRenderingContext ? 1 : 0;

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
    const fogNear = fogFar * 0.55;

    this.scene = new THREE.Scene();
    this.scene.background = skyColor;
    this.scene.fog = new THREE.Fog(SKY_COLOR_HEX, fogNear, fogFar);

    this.camera = new THREE.PerspectiveCamera(
      70,
      Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
      0.1,
      fogFar + 48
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
    this.skyDome = new SkyDome(this.scene, fogFar + 32);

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

  resize(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(safeW, safeH, false);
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
  }

  render(): void {
    if (this.contextLost) {
      return;
    }
    this.shadowPass.render(
      this.renderer,
      this.scene,
      this.camera.position,
      this.activeLightDirection,
      (cx, cz, radius) => {
        this.skyDome.mesh.visible = false;
        this.meshManager.setShadowCullBounds(cx, cz, radius);
      },
      () => {
        this.meshManager.restoreAllVisibility();
        this.skyDome.mesh.visible = true;
      }
    );
    updateChunkMaterialShadowMatrix(this.chunkMaterial, this.shadowPass.shadowMatrix);
    this.renderer.render(this.scene, this.camera);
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
    this.meshManager.disposeAll();
    this.skyDome.dispose();
    this.shadowPass.dispose();
    this.chunkMaterial.dispose();
    this.textureArray.dispose();
    this.renderer.dispose();
  }
}
