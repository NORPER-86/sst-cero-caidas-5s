import {
  FIXED_DT,
  MAX_FRAME_DT,
  PLAYER_EYE_HEIGHT,
  createPlayerState,
  stepPlayerPhysics
} from './core/aabb-physics';
import { BlockId, getBlockMeta, isBlockDestructible } from './core/blocks';
import { worldToChunkCoord } from './core/coords';
import {
  DEFAULT_DAY_DURATION_SECONDS,
  DEFAULT_START_TIME_OF_DAY,
  evaluateDayNightCycle,
  normalizeTimeOfDay
} from './core/day-night';
import { getCameraForwardVector, raycastVoxelDDA, type VoxelRaycastHit } from './core/dda-raycast';
import { FLOOR_LAYER_META, FloorLayerStore } from './core/floor-layers';
import { mergeInputIntents } from './core/input/intent';
import { evaluateUnlockedMedals } from './core/medals/medals';
import { SST_MISSIONS, getShuffledChallenge } from './core/missions/mission-engine';
import { createDefaultNpcs, stepNpcs } from './core/npc/npc-system';
import { evaluateSurfaceTraction } from './core/physics/traction';
import {
  applyPlayerFall,
  applyScoreDelta,
  createInitialVitals,
  getInjuryForIncident
} from './core/player/vitals';
import { RADIO_EVENTS } from './core/radio/supervisor-radio';
import { ReplayCircularBuffer, buildIncidentReport } from './core/replay/replay-buffer';
import { Mulberry32 } from './core/rng';
import {
  FACILITY_FLOOR_Y,
  FACILITY_SPAWN_POS,
  buildCompanyFacility,
  getZoneAtPosition,
  type FacilityZone
} from './core/scene-loader';
import { DEFAULT_WORLD_SEED } from './core/terrain-generator';
import { SST_TOOLS, applySstToolOnFloor } from './core/tools/tool-belt';
import { WorldStore } from './core/world-store';
import { AdminPanelModal } from './admin/admin-panel';
import { ChunkStreamer } from './game/chunk-streamer';
import { InputManager } from './game/input-manager';
import { TournamentClient } from './game/net/tournament-client';
import { SoundEngine } from './game/sound-engine';
import { WorldDeltaStore, WorldStorage } from './game/world-storage';
import { detectDeviceProfile } from './input/device-profile';
import { TouchControls } from './input/touch-controls';
import { BlockHighlight } from './renderer/block-highlight';
import { FloorLayerRenderer } from './renderer/floor-layer-mesh';
import { NpcRenderer } from './renderer/npc-renderer';
import { DEFAULT_RENDER_DISTANCE, VoxelRenderer } from './renderer/voxel-renderer';
import { HudOverlay, type JoinFormValues } from './ui/hud';
import { SstOverlays } from './ui/sst-overlays';
import { WorkerPool } from './workers/worker-pool';

export const ENGINE_VERSION = '0.1.0';
export const SST_GAME_VERSION = '0.3.0-sst';

export interface VoxelTelemetry {
  ready: boolean;
  webglVersion: 2 | 1 | 0;
  rendererInfo: string;
  fps: number;
  frameTimeMs: number;
  loadedChunks: number;
  drawCalls: number;
  triangles: number;
  gpuGeometries: number;
  playerPos: [number, number, number];
  targetedBlock: { x: number; y: number; z: number; id: number } | null;
}

export interface VoxelTestApi {
  breakBlockAt: (wx: number, wy: number, wz: number) => Promise<boolean>;
  placeBlockAt: (wx: number, wy: number, wz: number, id: BlockId) => Promise<boolean>;
  getBlockAt: (wx: number, wy: number, wz: number) => BlockId;
  flushStorage: () => Promise<void>;
  setTimeOfDay: (t: number) => void;
  getSstState: () => {
    health: number;
    score: number;
    zone: string;
    controlsApplied: number;
    fallsCount: number;
    touchVisible: boolean;
  };
  inspectCurrent: () => void;
  useToolCurrent: () => void;
}

