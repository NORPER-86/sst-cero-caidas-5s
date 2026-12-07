export type FloorLayerKind =
  | 'water_puddle'
  | 'oil_spill'
  | 'coffee_spill'
  | 'loose_cable'
  | 'air_hose'
  | 'plastic_wrap'
  | 'metal_shavings'
  | 'raised_mat'
  | 'open_grate'
  | 'loose_trash'
  | 'wet_floor_sign'
  | 'cable_cover'
  | 'yellow_tape'
  | 'drip_tray'
  | 'absorbent'
  | 'grate_cover'
  | 'antislip_tape';

export type FloorLayerCategory = 'hazard' | 'control';
export type Gtc45RiskLevel = 'I' | 'II' | 'III' | 'IV';
export type WarningSoundType = 'splash' | 'cable' | 'grate' | 'none';

export interface FloorLayerMeta {
  readonly kind: FloorLayerKind;
  readonly label: string;
  readonly category: FloorLayerCategory;
  readonly tractionFactor: number; // 1.0 = normal, 0.25 = very slippery
  readonly tripRisk: number;       // 0..1
  readonly warningSound: WarningSoundType;
  readonly gtc45Level: Gtc45RiskLevel;
  readonly description: string;
  readonly controlHint: string;
  readonly colorHex: number;
}

export const FLOOR_LAYER_META: Record<FloorLayerKind, FloorLayerMeta> = {
  water_puddle: {
    kind: 'water_puddle',
    label: 'Charco de agua',
    category: 'hazard',
    tractionFactor: 0.42,
    tripRisk: 0.35,
    warningSound: 'splash',
    gtc45Level: 'II',
    description: 'Superficie húmeda sin señalización ni secado.',
    controlHint: 'Coloca señal de piso mojado y limpia con el trapeador.',
    colorHex: 0x38bdf8
  },
  oil_spill: {
    kind: 'oil_spill',
    label: 'Derrame de aceite',
    category: 'hazard',
    tractionFactor: 0.22,
    tripRisk: 0.55,
    warningSound: 'splash',
    gtc45Level: 'I',
    description: 'Aceite industrial altamente deslizante (el trapeador lo esparce).',
    controlHint: 'Usa Kit Antiderrames (absorbente) y bandeja de goteo en la fuente.',
    colorHex: 0x713f12
  },
  coffee_spill: {
    kind: 'coffee_spill',
    label: 'Derrame de café',
    category: 'hazard',
    tractionFactor: 0.48,
    tripRisk: 0.3,
    warningSound: 'splash',
    gtc45Level: 'III',
    description: 'Líquido derramado en pasillo de oficina.',
    controlHint: 'Señaliza primero y limpia con trapeador.',
    colorHex: 0x5c3a21
  },
  loose_cable: {
    kind: 'loose_cable',
    label: 'Cable suelto en pasillo',
    category: 'hazard',
    tractionFactor: 0.85,
    tripRisk: 0.78,
    warningSound: 'cable',
    gtc45Level: 'II',
    description: 'Extensión eléctrica atravesada en ruta peatonal.',
    controlHint: 'Cubre con canaleta pasacables o reubica la conexión.',
    colorHex: 0x1f2937
  },
  air_hose: {
    kind: 'air_hose',
    label: 'Manguera de aire cruzada',
    category: 'hazard',
    tractionFactor: 0.8,
    tripRisk: 0.82,
    warningSound: 'cable',
    gtc45Level: 'II',
    description: 'Manguera neumática atravesada en zona de circulación.',
    controlHint: 'Instala canaleta protectora y demarca con cinta amarilla.',
    colorHex: 0xea580c
  },
  plastic_wrap: {
    kind: 'plastic_wrap',
    label: 'Plástico de embalaje',
    category: 'hazard',
    tractionFactor: 0.35,
    tripRisk: 0.68,
    warningSound: 'cable',
    gtc45Level: 'II',
    description: 'Zuncho y plástico en el piso con alto riesgo de resbalón y enredo.',
    controlHint: 'Recoge con la mano y deposita en caneca/zona de descarte.',
    colorHex: 0xcbd5e1
  },
  metal_shavings: {
    kind: 'metal_shavings',
    label: 'Virutas metálicas',
    category: 'hazard',
    tractionFactor: 0.45,
    tripRisk: 0.5,
    warningSound: 'cable',
    gtc45Level: 'II',
    description: 'Residuo cortante y resbaloso alrededor de máquina.',
    controlHint: 'Recoge y reporta falta de orden en el puesto.',
    colorHex: 0x64748b
  },
  raised_mat: {
    kind: 'raised_mat',
    label: 'Tapete con borde levantado',
    category: 'hazard',
    tractionFactor: 0.88,
    tripRisk: 0.72,
    warningSound: 'cable',
    gtc45Level: 'III',
    description: 'Borde doblado en entrada/pasillo que engancha el calzado.',
    controlHint: 'Asegura con cinta o retira el tapete defectuoso.',
    colorHex: 0x475569
  },
  open_grate: {
    kind: 'open_grate',
    label: 'Rejilla sin tapa',
    category: 'hazard',
    tractionFactor: 0.6,
    tripRisk: 0.95,
    warningSound: 'grate',
    gtc45Level: 'I',
    description: 'Hueco abierto en drenaje con riesgo grave de torcedura o caída.',
    controlHint: 'Coloca tapa de rejilla o delimita de inmediato y reporta.',
    colorHex: 0x0f172a
  },
  loose_trash: {
    kind: 'loose_trash',
    label: 'Residuos sueltos',
    category: 'hazard',
    tractionFactor: 0.65,
    tripRisk: 0.45,
    warningSound: 'cable',
    gtc45Level: 'III',
    description: 'Basura dispersa que afecta el orden y aseo (5S).',
    controlHint: 'Recoge y clasifica según código de colores.',
    colorHex: 0xa3a3a3
  },
  wet_floor_sign: {
    kind: 'wet_floor_sign',
    label: 'Señal de piso mojado',
    category: 'control',
    tractionFactor: 1.0,
    tripRisk: 0.05,
    warningSound: 'none',
    gtc45Level: 'IV',
    description: 'Advertencia temporal colocada sobre superficie húmeda.',
    controlHint: 'Retírala cuando el piso esté completamente seco.',
    colorHex: 0xfacc15
  },
  cable_cover: {
    kind: 'cable_cover',
    label: 'Canaleta pasacables',
    category: 'control',
    tractionFactor: 0.98,
    tripRisk: 0,
    warningSound: 'none',
    gtc45Level: 'IV',
    description: 'Protección de ingeniería que elimina el tropiezo.',
    controlHint: 'Control instalado correctamente.',
    colorHex: 0xf59e0b
  },
  yellow_tape: {
    kind: 'yellow_tape',
    label: 'Cinta amarilla de demarcación',
    category: 'control',
    tractionFactor: 1.0,
    tripRisk: 0,
    warningSound: 'none',
    gtc45Level: 'IV',
    description: 'Demarcación de pasillo seguro y orden 5S.',
    controlHint: 'Pasillo delimitado.',
    colorHex: 0xeab308
  },
  drip_tray: {
    kind: 'drip_tray',
    label: 'Bandeja de goteo',
    category: 'control',
    tractionFactor: 1.0,
    tripRisk: 0,
    warningSound: 'none',
    gtc45Level: 'IV',
    description: 'Control en la fuente para contener fugas de aceite.',
    controlHint: 'Fuga contenida en la fuente.',
    colorHex: 0x0284c7
  },
  absorbent: {
    kind: 'absorbent',
    label: 'Material absorbente',
    category: 'control',
    tractionFactor: 0.95,
    tripRisk: 0,
    warningSound: 'none',
    gtc45Level: 'IV',
    description: 'Absorbente industrial aplicado sobre derrame.',
    controlHint: 'Derrame neutralizado.',
    colorHex: 0xd97706
  },
  grate_cover: {
    kind: 'grate_cover',
    label: 'Tapa de rejilla',
    category: 'control',
    tractionFactor: 1.0,
    tripRisk: 0,
    warningSound: 'none',
    gtc45Level: 'IV',
    description: 'Rejilla asegurada al nivel del piso.',
    controlHint: 'Superficie nivelada.',
    colorHex: 0x94a3b8
  },
  antislip_tape: {
    kind: 'antislip_tape',
    label: 'Cinta antideslizante',
    category: 'control',
    tractionFactor: 1.0,
    tripRisk: 0,
    warningSound: 'none',
    gtc45Level: 'IV',
    description: 'Banda de alto agarre en desniveles y escalones.',
    controlHint: 'Agarre mejorado.',
    colorHex: 0x334155
  }
};

