import type { FacilityZone } from '../scene-loader';
import { Mulberry32 } from '../rng';

export interface DecisionOption {
  readonly id: string;
  readonly text: string;
  readonly isCorrect: boolean;
  readonly pointsDelta: number;
  readonly healthDelta: number;
  readonly feedback: string;
}

export interface ProcedureChallenge {
  readonly id: string;
  readonly zone: FacilityZone;
  readonly title: string;
  readonly prompt: string;
  readonly normRef: string;
  readonly options: readonly DecisionOption[];
}

export interface SstMission {
  readonly id: string;
  readonly zone: FacilityZone;
  readonly title: string;
  readonly objective: string;
  readonly targetControlsCount: number;
  readonly challengeId: string;
}

export const SST_MISSIONS: readonly SstMission[] = Object.freeze([
  {
    id: 'm-induccion',
    zone: 'induccion',
    title: '1. Inducción Segura (5S)',
    objective: 'Inspecciona y controla los 3 peligros iniciales del corredor de inducción.',
    targetControlsCount: 3,
    challengeId: 'ch-induccion'
  },
  {
    id: 'm-bodega',
    zone: 'bodega',
    title: '2. Ruta Despejada en Bodega',
    objective: 'Controla los derrames, cables o empaques en Bodega antes de que llegue el camión.',
    targetControlsCount: 2,
    challengeId: 'ch-bodega'
  },
  {
    id: 'm-oficina',
    zone: 'oficina',
    title: '3. Orden en Oficina y Evacuación',
    objective: 'Asegura pasillos y resuelve el reto de simulacro de evacuación en Oficina.',
    targetControlsCount: 2,
    challengeId: 'ch-oficina'
  },
  {
    id: 'm-taller',
    zone: 'taller',
    title: '4. Control en Fuente (Taller)',
    objective: 'Controla fugas de aceite, mangueras o rejillas abiertas en el Taller.',
    targetControlsCount: 2,
    challengeId: 'ch-taller'
  }
]);

