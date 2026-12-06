export interface InjuryRecord {
  readonly injuryName: string;
  readonly bodyPart: string;
  readonly disabilityDays: number;
  readonly healthLoss: number;
}

export interface PlayerVitalsState {
  health: number; // 100 -> 0
  score: number;
  streakCount: number;
  multiplier: number;
  fallsCount: number;
  nearMissAvoided: number;
  npcFallsCount: number;
  daysWithoutAccidents: number;
  terminatedByAccident: boolean;
}

export function createInitialVitals(): PlayerVitalsState {
  return {
    health: 100,
    score: 0,
    streakCount: 0,
    multiplier: 1,
    fallsCount: 0,
    nearMissAvoided: 0,
    npcFallsCount: 0,
    daysWithoutAccidents: 128,
    terminatedByAccident: false
  };
}

export function getInjuryForIncident(
  incidentType: 'slip' | 'trip',
  isSprinting: boolean
): InjuryRecord {
  if (incidentType === 'slip' && isSprinting) {
    return {
      injuryName: 'Fractura de muñeca',
      bodyPart: 'Extremidad superior',
      disabilityDays: 30,
      healthLoss: 45
    };
  }
  if (incidentType === 'slip') {
    return {
      injuryName: 'Esguince de tobillo',
      bodyPart: 'Tobillo derecho',
      disabilityDays: 8,
      healthLoss: 30
    };
  }
  if (isSprinting) {
    return {
      injuryName: 'Trauma leve en cabeza / hombro',
      bodyPart: 'Cabeza y hombro',
      disabilityDays: 15,
      healthLoss: 40
    };
  }
  return {
    injuryName: 'Contusión de rodilla',
    bodyPart: 'Rodilla izquierda',
    disabilityDays: 1,
    healthLoss: 25
  };
}

export function applyScoreDelta(vitals: PlayerVitalsState, rawPoints: number): number {
  if (rawPoints > 0) {
    vitals.streakCount += 1;
    vitals.multiplier = vitals.streakCount >= 6 ? 2 : vitals.streakCount >= 3 ? 1.5 : 1;
    const gained = Math.round(rawPoints * vitals.multiplier);
    vitals.score += gained;
    return gained;
  }
  if (rawPoints < 0) {
    vitals.streakCount = 0;
    vitals.multiplier = 1;
    vitals.score = Math.max(0, vitals.score + rawPoints);
    return rawPoints;
  }
  return 0;
}

export function applyPlayerFall(
  vitals: PlayerVitalsState,
  injury: InjuryRecord
): { readonly gameOver: boolean; readonly newHealth: number } {
  if (vitals.terminatedByAccident) {
    return { gameOver: true, newHealth: 0 };
  }
  vitals.health = Math.max(0, vitals.health - injury.healthLoss);
  vitals.fallsCount += 1;
  vitals.daysWithoutAccidents = 0;
  applyScoreDelta(vitals, -150);
  if (vitals.health === 0) {
    vitals.terminatedByAccident = true;
  }
  return {
    gameOver: vitals.terminatedByAccident,
    newHealth: vitals.health
  };
}
