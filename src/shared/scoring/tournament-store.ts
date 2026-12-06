import {
  CreateTournamentSchema,
  JoinTournamentSchema,
  TournamentEventSchema,
  type ParticipantSummary,
  type TournamentSnapshot
} from '../protocol/tournament';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateTournamentCode(seedNum: number): string {
  let code = '';
  let n = Math.abs(Math.floor(seedNum)) || 123456;
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[n % CODE_ALPHABET.length];
    n = Math.floor(n / CODE_ALPHABET.length) + (i + 7) * 31;
  }
  return code;
}

interface InternalTournament {
  snapshot: TournamentSnapshot;
  participantsMap: Map<string, ParticipantSummary>;
  errorCounts: Map<string, number>;
}

/**
 * Pure domain store for live SST tournaments:
 * - Validates all inputs with Zod
 * - Enforces idempotent event ingestion by (sessionId, seq)
 * - Generates CSV evidence reports for ARL SURA (Res. 0312)
 */
export class TournamentDomainStore {
  private readonly tournaments = new Map<string, InternalTournament>();

  createTournament(rawInput: unknown, nowMs: number, customCode?: string): TournamentSnapshot {
    const input = CreateTournamentSchema.parse(rawInput);
    const code = (customCode ?? generateTournamentCode(nowMs + input.seed)).toUpperCase();
    const snapshot: TournamentSnapshot = {
      code,
      companyName: input.companyName,
      title: input.title,
      seed: input.seed,
      difficulty: input.difficulty,
      nightShift: input.nightShift,
      durationMinutes: input.durationMinutes,
      status: 'open',
      createdAtMs: nowMs,
      participants: [],
      frequentErrors: []
    };
    this.tournaments.set(code, {
      snapshot,
      participantsMap: new Map(),
      errorCounts: new Map()
    });
    return this.getSnapshot(code)!;
  }

  joinTournament(rawInput: unknown, sessionId: string, nowMs: number): ParticipantSummary {
    const input = JoinTournamentSchema.parse(rawInput);
    const code = input.code.toUpperCase();
    const t = this.tournaments.get(code);
    if (!t) {
      throw new Error(`Torneo "${code}" no encontrado.`);
    }
    if (t.snapshot.status === 'closed') {
      throw new Error(`El torneo "${code}" ya fue cerrado.`);
    }

    const participant: ParticipantSummary = {
      sessionId,
      workerName: input.workerName,
      area: input.area,
      device: input.device,
      health: 100,
      score: 0,
      currentZone: 'induccion',
      controlsApplied: 0,
      fallsCount: 0,
      errorsCount: 0,
      medals: [],
      lastSeq: 0,
      lastSeenMs: nowMs,
      status: 'active'
    };
    t.participantsMap.set(sessionId, participant);
    this.refreshAggregates(t);
    return participant;
  }

  ingestEvent(rawEvent: unknown, nowMs: number): { accepted: boolean; reason?: string } {
    const ev = TournamentEventSchema.parse(rawEvent);
    const code = ev.code.toUpperCase();
    const t = this.tournaments.get(code);
    if (!t) {
      return { accepted: false, reason: 'tournament_not_found' };
    }
    if (t.snapshot.status === 'closed') {
      return { accepted: false, reason: 'tournament_closed' };
    }

    const p = t.participantsMap.get(ev.sessionId);
    if (!p) {
      return { accepted: false, reason: 'session_not_found' };
    }
    if (ev.seq <= p.lastSeq) {
      return { accepted: false, reason: 'duplicate_seq' };
    }

    p.lastSeq = ev.seq;
    p.lastSeenMs = nowMs;
    if (ev.zone) {
      p.currentZone = ev.zone;
    }
    p.score = Math.max(0, p.score + ev.pointsDelta);

    if (typeof ev.healthAfter === 'number') {
      p.health = Math.max(0, Math.min(100, ev.healthAfter));
    }
    if (ev.type === 'hazard_controlled') {
      p.controlsApplied += 1;
    }
    if (ev.type === 'player_fall') {
      p.fallsCount += 1;
      if (p.health === 0) {
        p.status = 'accident_out';
      }
    }
    if (ev.type === 'turn_completed') {
      p.status = 'finished';
    }
    if (ev.type === 'medal_unlocked' && ev.detail && !p.medals.includes(ev.detail)) {
      p.medals.push(ev.detail);
    }
    if (ev.isError && ev.detail) {
      p.errorsCount += 1;
      t.errorCounts.set(ev.detail, (t.errorCounts.get(ev.detail) ?? 0) + 1);
    }

    this.refreshAggregates(t);
    return { accepted: true };
  }

  setStatus(code: string, status: 'running' | 'closed'): TournamentSnapshot | undefined {
    const t = this.tournaments.get(code.toUpperCase());
    if (!t) return undefined;
    if (t.snapshot.status === 'closed') return t.snapshot;
    t.snapshot.status = status;
    return this.getSnapshot(code);
  }

  getSnapshot(code: string): TournamentSnapshot | undefined {
    const t = this.tournaments.get(code.toUpperCase());
    if (!t) return undefined;
    return {
      ...t.snapshot,
      participants: Array.from(t.participantsMap.values()).sort((a, b) => b.score - a.score),
      frequentErrors: Array.from(t.errorCounts.entries())
        .map(([detail, count]) => ({ detail, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5)
    };
  }

  listSnapshots(): TournamentSnapshot[] {
    return Array.from(this.tournaments.keys())
      .map((c) => this.getSnapshot(c)!)
      .filter(Boolean);
  }

  exportCsvReport(code: string): string {
    const snap = this.getSnapshot(code);
    if (!snap) {
      return '';
    }
    const header = [
      'Torneo',
      'Empresa',
      'Trabajador',
      'Area',
      'Dispositivo',
      'Estado',
      'Vida',
      'Puntaje',
      'Controles',
      'Caidas',
      'Errores',
      'Medallas'
    ].join(',');
    const rows = snap.participants.map((p) =>
      [
        snap.code,
        `"${snap.companyName.replace(/"/g, '""')}"`,
        `"${p.workerName.replace(/"/g, '""')}"`,
        `"${p.area.replace(/"/g, '""')}"`,
        p.device,
        p.status,
        p.health,
        p.score,
        p.controlsApplied,
        p.fallsCount,
        p.errorsCount,
        `"${p.medals.join(' | ')}"`
      ].join(',')
    );
    return [header, ...rows].join('\n');
  }

  private refreshAggregates(t: InternalTournament): void {
    t.snapshot = this.getSnapshot(t.snapshot.code) ?? t.snapshot;
  }
}
