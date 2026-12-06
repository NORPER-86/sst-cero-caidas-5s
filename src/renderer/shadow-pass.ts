import * as THREE from 'three';

export const SHADOW_MAP_SIZE = 1536;
export const SHADOW_RADIUS = 48;
export const SHADOW_DISTANCE = 110;
export const SHADOW_FAR = 220;

const DEPTH_VERTEX_SHADER = /* glsl */ `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DEPTH_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
out vec4 outColor;
void main() {
  outColor = vec4(1.0);
}
`;

/**
 * Updates an orthographic shadow camera around `focusPos` along `lightDir`
 * with light-space texel snapping to prevent shadow shimmering while moving.
 */
export function updateSnappedShadowCamera(
  shadowCamera: THREE.OrthographicCamera,
  focusPos: THREE.Vector3,
  lightDir: THREE.Vector3,
  shadowRadius = SHADOW_RADIUS,
  shadowMapSize = SHADOW_MAP_SIZE
): void {
  const safeDir = lightDir.clone().normalize();
  const up = Math.abs(safeDir.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);

  // Build basis vectors for light view space
  const zAxis = safeDir.clone(); // points from target toward light
  const xAxis = new THREE.Vector3().crossVectors(up, zAxis).normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();

  // Snap focus position in light X/Y plane to exact texel increments
  const worldUnitsPerTexel = (shadowRadius * 2) / shadowMapSize;
  const projX = focusPos.dot(xAxis);
  const projY = focusPos.dot(yAxis);
  const projZ = focusPos.dot(zAxis);

  const snappedX = Math.round(projX / worldUnitsPerTexel) * worldUnitsPerTexel;
  const snappedY = Math.round(projY / worldUnitsPerTexel) * worldUnitsPerTexel;
  const snappedZ = Math.round(projZ / 4) * 4;

  const snappedFocus = new THREE.Vector3()
    .addScaledVector(xAxis, snappedX)
    .addScaledVector(yAxis, snappedY)
    .addScaledVector(zAxis, snappedZ);

  shadowCamera.position.copy(snappedFocus).addScaledVector(safeDir, SHADOW_DISTANCE);
  shadowCamera.up.copy(up);
  shadowCamera.lookAt(snappedFocus);
  shadowCamera.updateMatrixWorld(true);
}

export class ShadowPass {
  readonly renderTarget: THREE.WebGLRenderTarget;
  readonly depthTexture: THREE.DepthTexture;
  readonly shadowCamera: THREE.OrthographicCamera;
  readonly depthMaterial: THREE.ShaderMaterial;
  readonly shadowMatrix = new THREE.Matrix4();

  private readonly lightDirVec = new THREE.Vector3();

  constructor(size = SHADOW_MAP_SIZE, radius = SHADOW_RADIUS) {
    this.depthTexture = new THREE.DepthTexture(size, size);
    this.depthTexture.type = THREE.UnsignedIntType;
    this.depthTexture.format = THREE.DepthFormat;
    this.depthTexture.minFilter = THREE.LinearFilter;
    this.depthTexture.magFilter = THREE.LinearFilter;
    this.depthTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.depthTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.depthTexture.compareFunction = THREE.LessEqualCompare;
    this.depthTexture.generateMipmaps = false;

    this.renderTarget = new THREE.WebGLRenderTarget(size, size, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: this.depthTexture
    });

    this.shadowCamera = new THREE.OrthographicCamera(
      -radius,
      radius,
      radius,
      -radius,
      1,
      SHADOW_FAR
    );

    this.depthMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: DEPTH_VERTEX_SHADER,
      fragmentShader: DEPTH_FRAGMENT_SHADER,
      colorWrite: false,
      depthWrite: true,
      depthTest: true
    });
  }

  get texelSize(): number {
    return 1 / this.renderTarget.width;
  }

  computeDynamicCullRadius(lightDirY: number, baseHalfDiag = 68, maxTerrainH = 64): number {
    const sinElev = Math.max(Math.abs(lightDirY), 0.25);
    const maxShadowLength = Math.min(maxTerrainH / sinElev, 96);
    return baseHalfDiag + maxShadowLength;
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    focusPos: THREE.Vector3,
    lightDirection: readonly [number, number, number],
    prepareShadowScene: (centerX: number, centerZ: number, radius: number) => void,
    restoreScene: () => void
  ): void {
    this.lightDirVec.set(lightDirection[0], lightDirection[1], lightDirection[2]).normalize();
    updateSnappedShadowCamera(this.shadowCamera, focusPos, this.lightDirVec);

    this.shadowMatrix.multiplyMatrices(
      this.shadowCamera.projectionMatrix,
      this.shadowCamera.matrixWorldInverse
    );

    const prevTarget = renderer.getRenderTarget();
    const prevOverride = scene.overrideMaterial;
    const prevBackground = scene.background;
    const prevFog = scene.fog;

    try {
      const cullRadius = this.computeDynamicCullRadius(this.lightDirVec.y);
      prepareShadowScene(focusPos.x, focusPos.z, cullRadius);

      scene.overrideMaterial = this.depthMaterial;
      scene.background = null;
      scene.fog = null;

      renderer.setRenderTarget(this.renderTarget);
      renderer.clear(false, true, false);
      renderer.render(scene, this.shadowCamera);
    } finally {
      scene.overrideMaterial = prevOverride;
      scene.background = prevBackground;
      scene.fog = prevFog;
      renderer.setRenderTarget(prevTarget);
      restoreScene();
    }
  }

  dispose(): void {
    this.renderTarget.dispose();
    this.depthTexture.dispose();
    this.depthMaterial.dispose();
  }
}
