import { describe, expect, it } from 'vitest';
import {
  DEFAULT_JOYSTICK_DEADZONE,
  mergeInputIntents,
  normalizeJoystick
} from '../../src/core/input/intent';

describe('intent normalization and multi-device merge', () => {
  it('returns zero vector inside the 12% deadzone', () => {
    const res = normalizeJoystick(4, 3, 50, DEFAULT_JOYSTICK_DEADZONE); // dist 5 / 50 = 0.10 < 0.12
    expect(res.x).toBe(0);
    expect(res.y).toBe(0);
    expect(res.magnitude).toBe(0);
  });

  it('scales smoothly from deadzone to full radius and inverts screen Y', () => {
    const res = normalizeJoystick(0, -50, 50); // full up on screen -> +1 forward
    expect(res.x).toBeCloseTo(0, 5);
    expect(res.y).toBeCloseTo(1, 5);
    expect(res.magnitude).toBeCloseTo(1, 5);
  });

  it('clamps movement beyond maxRadius to magnitude 1', () => {
    const res = normalizeJoystick(120, 0, 50);
    expect(res.x).toBeCloseTo(1, 5);
    expect(res.y).toBeCloseTo(0, 5);
    expect(res.magnitude).toBeCloseTo(1, 5);
  });

  it('merges desktop and touch intents without losing actions', () => {
    const merged = mergeInputIntents(
      { forward: 1, strafe: 0, jumpBuffered: false, selectedSlot: 2 },
      { forward: 0, strafe: -0.5, jumpPressed: true, inspectPressed: true, selectedSlot: 4 }
    );
    expect(merged.forward).toBe(1);
    expect(merged.strafe).toBe(-0.5);
    expect(merged.jumpPressed).toBe(true);
    expect(merged.inspectPressed).toBe(true);
    expect(merged.selectedSlot).toBe(4);
  });
});
