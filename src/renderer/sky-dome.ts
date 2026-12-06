import * as THREE from 'three';
import type { DayNightState } from '../core/day-night';

const SKY_VERTEX_SHADER = /* glsl */ `
out vec3 vLocalDir;

void main() {
  vLocalDir = position;
  vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = clipPos.xyww;
}
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uSunDirection;
uniform vec3 uMoonDirection;
uniform vec3 uSunColor;
uniform float uStarIntensity;

in vec3 vLocalDir;

out vec4 outColor;

float hash31(vec3 p) {
  p = fract(p * vec3(443.897, 441.423, 437.195));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 dir = normalize(vLocalDir);

  // Stylized sky dome gradient from horizon to zenith
  float h = clamp(dir.y, 0.0, 1.0);
  float zenithMix = pow(h, 0.58);
  vec3 sky = mix(uHorizonColor, uZenithColor, zenithMix);

  // Subtle warm atmospheric scatter halo toward the sun near the horizon
  float sunDot = max(dot(dir, normalize(uSunDirection)), 0.0);
  float horizonBand = exp(-abs(dir.y) * 5.0);
  sky += uSunColor * pow(sunDot, 5.0) * horizonBand * 0.35;

  // Stylized sun disc + soft bloom corona (only above horizon)
  float sunAbove = smoothstep(-0.08, 0.05, uSunDirection.y);
  float sunDisc = smoothstep(0.9965, 0.9985, sunDot);
  float sunHalo = pow(sunDot, 48.0) * 0.45;
  sky += uSunColor * (sunDisc * 2.2 + sunHalo) * sunAbove;

  // Stylized moon disc + cool glow
  float moonDot = max(dot(dir, normalize(uMoonDirection)), 0.0);
  float moonAbove = smoothstep(-0.08, 0.08, uMoonDirection.y);
  float moonDisc = smoothstep(0.9978, 0.9990, moonDot);
  float moonGlow = pow(moonDot, 64.0) * 0.2;
  sky += vec3(0.82, 0.9, 1.0) * (moonDisc * 1.15 + moonGlow) * moonAbove;

  // Crisp anti-aliased procedural stars at night above the horizon
  if (uStarIntensity > 0.01 && dir.y > 0.04) {
    vec3 starPos = dir * 190.0;
    vec3 starCell = floor(starPos);
    vec3 starFrac = fract(starPos) - 0.5;
    float starRand = hash31(starCell);
    if (starRand > 0.992) {
      float brightness = (starRand - 0.992) / 0.008;
      float dist = length(starFrac);
      float aa = max(fwidth(dist), 0.02);
      float disc = 1.0 - smoothstep(0.1 - aa, 0.1 + aa, dist);
      float horizonFade = smoothstep(0.04, 0.28, dir.y);
      sky += vec3(0.9, 0.94, 1.0) * brightness * disc * uStarIntensity * horizonFade * 0.9;
    }
  }

  outColor = vec4(sky, 1.0);
}
`;

export class SkyDome {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene, radius: number) {
    const geometry = new THREE.SphereGeometry(radius, 24, 16);
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      depthFunc: THREE.LessEqualDepth,
      uniforms: {
        uZenithColor: { value: new THREE.Color(0x318cf5) },
        uHorizonColor: { value: new THREE.Color(0xa8dbfc) },
        uSunDirection: { value: new THREE.Vector3(0.55, 0.78, 0.32).normalize() },
        uMoonDirection: { value: new THREE.Vector3(-0.55, -0.78, -0.32).normalize() },
        uSunColor: { value: new THREE.Color(0xfff5e0) },
        uStarIntensity: { value: 0.0 }
      },
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
    scene.add(this.mesh);
  }

  update(cameraPosition: THREE.Vector3, state: DayNightState): void {
    this.mesh.position.copy(cameraPosition);
    const uniforms = this.material.uniforms;

    (uniforms['uZenithColor']!.value as THREE.Color).setRGB(
      state.skyZenithColor[0],
      state.skyZenithColor[1],
      state.skyZenithColor[2]
    );
    (uniforms['uHorizonColor']!.value as THREE.Color).setRGB(
      state.skyHorizonColor[0],
      state.skyHorizonColor[1],
      state.skyHorizonColor[2]
    );
    (uniforms['uSunDirection']!.value as THREE.Vector3).set(
      state.sunDirection[0],
      state.sunDirection[1],
      state.sunDirection[2]
    );
    (uniforms['uMoonDirection']!.value as THREE.Vector3).set(
      state.moonDirection[0],
      state.moonDirection[1],
      state.moonDirection[2]
    );
    (uniforms['uSunColor']!.value as THREE.Color).setRGB(
      state.sunColor[0],
      state.sunColor[1],
      state.sunColor[2]
    );
    uniforms['uStarIntensity']!.value = state.starIntensity;
  }

  dispose(): void {
    this.mesh.parent?.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
