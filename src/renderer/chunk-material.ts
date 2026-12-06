import * as THREE from 'three';

const VERTEX_SHADER = /* glsl */ `
in float aTexLayer;

out vec2 vUv;
out float vLayer;
out vec3 vNormal;
out vec3 vColor;
out float vFogDepth;

void main() {
  vUv = uv;
  vLayer = aTexLayer;
  vNormal = normal;
  vColor = color;

  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vFogDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;
precision highp sampler2DArray;

uniform sampler2DArray uTextureArray;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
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

out vec4 outColor;

void main() {
  vec4 texel = texture(uTextureArray, vec3(vUv, floor(vLayer + 0.5)));

  vec3 n = normalize(vNormal);
  float sunDot = max(dot(n, normalize(uSunDirection)), 0.0);

  // Hemispheric ambient light (sky vs ground bounce) + directional solar key light
  float hemiMix = n.y * 0.5 + 0.5;
  vec3 ambient = mix(uGroundAmbient, uSkyAmbient, hemiMix);
  vec3 lighting = ambient + uSunColor * sunDot * 0.85;

  // Apply vertex Ambient Occlusion
  vec3 litColor = texel.rgb * lighting * vColor;

  // Distance fog synchronized with render distance
  float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
  vec3 finalColor = mix(litColor, uFogColor, fogFactor);

  outColor = vec4(finalColor, 1.0);
}
`;

export interface ChunkMaterialOptions {
  readonly textureArray: THREE.DataArrayTexture;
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
      uSunDirection: { value: new THREE.Vector3(0.55, 0.78, 0.32).normalize() },
      uSunColor: { value: new THREE.Color(0xfff4de) },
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
