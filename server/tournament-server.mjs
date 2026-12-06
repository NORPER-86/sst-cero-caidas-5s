import express from 'express';
import { createServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Server as SocketIOServer } from 'socket.io';
import {
  CreateTournamentSchema,
  JoinTournamentSchema,
  TournamentEventSchema
} from '../src/shared/protocol/tournament.ts';

const PORT = Number(process.env.TOURNAMENT_PORT ?? 5174);
const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const DATA_FILE = path.join(DATA_DIR, 'tournaments.json');

const app = express();
app.use(express.json({ limit: '128kb' }));
app.use((_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (_req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

const tournaments = new Map();

function savePersistence() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const serialized = Array.from(tournaments.entries()).map(([code, t]) => ({
      code,
      snapshot: {
        ...t.snapshot,
        participants: Array.from(t.participantsMap.values()),
        frequentErrors: Array.from(t.errorCounts.entries()).map(([detail, count]) => ({ detail, count }))
      }
    }));
    fs.writeFileSync(DATA_FILE, JSON.stringify(serialized, null, 2), 'utf8');
  } catch {
    // Non-fatal persistence error
  }
}

function loadPersistence() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    if (!Array.isArray(raw)) return;
    for (const item of raw) {
      const pMap = new Map();
      for (const p of item.snapshot.participants ?? []) {
        pMap.set(p.sessionId, p);
      }
      const errMap = new Map();
      for (const e of item.snapshot.frequentErrors ?? []) {
        errMap.set(e.detail, e.count);
      }
      tournaments.set(item.code, {
        snapshot: item.snapshot,
        participantsMap: pMap,
        errorCounts: errMap
      });
    }
  } catch {
    // Start clean if corrupted
  }
}

function buildSnapshot(code) {
  const t = tournaments.get(code.toUpperCase());
  if (!t) return null;
  return {
    ...t.snapshot,
    participants: Array.from(t.participantsMap.values()).sort((a, b) => b.score - a.score),
    frequentErrors: Array.from(t.errorCounts.entries())
      .map(([detail, count]) => ({ detail, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
  };
}

loadPersistence();

const httpServer = createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: { origin: '*' }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, tournaments: tournaments.size });
});

app.get('/api/tournaments', (_req, res) => {
  const list = Array.from(tournaments.keys()).map((c) => buildSnapshot(c)).filter(Boolean);
  res.json({ tournaments: list });
});

app.post('/api/tournaments', (req, res) => {
  const parsed = CreateTournamentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Datos de torneo inválidos', details: parsed.error.flatten() });
    return;
  }
  const input = parsed.data;
  const code = Math.random().toString(36).slice(2, 8).toUpperCase();
  tournaments.set(code, {
    snapshot: {
      code,
      companyName: input.companyName,
      title: input.title,
      seed: input.seed,
      difficulty: input.difficulty,
      nightShift: input.nightShift,
      durationMinutes: input.durationMinutes,
      status: 'open',
      createdAtMs: Date.now(),
      participants: [],
      frequentErrors: []
    },
    participantsMap: new Map(),
    errorCounts: new Map()
  });
  savePersistence();
  const snap = buildSnapshot(code);
  io.emit('tournament:list', { tournaments: Array.from(tournaments.keys()).map((c) => buildSnapshot(c)) });
  res.status(201).json(snap);
});

app.get('/api/tournaments/:code/report.csv', (req, res) => {
  const snap = buildSnapshot(req.params.code);
  if (!snap) {
    res.status(404).send('Torneo no encontrado');
    return;
  }
  const header = 'Torneo,Empresa,Trabajador,Area,Dispositivo,Estado,Vida,Puntaje,Controles,Caidas,Errores,Medallas';
  const rows = snap.participants.map((p) =>
    [
      snap.code,
      `"${snap.companyName}"`,
      `"${p.workerName}"`,
      `"${p.area}"`,
      p.device,
      p.status,
      p.health,
      p.score,
      p.controlsApplied,
      p.fallsCount,
      p.errorsCount,
      `"${(p.medals ?? []).join(' | ')}"`
    ].join(',')
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="reporte-sst-${snap.code}.csv"`);
  res.send([header, ...rows].join('\n'));
});

io.on('connection', (socket) => {
  socket.on('admin:watch', (code) => {
    const upper = String(code ?? '').toUpperCase();
    socket.join(`admin:${upper}`);
    const snap = buildSnapshot(upper);
    if (snap) socket.emit('tournament:snapshot', snap);
  });

  socket.on('session:join', (raw, ack) => {
    const parsed = JoinTournamentSchema.safeParse(raw);
    if (!parsed.success) {
      ack?.({ ok: false, error: 'Faltan datos o consentimiento Ley 1581.' });
      return;
    }
    const input = parsed.data;
    const code = input.code.toUpperCase();
    const t = tournaments.get(code);
    if (!t || t.snapshot.status === 'closed') {
      ack?.({ ok: false, error: 'Torneo no disponible o ya cerrado.' });
      return;
    }
    const sessionId = `${code}-${socket.id.slice(0, 8)}`;
    const participant = {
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
      lastSeenMs: Date.now(),
      status: 'active'
    };
    t.participantsMap.set(sessionId, participant);
    socket.join(`room:${code}`);
    savePersistence();
    const snap = buildSnapshot(code);
    io.to(`admin:${code}`).emit('tournament:snapshot', snap);
    ack?.({ ok: true, sessionId, tournament: snap });
  });

  socket.on('session:event', (raw, ack) => {
    const parsed = TournamentEventSchema.safeParse(raw);
    if (!parsed.success) {
      ack?.({ accepted: false, reason: 'invalid_schema' });
      return;
    }
    const ev = parsed.data;
    const code = ev.code.toUpperCase();
    const t = tournaments.get(code);
    if (!t || t.snapshot.status === 'closed') {
      ack?.({ accepted: false, reason: 'closed_or_missing' });
      return;
    }
    const p = t.participantsMap.get(ev.sessionId);
    if (!p || ev.seq <= p.lastSeq) {
      ack?.({ accepted: false, reason: 'duplicate_or_unknown' });
      return;
    }
    p.lastSeq = ev.seq;
    p.lastSeenMs = Date.now();
    if (ev.zone) p.currentZone = ev.zone;
    p.score = Math.max(0, p.score + ev.pointsDelta);
    if (typeof ev.healthAfter === 'number') p.health = ev.healthAfter;
    if (ev.type === 'hazard_controlled') p.controlsApplied += 1;
    if (ev.type === 'player_fall') {
      p.fallsCount += 1;
      if (p.health === 0) p.status = 'accident_out';
    }
    if (ev.type === 'turn_completed') p.status = 'finished';
    if (ev.type === 'medal_unlocked' && ev.detail && !p.medals.includes(ev.detail)) {
      p.medals.push(ev.detail);
    }
    if (ev.isError && ev.detail) {
      p.errorsCount += 1;
      t.errorCounts.set(ev.detail, (t.errorCounts.get(ev.detail) ?? 0) + 1);
    }
    savePersistence();
    io.to(`admin:${code}`).emit('tournament:snapshot', buildSnapshot(code));
    ack?.({ accepted: true, score: p.score, health: p.health });
  });
});

httpServer.listen(PORT, () => {
  console.log(`[SST Tournament Server] listening on http://localhost:${PORT}`);
});
