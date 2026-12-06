export const DEFAULT_JOYSTICK_DEADZONE = 0.12;

export interface JoystickVector {
  readonly x: number; // -1 (left) .. +1 (right)
  readonly y: number; // -1 (down/back) .. +1 (up/forward)
  readonly magnitude: number; // 0..1
}

export interface InputIntent {
  readonly forward: number; // -1..+1
  readonly strafe: number;  // -1..+1
  readonly lookDeltaYaw: number;
  readonly lookDeltaPitch: number;
  readonly jumpPressed: boolean;
  readonly jumpBuffered: boolean;
  readonly sprint: boolean;
  readonly inspectPressed: boolean;
  readonly primaryAction: boolean;
  readonly secondaryAction: boolean;
  readonly selectedSlot: number;
}

/**
 * Normalizes raw touch drag deltas relative to joystick radius with a radial deadzone.
 * Zero DOM dependencies so it can be unit-tested deterministically under Node.
 */
export function normalizeJoystick(
  dx: number,
  dy: number,
  maxRadius: number,
  deadZone = DEFAULT_JOYSTICK_DEADZONE
): JoystickVector {
  if (maxRadius <= 0 || !Number.isFinite(dx) || !Number.isFinite(dy)) {
    return { x: 0, y: 0, magnitude: 0 };
  }

  const rawDist = Math.hypot(dx, dy);
  if (rawDist === 0) {
    return { x: 0, y: 0, magnitude: 0 };
  }

  const clampedRatio = Math.min(1, rawDist / maxRadius);
  if (clampedRatio <= deadZone) {
    return { x: 0, y: 0, magnitude: 0 };
  }

  const effectiveMag = (clampedRatio - deadZone) / (1 - deadZone);
  const nx = dx / rawDist;
  const ny = -dy / rawDist; // screen Y down -> forward Y up

  return {
    x: nx * effectiveMag,
    y: ny * effectiveMag,
    magnitude: effectiveMag
  };
}

export function clampMovementAxis(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(-1, Math.min(1, value));
}

export function mergeInputIntents(
  desktop: Partial<InputIntent>,
  touch: Partial<InputIntent>
): InputIntent {
  const forward = clampMovementAxis((desktop.forward ?? 0) + (touch.forward ?? 0));
  const strafe = clampMovementAxis((desktop.strafe ?? 0) + (touch.strafe ?? 0));

  return {
    forward,
    strafe,
    lookDeltaYaw: (desktop.lookDeltaYaw ?? 0) + (touch.lookDeltaYaw ?? 0),
    lookDeltaPitch: (desktop.lookDeltaPitch ?? 0) + (touch.lookDeltaPitch ?? 0),
    jumpPressed: Boolean(desktop.jumpPressed || touch.jumpPressed),
    jumpBuffered: Boolean(desktop.jumpBuffered || touch.jumpBuffered),
    sprint: Boolean(desktop.sprint || touch.sprint),
    inspectPressed: Boolean(desktop.inspectPressed || touch.inspectPressed),
    primaryAction: Boolean(desktop.primaryAction || touch.primaryAction),
    secondaryAction: Boolean(desktop.secondaryAction || touch.secondaryAction),
    selectedSlot: touch.selectedSlot ?? desktop.selectedSlot ?? 0
  };
}
