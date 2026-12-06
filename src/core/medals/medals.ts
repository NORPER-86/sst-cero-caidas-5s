import type { PlayerVitalsState } from '../player/vitals';

export interface SstMedal {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

export const SST_MEDALS: readonly SstMedal[] = Object.freeze([
  { id: 'eye_inspector', name: 'Ojo de Inspector', description: 'Inspeccionaste al menos 5 peligros antes de actuar.' },
  { id: 'zero_falls', name: 'Cero Caídas', description: 'Completaste el turno sin caídas propias ni de compañeros.' },
  { id: 'root_cause', name: 'Raíz del Problema', description: 'Controlaste una fuga en su fuente con bandeja de goteo.' },
  { id: 'five_s', name: '5S Completo', description: 'Demarcaste pasillos con cinta amarilla y ordenaste áreas.' },
  { id: 'no_rush', name: 'Sin Afán', description: 'Rechazaste una orden insegura del supervisor.' },
  { id: 'night_shift', name: 'Turno Nocturno', description: 'Superaste la jornada nocturna sin incidentes.' },
  { id: 'clean_evac', name: 'Evacuación Limpia', description: 'Resolviste el reto de evacuación en Oficina.' },
  { id: 'reporter', name: 'Reportero SST', description: 'Evitaste un casi accidente o reportaste en tableta.' }
]);

export interface MedalEvaluationContext {
  readonly vitals: PlayerVitalsState;
  readonly inspectedCount: number;
  readonly rootCauseCount: number;
  readonly tapeCount: number;
  readonly rejectedUnsafeOrder: boolean;
  readonly nightShift: boolean;
  readonly officeChallengeSolved: boolean;
  readonly reportsCount: number;
}

export function evaluateUnlockedMedals(ctx: MedalEvaluationContext): string[] {
  const unlocked: string[] = [];
  if (ctx.inspectedCount >= 5) unlocked.push('Ojo de Inspector');
  if (ctx.vitals.fallsCount === 0 && ctx.vitals.npcFallsCount === 0) unlocked.push('Cero Caídas');
  if (ctx.rootCauseCount >= 1) unlocked.push('Raíz del Problema');
  if (ctx.tapeCount >= 1) unlocked.push('5S Completo');
  if (ctx.rejectedUnsafeOrder) unlocked.push('Sin Afán');
  if (ctx.nightShift && ctx.vitals.fallsCount === 0) unlocked.push('Turno Nocturno');
  if (ctx.officeChallengeSolved) unlocked.push('Evacuación Limpia');
  if (ctx.vitals.nearMissAvoided >= 1 || ctx.reportsCount >= 1) unlocked.push('Reportero SST');
  return unlocked;
}
