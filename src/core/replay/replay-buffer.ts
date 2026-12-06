export interface ReplayFrame {
  readonly t: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
}

export interface IncidentInvestigationReport {
  readonly unsafeAct: string;
  readonly unsafeCondition: string;
  readonly missingControl: string;
  readonly frames: readonly ReplayFrame[];
}

export const MAX_REPLAY_FRAMES = 480; // 8 seconds @ 60 Hz

/**
 * Fixed-capacity circular buffer storing the last 8 seconds of player movement for Res. 1401 replay.
 */
export class ReplayCircularBuffer {
  private readonly buffer: ReplayFrame[] = [];

  push(frame: ReplayFrame): void {
    if (this.buffer.length >= MAX_REPLAY_FRAMES) {
      this.buffer.shift();
    }
    this.buffer.push(frame);
  }

  getFrames(): readonly ReplayFrame[] {
    return [...this.buffer];
  }

  clear(): void {
    this.buffer.length = 0;
  }
}

export function buildIncidentReport(
  unsafeAct: string,
  unsafeCondition: string,
  missingControl: string,
  buffer: ReplayCircularBuffer
): IncidentInvestigationReport {
  return {
    unsafeAct,
    unsafeCondition,
    missingControl,
    frames: buffer.getFrames()
  };
}