export const PROCEDURE_CHALLENGES: readonly ProcedureChallenge[] = Object.freeze([
  {
    id: 'ch-induccion',
    zone: 'induccion',
    title: 'Reto de Procedimiento: Piso Recién Trapeado',
    prompt: 'Ves a un compañero trapeando el corredor principal sin colocar señalización mientras otros caminan con afán. ¿Qué haces según el procedimiento?',
    normRef: 'GTC 45 / Decreto 1072 Art. 2.2.4.6.24',
    options: [
      {
        id: 'opt-ind-ok',
        text: 'Detener el paso, colocar la señal de piso mojado y apoyar el secado seguro.',
        isCorrect: true,
        pointsDelta: 100,
        healthDelta: 0,
        feedback: '¡Correcto! Primero se advierte y controla el riesgo antes de permitir el tránsito.'
      },
      {
        id: 'opt-ind-warn',
        text: 'Cruzar rápido pegado a la pared para no estorbar.',
        isCorrect: false,
        pointsDelta: -30,
        healthDelta: -15,
        feedback: 'Riesgo de resbalón propio y de terceros al no advertir el piso húmedo.'
      },
      {
        id: 'opt-ind-bad',
        text: 'Ignorarlo porque el aseo termina en 5 minutos.',
        isCorrect: false,
        pointsDelta: -50,
        healthDelta: -20,
        feedback: 'Omitir el control administrativo deja expuesto a todo el personal que transita.'
      }
    ]
  },
  {
    id: 'ch-bodega',
    zone: 'bodega',
    title: 'Reto de Procedimiento: Presión de Despacho',
    prompt: 'Hay un derrame de aceite frente al pasillo de estibas y el supervisor te pide cargar cajas ya porque llegó el camión. ¿Cuál es la decisión segura?',
    normRef: 'Res. 2400 de 1979 / Jerarquía de Controles',
    options: [
      {
        id: 'opt-bod-ok',
        text: 'Rechazar cargar sobre el derrame, aislar, aplicar Kit Antiderrames y ubicar bandeja.',
        isCorrect: true,
        pointsDelta: 120,
        healthDelta: 0,
        feedback: '¡Excelente! Ninguna prisa operativa justifica transitar o cargar sobre aceite.'
      },
      {
        id: 'opt-bod-mop',
        text: 'Pasar rápido el trapeador húmedo para ahorrar tiempo y empezar a cargar.',
        isCorrect: false,
        pointsDelta: -40,
        healthDelta: -25,
        feedback: 'El trapeador esparce el aceite y multiplica el área de resbalón.'
      },
      {
        id: 'opt-bod-bad',
        text: 'Cargar las cajas dando pasos cortos por encima del charco.',
        isCorrect: false,
        pointsDelta: -80,
        healthDelta: -35,
        feedback: 'Cargar cajas obstruye la visión del piso y eleva gravemente la caída.'
      }
    ]
  },
  {
    id: 'ch-oficina',
    zone: 'oficina',
    title: 'Reto de Procedimiento: Evacuación y Cables',
    prompt: 'Suena la alarma de simulacro y hay una extensión eléctrica suelta atravesando el pasillo central de oficina. ¿Qué orden aplicas?',
    normRef: 'Decreto 1072 Art. 2.2.4.6.25 (Plan de Emergencias)',
    options: [
      {
        id: 'opt-ofi-ok',
        text: 'Cubrir con canaleta o retirar/desconectar de forma segura y mantener la ruta despejada.',
        isCorrect: true,
        pointsDelta: 100,
        healthDelta: 0,
        feedback: '¡Correcto! Las rutas de evacuación deben permanecer libres de obstáculos y tropiezos.'
      },
      {
        id: 'opt-ofi-bad1',
        text: 'Correr primero y gritarles a todos que salten por encima del cable.',
        isCorrect: false,
        pointsDelta: -50,
        healthDelta: -25,
        feedback: 'Correr y saltar en grupo sobre un cable genera tropiezos en cadena.'
      },
      {
        id: 'opt-ofi-bad2',
        text: 'Poner una silla encima del cable para taparlo.',
        isCorrect: false,
        pointsDelta: -40,
        healthDelta: -15,
        feedback: 'Una silla en medio de la ruta de evacuación crea un nuevo obstáculo.'
      }
    ]
  },
  {
    id: 'ch-taller',
    zone: 'taller',
    title: 'Reto de Procedimiento: Rejilla Abierta y Fuga',
    prompt: 'Encuentras una rejilla de drenaje sin tapa en zona de poca luz y una máquina goteando aceite. ¿Qué priorizas?',
    normRef: 'GTC 45 / Res. 1401 / 5S',
    options: [
      {
        id: 'opt-tal-ok',
        text: 'Instalar la tapa de rejilla, colocar bandeja de goteo y reportar en la tableta.',
        isCorrect: true,
        pointsDelta: 120,
        healthDelta: 0,
        feedback: '¡Control integral! Eliminas la caída a distinto/mismo nivel y atacas la fuga en su fuente.'
      },
      {
        id: 'opt-tal-bad1',
        text: 'Solo trapear alrededor para que no se vea sucio.',
        isCorrect: false,
        pointsDelta: -50,
        healthDelta: -25,
        feedback: 'Dejar la rejilla abierta y la fuga sin bandeja mantiene el riesgo crítico activo.'
      },
      {
        id: 'opt-tal-bad2',
        text: 'Esperar al cambio de turno para avisar verbalmente.',
        isCorrect: false,
        pointsDelta: -40,
        healthDelta: -20,
        feedback: 'El peligro queda sin control ni registro mientras otros operarios trabajan.'
      }
    ]
  }
]);

export function getShuffledChallenge(challengeId: string, seed: number): ProcedureChallenge | undefined {
  const base = PROCEDURE_CHALLENGES.find((c) => c.id === challengeId);
  if (!base) {
    return undefined;
  }
  const rng = new Mulberry32(seed ^ challengeId.length * 997);
  const opts = [...base.options];
  for (let i = opts.length - 1; i > 0; i--) {
    const j = rng.nextInt(0, i);
    const tmp = opts[i]!;
    opts[i] = opts[j]!;
    opts[j] = tmp;
  }
  return { ...base, options: opts };
}
