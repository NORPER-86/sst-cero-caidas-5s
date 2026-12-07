import { worldToChunkCoord } from '../core/coords';
import { SST_TOOLS } from '../core/tools/tool-belt';
import type { VoxelTelemetry } from '../main';
import './styles.css';

export interface JoinFormValues {
  readonly workerName: string;
  readonly area: string;
  readonly tournamentCode: string;
  readonly mode: 'pc' | 'mobile';
  readonly consent: boolean;
}

export interface HudCallbacks {
  onPlayClick: (form?: JoinFormValues) => void;
  onResetWorld: (newSeed: number) => void;
  onSlotClick?: (slotIndex: number) => void;
  onOpenAdmin?: () => void;
  onFinishTurn?: () => void;
  onRotateView?: () => void;
}

export interface SstHudState {
  readonly health: number;
  readonly score: number;
  readonly multiplier: number;
  readonly zoneLabel: string;
  readonly missionTitle: string;
  readonly missionObjective: string;
  readonly daysWithoutAccidents: number;
}

export class HudOverlay {
  private readonly root: HTMLDivElement;
  private readonly debugEl: HTMLDivElement;
  private readonly pauseEl: HTMLDivElement;
  private readonly selectedLabelEl: HTMLDivElement;
  private readonly slotEls: HTMLDivElement[] = [];
  private readonly seedInput: HTMLInputElement;

  private readonly healthFillEl: HTMLDivElement;
  private readonly healthTextEl: HTMLSpanElement;
  private readonly scoreTextEl: HTMLSpanElement;
  private readonly zoneTextEl: HTMLSpanElement;
  private readonly missionTitleEl: HTMLDivElement;
  private readonly missionObjEl: HTMLDivElement;
  private readonly daysTextEl: HTMLSpanElement;

  private readonly workerInput: HTMLInputElement;
  private readonly areaInput: HTMLInputElement;
  private readonly codeInput: HTMLInputElement;
  private readonly consentCheck: HTMLInputElement;

  private debugVisible = false;
  private lastDebugUpdateMs = 0;

