import { describe, expect, it } from 'vitest';
import {
  INTERACTION_COVERAGE_MATRIX,
  buildCueForAction,
  createInitialInteractionState,
  getCarryMovementModifiers,
  type InteractionActionId
} from '../../src/core/interaction/interaction-engine';
import { SST_TOOLS } from '../../src/core/tools/tool-belt';

describe('InteractionEngine & Exhaustive Button Matrix', () => {
  it('covers all 7 SST tools and 6 HUD actions with non-empty feedback specs', () => {
    const expectedIds: InteractionActionId[] = [
      ...SST_TOOLS.map((t) => t.id),
      'inspect',
      'use',
      'sprint',
      'jump',
      'rotate',
      'finish_turn'
    ];

    for (const id of expectedIds) {
      const entry = INTERACTION_COVERAGE_MATRIX[id];
      expect(entry).toBeDefined();
      expect(entry.label.length).toBeGreaterThan(2);
      const cue = buildCueForAction(id);
      expect(cue.actionId).toBe(id);
    }
  });

  it('assigns distinct 3D held models to all 6 physical tools (hand uses carry/empty)', () => {
    const heldModels = SST_TOOLS.filter((t) => t.id !== 'hand').map(
      (t) => INTERACTION_COVERAGE_MATRIX[t.id].heldModel
    );
    expect(heldModels.every((m) => typeof m === 'string' && m.endsWith('.glb'))).toBe(true);
    expect(new Set(heldModels).size).toBe(6);
  });

  it('reduces movement speed and blocks sprint/jump while carrying heavy boxes', () => {
    const state = createInitialInteractionState();
    expect(getCarryMovementModifiers(state)).toEqual({
      speedMultiplier: 1,
      canSprint: true,
      canJump: true
    });

    state.carrying = 'box';
    const heavy = getCarryMovementModifiers(state);
    expect(heavy.speedMultiplier).toBeLessThan(0.8);
    expect(heavy.canSprint).toBe(false);
    expect(heavy.canJump).toBe(false);
  });
});
