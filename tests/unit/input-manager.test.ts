import { describe, expect, it } from 'vitest';
import { HOTBAR_BLOCK_IDS } from '../../src/core/blocks';
import { InputManager, MAX_PITCH_RAD } from '../../src/game/input-manager';

describe('InputManager', () => {
  it('tracks WASD, Space, ShiftLeft, and digits 1..7', () => {
    const input = new InputManager();

    input.handleKeyDown('KeyW');
    input.handleKeyDown('KeyD');
    input.handleKeyDown('ShiftLeft');
    input.handleKeyDown('Space');
    input.handleKeyDown('Digit4');

    const snap = input.getSnapshot();
    expect(snap.forward).toBe(1);
    expect(snap.strafe).toBe(1);
    expect(snap.sprint).toBe(true);
    expect(snap.jumpPressed).toBe(true);
    expect(snap.jumpBuffered).toBe(true);
    expect(snap.selectedSlot).toBe(3);
    expect(snap.selectedBlockId).toBe(HOTBAR_BLOCK_IDS[3]);

    input.handleKeyUp('KeyW');
    expect(input.getSnapshot().forward).toBe(0);
  });

  it('clamps pitch strictly within ±89.9 degrees', () => {
    const input = new InputManager(1.0);

    input.handleMouseMove(10, -100);
    expect(input.getSnapshot().pitch).toBeCloseTo(MAX_PITCH_RAD, 6);

    input.handleMouseMove(0, 500);
    expect(input.getSnapshot().pitch).toBeCloseTo(-MAX_PITCH_RAD, 6);
  });

  it('clears all held keys on blur / pointerlock loss to prevent stuck movement', () => {
    const input = new InputManager();
    input.setPointerLocked(true);
    input.handleKeyDown('KeyW');
    input.handleKeyDown('Space');

    expect(input.getSnapshot().forward).toBe(1);
    expect(input.getSnapshot().jumpPressed).toBe(true);

    // Simulate losing pointer lock (Esc / Alt+Tab)
    input.setPointerLocked(false);

    const after = input.getSnapshot();
    expect(after.forward).toBe(0);
    expect(after.strafe).toBe(0);
    expect(after.jumpPressed).toBe(false);
    expect(after.jumpBuffered).toBe(false);
    expect(after.sprint).toBe(false);
  });

  it('cycles hotbar slots cleanly on mouse wheel', () => {
    const input = new InputManager();
    expect(input.getSnapshot().selectedSlot).toBe(0);

    input.handleWheel(-100); // Wrap backwards to slot 6
    expect(input.getSnapshot().selectedSlot).toBe(6);

    input.handleWheel(100); // Wrap forwards to slot 0
    expect(input.getSnapshot().selectedSlot).toBe(0);
  });
});
