import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  SHADOW_MAP_SIZE,
  SHADOW_RADIUS,
  updateSnappedShadowCamera
} from '../../src/renderer/shadow-pass';

describe('shadow-pass texel snapping', () => {
  it('snaps shadow camera position in light-space texel increments to prevent shimmering', () => {
    const cam = new THREE.OrthographicCamera(
      -SHADOW_RADIUS,
      SHADOW_RADIUS,
      SHADOW_RADIUS,
      -SHADOW_RADIUS,
      1,
      220
    );
    const lightDir = new THREE.Vector3(0.5, 0.8, 0.3).normalize();

    const posA = new THREE.Vector3(10.0, 20.0, 10.0);
    updateSnappedShadowCamera(cam, posA, lightDir);
    const camPosA = cam.position.clone();

    // Small sub-texel movement should keep the exact same snapped shadow camera position
    const texelWorld = (SHADOW_RADIUS * 2) / SHADOW_MAP_SIZE;
    const posB = new THREE.Vector3(10.0 + texelWorld * 0.1, 20.0, 10.0 + texelWorld * 0.1);
    updateSnappedShadowCamera(cam, posB, lightDir);
    const camPosB = cam.position.clone();

    expect(camPosA.distanceTo(camPosB)).toBeLessThan(1e-5);
  });

  it('handles near-vertical light direction without NaN matrix', () => {
    const cam = new THREE.OrthographicCamera(-48, 48, 48, -48, 1, 220);
    updateSnappedShadowCamera(cam, new THREE.Vector3(0, 16, 0), new THREE.Vector3(0, 1, 0));
    for (const v of cam.matrixWorldInverse.elements) {
      expect(Number.isFinite(v)).toBe(true);
    }
  });
});