  constructor(private readonly callbacks: HudCallbacks, initialSeed: number) {
    this.root = document.createElement('div');
    this.root.id = 'voxel-hud';

    const crosshair = document.createElement('div');
    crosshair.className = 'hud-crosshair';
    this.root.appendChild(crosshair);

    // Top SST Status Bar
    const topBar = document.createElement('div');
    topBar.className = 'sst-top-bar';

    const healthBox = document.createElement('div');
    healthBox.className = 'sst-health-box';
    const healthTrack = document.createElement('div');
    healthTrack.className = 'sst-health-track';
    this.healthFillEl = document.createElement('div');
    this.healthFillEl.className = 'sst-health-fill';
    this.healthFillEl.style.width = '100%';
    healthTrack.appendChild(this.healthFillEl);
    this.healthTextEl = document.createElement('span');
    this.healthTextEl.textContent = 'Vida: 100%';
    healthBox.append(this.healthTextEl, healthTrack);

    const statsBox = document.createElement('div');
    statsBox.className = 'sst-stats-box';
    this.scoreTextEl = document.createElement('span');
    this.scoreTextEl.textContent = 'Puntaje: 0 (x1)';
    this.zoneTextEl = document.createElement('span');
    this.zoneTextEl.textContent = 'Zona: Inducción';
    this.daysTextEl = document.createElement('span');
    this.daysTextEl.textContent = 'Días sin accidentes: 128';
    const finishBtn = document.createElement('button');
    finishBtn.type = 'button';
    finishBtn.className = 'sst-mini-btn';
    finishBtn.textContent = 'Finalizar Turno';
    finishBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onFinishTurn?.();
    });
    const rotateBtn = document.createElement('button');
    rotateBtn.type = 'button';
    rotateBtn.className = 'sst-mini-btn sst-rotate-btn';
    rotateBtn.textContent = 'Rotar 90°';
    rotateBtn.title = 'Rotar cámara (Q / R)';
    rotateBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onRotateView?.();
    });
    statsBox.append(this.scoreTextEl, this.zoneTextEl, this.daysTextEl, rotateBtn, finishBtn);

    const missionBox = document.createElement('div');
    missionBox.className = 'sst-mission-box';
    this.missionTitleEl = document.createElement('div');
    this.missionTitleEl.className = 'sst-mission-title';
    this.missionTitleEl.textContent = '1. Inducción Segura (5S)';
    this.missionObjEl = document.createElement('div');
    this.missionObjEl.className = 'sst-mission-obj';
    this.missionObjEl.textContent = 'Inspecciona (E) y controla peligros con tu cinturón 1-7.';
    missionBox.append(this.missionTitleEl, this.missionObjEl);

    topBar.append(healthBox, statsBox, missionBox);
    this.root.appendChild(topBar);

    // F3 Debug Panel
    this.debugEl = document.createElement('div');
    this.debugEl.className = 'hud-debug';
    this.root.appendChild(this.debugEl);

    // 7-Slot SST Tool Belt
    const hotbarWrap = document.createElement('div');
    hotbarWrap.className = 'hud-hotbar-wrap';

    this.selectedLabelEl = document.createElement('div');
    this.selectedLabelEl.className = 'hud-selected-label';
    hotbarWrap.appendChild(this.selectedLabelEl);

    const hotbar = document.createElement('div');
    hotbar.className = 'hud-hotbar';
    SST_TOOLS.forEach((tool, idx) => {
      const slot = document.createElement('div');
      slot.className = idx === 0 ? 'hud-slot active' : 'hud-slot';
      slot.title = `${idx + 1}: ${tool.name} — ${tool.description}`;

      const key = document.createElement('span');
      key.className = 'hud-slot-key';
      key.textContent = String(idx + 1);

      const swatch = document.createElement('div');
      swatch.className = 'hud-slot-swatch';
      swatch.style.backgroundColor = tool.color;
      swatch.textContent = tool.shortLabel;

      slot.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.callbacks.onSlotClick?.(idx);
      });

      slot.appendChild(key);
      slot.appendChild(swatch);
      hotbar.appendChild(slot);
      this.slotEls.push(slot);
    });
    hotbarWrap.appendChild(hotbar);
    this.root.appendChild(hotbarWrap);

    // Pause / Join Overlay
    this.pauseEl = document.createElement('div');
    this.pauseEl.className = 'hud-pause-overlay';

    const card = document.createElement('div');
    card.className = 'hud-pause-card';

    const title = document.createElement('h1');
    title.textContent = 'Misión Cero Caídas & 5S (ARL SURA)';

    const subtitle = document.createElement('p');
    subtitle.textContent = 'Inspecciona, corrige peligros en la fuente y cuida tu vida y la de tus compañeros.';

    const joinGrid = document.createElement('div');
    joinGrid.className = 'sst-join-grid';

    this.workerInput = document.createElement('input');
    this.workerInput.placeholder = 'Tu nombre completo';
    this.workerInput.value = 'Trabajador Demo';

    this.areaInput = document.createElement('input');
    this.areaInput.placeholder = 'Área (ej. Bodega, Oficina)';
    this.areaInput.value = 'Bodega';

    this.codeInput = document.createElement('input');
    this.codeInput.placeholder = 'Código Torneo (opcional)';

    const consentLabel = document.createElement('label');
    consentLabel.className = 'sst-check-label';
    this.consentCheck = document.createElement('input');
    this.consentCheck.type = 'checkbox';
    this.consentCheck.checked = true;
    consentLabel.append(
      this.consentCheck,
      document.createTextNode(' Autorizo registro de puntaje y capacitación (Ley 1581).')
    );

    joinGrid.append(this.workerInput, this.areaInput, this.codeInput, consentLabel);

    const controls = document.createElement('ul');
    controls.className = 'hud-controls-list';
    controls.innerHTML = [
      '<li><strong>PC:</strong> WASD / Flechas o clic en piso · <strong>Q/R</strong> rotar 90° · <strong>E</strong> o clic der. inspeccionar · <strong>Clic Izq</strong> usar herramienta</li>',
      '<li><strong>Celular:</strong> Palanca izquierda o tocar el piso · Botones táctiles para inspeccionar, usar y rotar vista</li>'
    ].join('');

    const actions = document.createElement('div');
    actions.className = 'hud-actions';

    const playPcBtn = document.createElement('button');
    playPcBtn.type = 'button';
    playPcBtn.className = 'hud-btn hud-btn-primary';
    playPcBtn.textContent = 'Jugar en PC';
    playPcBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onPlayClick(this.readJoinValues('pc'));
    });

    const playMobileBtn = document.createElement('button');
    playMobileBtn.type = 'button';
    playMobileBtn.className = 'hud-btn hud-btn-primary';
    playMobileBtn.textContent = 'Jugar Modo Táctil (Palanca + Botones)';
    playMobileBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onPlayClick(this.readJoinValues('mobile'));
    });

    const adminBtn = document.createElement('button');
    adminBtn.type = 'button';
    adminBtn.className = 'hud-btn hud-btn-secondary';
    adminBtn.textContent = 'Panel Administrador (Torneos)';
    adminBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onOpenAdmin?.();
    });

    const seedRow = document.createElement('div');
    seedRow.className = 'hud-seed-row';

    this.seedInput = document.createElement('input');
    this.seedInput.type = 'number';
    this.seedInput.className = 'hud-seed-input';
    this.seedInput.value = String(initialSeed);
    this.seedInput.setAttribute('aria-label', 'Semilla del mundo');

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'hud-btn hud-btn-secondary';
    resetBtn.textContent = 'Reiniciar / Nueva Semilla';
    resetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const parsed = Number.parseInt(this.seedInput.value, 10);
      const nextSeed = Number.isFinite(parsed)
        ? parsed
        : Math.floor(Date.now() % 1_000_000_000);
      this.seedInput.value = String(nextSeed);
      callbacks.onResetWorld(nextSeed);
    });

    seedRow.appendChild(this.seedInput);
    seedRow.appendChild(resetBtn);
    actions.append(playPcBtn, playMobileBtn, adminBtn, seedRow);

    card.append(title, subtitle, joinGrid, controls, actions);
    this.pauseEl.appendChild(card);
    this.root.appendChild(this.pauseEl);

    document.body.appendChild(this.root);
    this.setSelectedSlot(0);
  }

  private readJoinValues(mode: 'pc' | 'mobile'): JoinFormValues {
    return {
      workerName: this.workerInput.value.trim() || 'Trabajador Demo',
      area: this.areaInput.value.trim() || 'Bodega',
      tournamentCode: this.codeInput.value.trim().toUpperCase(),
      mode,
      consent: this.consentCheck.checked
    };
  }

  setPointerLocked(locked: boolean): void {
    this.pauseEl.classList.toggle('hidden', locked);
  }

  setSelectedSlot(slotIndex: number): void {
    for (let i = 0; i < this.slotEls.length; i++) {
      this.slotEls[i]?.classList.toggle('active', i === slotIndex);
    }
    const tool = SST_TOOLS[slotIndex] ?? SST_TOOLS[0]!;
    this.selectedLabelEl.textContent = `${tool.name} — ${tool.description}`;
  }

  updateSstHud(state: SstHudState): void {
    this.healthFillEl.style.width = `${state.health}%`;
    this.healthFillEl.style.background =
      state.health > 60 ? '#22c55e' : state.health > 30 ? '#f59e0b' : '#ef4444';
    this.healthTextEl.textContent = `Vida: ${state.health}%`;
    this.scoreTextEl.textContent = `Puntaje: ${state.score} (x${state.multiplier})`;
    this.zoneTextEl.textContent = `Zona: ${state.zoneLabel}`;
    this.daysTextEl.textContent = `Días sin accidentes: ${state.daysWithoutAccidents}`;
    this.missionTitleEl.textContent = state.missionTitle;
    this.missionObjEl.textContent = state.missionObjective;
  }

  toggleDebug(): void {
    this.debugVisible = !this.debugVisible;
    this.debugEl.classList.toggle('visible', this.debugVisible);
  }

  update(telemetry: VoxelTelemetry, selectedSlot: number, nowMs: number): void {
    this.setSelectedSlot(selectedSlot);

    if (!this.debugVisible || nowMs - this.lastDebugUpdateMs < 150) {
      return;
    }
    this.lastDebugUpdateMs = nowMs;

    const [px, py, pz] = telemetry.playerPos;
    const cx = worldToChunkCoord(Math.floor(px));
    const cz = worldToChunkCoord(Math.floor(pz));
    const targetText = telemetry.targetedBlock
      ? `[${telemetry.targetedBlock.x}, ${telemetry.targetedBlock.y}, ${telemetry.targetedBlock.z}] id=${telemetry.targetedBlock.id}`
      : 'Ninguno';

    this.debugEl.innerHTML = [
      `<strong>SST Voxel Engine</strong> | WebGL ${telemetry.webglVersion}`,
      `FPS: <strong>${telemetry.fps.toFixed(1)}</strong> (${telemetry.frameTimeMs.toFixed(1)} ms)`,
      `Chunks: ${telemetry.loadedChunks} | Draw Calls: ${telemetry.drawCalls} | Triángulos: ${telemetry.triangles}`,
      `Geometrías GPU: ${telemetry.gpuGeometries}`,
      `Posición: (${px.toFixed(2)}, ${py.toFixed(2)}, ${pz.toFixed(2)}) | Chunk: (${cx}, ${cz})`,
      `Bloque apuntado: ${targetText}`
    ].join('<br>');
  }

  dispose(): void {
    this.root.remove();
  }
}
