import { io, type Socket } from 'socket.io-client';
import type {
  CreateTournamentInput,
  JoinTournamentInput,
  TournamentEvent,
  TournamentSnapshot
} from '../../shared/protocol/tournament';
import { TournamentDomainStore } from '../../shared/scoring/tournament-store';

const DEFAULT_SERVER_URL = 'http://localhost:5174';

/**
 * Connects to the real-time Tournament Server when available, with automatic offline fallback
 * to a local TournamentDomainStore so single-device demos and E2E tests work seamlessly.
 */
export class TournamentClient {
  private socket: Socket | null = null;
  private readonly localFallback = new TournamentDomainStore();
  private activeCode: string | null = null;
  private activeSessionId: string | null = null;
  private seq = 0;
  private serverAvailable = false;

  constructor(private readonly serverUrl = DEFAULT_SERVER_URL) {}

  async checkServer(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 900);
      const res = await fetch(`${this.serverUrl}/api/health`, { signal: controller.signal });
      clearTimeout(timer);
      this.serverAvailable = res.ok;
      return res.ok;
    } catch {
      this.serverAvailable = false;
      return false;
    }
  }

  async createTournament(input: CreateTournamentInput): Promise<TournamentSnapshot> {
    if (await this.checkServer()) {
      const res = await fetch(`${this.serverUrl}/api/tournaments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input)
      });
      if (res.ok) {
        return (await res.json()) as TournamentSnapshot;
      }
    }
    return this.localFallback.createTournament(input, Date.now());
  }

  async listTournaments(): Promise<TournamentSnapshot[]> {
    if (await this.checkServer()) {
      const res = await fetch(`${this.serverUrl}/api/tournaments`);
      if (res.ok) {
        const data = (await res.json()) as { tournaments: TournamentSnapshot[] };
        return data.tournaments;
      }
    }
    return this.localFallback.listSnapshots();
  }

  async joinTournament(
    input: JoinTournamentInput
  ): Promise<{ ok: boolean; sessionId?: string; tournament?: TournamentSnapshot; error?: string }> {
    const online = await this.checkServer();
    if (online) {
      return await new Promise((resolve) => {
        const sock = this.ensureSocket();
        sock.emit('session:join', input, (ack: { ok: boolean; sessionId?: string; tournament?: TournamentSnapshot; error?: string }) => {
          if (ack?.ok && ack.sessionId && ack.tournament) {
            this.activeCode = ack.tournament.code;
            this.activeSessionId = ack.sessionId;
            this.seq = 0;
          }
          resolve(ack ?? { ok: false, error: 'Sin respuesta del servidor' });
        });
      });
    }

    // Local fallback for standalone mode
    try {
      if (!this.localFallback.getSnapshot(input.code)) {
        this.localFallback.createTournament(
          { companyName: 'Empresa Demo ARL SURA', title: 'Torneo Local 5S', seed: 2026 },
          Date.now(),
          input.code
        );
      }
      const sessionId = `local-${Date.now().toString(36)}`;
      this.localFallback.joinTournament(input, sessionId, Date.now());
      this.activeCode = input.code.toUpperCase();
      this.activeSessionId = sessionId;
      this.seq = 0;
      return {
        ok: true,
        sessionId,
        tournament: this.localFallback.getSnapshot(this.activeCode)
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Error al ingresar' };
    }
  }

  emitEvent(
    partial: Omit<TournamentEvent, 'code' | 'sessionId' | 'seq' | 'timestampMs'>
  ): void {
    if (!this.activeCode || !this.activeSessionId) {
      return;
    }
    this.seq += 1;
    const ev: TournamentEvent = {
      ...partial,
      code: this.activeCode,
      sessionId: this.activeSessionId,
      seq: this.seq,
      timestampMs: Date.now()
    };

    if (this.serverAvailable && this.socket?.connected) {
      this.socket.emit('session:event', ev);
    } else {
      this.localFallback.ingestEvent(ev, Date.now());
    }
  }

  watchTournament(code: string, onUpdate: (snap: TournamentSnapshot) => void): () => void {
    const upper = code.toUpperCase();
    if (this.serverAvailable) {
      const sock = this.ensureSocket();
      const handler = (snap: TournamentSnapshot): void => {
        if (snap.code === upper) {
          onUpdate(snap);
        }
      };
      sock.on('tournament:snapshot', handler);
      sock.emit('admin:watch', upper);
      return () => {
        sock.off('tournament:snapshot', handler);
      };
    }

    const timer = setInterval(() => {
      const snap = this.localFallback.getSnapshot(upper);
      if (snap) onUpdate(snap);
    }, 600);
    return () => clearInterval(timer);
  }

  getCsvUrl(code: string): string | null {
    if (this.serverAvailable) {
      return `${this.serverUrl}/api/tournaments/${encodeURIComponent(code)}/report.csv`;
    }
    return null;
  }

  getLocalCsv(code: string): string {
    return this.localFallback.exportCsvReport(code);
  }

  private ensureSocket(): Socket {
    if (!this.socket) {
      this.socket = io(this.serverUrl, { transports: ['websocket', 'polling'] });
    }
    return this.socket;
  }

  dispose(): void {
    this.socket?.disconnect();
    this.socket = null;
  }
}
