import type { SstToolId } from '../tools/tool-belt';

export type HudActionId =
  | 'inspect'
  | 'use'
  | 'sprint'
  | 'jump'
  | 'rotate'
  | 'finish_turn';

export type InteractionActionId = SstToolId | HudActionId;

export type CarryItemKind = 'none' | 'box' | 'hazard_crate' | 'trash_bag';
export type MopCondition = 'clean' | 'saturated' | 'oil_contaminated';

export type ToolPoseId =
  | 'idle_hold'
  | 'carry_heavy'
  | 'sweep_mop'
  | 'pour_absorbent'
  | 'place_sign'
  | 'stretch_tape'
  | 'snap_cover'
  | 'aim_tablet'
  | 'scan_inspect'
  | 'sprint_lean'
  | 'jump_arc'
  | 'none';

export type ParticleEffectId =
  | 'water_splash'
  | 'oil_granules'
  | 'spark'
  | 'sprint_dust'
  | 'success_sparkle'
  | 'warning_puff'
  | 'none';

export type SpatialSoundId =
  | 'break'
  | 'place'
  | 'jump'
  | 'land'
  | 'success'
  | 'warning'
  | 'slip'
  | 'thud'
  | 'scan'
  | 'tape_snap'
  | 'mop_swish'
  | 'metal_snap'
  | 'granules'
  | 'shutter'
  | 'none';

export type HapticPatternId = 'tap' | 'confirm' | 'warning' | 'impact' | 'none';

export interface FeedbackCue {
  readonly actionId: InteractionActionId;
  readonly pose: ToolPoseId;
  readonly particle: ParticleEffectId;
  readonly sound: SpatialSoundId;
  readonly haptic: HapticPatternId;
  readonly floorPulseHex: number | null;
  readonly toast?: { readonly text: string; readonly tone: 'info' | 'success' | 'warning' | 'danger' };
}

export interface InteractionCoverageEntry {
  readonly actionId: InteractionActionId;
  readonly label: string;
  readonly heldModel: string | null;
  readonly defaultPose: ToolPoseId;
  readonly defaultParticle: ParticleEffectId;
  readonly defaultSound: SpatialSoundId;
  readonly defaultHaptic: HapticPatternId;
}

