import { describe, expect, it } from 'vitest';
import {
  evaluateGtc45Risk,
  HIERARCHY_PYRAMID,
  mapControlLevelToPyramidRank,
  SITUATION_PROFILES
} from '../../src/core/sst/gtc45-hierarchy';

describe('Phase 4: GTC 45 Risk Assessment & Control Hierarchy', () => {
  it('classifies GTC 45 scores accurately into Levels I..IV', () => {
    expect(evaluateGtc45Risk(10, 3, 25).level).toBe('I');
    expect(evaluateGtc45Risk(6, 3, 10).level).toBe('II');
    expect(evaluateGtc45Risk(2, 3, 10).level).toBe('III');
    expect(evaluateGtc45Risk(2, 1, 10).level).toBe('IV');
  });

  it('orders the 5 control hierarchy levels from Elimination (1) to PPE/Report (5)', () => {
    expect(HIERARCHY_PYRAMID).toHaveLength(5);
    expect(mapControlLevelToPyramidRank('root_cause')).toBe(1);
    expect(mapControlLevelToPyramidRank('engineering')).toBe(3);
    expect(mapControlLevelToPyramidRank('administrative')).toBe(4);
    expect(mapControlLevelToPyramidRank('report')).toBe(5);
  });

  it('provides illustrated visual profiles for all 4 facility challenges with lower afterRisk', () => {
    for (const key of ['ch-induccion', 'ch-bodega', 'ch-oficina', 'ch-taller']) {
      const p = SITUATION_PROFILES[key]!;
      expect(p).toBeDefined();
      expect(p.beforeRisk.gr).toBeGreaterThan(p.afterRisk.gr);
      expect(p.expectedClues.length).toBeGreaterThanOrEqual(2);
    }
  });
});
