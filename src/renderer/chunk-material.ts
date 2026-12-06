import * as THREE from 'three';
import type { DayNightState } from '../core/day-night';

const VERTEX_SHADER = /* glsl */ `
in float aTexLayer;

uniform mat4 uShadowMatrix;
uniform vec3 uSunDirection;

out vec2 vUv;
out float vLayer;
out vec3 vNormal;
out vec3 vColor;
out float vFogDepth;
out vec3 vWorldPos;
out vec4 vShadowCoord;

void main() {
  vUv = uv;
  vLayer = aTexLayer;
  vNormal = normal;
  vColor = color;

  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  float cosTheta = max(dot(normalize(normal), normalize(uSunDirection)), 0.0);
  float normalOffset = 0.035 * (1.0 - cosTheta) + 0.015;
  vec4 biasedWorldPos = worldPosition + vec4(normal * normalOffset, 0.0);
  vShadowCoord = uShadowMatrix * biasedWorldPos;

  vec4 mvPosition = viewMatrix * worldPosition;
  vFogDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;
precision highp sampler2DArray;

uniform sampler2DArray uTextureArray;
uniform highp sampler2DShadow uShadowMap;
uniform float uShadowTexelSize;
uniform float uShadowEnabled;
uniform float uShadowStrength;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uSkyAmbient;
uniform vec3 uGroundAmbient;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;

in vec2 vUv;
in float vLayer;
in vec3 vNormal;
in vec3 vColor;
in float vFogDepth;
in vec3 vWorldPos;
in vec4 vShadowCoord;

out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float sampleShadowPCF(vec4 shadowCoord, float sunDot) {
  if (uShadowEnabled < 0.5 || uShadowStrength <= 0.001 || sunDot <= 0.0) {
    return 1.0;
  }

  vec3 projCoords = shadowCoord.xyz / shadowCoord.w;
  projCoords = projCoords * 0.5 + 0.5;

  if (projCoords.z >= 1.0 || projCoords.z <= 0.0) {
    return 1.0;
  }

  float edgeDist = max(abs(projCoords.x - 0.5), abs(projCoords.y - 0.5));
  if (edgeDist >= 0.495) {
    return 1.0;
  }

  float bias = mix(0.0022, 0.0006, sunDot);
  float currentDepth = projCoords.z - bias;

  // 4 hardware-filtered PCF taps = 16 effective samples in WebGL 2.0
  float spread = uShadowTexelSize * 0.85;
  float shadow = 0.0;
  shadow += texture(uShadowMap, vec3(projCoords.xy + vec2(-spread, -spread), currentDepth));
  shadow += texture(uShadowMap, vec3(projCoords.xy + vec2(spread, -spread), currentDepth));
  shadow += texture(uShadowMap, vec3(projCoords.xy + vec2(-spread, spread), currentDepth));
  shadow += texture(uShadowMap, vec3(projCoords.xy + vec2(spread, spread), currentDepth));
  shadow *= 0.25;

  float edgeFade = smoothstep(0.495, 0.41, edgeDist);
  return mix(1.0, shadow, edgeFade * uShadowStrength);
}

void main() {
  vec4 texel = texture(uTextureArray, vec3(vUv, floor(vLayer + 0.5)));

  vec3 n = normalize(vNormal);
  vec3 sunDir = normalize(uSunDirection);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float sunDot = max(dot(n, sunDir), 0.0);
  float shadowFactor = sampleShadowPCF(vShadowCoord, sunDot);

  // Subtle world-space organic variation to break up flat voxel repetition
  float macroNoise = valueNoise2D(vWorldPos.xz * 0.075);
  vec3 albedo = texel.rgb * mix(0.955, 1.055, macroNoise);

  // Stylized vibrant lighting: hemispheric sky/ground + soft wrap bounce + shadowed sun key + rim highlight
  float hemiMix = n.y * 0.5 + 0.5;
  vec3 ambient = mix(uGroundAmbient, uSkyAmbient, hemiMix);
  float wrapBounce = max((dot(n, sunDir) + 0.28) / 1.28, 0.0) * 0.1;
  float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.4);
  vec3 rimLight = uSunColor * fresnel * sunDot * shadowFactor * uSunIntensity * 0.16;

  vec3 lighting = ambient + uSunColor * (sunDot * shadowFactor + wrapBounce) * uSunIntensity + rimLight;

  // Apply vertex Ambient Occlusion with slightly richer crevice contrast
  vec3 ao = pow(clamp(vColor, 0.0, 1.0), vec3(1.15));
  vec3 litColor = albedo * lighting * ao;

  // Atmospheric distance + subtle valley height fog synchronized with sky horizon
  float distFog = smoothstep(uFogNear, uFogFar, vFogDepth);
  float valleyHaze = exp(-max(vWorldPos.y - 10.0, 0.0) * 0.045) * 0.14 * smoothstep(14.0, uFogFar * 0.75, vFogDepth);
  float fogFactor = clamp(max(distFog, valleyHaze), 0.0, 1.0);
  vec3 finalColor = mix(litColor, uFogColor, fogFactor);

  outColor = vec4(finalColor, 1.0);
}
`;

