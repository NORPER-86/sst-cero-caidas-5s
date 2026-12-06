import { FLOOR_LAYER_META, type FloorLayerEntry, type FloorLayerStore } from '../floor-layers';

export type SstToolId =
  | 'hand'
  | 'mop'
  | 'spill_kit'
  | 'wet_sign'
  | 'yellow_tape'
  | 'cable_cover'
  | 'report_tablet';

export interface SstToolMeta {
  readonly id: SstToolId;
  readonly slot: number;
  readonly name: string;
  readonly shortLabel: string;
  readonly color: string;
  readonly description: string;
}

export const SST_TOOLS: readonly SstToolMeta[] = Object.freeze([
  {
    id: 'hand',
    slot: 0,
    name: 'Mano / Retiro',
    shortLabel: 'Mano',
    color: '#60a5fa',
    description: 'Recoge plástico, basura, virutas, cajas en pasillo o asegura tapetes.'
  },
  {
    id: 'mop',
    slot: 1,
    name: 'Trapeador',
    shortLabel: 'Trapear',
    color: '#38bdf8',
    description: 'Limpia agua y café (pon señal primero; ¡NO usar en aceite!).'
  },
  {
    id: 'spill_kit',
    slot: 2,
    name: 'Kit Antiderrames',
    shortLabel: 'Kit Aceite',
    color: '#f59e0b',
    description: 'Absorbente y bandeja de goteo para derrames y fugas de aceite.'
  },
  {
    id: 'wet_sign',
    slot: 3,
    name: 'Señal Piso Mojado',
    shortLabel: 'Señal',
    color: '#facc15',
    description: 'Advierte temporalmente un peligro húmedo o resbaloso.'
  },
  {
    id: 'yellow_tape',
    slot: 4,
    name: 'Cinta Amarilla 5S',
    shortLabel: 'Cinta 5S',
    color: '#eab308',
    description: 'Demarca pasillos seguros y zonas de orden (estandarizar 5S).'
  },
  {
    id: 'cable_cover',
    slot: 5,
    name: 'Canaleta / Tapa',
    shortLabel: 'Canaleta',
    color: '#fb923c',
    description: 'Cubre cables, mangueras y rejillas abiertas.'
  },
  {
    id: 'report_tablet',
    slot: 6,
    name: 'Tableta de Reporte',
    shortLabel: 'Reportar',
    color: '#34d399',
    description: 'Reporta fugas de máquinas, luminarias fundidas y casi accidentes.'
  }
]);

export type ControlLevel =
  | 'root_cause'
  | 'elimination'
  | 'engineering'
  | 'administrative'
  | 'report'
  | 'penalty'
  | 'none';

export interface ToolActionResult {
  readonly applied: boolean;
  readonly pointsDelta: number;
  readonly controlLevel: ControlLevel;
  readonly message: string;
  readonly sound: 'place' | 'break' | 'warning' | 'success';
  readonly hazardResolvedId?: string;
}

