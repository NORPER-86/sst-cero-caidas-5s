import { z } from 'zod';

export const DeviceTypeSchema = z.enum(['pc', 'mobile']);
export type DeviceType = z.infer<typeof DeviceTypeSchema>;

export const DifficultySchema = z.enum(['induccion', 'operario', 'inspector']);
export type DifficultyLevel = z.infer<typeof DifficultySchema>;

export const TournamentStatusSchema = z.enum(['open', 'running', 'closed']);
export type TournamentStatus = z.infer<typeof TournamentStatusSchema>;

export const CreateTournamentSchema = z.object({
  companyName: z.string().trim().min(2).max(80),
  title: z.string().trim().min(2).max(100),
  seed: z.number().int().min(1).max(2_147_483_647).default(2026),
  difficulty: DifficultySchema.default('operario'),
  nightShift: z.boolean().default(false),
  durationMinutes: z.number().int().min(3).max(60).default(15)
});
export type CreateTournamentInput = z.infer<typeof CreateTournamentSchema>;

export const JoinTournamentSchema = z.object({
  code: z.string().trim().min(4).max(12),
  workerName: z.string().trim().min(2).max(60),
  area: z.string().trim().min(2).max(50),
  device: DeviceTypeSchema,
  ley1581Consent: z.literal(true)
});
export type JoinTournamentInput = z.infer<typeof JoinTournamentSchema>;

export const TournamentEventTypeSchema = z.enum([
  'mission_started',
  'hazard_inspected',
  'hazard_controlled',
  'decision_answered',
  'player_fall',
  'npc_fall',
  'near_miss_avoided',
  'medal_unlocked',
  'turn_completed'
]);
export type TournamentEventType = z.infer<typeof TournamentEventTypeSchema>;

export const TournamentEventSchema = z.object({
  code: z.string().trim().min(4).max(12),
  sessionId: z.string().trim().min(4).max(64),
  seq: z.number().int().min(1),
  type: TournamentEventTypeSchema,
  timestampMs: z.number().int().nonnegative(),
  zone: z.string().max(32).optional(),
  pointsDelta: z.number().int().min(-500).max(500).default(0),
  healthAfter: z.number().int().min(0).max(100).optional(),
  detail: z.string().max(160).optional(),
  isError: z.boolean().default(false)
});
export type TournamentEvent = z.infer<typeof TournamentEventSchema>;

export interface ParticipantSummary {
  readonly sessionId: string;
  readonly workerName: string;
  readonly area: string;
  readonly device: DeviceType;
  health: number;
  score: number;
  currentZone: string;
  controlsApplied: number;
  fallsCount: number;
  errorsCount: number;
  medals: string[];
  lastSeq: number;
  lastSeenMs: number;
  status: 'active' | 'accident_out' | 'finished';
}

export interface TournamentSnapshot {
  readonly code: string;
  readonly companyName: string;
  readonly title: string;
  readonly seed: number;
  readonly difficulty: DifficultyLevel;
  readonly nightShift: boolean;
  readonly durationMinutes: number;
  status: TournamentStatus;
  readonly createdAtMs: number;
  readonly participants: ParticipantSummary[];
  readonly frequentErrors: Array<{ readonly detail: string; readonly count: number }>;
}
