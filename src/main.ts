import {
  FIXED_DT,
  MAX_FRAME_DT,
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
import { FLOOR_LAYER_META, FloorLayerStore, type FloorLayerEntry } from './core/floor-layers';
import { mergeInputIntents } from './core/input/intent';
import {
  buildCueForAction,
  createInitialInteractionState,
  getCarryMovementModifiers,
  type FeedbackCue,
  type InteractionActionId
} from './core/interaction/interaction-engine';
import { evaluateUnlockedMedals } from './core/medals/medals';
import { SST_MISSIONS, getShuffledChallenge } from './core/missions/mission-engine';
import { createDefaultNpcs, stepNpcs, validateNpcWaypoints } from './core/npc/npc-system';
import { isWalkableCell } from './core/npc/pathfinding';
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
import { SST_TOOLS, applySstToolInteractive } from './core/tools/tool-belt';
import { validateTapePerimeter } from './core/tools/tape-validator';
import type { GridCell } from './core/npc/pathfinding';
import { findSafeDepositRoute, type SafeDepositRoute } from './core/world/safe-pathfinder';
import { WorldStore } from './core/world-store';
import { AdminPanelModal } from './admin/admin-panel';
import { ChunkStreamer } from './game/chunk-streamer';
import { InputManager } from './game/input-manager';
import { TournamentClient } from './game/net/tournament-client';
import { SoundEngine } from './game/sound-engine';
import { WorldDeltaStore, WorldStorage } from './game/world-storage';
import { detectDeviceProfile } from './input/device-profile';
import { HapticsController } from './input/haptics';
import { TouchControls } from './input/touch-controls';
import { SpatialAudioController } from './audio/spatial-audio';
import { BlockHighlight } from './renderer/block-highlight';
import { DioramaCameraController } from './renderer/diorama-camera';
import { FacilityRenderer } from './renderer/facility-renderer';
import { FloorLayerRenderer } from './renderer/floor-layer-mesh';
import { ModelCache } from './renderer/model-cache';
import { NpcRenderer } from './renderer/npc-renderer';
import { ParticlePool } from './renderer/particle-pool';
import { PlayerRenderer } from './renderer/player-renderer';
import { SafePathRenderer } from './renderer/safe-path-renderer';
import { TapePerimeterRenderer } from './renderer/tape-perimeter-mesh';
import { VoxelRenderer } from './renderer/voxel-renderer';
import { HudOverlay, type JoinFormValues } from './ui/hud';
import { NpcSpeechBubbles } from './ui/npc-bubbles';
import { SstOverlays } from './ui/sst-overlays';
import { TabletViewfinder } from './ui/tablet-viewfinder';
import { WorkerPool } from './workers/worker-pool';

export const ENGINE_VERSION = '0.1.0';
export const SST_GAME_VERSION = '0.4.0-two-point';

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
  rotateCamera90: (step?: 1 | -1) => void;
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

interface CellTarget {
  readonly wx: number;
  readonly wy: number;
  readonly wz: number;
  readonly id: BlockId;
}

function findNearestFloorEntry(
  store: FloorLayerStore,
  px: number,
  pz: number,
  maxDist: number
): FloorLayerEntry | undefined {
  let best: FloorLayerEntry | undefined;
  let bestDist = maxDist;
  for (const entry of store.values()) {
    const d = Math.hypot(entry.wx + 0.5 - px, entry.wz + 0.5 - pz);
    if (d <= bestDist) {
      bestDist = d;
      best = entry;
    }
  }
  return best;
}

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

  const voxelRenderer = new VoxelRenderer(canvas, {
    renderDistance: deviceProfile.renderDistance,
    shadowMapSize: deviceProfile.shadowMapSize,
    enablePostProcessing: deviceProfile.tier === 'desktop',
    pixelRatioCap: deviceProfile.pixelRatioCap
  });

  const modelCache = new ModelCache();
  const facilityRenderer = new FacilityRenderer(voxelRenderer.scene, modelCache);
  const blockHighlight = new BlockHighlight(voxelRenderer.scene);
  const floorRenderer = new FloorLayerRenderer(voxelRenderer.scene, modelCache);
  const npcRenderer = new NpcRenderer(voxelRenderer.scene, modelCache);
  const playerRenderer = new PlayerRenderer(voxelRenderer.scene, modelCache);
  const particlePool = new ParticlePool(voxelRenderer.scene);
  const safePathRenderer = new SafePathRenderer();
  voxelRenderer.scene.add(safePathRenderer.group);
  const tapeRenderer = new TapePerimeterRenderer(voxelRenderer.scene);
  const dioramaCam = new DioramaCameraController(voxelRenderer.camera, FACILITY_FLOOR_Y + 1);

  voxelRenderer.registerShadowPassExclude(facilityRenderer.group);
  voxelRenderer.registerShadowPassExclude(npcRenderer.group);
  voxelRenderer.registerShadowPassExclude(playerRenderer.group);
  voxelRenderer.registerShadowPassExclude(floorRenderer.group);
  voxelRenderer.registerShadowPassExclude(safePathRenderer.group);
  voxelRenderer.registerShadowPassExclude(particlePool.points);
  voxelRenderer.registerShadowPassExclude(tapeRenderer.group);

  const worldStore = new WorldStore();
  const floorStore = new FloorLayerStore();
  const workerPool = new WorkerPool();
  const soundEngine = new SoundEngine();
  const spatialAudio = new SpatialAudioController(soundEngine);
  const haptics = new HapticsController();
  const interactionState = createInitialInteractionState();
  const inputManager = new InputManager();
  const tournamentClient = new TournamentClient();
  const overlays = new SstOverlays();
  const tabletViewfinder = new TabletViewfinder();
  const npcBubbles = new NpcSpeechBubbles();

  const chunkStreamer = new ChunkStreamer({
    worldStore,
    meshManager: voxelRenderer.meshManager,
    workerPool,
    renderDistance: deviceProfile.renderDistance,
    seed: deltaStore.getSeed(),
    deltaProvider: (cx, cz) => deltaStore.getChunkDeltas(cx, cz),
    maskFacilityForRender: true
  });

  const playerState = createPlayerState(
    FACILITY_SPAWN_POS[0],
    FACILITY_SPAWN_POS[1],
    FACILITY_SPAWN_POS[2]
  );
  dioramaCam.snapTo(playerState.x, playerState.y, playerState.z);

  let facilityBuilt = false;
  let nightShift = false;
  let hoveredCell: CellTarget | null = null;
  let walkTarget: { x: number; z: number } | null = null;
  let pendingAutoUseCell: { wx: number; wz: number } | null = null;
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
  let currentMissionIdx = 0;
  let slipCooldownSec = 0;
  let sprintDustTimer = 0;
  let activeTapePosts: GridCell[] = [];
  const reportedTargetKeys = new Set<string>();
  let activeSafeRoute: SafeDepositRoute | null = null;
  let lastRouteCellKey = '';
  let lastRouteCarryKey = '';

  const emitFeedback = (
    actionId: InteractionActionId,
    wx: number,
    wz: number,
    overrides: Partial<Omit<FeedbackCue, 'actionId'>> = {}
  ): void => {
    const cue = buildCueForAction(actionId, overrides);
    if (cue.pose !== 'none') {
      playerRenderer.triggerToolUse(cue.pose);
    }
    if (cue.particle !== 'none') {
      particlePool.emit(cue.particle, wx + 0.5, FACILITY_FLOOR_Y + 1, wz + 0.5);
    }
    if (cue.sound !== 'none') {
      spatialAudio.playAt(cue.sound, wx + 0.5, wz + 0.5);
    }
    if (cue.haptic !== 'none') {
      haptics.trigger(cue.haptic);
    }
  };

  const hasAdjacentDepositSpot = (tx: number, tz: number): boolean => {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const id = worldStore.getWorldBlock(tx + dx, FACILITY_FLOOR_Y + 1, tz + dz);
        if (
          id === BlockId.Shelf ||
          id === BlockId.BinWhite ||
          id === BlockId.BinBlack ||
          id === BlockId.BinGreen ||
          id === BlockId.BinRed
        ) {
          return true;
        }
      }
    }
    return false;
  };

  const getAdjacentBinColor = (tx: number, tz: number): 'white' | 'black' | 'green' | 'red' | null => {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const id = worldStore.getWorldBlock(tx + dx, FACILITY_FLOOR_Y + 1, tz + dz);
        if (id === BlockId.BinWhite) return 'white';
        if (id === BlockId.BinBlack) return 'black';
        if (id === BlockId.BinGreen) return 'green';
        if (id === BlockId.BinRed) return 'red';
      }
    }
    return null;
  };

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
    facilityRenderer.syncDestructibleProps(worldStore);
    return true;
  };

  const ensureFacilityStamped = (): void => {
    if (facilityBuilt) return;
    for (let cz = -1; cz <= 2; cz++) {
      for (let cx = -1; cx <= 2; cx++) {
        if (!worldStore.hasChunk(cx, cz)) {
          return;
        }
      }
    }
    buildCompanyFacility(worldStore, floorStore, deltaStore.getSeed(), nightShift);
    validateNpcWaypoints(worldStore, npcs);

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
    voxelRenderer.lightingRig.setNightShift(nightShift);
    void facilityRenderer.build(worldStore, nightShift);
    facilityBuilt = true;
  };

  const resolveInteractionCell = (): CellTarget => {
    if (hoveredCell) {
      const dist = Math.hypot(hoveredCell.wx + 0.5 - playerState.x, hoveredCell.wz + 0.5 - playerState.z);
      if (dist <= 3.6) {
        return hoveredCell;
      }
    }
    const nearEntry =
      floorStore.getAtFootPosition(playerState.x, playerState.y, playerState.z) ??
      findNearestFloorEntry(floorStore, playerState.x, playerState.z, 2.5);
    if (nearEntry) {
      const id = worldStore.getWorldBlock(nearEntry.wx, FACILITY_FLOOR_Y + 1, nearEntry.wz) as BlockId;
      return { wx: nearEntry.wx, wy: FACILITY_FLOOR_Y, wz: nearEntry.wz, id };
    }
    const [fwdX, fwdZ] = dioramaCam.getViewForwardXZ();
    const wx = Math.floor(playerState.x + fwdX * 0.9);
    const wz = Math.floor(playerState.z + fwdZ * 0.9);
    const id = worldStore.getWorldBlock(wx, FACILITY_FLOOR_Y + 1, wz) as BlockId;
    return { wx, wy: FACILITY_FLOOR_Y, wz, id };
  };

  const handleInspect = (): void => {
    if (overlays.hasOpenModal()) return;
    const cell = resolveInteractionCell();
    const entry =
      floorStore.getAt(cell.wx, FACILITY_FLOOR_Y, cell.wz) ??
      floorStore.getAtFootPosition(playerState.x, playerState.y, playerState.z) ??
      findNearestFloorEntry(floorStore, playerState.x, playerState.z, 2.5);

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
      interactionState.discoveredClues.add(`${entry.zone}:${entry.kind}`);
      dioramaCam.pulseInspect();
      emitFeedback('inspect', entry.wx, entry.wz);
      overlays.showInspectionCard(meta.label, meta.gtc45Level, meta.description, meta.controlHint);
      return;
    }

    const blockId = worldStore.getWorldBlock(cell.wx, FACILITY_FLOOR_Y + 1, cell.wz);
    const meta = getBlockMeta(blockId !== BlockId.Air ? blockId : worldStore.getWorldBlock(cell.wx, FACILITY_FLOOR_Y, cell.wz));
    dioramaCam.pulseInspect();
    emitFeedback('inspect', cell.wx, cell.wz, { particle: 'none' });
    overlays.showInspectionCard(
      meta.name,
      'IV',
      'Elemento de estructura o almacenamiento de la instalación.',
      'Verifica orden y limpieza alrededor.'
    );
  };

  const refreshSafeRoute = (force = false): void => {
    if (!facilityBuilt || interactionState.carrying === 'none') {
      if (activeSafeRoute !== null || lastRouteCarryKey !== '') {
        activeSafeRoute = null;
        lastRouteCellKey = '';
        lastRouteCarryKey = '';
        safePathRenderer.setRoute(null, FACILITY_FLOOR_Y);
        overlays.hideCarryGuide();
      }
      return;
    }

    const px = Math.floor(playerState.x);
    const pz = Math.floor(playerState.z);
    const cellKey = `${px},${pz}`;
    const carryKey = `${interactionState.carrying}|${interactionState.carryingTargetBin ?? ''}|${controlsApplied}`;
    if (!force && cellKey === lastRouteCellKey && carryKey === lastRouteCarryKey && activeSafeRoute) {
      return;
    }

    lastRouteCellKey = cellKey;
    lastRouteCarryKey = carryKey;
    activeSafeRoute = findSafeDepositRoute(
      playerState.x,
      playerState.z,
      interactionState.carrying,
      interactionState.carryingTargetBin,
      worldStore,
      floorStore,
      FACILITY_FLOOR_Y
    );
    safePathRenderer.setRoute(activeSafeRoute, FACILITY_FLOOR_Y);
    if (activeSafeRoute) {
      overlays.showCarryGuide(
        interactionState.carryingLabel ?? 'Objeto',
        activeSafeRoute.destinationLabel,
        activeSafeRoute.isAtDestination,
        () => {
          tryDropCarriedObject();
        }
      );
    } else {
      overlays.hideCarryGuide();
    }
  };

  const tryDropCarriedObject = (targetX?: number, targetZ?: number): boolean => {
    if (interactionState.carrying === 'none') return false;
    const tx = targetX ?? Math.floor(playerState.x);
    const tz = targetZ ?? Math.floor(playerState.z);
    const zone = getZoneAtPosition(tx, tz);

    if (interactionState.carrying === 'trash_bag') {
      const binColor = getAdjacentBinColor(tx, tz);
      const expected = interactionState.carryingTargetBin ?? 'black';
      const binNames: Record<'white' | 'black' | 'green' | 'red', string> = {
        white: 'Blanca (aprovechables/plástico)',
        black: 'Negra (no aprovechables)',
        green: 'Verde (orgánicos)',
        red: 'Roja (peligrosos/contaminados)'
      };
      if (binColor) {
        if (binColor === expected) {
          interactionState.carrying = 'none';
          interactionState.carryingLabel = null;
          interactionState.carryingTargetBin = null;
          const gained = applyScoreDelta(vitals, 60);
          controlsApplied += 1;
          emitFeedback('hand', tx, tz, { sound: 'success', haptic: 'confirm', particle: 'success_sparkle' });
          overlays.showToast(`¡Residuo clasificado en caneca ${binNames[binColor]}! (+${gained} pts).`, 'success');
          refreshSafeRoute(true);
          return true;
        }
        applyScoreDelta(vitals, -15);
        emitFeedback('hand', tx, tz, { sound: 'warning', haptic: 'warning', particle: 'warning_puff' });
        overlays.showToast(
          `¡Caneca equivocada! Este residuo va en la caneca ${binNames[expected]} (Res. 2184) (-15 pts).`,
          'danger'
        );
        return false;
      }
      emitFeedback('hand', tx, tz, { sound: 'warning', haptic: 'warning', particle: 'none' });
      overlays.showToast(`Sigue la ruta verde hasta la caneca ${binNames[expected]} y presiona F.`, 'info');
      return false;
    }

    if (hasAdjacentDepositSpot(tx, tz)) {
      interactionState.carrying = 'none';
      interactionState.carryingLabel = null;
      const gained = applyScoreDelta(vitals, 60);
      controlsApplied += 1;
      emitFeedback('hand', tx, tz, { sound: 'success', haptic: 'confirm', particle: 'success_sparkle' });
      overlays.showToast(`Carga almacenada de forma segura en estantería (+${gained} pts).`, 'success');
      tournamentClient.emitEvent({
        type: 'hazard_controlled',
        zone,
        pointsDelta: gained,
        healthAfter: vitals.health,
        detail: 'Carga ubicada en estantería',
        isError: false
      });
      refreshSafeRoute(true);
      return true;
    }

    emitFeedback('hand', tx, tz, { sound: 'warning', haptic: 'warning', particle: 'none' });
    overlays.showToast('Sigue la ruta verde hasta una estantería segura y presiona F para dejarla.', 'info');
    return false;
  };

  const applyToolAtCell = (tx: number, tz: number): void => {
    const snap = inputManager.getSnapshot();
    const tool = SST_TOOLS[snap.selectedSlot] ?? SST_TOOLS[0]!;
    const zone = getZoneAtPosition(tx, tz);
    const frontBlockId = worldStore.getWorldBlock(tx, FACILITY_FLOOR_Y + 1, tz);

    if (
      interactionState.carrying !== 'none' &&
      (tool.id === 'hand' ||
        frontBlockId === BlockId.Shelf ||
        frontBlockId === BlockId.BinWhite ||
        frontBlockId === BlockId.BinBlack ||
        frontBlockId === BlockId.BinGreen ||
        frontBlockId === BlockId.BinRed)
    ) {
      tryDropCarriedObject(tx, tz);
      return;
    }

    if (tool.id === 'hand') {
      const floorItem = floorStore.getAt(tx, FACILITY_FLOOR_Y, tz);
      if (
        floorItem &&
        (floorItem.kind === 'plastic_wrap' ||
          floorItem.kind === 'loose_trash' ||
          floorItem.kind === 'metal_shavings')
      ) {
        floorStore.deleteAt(tx, FACILITY_FLOOR_Y, tz);
        floorRenderer.sync(floorStore);
        interactionState.carrying = 'trash_bag';
        interactionState.carryingLabel = FLOOR_LAYER_META[floorItem.kind].label;
        interactionState.carryingTargetBin =
          floorItem.kind === 'plastic_wrap'
            ? 'white'
            : floorItem.kind === 'metal_shavings'
              ? 'red'
              : 'black';
        slipCooldownSec = Math.max(slipCooldownSec, 1.2);
        const gained = applyScoreDelta(vitals, 40);
        emitFeedback('hand', tx, tz, { sound: 'place', haptic: 'confirm', particle: 'success_sparkle' });
        overlays.showToast(
          `Residuo recogido (+${gained} pts). Sigue la ruta verde hacia la caneca y presiona F al llegar.`,
          'success'
        );
        refreshSafeRoute(true);
        return;
      }
    }

    if (
      tool.id === 'hand' &&
      (frontBlockId === BlockId.CardboardBox || frontBlockId === BlockId.HazardCrate)
    ) {
      if (applyWorldEdit(tx, FACILITY_FLOOR_Y + 1, tz, BlockId.Air)) {
        interactionState.carrying = frontBlockId === BlockId.HazardCrate ? 'hazard_crate' : 'box';
        interactionState.carryingLabel = frontBlockId === BlockId.HazardCrate ? 'Estiba peligrosa' : 'Caja de pasillo';
        slipCooldownSec = Math.max(slipCooldownSec, 1.2);
        const gained = applyScoreDelta(vitals, 40);
        emitFeedback('hand', tx, tz, { sound: 'break', haptic: 'confirm', particle: 'success_sparkle' });
        overlays.showToast(
          `Objeto recogido (+${gained} pts). Sigue la ruta verde hacia la estantería y presiona F al llegar.`,
          'success'
        );
        refreshSafeRoute(true);
      }
      return;
    }

    if (tool.id === 'yellow_tape') {
      const first = activeTapePosts[0];
      if (
        first &&
        activeTapePosts.length >= 3 &&
        Math.hypot(tx - first.x, tz - first.z) <= 1.2
      ) {
        const validation = validateTapePerimeter(
          activeTapePosts,
          worldStore,
          floorStore,
          FACILITY_FLOOR_Y,
          true
        );
        tapeRenderer.addCompletedLoop({ posts: [...activeTapePosts], valid: validation.valid }, FACILITY_FLOOR_Y);
        activeTapePosts = [];
        if (validation.valid) {
          for (const pc of validation.perimeterCells) {
            if (!floorStore.getAt(pc.x, FACILITY_FLOOR_Y, pc.z)) {
              floorStore.set({
                id: `tape-${pc.x}-${FACILITY_FLOOR_Y}-${pc.z}`,
                wx: pc.x,
                wy: FACILITY_FLOOR_Y,
                wz: pc.z,
                kind: 'yellow_tape',
                inspected: true,
                controlled: true,
                sourceControlled: true,
                hasWetSign: false,
                zone
              });
            }
          }
          floorRenderer.sync(floorStore);
          const pts = 60 + validation.enclosedHazardsCount * 20;
          const gained = applyScoreDelta(vitals, pts);
          controlsApplied += 1;
          tapeCount += 1;
          emitFeedback('yellow_tape', tx, tz, { sound: 'success', haptic: 'confirm', particle: 'success_sparkle' });
          overlays.showToast(`${validation.message} (+${gained} pts).`, 'success');
        } else {
          applyScoreDelta(vitals, -10);
          emitFeedback('yellow_tape', tx, tz, { sound: 'warning', haptic: 'warning', particle: 'warning_puff' });
          overlays.showToast(`${validation.message} (-10 pts).`, 'danger');
        }
      } else {
        activeTapePosts = [...activeTapePosts, { x: tx, z: tz }];
        emitFeedback('yellow_tape', tx, tz, { sound: 'tape_snap', haptic: 'tap', particle: 'none' });
        overlays.showToast(
          activeTapePosts.length < 3
            ? `Poste ${activeTapePosts.length} colocado. Coloca al menos 3 postes y vuelve al primero.`
            : `Poste ${activeTapePosts.length} colocado. Vuelve al primer poste para cerrar la cinta 5S.`,
          'info'
        );
      }
      return;
    }

    const upperBlockId = worldStore.getWorldBlock(tx, FACILITY_FLOOR_Y + 2, tz);
    if (tool.id === 'report_tablet') {
      const reportKey = `${tx},${tz}`;
      if (reportedTargetKeys.has(reportKey)) {
        emitFeedback('report_tablet', tx, tz, { sound: 'warning', haptic: 'warning', particle: 'none' });
        overlays.showToast('Este punto ya fue fotografiado y reportado en el turno.', 'info');
        return;
      }
      if (frontBlockId === BlockId.LuminaireOff || upperBlockId === BlockId.LuminaireOff) {
        reportedTargetKeys.add(reportKey);
        tabletViewfinder.captureThumbnail(canvas);
        const gained = applyScoreDelta(vitals, 40);
        reportsCount += 1;
        emitFeedback('report_tablet', tx, tz, { sound: 'success', haptic: 'confirm' });
        overlays.showToast(`Foto y reporte enviado: luminaria fundida (+${gained} pts).`, 'success');
        return;
      }
      const floorItem = floorStore.getAt(tx, FACILITY_FLOOR_Y, tz);
      if (floorItem && !floorItem.controlled) {
        reportedTargetKeys.add(reportKey);
        tabletViewfinder.captureThumbnail(canvas);
        floorItem.inspected = true;
        const gained = applyScoreDelta(vitals, 35);
        reportsCount += 1;
        emitFeedback('report_tablet', tx, tz, { sound: 'success', haptic: 'confirm' });
        overlays.showToast(`Foto y reporte enviado a SST (+${gained} pts).`, 'success');
        return;
      }
    }

    const result = applySstToolInteractive(
      tool.id,
      floorStore,
      tx,
      FACILITY_FLOOR_Y,
      tz,
      zone,
      interactionState.mopCondition
    );
    // If cable_cover was applied cleanly, also cover up to 2 adjacent connected cables/hoses
    if (tool.id === 'cable_cover' && result.applied) {
      let extraCovered = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (extraCovered >= 2) break;
        const adj = floorStore.getAt(tx + dx, FACILITY_FLOOR_Y, tz + dz);
        if (adj && (adj.kind === 'loose_cable' || adj.kind === 'air_hose')) {
          adj.kind = 'cable_cover';
          adj.controlled = true;
          extraCovered += 1;
        }
      }
    }
    floorRenderer.sync(floorStore);
    if (result.nextMopCondition) {
      interactionState.mopCondition = result.nextMopCondition;
    }
    if (result.healthDelta && result.healthDelta !== 0) {
      vitals.health = Math.max(0, Math.min(100, vitals.health + result.healthDelta));
    }
    if (result.applied) {
      const delta = applyScoreDelta(vitals, result.pointsDelta);
      if (result.hazardResolvedId) {
        controlsApplied += 1;
        if (result.controlLevel === 'root_cause') rootCauseCount += 1;
        if (tool.id === 'report_tablet') reportsCount += 1;
      } else if (result.pointsDelta > 0 && tool.id !== 'mop' && tool.id !== 'spill_kit') {
        controlsApplied += 1;
        if (tool.id === 'report_tablet') reportsCount += 1;
      }
      emitFeedback(tool.id, tx, tz, {
        sound:
          result.sound === 'success'
            ? 'success'
            : result.sound === 'warning'
              ? 'warning'
              : tool.id === 'mop'
                ? 'mop_swish'
                : tool.id === 'spill_kit'
                  ? 'granules'
                  : tool.id === 'cable_cover'
                    ? 'metal_snap'
                    : 'place',
        haptic: result.pointsDelta < 0 ? 'warning' : 'confirm',
        particle:
          result.pointsDelta < 0
            ? 'warning_puff'
            : tool.id === 'mop'
              ? 'water_splash'
              : tool.id === 'spill_kit'
                ? 'oil_granules'
                : tool.id === 'cable_cover'
                  ? 'spark'
                  : 'success_sparkle'
      });

      const fullMsg = result.whyReason
        ? `${result.message} ${result.whyReason}${result.extraTask ? ` Tarea: ${result.extraTask}` : ''}`
        : result.message;
      overlays.showToast(fullMsg, result.pointsDelta < 0 ? 'danger' : result.pointsDelta > 0 ? 'success' : 'warning');
      tournamentClient.emitEvent({
        type: 'hazard_controlled',
        zone,
        pointsDelta: delta,
        healthAfter: vitals.health,
        detail: result.message.slice(0, 120),
        isError: result.pointsDelta < 0
      });
    } else {
      emitFeedback(tool.id, tx, tz, { sound: 'warning', haptic: 'warning', particle: 'none' });
      overlays.showToast(result.message, 'warning');
    }
  };

  const handleUseTool = (): void => {
    if (overlays.hasOpenModal() || fallStunSec > 0) return;
    const cell = resolveInteractionCell();
    applyToolAtCell(cell.wx, cell.wz);
  };

  const handlePrimaryPointer = (clientX: number | null, clientY: number | null): void => {
    if (overlays.hasOpenModal() || fallStunSec > 0) return;
    if (clientX === null || clientY === null) {
      handleUseTool();
      return;
    }
    const picked = dioramaCam.pickFloorCell(clientX, clientY, window.innerWidth, window.innerHeight);
    if (!picked) {
      handleUseTool();
      return;
    }

    const dist = Math.hypot(picked.wx + 0.5 - playerState.x, picked.wz + 0.5 - playerState.z);
    const exactHazard = floorStore.getAt(picked.wx, FACILITY_FLOOR_Y, picked.wz);
    const nearHazard = exactHazard ?? findNearestFloorEntry(floorStore, picked.x, picked.z, 1.15);
    const frontId = worldStore.getWorldBlock(picked.wx, FACILITY_FLOOR_Y + 1, picked.wz);
    const isDestructibleObstacle =
      frontId === BlockId.CardboardBox || frontId === BlockId.HazardCrate;

    if (nearHazard) {
      const hDist = Math.hypot(nearHazard.wx + 0.5 - playerState.x, nearHazard.wz + 0.5 - playerState.z);
      if (hDist <= 3.8) {
        pendingAutoUseCell = null;
        applyToolAtCell(nearHazard.wx, nearHazard.wz);
        return;
      }
      pendingAutoUseCell = { wx: nearHazard.wx, wz: nearHazard.wz };
      walkTarget = { x: nearHazard.wx + 0.5, z: nearHazard.wz + 0.5 };
      return;
    }

    const isDepositBlock =
      interactionState.carrying !== 'none' &&
      (frontId === BlockId.Shelf ||
        frontId === BlockId.BinWhite ||
        frontId === BlockId.BinBlack ||
        frontId === BlockId.BinGreen ||
        frontId === BlockId.BinRed);

    if (isDestructibleObstacle || isDepositBlock) {
      if (dist <= 3.8) {
        pendingAutoUseCell = null;
        applyToolAtCell(picked.wx, picked.wz);
        return;
      }
      pendingAutoUseCell = { wx: picked.wx, wz: picked.wz };
      walkTarget = { x: picked.wx + 0.5, z: picked.wz + 0.5 };
      return;
    }

    pendingAutoUseCell = null;
    if (isWalkableCell(worldStore, picked.wx, picked.wz, FACILITY_FLOOR_Y)) {
      walkTarget = { x: picked.wx + 0.5, z: picked.wz + 0.5 };
    } else if (dist <= 3.6) {
      applyToolAtCell(picked.wx, picked.wz);
    }
  };

  const finishTurn = (): void => {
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
    inputManager.setSessionActive(false);
    hud.setPointerLocked(true);
  };

  const resetTurn = (newSeed: number): void => {
    interactionState.carrying = 'none';
    interactionState.carryingLabel = null;
    interactionState.mopCondition = 'clean';
    interactionState.discoveredClues.clear();
    activeTapePosts = [];
    reportedTargetKeys.clear();
    tapeRenderer.clearAll();
    tabletViewfinder.setActive(false);
    facilityBuilt = false;
    walkTarget = null;
    pendingAutoUseCell = null;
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
    dioramaCam.snapTo(playerState.x, playerState.y, playerState.z);
    deltaStore.clearAll(newSeed, [...FACILITY_SPAWN_POS]);
    storage.scheduleSave(deltaStore.serialize());
    chunkStreamer.resetWorld(newSeed);
  };

  const touchControls = new TouchControls({
    onJump: () => inputManager.triggerJumpBuffer(),
    onInspect: handleInspect,
    onUseTool: handleUseTool,
    onRotateCamera: () => {
      dioramaCam.rotate90(1);
      emitFeedback('rotate', playerState.x, playerState.z, { particle: 'none', pose: 'none' });
    },
    onFloorTap: (cx, cy) => handlePrimaryPointer(cx, cy),
    onAudioUnlock: () => soundEngine.unlock()
  });
  if (deviceProfile.isTouchDevice) {
    touchControls.setVisible(true);
  }

  const adminModal = new AdminPanelModal(tournamentClient, () => {});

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
            voxelRenderer.lightingRig.setNightShift(nightShift);
            if (nightShift) timeOfDay = 0.02;
          }
          overlays.showToast(`Conectado al torneo ${form.tournamentCode}`, 'success');
        }

        if (form?.mode === 'mobile') {
          touchControls.setVisible(true);
          hud.setPointerLocked(true);
        } else {
          touchControls.setVisible(false);
          inputManager.setSessionActive(true);
        }
      },
      onResetWorld: (newSeed: number) => resetTurn(newSeed),
      onSlotClick: (slotIndex: number) => inputManager.setSelectedSlot(slotIndex),
      onOpenAdmin: () => void adminModal.show(),
      onFinishTurn: () => {
        const openHazards = Array.from(floorStore.values()).filter((e) => !e.controlled).length;
        if (openHazards > 0) {
          overlays.showFinishConfirm(openHazards, finishTurn);
        } else {
          finishTurn();
        }
      },
      onRotateView: () => {
        dioramaCam.rotate90(1);
        emitFeedback('rotate', playerState.x, playerState.z, { particle: 'none', pose: 'none' });
      }
    },
    deltaStore.getSeed()
  );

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
    useToolCurrent: handleUseTool,
    rotateCamera90: (step = 1) => dioramaCam.rotate90(step)
  };

  inputManager.attach(canvas, {
    onPointerLockChange: (active) => {
      if (!touchControls.isVisible()) {
        hud.setPointerLocked(active || overlays.hasOpenModal());
      }
    },
    onDebugToggle: () => hud.toggleDebug(),
    onPrimaryAction: () => {
      soundEngine.unlock();
      const s = inputManager.getSnapshot();
      handlePrimaryPointer(s.pointerX, s.pointerY);
    },
    onSecondaryAction: () => {
      soundEngine.unlock();
      handleInspect();
    },
    onInspect: handleInspect,
    onDropCarried: () => {
      if (!overlays.hasOpenModal()) {
        soundEngine.unlock();
        tryDropCarriedObject();
      }
    },
    onRotateCamera: (step) => {
      dioramaCam.rotate90(step);
      emitFeedback('rotate', playerState.x, playerState.z, { particle: 'none', pose: 'none' });
    },
    onZoom: (deltaY) => dioramaCam.zoomBy(deltaY),
    onPauseToggle: () => {
      if (!overlays.hasOpenModal() && !touchControls.isVisible()) {
        inputManager.setSessionActive(!inputManager.isSessionActive());
      }
    }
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
    const camYaw = dioramaCam.getMovementYaw();

    if (
      facilityBuilt &&
      !overlays.hasOpenModal() &&
      worldStore.hasChunk(worldToChunkCoord(playerState.x), worldToChunkCoord(playerState.z))
    ) {
      if (fallStunSec > 0) {
        fallStunSec = Math.max(0, fallStunSec - rawDtSec);
        walkTarget = null;
      } else {
        const clampedDt = Math.min(rawDtSec, MAX_FRAME_DT);
        accumulator += clampedDt;
        inputManager.tickTimers(clampedDt);

        while (accumulator >= FIXED_DT) {
          const desktopSnap = inputManager.getSnapshot();
          const hasManualMove =
            desktopSnap.forward !== 0 ||
            desktopSnap.strafe !== 0 ||
            touchSnap.vector.magnitude > 0.05;

          if (hasManualMove) {
            walkTarget = null;
            pendingAutoUseCell = null;
          }

          if (pendingAutoUseCell) {
            const pDist = Math.hypot(
              pendingAutoUseCell.wx + 0.5 - playerState.x,
              pendingAutoUseCell.wz + 0.5 - playerState.z
            );
            if (pDist <= 2.2) {
              const target = pendingAutoUseCell;
              pendingAutoUseCell = null;
              walkTarget = null;
              applyToolAtCell(target.wx, target.wz);
            }
          }

          let autoForward = 0;
          let autoStrafe = 0;
          if (!hasManualMove && walkTarget) {
            const dx = walkTarget.x - playerState.x;
            const dz = walkTarget.z - playerState.z;
            const d = Math.hypot(dx, dz);
            if (d < 0.35) {
              walkTarget = null;
            } else {
              const sinYaw = Math.sin(camYaw);
              const cosYaw = Math.cos(camYaw);
              const nx = dx / d;
              const nz = dz / d;
              autoForward = nx * -sinYaw + nz * -cosYaw;
              autoStrafe = nx * cosYaw + nz * -sinYaw;
            }
          }

          const merged = mergeInputIntents(
            {
              forward: desktopSnap.forward !== 0 ? desktopSnap.forward : autoForward,
              strafe: desktopSnap.strafe !== 0 ? desktopSnap.strafe : autoStrafe,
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

          const carryMods = getCarryMovementModifiers(interactionState);
          const result = stepPlayerPhysics(
            playerState,
            {
              forward: merged.forward * carryMods.speedMultiplier,
              strafe: merged.strafe * carryMods.speedMultiplier,
              yaw: camYaw,
              jump: carryMods.canJump && (merged.jumpPressed || merged.jumpBuffered),
              sprint: carryMods.canSprint && merged.sprint
            },
            worldStore,
            FIXED_DT
          );

          if (result.jumped) {
            inputManager.consumeJumpBuffer();
            playerRenderer.triggerJumpSquash(false);
            particlePool.emit('sprint_dust', playerState.x, playerState.y, playerState.z);
            spatialAudio.playAt('jump', playerState.x, playerState.z);
            haptics.trigger('tap');
            const jumpOverHazard = floorStore.getAtFootPosition(playerState.x, playerState.y, playerState.z);
            if (jumpOverHazard && !jumpOverHazard.controlled) {
              applyScoreDelta(vitals, -10);
              particlePool.emit('warning_puff', playerState.x, playerState.y, playerState.z);
              haptics.trigger('warning');
              overlays.showToast('¡Acto inseguro! Saltar sobre un peligro sin controlarlo (-10 pts).', 'warning');
            }
          }
          if (result.landed) {
            playerRenderer.triggerJumpSquash(true);
            particlePool.emit('sprint_dust', playerState.x, playerState.y, playerState.z);
            spatialAudio.playAt('land', playerState.x, playerState.z);
          }

          replayBuffer.push({
            t: now,
            x: playerState.x,
            y: playerState.y,
            z: playerState.z,
            yaw: camYaw,
            pitch: -0.75
          });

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
              walkTarget = null;
              dioramaCam.triggerImpact(0.38, 0.5);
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
              overlays.showAccidentReport(injury, report, fallOutcome.gameOver, () => {
                if (fallOutcome.gameOver) {
                  finishTurn();
                } else if (!touchControls.isVisible()) {
                  inputManager.setSessionActive(true);
                }
              });
              inputManager.setSessionActive(false);
              hud.setPointerLocked(true);
            }
          }

          // Deterministic A* NPC navigation without clipping walls/shelves
          const npcOutcome = stepNpcs(npcs, floorStore, FIXED_DT, npcRng, worldStore);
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

      const currentZone = getZoneAtPosition(Math.floor(playerState.x), Math.floor(playerState.z));
      const zoneMissionIdx = SST_MISSIONS.findIndex((m) => m.zone === currentZone);
      if (zoneMissionIdx >= 0) {
        currentMissionIdx = zoneMissionIdx;
        const mission = SST_MISSIONS[zoneMissionIdx]!;
        if (!triggeredChallenges.has(mission.challengeId) && currentZone !== 'induccion') {
          triggeredChallenges.add(mission.challengeId);
          const ch = getShuffledChallenge(mission.challengeId, deltaStore.getSeed());
          if (ch) {
            overlays.showDecisionChallenge(
              ch,
              (opt, evidenceBonusApplied) => {
                const rawPts = evidenceBonusApplied ? Math.round(opt.pointsDelta * 1.25) : opt.pointsDelta;
                const delta = applyScoreDelta(vitals, rawPts);
                vitals.health = Math.max(0, Math.min(100, vitals.health + opt.healthDelta));
                if (opt.isCorrect) {
                  soundEngine.playSuccess();
                  if (mission.zone === 'oficina') officeChallengeSolved = true;
                } else {
                  soundEngine.playWarning();
                }
                overlays.showToast(
                  evidenceBonusApplied ? `${opt.feedback} (Bono evidencia ×1.25)` : opt.feedback,
                  opt.isCorrect ? 'success' : 'danger'
                );
                tournamentClient.emitEvent({
                  type: 'decision_answered',
                  zone: mission.zone,
                  pointsDelta: delta,
                  healthAfter: vitals.health,
                  detail: opt.isCorrect ? 'Procedimiento correcto' : ch.title,
                  isError: !opt.isCorrect
                });
                if (!touchControls.isVisible()) inputManager.setSessionActive(true);
              },
              interactionState.discoveredClues
            );
            inputManager.setSessionActive(false);
            hud.setPointerLocked(true);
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

    const snap = inputManager.getSnapshot();
    const activeToolMeta = SST_TOOLS[snap.selectedSlot] ?? SST_TOOLS[0]!;
    if (interactionState.activeTool === 'yellow_tape' && activeToolMeta.id !== 'yellow_tape' && activeTapePosts.length > 0) {
      activeTapePosts = [];
    }
    interactionState.activeTool = activeToolMeta.id;
    tabletViewfinder.setActive(activeToolMeta.id === 'report_tablet' && !overlays.hasOpenModal());
    const isSprintingNow = (snap.sprint || touchSnap.sprint) && getCarryMovementModifiers(interactionState).canSprint;

    spatialAudio.setListener(playerState.x, playerState.z, camYaw);
    dioramaCam.update(playerState.x, playerState.y, playerState.z, rawDtSec);
    const [fwdX, fwdZ] = dioramaCam.getViewForwardXZ();
    facilityRenderer.updateCutaway(playerState.x, playerState.z, fwdX, fwdZ);

    playerRenderer.setToolVisualState(
      interactionState.activeTool,
      interactionState.carrying,
      interactionState.mopCondition
    );
    playerRenderer.sync(
      playerState.x,
      playerState.y,
      playerState.z,
      playerState.vx,
      playerState.vz,
      playerState.onGround,
      isSprintingNow,
      fallStunSec > 0,
      rawDtSec
    );
    if (isSprintingNow && playerState.onGround && Math.hypot(playerState.vx, playerState.vz) > 1.5) {
      sprintDustTimer += rawDtSec;
      if (sprintDustTimer >= 0.18) {
        sprintDustTimer = 0;
        particlePool.emit('sprint_dust', playerState.x, playerState.y, playerState.z);
      }
    } else {
      sprintDustTimer = 0;
    }
    particlePool.update(rawDtSec);
    refreshSafeRoute();
    safePathRenderer.update(now / 1000);
    npcRenderer.sync(npcs, rawDtSec);
    floorRenderer.update(rawDtSec);

    if (!nightShift) {
      timeOfDay = normalizeTimeOfDay(timeOfDay + rawDtSec / DEFAULT_DAY_DURATION_SECONDS);
    }
    voxelRenderer.setFocusPosition(playerState.x, playerState.y, playerState.z);
    const dayNightState = evaluateDayNightCycle(timeOfDay);
    voxelRenderer.updateDayNight(dayNightState);

    // Highlight hovered floor cell or nearby interactive hazard
    hoveredCell = null;
    if (snap.pointerX !== null && snap.pointerY !== null) {
      const picked = dioramaCam.pickFloorCell(
        snap.pointerX,
        snap.pointerY,
        window.innerWidth,
        window.innerHeight
      );
      if (picked && picked.wx >= -14 && picked.wx <= 40 && picked.wz >= -12 && picked.wz <= 32) {
        const blockId = worldStore.getWorldBlock(picked.wx, FACILITY_FLOOR_Y + 1, picked.wz) as BlockId;
        hoveredCell = { wx: picked.wx, wy: FACILITY_FLOOR_Y, wz: picked.wz, id: blockId };
      }
    }

    const activeCell = resolveInteractionCell();
    blockHighlight.setTarget(activeCell.wx, FACILITY_FLOOR_Y, activeCell.wz);
    floorRenderer.setHoverPreview(activeCell.wx, FACILITY_FLOOR_Y, activeCell.wz, interactionState.activeTool);
    tapeRenderer.syncActive(
      activeTapePosts,
      hoveredCell ? { x: hoveredCell.wx, z: hoveredCell.wz } : { x: activeCell.wx, z: activeCell.wz },
      FACILITY_FLOOR_Y,
      interactionState.activeTool === 'yellow_tape'
    );

    voxelRenderer.render();
    npcBubbles.update(
      npcs,
      floorStore,
      voxelRenderer.camera,
      window.innerWidth,
      window.innerHeight,
      overlays.hasOpenModal()
    );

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
      targetedBlock: { x: activeCell.wx, y: activeCell.wy, z: activeCell.wz, id: activeCell.id }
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
    tabletViewfinder.dispose();
    npcBubbles.dispose();
    adminModal.dispose();
    touchControls.dispose();
    tournamentClient.dispose();
    inputManager.detach();
    soundEngine.dispose();
    blockHighlight.dispose();
    floorRenderer.dispose();
    npcRenderer.dispose();
    playerRenderer.dispose();
    particlePool.dispose();
    tapeRenderer.dispose();
    facilityRenderer.dispose();
    modelCache.dispose();
    chunkStreamer.dispose();
    workerPool.dispose();
    voxelRenderer.dispose();
  });
}

void bootstrapEngine();