export function applySstToolOnFloor(
  toolId: SstToolId,
  store: FloorLayerStore,
  wx: number,
  wy: number,
  wz: number,
  zone: FloorLayerEntry['zone']
): ToolActionResult {
  const existing = store.getAt(wx, wy, wz);

  if (!existing) {
    if (toolId === 'wet_sign') {
      store.set({
        id: `sign-${wx}-${wy}-${wz}`,
        wx,
        wy,
        wz,
        kind: 'wet_floor_sign',
        inspected: true,
        controlled: false,
        sourceControlled: true,
        hasWetSign: true,
        zone
      });
      return {
        applied: true,
        pointsDelta: -20,
        controlLevel: 'penalty',
        message: 'Señal puesta sin peligro (-20 pts): puede convertirse en obstáculo.',
        sound: 'warning'
      };
    }
    if (toolId === 'yellow_tape') {
      store.set({
        id: `tape-${wx}-${wy}-${wz}`,
        wx,
        wy,
        wz,
        kind: 'yellow_tape',
        inspected: true,
        controlled: true,
        sourceControlled: true,
        hasWetSign: false,
        zone
      });
      return {
        applied: true,
        pointsDelta: 40,
        controlLevel: 'administrative',
        message: 'Pasillo demarcado con cinta amarilla 5S (+40 pts).',
        sound: 'place'
      };
    }
    return {
      applied: false,
      pointsDelta: 0,
      controlLevel: 'none',
      message: 'No hay peligro o elemento en esta celda para esa herramienta.',
      sound: 'warning'
    };
  }

  const meta = FLOOR_LAYER_META[existing.kind];
  if (meta.category === 'control') {
    if (toolId === 'hand' && existing.kind === 'wet_floor_sign') {
      store.deleteAt(wx, wy, wz);
      return {
        applied: true,
        pointsDelta: 10,
        controlLevel: 'administrative',
        message: 'Señal temporal retirada de piso seco (+10 pts).',
        sound: 'place'
      };
    }
    return {
      applied: false,
      pointsDelta: 0,
      controlLevel: 'none',
      message: `${meta.label}: ya está controlado.`,
      sound: 'place'
    };
  }

  // Handle active hazards
  if (toolId === 'wet_sign') {
    if (existing.hasWetSign) {
      return {
        applied: false,
        pointsDelta: 0,
        controlLevel: 'none',
        message: 'Este peligro ya tiene señalización.',
        sound: 'warning'
      };
    }
    existing.hasWetSign = true;
    return {
      applied: true,
      pointsDelta: 40,
      controlLevel: 'administrative',
      message: `Señal de piso mojado colocada sobre ${meta.label} (+40 pts).`,
      sound: 'place'
    };
  }

  if (toolId === 'mop') {
    if (existing.kind === 'oil_spill') {
      return {
        applied: true,
        pointsDelta: -15,
        controlLevel: 'penalty',
        message: '¡Error de procedimiento! El trapeador esparce el aceite (-15 pts). Usa Kit Antiderrames.',
        sound: 'warning'
      };
    }
    if (existing.kind === 'water_puddle' || existing.kind === 'coffee_spill') {
      const bonus = existing.hasWetSign ? 100 : 65;
      const msg = existing.hasWetSign
        ? `Derrame limpiado tras señalizar correctamente (+${bonus} pts).`
        : `Limpiado sin señalizar antes (+${bonus} pts). Recuerda señalizar primero.`;
      store.deleteAt(wx, wy, wz);
      return {
        applied: true,
        pointsDelta: bonus,
        controlLevel: 'elimination',
        message: msg,
        sound: 'success',
        hazardResolvedId: existing.id
      };
    }
  }

  if (toolId === 'spill_kit' && existing.kind === 'oil_spill') {
    const isSource = !existing.sourceControlled;
    existing.kind = isSource ? 'drip_tray' : 'absorbent';
    existing.controlled = true;
    existing.sourceControlled = true;
    const pts = isSource ? 120 : 100;
    return {
      applied: true,
      pointsDelta: pts,
      controlLevel: isSource ? 'root_cause' : 'elimination',
      message: isSource
        ? `¡Control en la fuente! Bandeja y absorbente instalados (+${pts} pts).`
        : `Derrame de aceite neutralizado con Kit Antiderrames (+${pts} pts).`,
      sound: 'success',
      hazardResolvedId: existing.id
    };
  }

  if (
    toolId === 'cable_cover' &&
    (existing.kind === 'loose_cable' || existing.kind === 'air_hose' || existing.kind === 'open_grate')
  ) {
    existing.kind = existing.kind === 'open_grate' ? 'grate_cover' : 'cable_cover';
    existing.controlled = true;
    return {
      applied: true,
      pointsDelta: 80,
      controlLevel: 'engineering',
      message: `Control de ingeniería aplicado: ${FLOOR_LAYER_META[existing.kind].label} (+80 pts).`,
      sound: 'success',
      hazardResolvedId: existing.id
    };
  }

  if (
    toolId === 'hand' &&
    (existing.kind === 'plastic_wrap' ||
      existing.kind === 'loose_trash' ||
      existing.kind === 'metal_shavings' ||
      existing.kind === 'raised_mat')
  ) {
    store.deleteAt(wx, wy, wz);
    return {
      applied: true,
      pointsDelta: 100,
      controlLevel: 'elimination',
      message: `Peligro eliminado: ${meta.label} retirado (+100 pts).`,
      sound: 'success',
      hazardResolvedId: existing.id
    };
  }

  if (toolId === 'report_tablet') {
    if (!existing.controlled) {
      existing.inspected = true;
      return {
        applied: true,
        pointsDelta: 30,
        controlLevel: 'report',
        message: `Reporte registrado en tableta para ${meta.label} (+30 pts).`,
        sound: 'place'
      };
    }
  }

  return {
    applied: false,
    pointsDelta: 0,
    controlLevel: 'none',
    message: `Herramienta incorrecta para ${meta.label}. Sugerencia: ${meta.controlHint}`,
    sound: 'warning'
  };
}