export interface FloorLayerEntry {
  readonly id: string;
  readonly wx: number;
  readonly wy: number;
  readonly wz: number;
  kind: FloorLayerKind;
  inspected: boolean;
  inspectedRiskGuess?: Gtc45RiskLevel;
  controlled: boolean;
  sourceControlled: boolean;
  hasWetSign: boolean;
  remainingVolume?: number;
  smearedByMop?: boolean;
  absorbentApplied?: number;
  dryAtSec?: number;
  zone: 'patio' | 'induccion' | 'bodega' | 'oficina' | 'taller';
}

export function floorCellKey(wx: number, wy: number, wz: number): string {
  return `${wx},${wy},${wz}`;
}

export class FloorLayerStore {
  private readonly layers = new Map<string, FloorLayerEntry>();

  set(entry: FloorLayerEntry): void {
    this.layers.set(floorCellKey(entry.wx, entry.wy, entry.wz), entry);
  }

  getAt(wx: number, wy: number, wz: number): FloorLayerEntry | undefined {
    return this.layers.get(floorCellKey(wx, wy, wz));
  }

  getAtFootPosition(x: number, y: number, z: number): FloorLayerEntry | undefined {
    const wx = Math.floor(x);
    const wy = Math.floor(y - 0.05);
    const wz = Math.floor(z);
    return this.getAt(wx, wy, wz) ?? this.getAt(wx, wy - 1, wz);
  }

  deleteAt(wx: number, wy: number, wz: number): boolean {
    return this.layers.delete(floorCellKey(wx, wy, wz));
  }

  values(): FloorLayerEntry[] {
    return Array.from(this.layers.values());
  }

  clear(): void {
    this.layers.clear();
  }

  size(): number {
    return this.layers.size;
  }
}
