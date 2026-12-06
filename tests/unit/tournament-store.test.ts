import { describe, expect, it } from 'vitest';
import { TournamentDomainStore } from '../../src/shared/scoring/tournament-store';

describe('TournamentDomainStore (Zod + Idempotency + CSV)', () => {
  it('creates tournament, joins participant with Ley 1581 consent, and deduplicates seq', () => {
    const store = new TournamentDomainStore();
    const t = store.createTournament(
      { companyName: 'Solmex S.A.', title: 'Torneo 5S Bodega', seed: 2026 },
      1000,
      'SOLMEX'
    );
    expect(t.code).toBe('SOLMEX');

    const p = store.joinTournament(
      {
        code: 'SOLMEX',
        workerName: 'Juan Pérez',
        area: 'Bodega',
        device: 'mobile',
        ley1581Consent: true
      },
      'sess-1',
      1100
    );
    expect(p.health).toBe(100);

    const ev = {
      code: 'SOLMEX',
      sessionId: 'sess-1',
      seq: 1,
      type: 'hazard_controlled' as const,
      timestampMs: 1200,
      zone: 'bodega',
      pointsDelta: 120,
      healthAfter: 100,
      isError: false
    };

    expect(store.ingestEvent(ev, 1200).accepted).toBe(true);
    // Duplicate seq must be rejected
    expect(store.ingestEvent(ev, 1250)).toEqual({ accepted: false, reason: 'duplicate_seq' });

    const snap = store.getSnapshot('SOLMEX')!;
    expect(snap.participants[0]?.score).toBe(120);
    expect(snap.participants[0]?.controlsApplied).toBe(1);

    const csv = store.exportCsvReport('SOLMEX');
    expect(csv).toContain('Solmex S.A.');
    expect(csv).toContain('Juan Pérez');
    expect(csv).toContain('120');
  });

  it('rejects join without Ley 1581 consent', () => {
    const store = new TournamentDomainStore();
    store.createTournament({ companyName: 'ARL SURA', title: 'Test' }, 1000, 'SURA01');

    expect(() =>
      store.joinTournament(
        {
          code: 'SURA01',
          workerName: 'Ana',
          area: 'Oficina',
          device: 'pc',
          ley1581Consent: false
        },
        'sess-2',
        1100
      )
    ).toThrow();
  });
});
