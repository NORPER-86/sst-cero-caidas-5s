import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  SMAAEffect,
  ToneMappingEffect,
  ToneMappingMode
} from 'postprocessing';
import type { DayNightState } from '../core/day-night';

export interface LightingRigOptions {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  readonly shadowMapSize: number;
  readonly enablePostProcessing: boolean;
}

/**
 * Shared lighting + procedural RoomEnvironment IBL + directional shadow rig + optional PC postprocessing.
 * Guarantees PBR models (NPCs, furniture, hazards) and custom chunk shaders stay coherently lit day and night.
 */
export class LightingRig {
  readonly hemiLight: THREE.HemisphereLight;
  readonly sunLight: THREE.DirectionalLight;
  readonly fillLight: THREE.DirectionalLight;
  readonly interiorLights: THREE.PointLight[] = [];

  private readonly envTarget: THREE.WebGLRenderTarget;
  private readonly composer: EffectComposer | null = null;
  private readonly bloomEffect: BloomEffect | null = null;
  private nightShift = false;

  constructor(private readonly options: LightingRigOptions) {
    const { renderer, scene, camera, shadowMapSize, enablePostProcessing } = options;

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // 1. Procedural studio environment map (no external HDRI download required)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    this.envTarget = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    pmrem.dispose();
    scene.environment = this.envTarget.texture;
    scene.environmentIntensity = 0.45;

    // 2. Cheerful bright Hemisphere + Key Sun + Opposite Soft Fill (Two-Point style clarity)
    this.hemiLight = new THREE.HemisphereLight(0xd8eeff, 0xeae1d3, 0.58);
    this.hemiLight.position.set(14, 40, 10);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e4, 1.18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 96;
    const d = 28;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.position.set(22, 34, 18);
    this.sunLight.target.position.set(12, 10, 12);
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(0xc2dcff, 0.25);
    this.fillLight.position.set(-18, 22, -16);
    scene.add(this.fillLight);

    // 3. Localized interior lamps (active especially on Night Shift)
    const lampSpecs: ReadonlyArray<readonly [number, number, number, number]> = [
      [-5, 13.6, 8, 0xfff3d6],   // Inducción
      [12, 13.8, 8, 0xfff3d6],   // Bodega
      [10, 13.6, 23, 0xe0f2fe],  // Oficina
      [29, 13.8, 24, 0xfef3c7]   // Taller
    ];
    for (const [lx, ly, lz, colorHex] of lampSpecs) {
      const pt = new THREE.PointLight(colorHex, 0, 22, 1.4);
      pt.position.set(lx, ly, lz);
      scene.add(pt);
      this.interiorLights.push(pt);
    }

    // 4. Desktop-only subtle bloom + SMAA postprocessing
    if (enablePostProcessing) {
      const composer = new EffectComposer(renderer, {
        frameBufferType: THREE.HalfFloatType,
        multisampling: 0
      });
      composer.addPass(new RenderPass(scene, camera));

      const bloom = new BloomEffect({
        luminanceThreshold: 1.35,
        luminanceSmoothing: 0.16,
        intensity: 0.24,
        mipmapBlur: true
      });
      const smaa = new SMAAEffect();
      const toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
      composer.addPass(new EffectPass(camera, bloom, smaa, toneMapping));

      this.composer = composer;
      this.bloomEffect = bloom;
    }
  }

  setNightShift(enabled: boolean): void {
    this.nightShift = enabled;
  }

  update(state: DayNightState, focusX: number, focusY: number, focusZ: number): void {
    const skyAmb = state.skyAmbientColor;
    const gndAmb = state.groundAmbientColor;
    const sunCol = state.sunColor;

    // Keep interiors readable even at twilight while clearly shifting atmosphere
    const dayBoost = Math.max(0.32, state.sunIntensity);
    this.hemiLight.color.setRGB(
      Math.max(0.32, skyAmb[0] * 1.15),
      Math.max(0.36, skyAmb[1] * 1.15),
      Math.max(0.45, skyAmb[2] * 1.15)
    );
    this.hemiLight.groundColor.setRGB(
      Math.max(0.24, gndAmb[0] * 1.8),
      Math.max(0.24, gndAmb[1] * 1.8),
      Math.max(0.26, gndAmb[2] * 1.8)
    );
    this.hemiLight.intensity = this.nightShift ? 0.35 : 0.42 + dayBoost * 0.26;

    this.sunLight.color.setRGB(sunCol[0], sunCol[1], sunCol[2]);
    this.sunLight.intensity = this.nightShift ? 0.45 : 0.45 + state.sunIntensity * 0.9;

    const dirX = state.activeLightDirection[0];
    const dirY = Math.max(0.38, state.activeLightDirection[1]);
    const dirZ = state.activeLightDirection[2];
    const len = Math.hypot(dirX, dirY, dirZ) || 1;
    const nx = dirX / len;
    const ny = dirY / len;
    const nz = dirZ / len;

    // Snap target to texel grid (~0.05m) for rock-steady shadows
    const snapX = Math.round(focusX * 4) * 0.25;
    const snapZ = Math.round(focusZ * 4) * 0.25;
    this.sunLight.target.position.set(snapX, focusY, snapZ);
    this.sunLight.position.set(snapX + nx * 38, focusY + ny * 38, snapZ + nz * 38);
    this.sunLight.target.updateMatrixWorld();

    this.fillLight.intensity = this.nightShift ? 0.18 : 0.25;
    this.options.scene.environmentIntensity = this.nightShift ? 0.32 : 0.45;

    const interiorIntensity = this.nightShift ? 6.5 : state.sunIntensity < 0.4 ? 4.5 : 1.2;
    for (const pt of this.interiorLights) {
      pt.intensity = interiorIntensity;
    }

    if (this.bloomEffect) {
      this.bloomEffect.intensity = this.nightShift ? 0.35 : 0.2;
    }
  }

  render(): void {
    if (this.composer) {
      this.composer.render();
    } else {
      this.options.renderer.render(this.options.scene, this.options.camera);
    }
  }

  resize(width: number, height: number): void {
    if (this.composer) {
      this.composer.setSize(width, height, false);
    }
  }

  dispose(): void {
    if (this.composer) {
      this.composer.dispose();
    }
    this.envTarget.dispose();
    this.hemiLight.removeFromParent();
    this.sunLight.target.removeFromParent();
    this.sunLight.removeFromParent();
    this.fillLight.removeFromParent();
    for (const pt of this.interiorLights) {
      pt.removeFromParent();
    }
  }
}