export const INTERACTION_COVERAGE_MATRIX: Record<InteractionActionId, InteractionCoverageEntry> = {
  hand: {
    actionId: 'hand',
    label: 'Mano / Retiro',
    heldModel: null,
    defaultPose: 'carry_heavy',
    defaultParticle: 'success_sparkle',
    defaultSound: 'place',
    defaultHaptic: 'tap'
  },
  mop: {
    actionId: 'mop',
    label: 'Trapeador',
    heldModel: 'tool_mop.glb',
    defaultPose: 'sweep_mop',
    defaultParticle: 'water_splash',
    defaultSound: 'mop_swish',
    defaultHaptic: 'tap'
  },
  spill_kit: {
    actionId: 'spill_kit',
    label: 'Kit Antiderrames',
    heldModel: 'tool_spill_kit.glb',
    defaultPose: 'pour_absorbent',
    defaultParticle: 'oil_granules',
    defaultSound: 'granules',
    defaultHaptic: 'confirm'
  },
  wet_sign: {
    actionId: 'wet_sign',
    label: 'Señal Piso Mojado',
    heldModel: 'tool_wet_sign.glb',
    defaultPose: 'place_sign',
    defaultParticle: 'success_sparkle',
    defaultSound: 'place',
    defaultHaptic: 'tap'
  },
  yellow_tape: {
    actionId: 'yellow_tape',
    label: 'Cinta Amarilla 5S',
    heldModel: 'tool_yellow_tape.glb',
    defaultPose: 'stretch_tape',
    defaultParticle: 'success_sparkle',
    defaultSound: 'tape_snap',
    defaultHaptic: 'tap'
  },
  cable_cover: {
    actionId: 'cable_cover',
    label: 'Canaleta / Tapa',
    heldModel: 'tool_cable_cover.glb',
    defaultPose: 'snap_cover',
    defaultParticle: 'spark',
    defaultSound: 'metal_snap',
    defaultHaptic: 'confirm'
  },
  report_tablet: {
    actionId: 'report_tablet',
    label: 'Tableta de Reporte',
    heldModel: 'tool_report_tablet.glb',
    defaultPose: 'aim_tablet',
    defaultParticle: 'success_sparkle',
    defaultSound: 'shutter',
    defaultHaptic: 'confirm'
  },
  inspect: {
    actionId: 'inspect',
    label: 'Inspeccionar',
    heldModel: null,
    defaultPose: 'scan_inspect',
    defaultParticle: 'success_sparkle',
    defaultSound: 'scan',
    defaultHaptic: 'tap'
  },
  use: {
    actionId: 'use',
    label: 'Usar Herramienta',
    heldModel: null,
    defaultPose: 'idle_hold',
    defaultParticle: 'success_sparkle',
    defaultSound: 'place',
    defaultHaptic: 'tap'
  },
  sprint: {
    actionId: 'sprint',
    label: 'Correr',
    heldModel: null,
    defaultPose: 'sprint_lean',
    defaultParticle: 'sprint_dust',
    defaultSound: 'none',
    defaultHaptic: 'none'
  },
  jump: {
    actionId: 'jump',
    label: 'Saltar',
    heldModel: null,
    defaultPose: 'jump_arc',
    defaultParticle: 'sprint_dust',
    defaultSound: 'jump',
    defaultHaptic: 'tap'
  },
  rotate: {
    actionId: 'rotate',
    label: 'Rotar 90°',
    heldModel: null,
    defaultPose: 'none',
    defaultParticle: 'none',
    defaultSound: 'place',
    defaultHaptic: 'tap'
  },
  finish_turn: {
    actionId: 'finish_turn',
    label: 'Finalizar Turno',
    heldModel: null,
    defaultPose: 'none',
    defaultParticle: 'success_sparkle',
    defaultSound: 'success',
    defaultHaptic: 'confirm'
  }
};

export interface InteractionSessionState {
  activeTool: SstToolId;
  carrying: CarryItemKind;
  carryingLabel: string | null;
  carryingTargetBin?: 'white' | 'black' | 'green' | 'red' | null;
  mopCondition: MopCondition;
  discoveredClues: Set<string>;
}

export function createInitialInteractionState(): InteractionSessionState {
  return {
    activeTool: 'hand',
    carrying: 'none',
    carryingLabel: null,
    mopCondition: 'clean',
    discoveredClues: new Set<string>()
  };
}

export function getCarryMovementModifiers(state: InteractionSessionState): {
  readonly speedMultiplier: number;
  readonly canSprint: boolean;
  readonly canJump: boolean;
} {
  if (state.carrying === 'box' || state.carrying === 'hazard_crate') {
    return { speedMultiplier: 0.68, canSprint: false, canJump: false };
  }
  if (state.carrying === 'trash_bag') {
    return { speedMultiplier: 0.88, canSprint: true, canJump: true };
  }
  return { speedMultiplier: 1.0, canSprint: true, canJump: true };
}

export function buildCueForAction(
  actionId: InteractionActionId,
  overrides: Partial<Omit<FeedbackCue, 'actionId'>> = {}
): FeedbackCue {
  const entry = INTERACTION_COVERAGE_MATRIX[actionId];
  return {
    actionId,
    pose: overrides.pose ?? entry.defaultPose,
    particle: overrides.particle ?? entry.defaultParticle,
    sound: overrides.sound ?? entry.defaultSound,
    haptic: overrides.haptic ?? entry.defaultHaptic,
    floorPulseHex: overrides.floorPulseHex ?? null,
    toast: overrides.toast
  };
}
