import { describe, expect, it } from 'vitest';
import {
  DEFAULT_START_TIME_OF_DAY,
  computeShadowStrength,
  evaluateDayNightCycle,
  normalizeTimeOfDay
} from '../../src/core/day-night';

describe('day-night cycle', () => {
  it('normalizes timeOfDay into [0, 1) including negative and non-finite inputs', () => {
    expect(normalizeTimeOfDay(0)).toBe(0);
    expect(normalizeTimeOfDay(1)).toBe(0);
    expect(normalizeTimeOfDay(1.25)).toBeCloseTo(0.25, 6);
    expect(normalizeTimeOfDay(-0.25)).toBeCloseTo(0.75, 6);
    expect(normalizeTimeOfDay(Number.NaN)).toBe(DEFAULT_START_TIME_OF_DAY);
  });

  it('places sun at zenith around noon (0.5) and moon high at midnight (0.0)', () => {
    const noon = evaluateDayNightCycle(0.5);
    expect(noon.sunDirection[1]).toBeGreaterThan(0.9);
    expect(noon.starIntensity).toBe(0);
    expect(noon.sunIntensity).toBeGreaterThan(0.95);

    const midnight = evaluateDayNightCycle(0.0);
    expect(midnight.sunDirection[1]).toBeLessThan(-0.9);
    expect(midnight.moonDirection[1]).toBeGreaterThan(0.9);
    expect(midnight.activeLightDirection[1]).toBeGreaterThan(0.9);
    expect(midnight.starIntensity).toBe(1);
    expect(midnight.sunIntensity).toBeGreaterThan(0.2);
  });

  it('returns unit-length direction vectors across all phases', () => {
    for (const t of [0.0, 0.15, 0.25, 0.42, 0.5, 0.75, 0.9]) {
      const state = evaluateDayNightCycle(t);
      const sunLen = Math.hypot(...state.sunDirection);
      const moonLen = Math.hypot(...state.moonDirection);
      const activeLen = Math.hypot(...state.activeLightDirection);
      expect(sunLen).toBeCloseTo(1, 5);
      expect(moonLen).toBeCloseTo(1, 5);
      expect(activeLen).toBeCloseTo(1, 5);
    }
  });

  it('keeps fogColor synchronized with horizon color for seamless aerial perspective', () => {
    const dusk = evaluateDayNightCycle(0.73);
    expect(dusk.fogColor).toEqual(dusk.skyHorizonColor);
    expect(dusk.skyHorizonColor[0]).toBeGreaterThan(dusk.skyHorizonColor[2]);
  });

  it('fades shadowStrength smoothly to zero at sun/moon handoff', () => {
    expect(computeShadowStrength(-0.05)).toBe(0);
    expect(computeShadowStrength(0.8)).toBe(1);
    expect(computeShadowStrength(-0.8)).toBe(1);
    expect(evaluateDayNightCycle(0.5).shadowStrength).toBe(1);
  });
});
