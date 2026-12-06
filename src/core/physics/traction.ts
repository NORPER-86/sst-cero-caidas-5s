import { FLOOR_LAYER_META, type FloorLayerEntry } from '../floor-layers';

export interface TractionEvaluation {
  readonly tractionFactor: number;
  readonly warningTriggered: boolean;
  readonly incidentType: 'none' | 'slip' | 'trip';
  readonly hazardId?: string;
  readonly hazardLabel?: string;
}

export interface TractionInput {
  readonly entry: FloorLayerEntry | undefined;
  readonly horizontalSpeed: number;
  readonly isSprinting: boolean;
  readonly isCarryingBox: boolean;
  readonly isUsingRadioWhileWalking: boolean;
  readonly isDarkZone: boolean;
  readonly roll: number; // deterministic 0..1
}

export function evaluateSurfaceTraction(input: TractionInput): TractionEvaluation {
  const entry = input.entry;
  if (!entry) {
    return { tractionFactor: 1.0, warningTriggered: false, incidentType: 'none' };
  }

  const meta = FLOOR_LAYER_META[entry.kind];
  if (meta.category === 'control') {
    return { tractionFactor: meta.tractionFactor, warningTriggered: false, incidentType: 'none' };
  }

  if (input.horizontalSpeed < 0.25) {
    return { tractionFactor: meta.tractionFactor, warningTriggered: false, incidentType: 'none' };
  }

  let risk = meta.tripRisk;
  if (entry.hasWetSign) risk *= 0.35;
  if (input.isSprinting) risk += 0.35;
  if (input.isCarryingBox) risk += 0.25;
  if (input.isUsingRadioWhileWalking) risk += 0.2;
  if (input.isDarkZone) risk += 0.2;

  const clampedRisk = Math.max(0, Math.min(0.98, risk));

  if (input.roll < clampedRisk) {
    const incidentType =
      meta.kind === 'water_puddle' || meta.kind === 'oil_spill' || meta.kind === 'coffee_spill'
        ? 'slip'
        : 'trip';
    return {
      tractionFactor: meta.tractionFactor,
      warningTriggered: true,
      incidentType,
      hazardId: entry.id,
      hazardLabel: meta.label
    };
  }

  return {
    tractionFactor: meta.tractionFactor,
    warningTriggered: clampedRisk > 0.3,
    incidentType: 'none',
    hazardId: entry.id,
    hazardLabel: meta.label
  };
}