declare global {
  interface Window {
    __VOXEL_TELEMETRY__?: VoxelTelemetry;
    __VOXEL_API__?: VoxelTestApi;
  }
}

const ZONE_NAMES: Record<FacilityZone, string> = {
  patio: 'Patio Exterior',
  induccion: 'Corredor Inducción',
  bodega: 'Bodega y Almacén',
  oficina: 'Oficina Administrativa',
  taller: 'Taller de Producción'
};

async function bootstrapEngine(): Promise<void> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  const canvas = document.getElementById('voxel-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    return;
  }

  const deviceProfile = detectDeviceProfile();
  const storage = new WorldStorage();
  let persisted = null;
  try {
    persisted = await storage.load();
  } catch {
    persisted = null;
  }

  const deltaStore = persisted
    ? WorldDeltaStore.deserialize(persisted)
    : new WorldDeltaStore(DEFAULT_WORLD_SEED);

  const renderDistance = deviceProfile.isTouchDevice
    ? deviceProfile.renderDistance
    : DEFAULT_RENDER_DISTANCE;

  const voxelRenderer = new VoxelRenderer(canvas, renderDistance);
  const blockHighlight = new BlockHighlight(voxelRenderer.scene);
  const floorRenderer = new FloorLayerRenderer(voxelRenderer.scene);
  const npcRenderer = new NpcRenderer(voxelRenderer.scene);
  const worldStore = new WorldStore();
  const floorStore = new FloorLayerStore();
  const workerPool = new WorkerPool();
  const soundEngine = new SoundEngine();
  const inputManager = new InputManager();
  inputManager.setOrientation(Math.PI, 0);
  const tournamentClient = new TournamentClient();
  const overlays = new SstOverlays();

  const chunkStreamer = new ChunkStreamer({
    worldStore,
    meshManager: voxelRenderer.meshManager,
    workerPool,
    renderDistance,
    seed: deltaStore.getSeed(),
    deltaProvider: (cx, cz) => deltaStore.getChunkDeltas(cx, cz)
  });

  const playerState = createPlayerState(
    FACILITY_SPAWN_POS[0],
    FACILITY_SPAWN_POS[1],
    FACILITY_SPAWN_POS[2]
  );

  let facilityBuilt = false;
  let nightShift = false;
  let currentHit: VoxelRaycastHit | null = null;
  let lastSavedPos: [number, number, number] = [...FACILITY_SPAWN_POS];
  let timeOfDay = DEFAULT_START_TIME_OF_DAY;

  // SST Game State
  let vitals = createInitialVitals();
  const replayBuffer = new ReplayCircularBuffer();
  let npcs = createDefaultNpcs();
  const tractionRng = new Mulberry32(deltaStore.getSeed() ^ 0x517cc1b7);
  const npcRng = new Mulberry32(deltaStore.getSeed() ^ 0x33aa5511);

  let inspectedCount = 0;
  let controlsApplied = 0;
  let rootCauseCount = 0;
  let tapeCount = 0;
  let reportsCount = 0;
  let rejectedUnsafeOrder = false;
  let officeChallengeSolved = false;
  const triggeredChallenges = new Set<string>();
  let radioTriggered = false;
  let radioActive = false;
  let fallStunSec = 0;
  let slipCooldownSec = 0;
  let fallTiltRad = 0;
  let currentMissionIdx = 0;

  const remeshAffected = (affected: ReadonlyArray<{ cx: number; cz: number }>): void => {
    for (const { cx, cz } of affected) {
      chunkStreamer.remeshImmediate(cx, cz);
    }
  };

  const applyWorldEdit = (wx: number, wy: number, wz: number, id: BlockId): boolean => {
    const res = worldStore.setWorldBlock(wx, wy, wz, id);
    if (!res.changed) {
      return false;
    }
    deltaStore.recordBlockEdit(wx, wy, wz, id);
    deltaStore.setPlayerPos(playerState.x, playerState.y, playerState.z);
    storage.scheduleSave(deltaStore.serialize());
    remeshAffected(res.affectedChunks);
    return true;
  };

  const ensureFacilityStamped = (): void => {
    if (facilityBuilt) return;
    // Wait until central chunks (-1..2, -1..2) exist in worldStore
    for (let cz = -1; cz <= 2; cz++) {
      for (let cx = -1; cx <= 2; cx++) {
        if (!worldStore.hasChunk(cx, cz)) {
          return;
        }
      }
    }
    buildCompanyFacility(worldStore, floorStore, deltaStore.getSeed(), nightShift);
    // Re-apply persisted player edits on top of the facility
    for (let cz = -1; cz <= 2; cz++) {
      for (let cx = -1; cx <= 2; cx++) {
        const deltas = deltaStore.getChunkDeltas(cx, cz);
        if (deltas) {
          for (const entry of deltas) {
            const lx = entry.index % 16;
            const lz = Math.floor(entry.index / 16) % 16;
            const ly = Math.floor(entry.index / 256);
            worldStore.setWorldBlock(cx * 16 + lx, ly, cz * 16 + lz, entry.id as BlockId);
          }
        }
        chunkStreamer.remeshImmediate(cx, cz);
      }
    }
    floorRenderer.sync(floorStore);
    facilityBuilt = true;
  };

  const handleInspect = (): void => {
    if (overlays.hasOpenModal()) return;
    const footEntry = floorStore.getAtFootPosition(playerState.x, playerState.y, playerState.z);
    const hitFloorEntry = currentHit
      ? floorStore.getAt(currentHit.x, FACILITY_FLOOR_Y, currentHit.z)
      : undefined;
    const entry = hitFloorEntry ?? footEntry;

    if (entry) {
      const meta = FLOOR_LAYER_META[entry.kind];
      if (!entry.inspected) {
        entry.inspected = true;
        inspectedCount += 1;
        const gained = applyScoreDelta(vitals, 10);
        tournamentClient.emitEvent({
          type: 'hazard_inspected',
          zone: entry.zone,
          pointsDelta: gained,
          healthAfter: vitals.health,
          detail: meta.label,
          isError: false
        });
      }
      soundEngine.playPlace();
      overlays.showInspectionCard(meta.label, meta.gtc45Level, meta.description, meta.controlHint);
      return;
    }

    if (currentHit) {
      const meta = getBlockMeta(currentHit.id);
      overlays.showInspectionCard(
        meta.name,
        'IV',
        'Elemento de estructura o almacenamiento de la instalación.',
        'Verifica orden y limpieza alrededor.'
      );
    }
  };

  const handleUseTool = (): void => {
    if (overlays.hasOpenModal() || fallStunSec > 0) return;

    const snap = inputManager.getSnapshot();
    const tool = SST_TOOLS[snap.selectedSlot] ?? SST_TOOLS[0]!;

    // Determine target floor cell (either targeted block or under/in front of player)
    const tx = currentHit ? currentHit.x : Math.floor(playerState.x);
    const tz = currentHit ? currentHit.z : Math.floor(playerState.z);
    const zone = getZoneAtPosition(tx, tz);

    // If player has Hand tool and targets a CardboardBox or HazardCrate, remove obstacle (+100)
    if (
      tool.id === 'hand' &&
      currentHit &&
      (currentHit.id === BlockId.CardboardBox || currentHit.id === BlockId.HazardCrate)
    ) {
      if (applyWorldEdit(currentHit.x, currentHit.y, currentHit.z, BlockId.Air)) {
        const gained = applyScoreDelta(vitals, 100);
        controlsApplied += 1;
        soundEngine.playSuccess();
        overlays.showToast(`Obstáculo retirado del pasillo (+${gained} pts).`, 'success');
        tournamentClient.emitEvent({
          type: 'hazard_controlled',
          zone,
          pointsDelta: gained,
          healthAfter: vitals.health,
          detail: 'Obstáculo retirado',
          isError: false
        });
      }
      return;
    }

    // If ReportTablet targets a burnt luminaire
    if (tool.id === 'report_tablet' && currentHit && currentHit.id === BlockId.LuminaireOff) {
      const gained = applyScoreDelta(vitals, 40);
      reportsCount += 1;
      soundEngine.playSuccess();
      overlays.showToast(`Luminaria fundida reportada a Mantenimiento (+${gained} pts).`, 'success');
      return;
    }

    const result = applySstToolOnFloor(tool.id, floorStore, tx, FACILITY_FLOOR_Y, tz, zone);
    floorRenderer.sync(floorStore);

    if (result.applied) {
      const delta = applyScoreDelta(vitals, result.pointsDelta);
      if (result.pointsDelta > 0) {
        controlsApplied += 1;
        if (result.controlLevel === 'root_cause') rootCauseCount += 1;
        if (tool.id === 'yellow_tape') tapeCount += 1;
        if (tool.id === 'report_tablet') reportsCount += 1;
      }
      if (result.sound === 'success') soundEngine.playSuccess();
      else if (result.sound === 'warning') soundEngine.playWarning();
      else soundEngine.playPlace();

      overlays.showToast(
        result.message,
        result.pointsDelta > 0 ? 'success' : 'warning'
      );

      tournamentClient.emitEvent({
        type: 'hazard_controlled',
        zone,
        pointsDelta: delta,
        healthAfter: vitals.health,
        detail: result.message.slice(0, 120),
        isError: result.pointsDelta < 0
      });
    } else {
      soundEngine.playWarning();
      overlays.showToast(result.message, 'warning');
    }
  };

  const finishTurn = (): void => {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    const medals = evaluateUnlockedMedals({
      vitals,
      inspectedCount,
      rootCauseCount,
      tapeCount,
      rejectedUnsafeOrder,
      nightShift,
      officeChallengeSolved,
      reportsCount
    });
    for (const m of medals) {
      tournamentClient.emitEvent({
        type: 'medal_unlocked',
        pointsDelta: 0,
        healthAfter: vitals.health,
        detail: m,
        isError: false
      });
    }
    tournamentClient.emitEvent({
      type: 'turn_completed',
      pointsDelta: 0,
      healthAfter: vitals.health,
      isError: false
    });
    overlays.showTurnSummary(
      vitals.score,
      vitals.health,
      controlsApplied,
      vitals.fallsCount,
      medals,
      () => resetTurn(deltaStore.getSeed())
    );
  };

  const resetTurn = (newSeed: number): void => {
    facilityBuilt = false;
    vitals = createInitialVitals();
    replayBuffer.clear();
    npcs = createDefaultNpcs();
    inspectedCount = 0;
    controlsApplied = 0;
    rootCauseCount = 0;
    tapeCount = 0;
    reportsCount = 0;
    rejectedUnsafeOrder = false;
    officeChallengeSolved = false;
    triggeredChallenges.clear();
    radioTriggered = false;
    radioActive = false;
    fallStunSec = 0;
    currentMissionIdx = 0;
    playerState.x = FACILITY_SPAWN_POS[0];
    playerState.y = FACILITY_SPAWN_POS[1];
    playerState.z = FACILITY_SPAWN_POS[2];
    playerState.vx = 0;
    playerState.vy = 0;
    playerState.vz = 0;
    deltaStore.clearAll(newSeed, [...FACILITY_SPAWN_POS]);
    storage.scheduleSave(deltaStore.serialize());
    chunkStreamer.resetWorld(newSeed);
  };

  const touchControls = new TouchControls({
    onJump: () => inputManager.triggerJumpBuffer(),
    onInspect: handleInspect,
    onUseTool: handleUseTool,
    onAudioUnlock: () => soundEngine.unlock()
  });
  if (deviceProfile.isTouchDevice) {
    touchControls.setVisible(true);
  }

  const adminModal = new AdminPanelModal(tournamentClient, () => {
    // Return cleanly to start overlay
  });

  const hud = new HudOverlay(
    {
      onPlayClick: async (form?: JoinFormValues) => {
        soundEngine.unlock();
        if (form?.tournamentCode) {
          if (!form.consent) {
            overlays.showToast('Debes autorizar el registro (Ley 1581) para entrar al torneo.', 'warning');
            return;
          }
          const res = await tournamentClient.joinTournament({
            code: form.tournamentCode,
            workerName: form.workerName,
            area: form.area,
            device: form.mode,
            ley1581Consent: true
          });
          if (!res.ok) {
            overlays.showToast(res.error ?? 'No se pudo ingresar al torneo.', 'danger');
            return;
          }
          if (res.tournament) {
            nightShift = res.tournament.nightShift;
            if (nightShift) timeOfDay = 0.02;
          }
          overlays.showToast(`Conectado al torneo ${form.tournamentCode}`, 'success');
        }

        if (form?.mode === 'mobile') {
          touchControls.setVisible(true);
          hud.setPointerLocked(true);
        } else {
          touchControls.setVisible(false);
          inputManager.requestPointerLock();
        }
      },
      onResetWorld: (newSeed: number) => resetTurn(newSeed),
      onSlotClick: (slotIndex: number) => inputManager.setSelectedSlot(slotIndex),
      onOpenAdmin: () => void adminModal.show(),
      onFinishTurn: finishTurn
    },
    deltaStore.getSeed()
  );

  // Open admin panel directly if ?admin=1
  if (window.location.search.includes('admin=1')) {
    void adminModal.show();
  }

  window.__VOXEL_API__ = {
    breakBlockAt: async (wx, wy, wz) => {
      const targetId = worldStore.getWorldBlock(wx, wy, wz);
      if (!isBlockDestructible(targetId)) {
        return false;
      }
      const ok = applyWorldEdit(wx, wy, wz, BlockId.Air);
      if (ok) {
        await storage.flush();
      }
      return ok;
    },
    placeBlockAt: async (wx, wy, wz, id) => {
      const ok = applyWorldEdit(wx, wy, wz, id);
      if (ok) {
        await storage.flush();
      }
      return ok;
    },
    getBlockAt: (wx, wy, wz) => worldStore.getWorldBlock(wx, wy, wz),
    flushStorage: () => storage.flush(),
    setTimeOfDay: (t: number) => {
      timeOfDay = normalizeTimeOfDay(t);
    },
    getSstState: () => ({
      health: vitals.health,
      score: vitals.score,
      zone: getZoneAtPosition(Math.floor(playerState.x), Math.floor(playerState.z)),
      controlsApplied,
      fallsCount: vitals.fallsCount,
      touchVisible: touchControls.isVisible()
    }),
    inspectCurrent: handleInspect,
    useToolCurrent: handleUseTool
  };

  canvas.addEventListener('click', () => {
    soundEngine.unlock();
    if (!touchControls.isVisible() && !inputManager.isPointerLocked() && !overlays.hasOpenModal()) {
      inputManager.requestPointerLock();
    }
  });

  inputManager.attach(canvas, {
    onPointerLockChange: (locked) => {
      if (!touchControls.isVisible()) {
        hud.setPointerLocked(locked);
      }
    },
    onDebugToggle: () => hud.toggleDebug(),
    onPrimaryAction: handleUseTool,
    onSecondaryAction: handleInspect,
    onInspect: handleInspect
  });

  let lastTime = performance.now();
  let accumulator = 0;
  let smoothedFps = 60;
  let smoothedFrameMs = 16.6;

  window.__VOXEL_TELEMETRY__ = {
    ready: voxelRenderer.webglVersion === 2,
    webglVersion: voxelRenderer.webglVersion,
    rendererInfo: voxelRenderer.rendererInfo,
    fps: 60,
    frameTimeMs: 16.6,
    loadedChunks: 0,
    drawCalls: 0,
    triangles: 0,
    gpuGeometries: 0,
    playerPos: [playerState.x, playerState.y, playerState.z],
    targetedBlock: null
  };

  function frame(now: number): void {
    const rawDtSec = Math.max(0.0001, (now - lastTime) / 1000);
    const dtMs = rawDtSec * 1000;
    lastTime = now;

    const instantFps = 1000 / dtMs;
    smoothedFps = smoothedFps * 0.9 + instantFps * 0.1;
    smoothedFrameMs = smoothedFrameMs * 0.9 + dtMs * 0.1;

    chunkStreamer.update(playerState.x, playerState.z);
    ensureFacilityStamped();

    const touchSnap = touchControls.consumeSnapshot();
    if (touchSnap.lookDeltaYaw !== 0 || touchSnap.lookDeltaPitch !== 0) {
      inputManager.applyLookDelta(touchSnap.lookDeltaYaw, touchSnap.lookDeltaPitch);
    }

    if (
      facilityBuilt &&
      !overlays.hasOpenModal() &&
      worldStore.hasChunk(worldToChunkCoord(playerState.x), worldToChunkCoord(playerState.z))
    ) {
      if (fallStunSec > 0) {
        fallStunSec = Math.max(0, fallStunSec - rawDtSec);
        fallTiltRad = fallStunSec > 0 ? 0.45 : 0;
      } else {
        fallTiltRad = 0;
        const clampedDt = Math.min(rawDtSec, MAX_FRAME_DT);
        accumulator += clampedDt;
        inputManager.tickTimers(clampedDt);

        while (accumulator >= FIXED_DT) {
          const desktopSnap = inputManager.getSnapshot();
          const merged = mergeInputIntents(
            {
              forward: desktopSnap.forward,
              strafe: desktopSnap.strafe,
              jumpPressed: desktopSnap.jumpPressed,
              jumpBuffered: desktopSnap.jumpBuffered,
              sprint: desktopSnap.sprint
            },
            {
              forward: touchSnap.vector.y,
              strafe: touchSnap.vector.x,
              jumpPressed: touchSnap.jumpPressed,
              sprint: touchSnap.sprint
            }
          );

          const result = stepPlayerPhysics(
            playerState,
            {
              forward: merged.forward,
              strafe: merged.strafe,
              yaw: desktopSnap.yaw,
              jump: merged.jumpPressed || merged.jumpBuffered,
              sprint: merged.sprint
            },
            worldStore,
            FIXED_DT
          );

          if (result.jumped) {
            inputManager.consumeJumpBuffer();
            soundEngine.playJump();
          }
          if (result.landed) {
            soundEngine.playLand();
          }

          replayBuffer.push({
            t: now,
            x: playerState.x,
            y: playerState.y,
            z: playerState.z,
            yaw: desktopSnap.yaw,
            pitch: desktopSnap.pitch
          });

          // Surface traction check
          slipCooldownSec = Math.max(0, slipCooldownSec - FIXED_DT);
          const footEntry = floorStore.getAtFootPosition(playerState.x, playerState.y, playerState.z);
          const horizSpeed = Math.hypot(playerState.vx, playerState.vz);
          if (footEntry && slipCooldownSec === 0) {
            const tr = evaluateSurfaceTraction({
              entry: footEntry,
              horizontalSpeed: horizSpeed,
              isSprinting: merged.sprint,
              isCarryingBox: false,
              isUsingRadioWhileWalking: radioActive && horizSpeed > 0.5,
              isDarkZone: nightShift,
              roll: tractionRng.next()
            });

            if (tr.incidentType !== 'none') {
              slipCooldownSec = 3.5;
              fallStunSec = 1.6;
              soundEngine.playSlip();
              soundEngine.playFallThud();
              const injury = getInjuryForIncident(tr.incidentType, merged.sprint);
              const fallOutcome = applyPlayerFall(vitals, injury);
              const report = buildIncidentReport(
                merged.sprint ? 'Transitar corriendo sobre zona de riesgo' : 'Transitar sin verificar piso',
                tr.hazardLabel ?? 'Superficie peligrosa sin control',
                FLOOR_LAYER_META[footEntry.kind].controlHint,
                replayBuffer
              );
              tournamentClient.emitEvent({
                type: 'player_fall',
                zone: footEntry.zone,
                pointsDelta: -150,
                healthAfter: vitals.health,
                detail: tr.hazardLabel ?? 'Caída al mismo nivel',
                isError: true
              });
              if (document.pointerLockElement) {
                document.exitPointerLock?.();
              }
              overlays.showAccidentReport(injury, report, fallOutcome.gameOver, () => {
                if (fallOutcome.gameOver) {
                  finishTurn();
                } else if (!touchControls.isVisible()) {
                  inputManager.requestPointerLock();
                }
              });
            }
          }

          // Step NPCs
          const npcOutcome = stepNpcs(npcs, floorStore, FIXED_DT, npcRng);
          if (npcOutcome.fallenNpc) {
            vitals.npcFallsCount += 1;
            const penalty = npcOutcome.fallenNpc.hazardInspected ? -400 : -200;
            applyScoreDelta(vitals, penalty);
            soundEngine.playFallThud();
            overlays.showToast(
              npcOutcome.fallenNpc.hazardInspected
                ? `¡${npcOutcome.fallenNpc.name} cayó en un peligro que ya identificaste! (${penalty} pts)`
                : `¡${npcOutcome.fallenNpc.name} cayó en ${npcOutcome.fallenNpc.hazardLabel}! (${penalty} pts)`,
              'danger'
            );
            tournamentClient.emitEvent({
              type: 'npc_fall',
              pointsDelta: penalty,
              healthAfter: vitals.health,
              detail: npcOutcome.fallenNpc.hazardLabel,
              isError: true
            });
          }

          accumulator -= FIXED_DT;
        }
      }

      // Zone mission & challenge triggers
      const currentZone = getZoneAtPosition(Math.floor(playerState.x), Math.floor(playerState.z));
      const zoneMissionIdx = SST_MISSIONS.findIndex((m) => m.zone === currentZone);
      if (zoneMissionIdx >= 0) {
        currentMissionIdx = zoneMissionIdx;
        const mission = SST_MISSIONS[zoneMissionIdx]!;
        if (!triggeredChallenges.has(mission.challengeId) && currentZone !== 'induccion') {
          triggeredChallenges.add(mission.challengeId);
          const ch = getShuffledChallenge(mission.challengeId, deltaStore.getSeed());
          if (ch) {
            if (document.pointerLockElement) document.exitPointerLock?.();
            overlays.showDecisionChallenge(ch, (opt) => {
              const delta = applyScoreDelta(vitals, opt.pointsDelta);
              vitals.health = Math.max(0, Math.min(100, vitals.health + opt.healthDelta));
              if (opt.isCorrect) {
                soundEngine.playSuccess();
                if (mission.zone === 'oficina') officeChallengeSolved = true;
              } else {
                soundEngine.playWarning();
              }
              overlays.showToast(opt.feedback, opt.isCorrect ? 'success' : 'danger');
              tournamentClient.emitEvent({
                type: 'decision_answered',
                zone: mission.zone,
                pointsDelta: delta,
                healthAfter: vitals.health,
                detail: opt.isCorrect ? 'Procedimiento correcto' : ch.title,
                isError: !opt.isCorrect
              });
              if (!touchControls.isVisible()) inputManager.requestPointerLock();
            });
          }
        }
      }

      if (!radioTriggered && currentZone === 'bodega') {
        radioTriggered = true;
        radioActive = true;
        soundEngine.playRadio();
        overlays.showRadioMessage(
          RADIO_EVENTS[0]!,
          () => {
            radioActive = false;
            overlays.showToast('Recuerda priorizar la seguridad sobre el afán.', 'info');
          },
          () => {
            radioActive = false;
            rejectedUnsafeOrder = true;
            const gained = applyScoreDelta(vitals, 50);
            soundEngine.playSuccess();
            overlays.showToast(`¡Orden insegura rechazada! (+${gained} pts)`, 'success');
          }
        );
      }

      const movedDist = Math.hypot(
        playerState.x - lastSavedPos[0],
        playerState.y - lastSavedPos[1],
        playerState.z - lastSavedPos[2]
      );
      if (movedDist > 0.5) {
        lastSavedPos = [playerState.x, playerState.y, playerState.z];
        deltaStore.setPlayerPos(playerState.x, playerState.y, playerState.z);
        storage.scheduleSave(deltaStore.serialize());
      }
    }

    npcRenderer.sync(npcs);

    const snap = inputManager.getSnapshot();
    const eyeX = playerState.x;
    const eyeY = playerState.y + PLAYER_EYE_HEIGHT - (fallStunSec > 0 ? 0.9 : 0);
    const eyeZ = playerState.z;

    voxelRenderer.camera.position.set(eyeX, eyeY, eyeZ);
    voxelRenderer.camera.rotation.set(snap.pitch, snap.yaw, fallTiltRad, 'YXZ');

    if (!nightShift) {
      timeOfDay = normalizeTimeOfDay(timeOfDay + rawDtSec / DEFAULT_DAY_DURATION_SECONDS);
    }
    const dayNightState = evaluateDayNightCycle(timeOfDay);
    voxelRenderer.updateDayNight(dayNightState);

    const [dirX, dirY, dirZ] = getCameraForwardVector(snap.yaw, snap.pitch);
    currentHit = raycastVoxelDDA(worldStore, eyeX, eyeY, eyeZ, dirX, dirY, dirZ);
    if (currentHit) {
      blockHighlight.setTarget(currentHit.x, currentHit.y, currentHit.z);
    } else {
      blockHighlight.clearTarget();
    }

    voxelRenderer.render();

    const stats = voxelRenderer.getStats();
    window.__VOXEL_TELEMETRY__ = {
      ready: stats.webglVersion === 2,
      webglVersion: stats.webglVersion,
      rendererInfo: stats.rendererInfo,
      fps: Math.round(smoothedFps),
      frameTimeMs: Number(smoothedFrameMs.toFixed(2)),
      loadedChunks: worldStore.getLoadedChunkCount(),
      drawCalls: stats.drawCalls,
      triangles: stats.triangles,
      gpuGeometries: stats.gpuGeometries,
      playerPos: [
        Number(playerState.x.toFixed(2)),
        Number(playerState.y.toFixed(2)),
        Number(playerState.z.toFixed(2))
      ],
      targetedBlock: currentHit
        ? { x: currentHit.x, y: currentHit.y, z: currentHit.z, id: currentHit.id }
        : null
    };

    const currentZone = getZoneAtPosition(Math.floor(playerState.x), Math.floor(playerState.z));
    const activeMission = SST_MISSIONS[currentMissionIdx] ?? SST_MISSIONS[0]!;
    hud.update(window.__VOXEL_TELEMETRY__, snap.selectedSlot, now);
    hud.updateSstHud({
      health: vitals.health,
      score: vitals.score,
      multiplier: vitals.multiplier,
      zoneLabel: ZONE_NAMES[currentZone],
      missionTitle: activeMission.title,
      missionObjective: activeMission.objective,
      daysWithoutAccidents: vitals.daysWithoutAccidents
    });

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    void storage.flush();
    storage.close();
    hud.dispose();
    overlays.dispose();
    adminModal.dispose();
    touchControls.dispose();
    tournamentClient.dispose();
    inputManager.detach();
    soundEngine.dispose();
    blockHighlight.dispose();
    floorRenderer.dispose();
    npcRenderer.dispose();
    chunkStreamer.dispose();
    workerPool.dispose();
    voxelRenderer.dispose();
  });
}

void bootstrapEngine();
