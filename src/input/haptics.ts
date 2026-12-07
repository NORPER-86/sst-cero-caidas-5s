import type { HapticPatternId } from '../core/interaction/interaction-engine';

const HAPTICS_KEY = 'sst_haptics_enabled';
const MIN_INTERVAL_MS = 65;

const PATTERNS: Record<Exclude<HapticPatternId, 'none'>, number | number[]> = {
  tap: 14,
  confirm: [18, 28, 22],
  warning: [35, 35, 45],
  impact: [60, 30, 80]
};

/**
 * Feature-detected, rate-limited mobile haptic feedback controller.
 */
export class HapticsController {
  private enabled = true;
  private lastTriggerMs = 0;

  constructor() {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(HAPTICS_KEY) : null;
      if (saved === 'false') {
        this.enabled = false;
      }
    } catch {
      // Ignore storage access restriction
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(next: boolean): void {
    this.enabled = next;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(HAPTICS_KEY, String(next));
      }
    } catch {
      // Ignore storage access restriction
    }
  }

  trigger(pattern: HapticPatternId): void {
    if (!this.enabled || pattern === 'none') return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;

    const now = performance.now();
    if (now - this.lastTriggerMs < MIN_INTERVAL_MS) return;
    this.lastTriggerMs = now;

    try {
      navigator.vibrate(PATTERNS[pattern]);
    } catch {
      // Ignore blocked vibrate calls before gesture unlock
    }
  }
}
