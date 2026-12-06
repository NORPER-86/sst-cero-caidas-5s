export type RgbTuple = readonly [number, number, number];

export interface DayNightState {
  readonly timeOfDay: number;
  readonly sunDirection: readonly [number, number, number];
  readonly moonDirection: readonly [number, number, number];
  readonly activeLightDirection: readonly [number, number, number];
  readonly sunIntensity: number;
  readonly shadowStrength: number;
  readonly skyZenithColor: RgbTuple;
  readonly skyHorizonColor: RgbTuple;
  readonly sunColor: RgbTuple;
  readonly skyAmbientColor: RgbTuple;
  readonly groundAmbientColor: RgbTuple;
  readonly fogColor: RgbTuple;
  readonly starIntensity: number;
}

export const DEFAULT_DAY_DURATION_SECONDS = 240;
export const DEFAULT_START_TIME_OF_DAY = 0.42;

interface KeyframePalette {
  readonly t: number;
  readonly zenith: RgbTuple;
  readonly horizon: RgbTuple;
  readonly sun: RgbTuple;
  readonly skyAmbient: RgbTuple;
  readonly groundAmbient: RgbTuple;
  readonly starIntensity: number;
}

const KEYFRAMES: readonly KeyframePalette[] = [
  {
    t: 0.0,
    zenith: [0.04, 0.07, 0.16],
    horizon: [0.09, 0.15, 0.28],
    sun: [0.42, 0.56, 0.85],
    skyAmbient: [0.14, 0.2, 0.36],
    groundAmbient: [0.07, 0.09, 0.14],
    starIntensity: 1.0
  },
  {
    t: 0.2,
    zenith: [0.1, 0.16, 0.34],
    horizon: [0.35, 0.3, 0.46],
    sun: [0.75, 0.56, 0.58],
    skyAmbient: [0.24, 0.28, 0.46],
    groundAmbient: [0.12, 0.12, 0.18],
    starIntensity: 0.55
  },
  {
    t: 0.27,
    zenith: [0.24, 0.46, 0.82],
    horizon: [0.98, 0.62, 0.44],
    sun: [1.0, 0.72, 0.48],
    skyAmbient: [0.54, 0.54, 0.72],
    groundAmbient: [0.26, 0.22, 0.22],
    starIntensity: 0.05
  },
  {
    t: 0.5,
    zenith: [0.19, 0.55, 0.96],
    horizon: [0.66, 0.86, 0.99],
    sun: [1.0, 0.96, 0.88],
    skyAmbient: [0.54, 0.73, 0.95],
    groundAmbient: [0.29, 0.28, 0.25],
    starIntensity: 0.0
  },
  {
    t: 0.73,
    zenith: [0.22, 0.36, 0.72],
    horizon: [1.0, 0.54, 0.34],
    sun: [1.0, 0.62, 0.38],
    skyAmbient: [0.54, 0.46, 0.64],
    groundAmbient: [0.25, 0.2, 0.22],
    starIntensity: 0.1
  },
  {
    t: 0.82,
    zenith: [0.08, 0.13, 0.28],
    horizon: [0.26, 0.23, 0.4],
    sun: [0.56, 0.58, 0.82],
    skyAmbient: [0.2, 0.24, 0.42],
    groundAmbient: [0.1, 0.11, 0.16],
    starIntensity: 0.7
  },
  {
    t: 1.0,
    zenith: [0.04, 0.07, 0.16],
    horizon: [0.09, 0.15, 0.28],
    sun: [0.42, 0.56, 0.85],
    skyAmbient: [0.14, 0.2, 0.36],
    groundAmbient: [0.07, 0.09, 0.14],
    starIntensity: 1.0
  }
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export function normalizeTimeOfDay(timeOfDay: number): number {
  if (!Number.isFinite(timeOfDay)) {
    return DEFAULT_START_TIME_OF_DAY;
  }
  return ((timeOfDay % 1) + 1) % 1;
}

const SHADOW_TRANSITION_CENTER = -0.05;
const SHADOW_TRANSITION_HALF_WIDTH = 0.08;

/**
 * Smoothly fades shadow strength to 0 at the sun/moon handoff (sunY = -0.05)
 * so shadows never pop 180 degrees at dawn or dusk.
 */
export function computeShadowStrength(sunY: number): number {
  const dist = Math.abs(sunY - SHADOW_TRANSITION_CENTER);
  return smoothstep01(dist / SHADOW_TRANSITION_HALF_WIDTH);
}

/**
 * Evaluates stylized sun/moon positions, sky colors, and lighting parameters
 * for a normalized time of day in [0, 1).
 * 0.0 = midnight, 0.25 = dawn, 0.5 = noon, 0.75 = dusk.
 */
export function evaluateDayNightCycle(rawTimeOfDay: number): DayNightState {
  const t = normalizeTimeOfDay(rawTimeOfDay);
  const angle = (t - 0.25) * Math.PI * 2;

  // Slight axial tilt on Z so noon shadows still have rich diagonal definition
  const rawX = Math.cos(angle);
  const rawY = Math.sin(angle);
  const rawZ = 0.32;
  const len = Math.hypot(rawX, rawY, rawZ);

  const sunX = rawX / len;
  const sunY = rawY / len;
  const sunZ = rawZ / len;

  const sunDirection: readonly [number, number, number] = [sunX, sunY, sunZ];
  const moonDirection: readonly [number, number, number] = [-sunX, -sunY, -sunZ];

  // Active directional light tracks the sun during daytime and the moon at night
  const activeLightDirection: readonly [number, number, number] =
    sunY >= -0.05 ? sunDirection : moonDirection;

  // Smooth daylight + gentle moonlight intensity curve
  const dayFactor = smoothstep01((sunY + 0.12) / 0.34);
  const nightFactor = smoothstep01((-sunY + 0.05) / 0.3);
  const sunIntensity = Math.max(0.28 * nightFactor, 1.05 * dayFactor);
  const shadowStrength = computeShadowStrength(sunY);

  let prev = KEYFRAMES[0]!;
  let next = KEYFRAMES[KEYFRAMES.length - 1]!;
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const a = KEYFRAMES[i]!;
    const b = KEYFRAMES[i + 1]!;
    if (t >= a.t && t <= b.t) {
      prev = a;
      next = b;
      break;
    }
  }

  const span = Math.max(1e-5, next.t - prev.t);
  const localT = smoothstep01((t - prev.t) / span);

  const skyZenithColor = lerpRgb(prev.zenith, next.zenith, localT);
  const skyHorizonColor = lerpRgb(prev.horizon, next.horizon, localT);
  const sunColor = lerpRgb(prev.sun, next.sun, localT);
  const skyAmbientColor = lerpRgb(prev.skyAmbient, next.skyAmbient, localT);
  const groundAmbientColor = lerpRgb(prev.groundAmbient, next.groundAmbient, localT);
  const starIntensity = lerp(prev.starIntensity, next.starIntensity, localT);

  return {
    timeOfDay: t,
    sunDirection,
    moonDirection,
    activeLightDirection,
    sunIntensity,
    shadowStrength,
    skyZenithColor,
    skyHorizonColor,
    sunColor,
    skyAmbientColor,
    groundAmbientColor,
    fogColor: skyHorizonColor,
    starIntensity
  };
}