export interface ChunkMaterialOptions {
  readonly textureArray: THREE.DataArrayTexture;
  readonly shadowMap: THREE.Texture | null;
  readonly shadowTexelSize: number;
  readonly fogColor: THREE.Color;
  readonly fogNear: number;
  readonly fogFar: number;
}

export function createChunkMaterial(options: ChunkMaterialOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexColors: true,
    uniforms: {
      uTextureArray: { value: options.textureArray },
      uShadowMap: { value: options.shadowMap },
      uShadowMatrix: { value: new THREE.Matrix4() },
      uShadowTexelSize: { value: options.shadowTexelSize },
      uShadowEnabled: { value: options.shadowMap ? 1.0 : 0.0 },
      uShadowStrength: { value: 1.0 },
      uSunDirection: { value: new THREE.Vector3(0.55, 0.78, 0.32).normalize() },
      uSunColor: { value: new THREE.Color(0xfff4de) },
      uSunIntensity: { value: 0.95 },
      uSkyAmbient: { value: new THREE.Color(0x7ca6d8) },
      uGroundAmbient: { value: new THREE.Color(0x40444d) },
      uFogColor: { value: options.fogColor.clone() },
      uFogNear: { value: options.fogNear },
      uFogFar: { value: options.fogFar }
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER
  });
}

export function updateChunkMaterialLighting(
  material: THREE.ShaderMaterial,
  state: DayNightState
): void {
  const uniforms = material.uniforms;
  (uniforms['uSunDirection']!.value as THREE.Vector3).set(
    state.activeLightDirection[0],
    state.activeLightDirection[1],
    state.activeLightDirection[2]
  );
  (uniforms['uSunColor']!.value as THREE.Color).setRGB(
    state.sunColor[0],
    state.sunColor[1],
    state.sunColor[2]
  );
  uniforms['uSunIntensity']!.value = state.sunIntensity;
  uniforms['uShadowStrength']!.value = state.shadowStrength;
  (uniforms['uSkyAmbient']!.value as THREE.Color).setRGB(
    state.skyAmbientColor[0],
    state.skyAmbientColor[1],
    state.skyAmbientColor[2]
  );
  (uniforms['uGroundAmbient']!.value as THREE.Color).setRGB(
    state.groundAmbientColor[0],
    state.groundAmbientColor[1],
    state.groundAmbientColor[2]
  );
  (uniforms['uFogColor']!.value as THREE.Color).setRGB(
    state.fogColor[0],
    state.fogColor[1],
    state.fogColor[2]
  );
}

export function updateChunkMaterialShadowMatrix(
  material: THREE.ShaderMaterial,
  shadowMatrix: THREE.Matrix4
): void {
  (material.uniforms['uShadowMatrix']!.value as THREE.Matrix4).copy(shadowMatrix);
}
