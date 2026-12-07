import type { Gtc45RiskLevel } from '../floor-layers';
import type { FacilityZone } from '../scene-loader';
import type { ControlLevel } from '../tools/tool-belt';

export interface Gtc45Assessment {
  readonly gp: number;
  readonly gr: number;
  readonly level: Gtc45RiskLevel;
  readonly label: string;
  readonly colorHex: string;
}

export interface HierarchyTierInfo {
  readonly rank: number;
  readonly key: 'elimination' | 'substitution' | 'engineering' | 'administrative' | 'ppe';
  readonly label: string;
  readonly color: string;
}

export const HIERARCHY_PYRAMID: readonly HierarchyTierInfo[] = Object.freeze([
  { rank: 1, key: 'elimination', label: 'Eliminación en fuente', color: '#22c55e' },
  { rank: 2, key: 'substitution', label: 'Sustitución segura', color: '#10b981' },
  { rank: 3, key: 'engineering', label: 'Control de ingeniería', color: '#38bdf8' },
  { rank: 4, key: 'administrative', label: 'Señalización / 5S', color: '#f59e0b' },
  { rank: 5, key: 'ppe', label: 'EPP / Reporte', color: '#a855f7' }
]);

export function mapControlLevelToPyramidRank(level: ControlLevel): number {
  switch (level) {
    case 'root_cause':
    case 'elimination':
      return 1;
    case 'engineering':
      return 3;
    case 'administrative':
      return 4;
    case 'report':
      return 5;
    default:
      return 5;
  }
}

/**
 * Computes GTC 45 (2012) risk rating NR = ND * NE * NC.
 */
export function evaluateGtc45Risk(nd: number, ne: number, nc: number): Gtc45Assessment {
  const gp = nd * ne;
  const gr = gp * nc;
  if (gr >= 600) {
    return { gp, gr, level: 'I', label: 'Nivel I · Crítico', colorHex: '#ef4444' };
  }
  if (gr >= 150) {
    return { gp, gr, level: 'II', label: 'Nivel II · Alto', colorHex: '#f97316' };
  }
  if (gr >= 40) {
    return { gp, gr, level: 'III', label: 'Nivel III · Mejorable', colorHex: '#eab308' };
  }
  return { gp, gr, level: 'IV', label: 'Nivel IV · Controlado', colorHex: '#22c55e' };
}

export interface SituationVisualProfile {
  readonly challengeId: string;
  readonly zone: FacilityZone;
  readonly speakerName: string;
  readonly speakerRole: string;
  readonly avatarBg: string;
  readonly helmetHex: string;
  readonly expectedClues: readonly { readonly key: string; readonly label: string }[];
  readonly beforeRisk: Gtc45Assessment;
  readonly afterRisk: Gtc45Assessment;
}

export const SITUATION_PROFILES: Record<string, SituationVisualProfile> = {
  'ch-induccion': {
    challengeId: 'ch-induccion',
    zone: 'induccion',
    speakerName: 'Sofía',
    speakerRole: 'Brigadista SST',
    avatarBg: '#0d9488',
    helmetHex: '#ffffff',
    expectedClues: [
      { key: 'induccion:water_puddle', label: 'Charco inspeccionado' },
      { key: 'induccion:loose_cable', label: 'Cable en pasillo' }
    ],
    beforeRisk: evaluateGtc45Risk(6, 3, 25),
    afterRisk: evaluateGtc45Risk(2, 1, 10)
  },
  'ch-bodega': {
    challengeId: 'ch-bodega',
    zone: 'bodega',
    speakerName: 'Carlos',
    speakerRole: 'Auxiliar de Bodega',
    avatarBg: '#ea580c',
    helmetHex: '#facc15',
    expectedClues: [
      { key: 'bodega:oil_spill', label: 'Derrame evaluado' },
      { key: 'bodega:plastic_wrap', label: 'Plástico en ruta' }
    ],
    beforeRisk: evaluateGtc45Risk(6, 4, 25),
    afterRisk: evaluateGtc45Risk(2, 1, 10)
  },
  'ch-oficina': {
    challengeId: 'ch-oficina',
    zone: 'oficina',
    speakerName: 'Laura',
    speakerRole: 'Auxiliar Administrativa',
    avatarBg: '#0284c7',
    helmetHex: '#ffffff',
    expectedClues: [
      { key: 'oficina:coffee_spill', label: 'Derrame de café' },
      { key: 'oficina:raised_mat', label: 'Tapete levantado' }
    ],
    beforeRisk: evaluateGtc45Risk(6, 3, 10),
    afterRisk: evaluateGtc45Risk(2, 1, 10)
  },
  'ch-taller': {
    challengeId: 'ch-taller',
    zone: 'taller',
    speakerName: 'Andrés',
    speakerRole: 'Operario de Máquina',
    avatarBg: '#ca8a04',
    helmetHex: '#0ea5e9',
    expectedClues: [
      { key: 'taller:oil_spill', label: 'Fuga de aceite' },
      { key: 'taller:open_grate', label: 'Rejilla abierta' }
    ],
    beforeRisk: evaluateGtc45Risk(10, 3, 25),
    afterRisk: evaluateGtc45Risk(2, 1, 10)
  }
};
