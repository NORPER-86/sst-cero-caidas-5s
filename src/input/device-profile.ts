export type DeviceTier = 'desktop' | 'mobile-mid' | 'mobile-low';

export interface DeviceProfile {
  readonly isTouchDevice: boolean;
  readonly tier: DeviceTier;
  readonly renderDistance: number;
  readonly targetFps: number;
  readonly shadowMapSize: number;
  readonly pixelRatioCap: number;
}

export function detectDeviceProfile(): DeviceProfile {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isTouchDevice: false,
      tier: 'desktop',
      renderDistance: 6,
      targetFps: 60,
      shadowMapSize: 1536,
      pixelRatioCap: 2
    };
  }

  const hasCoarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const maxTouchPoints = navigator.maxTouchPoints ?? 0;
  const isTouchDevice = hasCoarsePointer || maxTouchPoints > 0;

  if (!isTouchDevice) {
    return {
      isTouchDevice: false,
      tier: 'desktop',
      renderDistance: 6,
      targetFps: 60,
      shadowMapSize: 1536,
      pixelRatioCap: 2
    };
  }

  const cores = navigator.hardwareConcurrency ?? 4;
  const isLowEnd = cores <= 4 || Math.min(window.innerWidth, window.innerHeight) < 400;

  if (isLowEnd) {
    return {
      isTouchDevice: true,
      tier: 'mobile-low',
      renderDistance: 4,
      targetFps: 30,
      shadowMapSize: 768,
      pixelRatioCap: 1.25
    };
  }

  return {
    isTouchDevice: true,
    tier: 'mobile-mid',
    renderDistance: 5,
    targetFps: 30,
    shadowMapSize: 1024,
    pixelRatioCap: 1.5
  };
}
