import { HOTBAR_BLOCK_IDS, getBlockMeta } from '../core/blocks';
import { worldToChunkCoord } from '../core/coords';
import { BLOCK_PREVIEW_COLORS } from '../renderer/texture-array';
import type { VoxelTelemetry } from '../main';
import './styles.css';

export interface HudCallbacks {
  onPlayClick: () => void;
  onResetWorld: (newSeed: number) => void;
  onSlotClick?: (slotIndex: number) => void;
}

export class HudOverlay {
  private readonly root: HTMLDivElement;
  private readonly debugEl: HTMLDivElement;
  private readonly pauseEl: HTMLDivElement;
  private readonly selectedLabelEl: HTMLDivElement;
  private readonly slotEls: HTMLDivElement[] = [];
  private readonly seedInput: HTMLInputElement;

  private debugVisible = false;
  private lastDebugUpdateMs = 0;

  constructor(callbacks: HudCallbacks, initialSeed: number) {
    this.root = document.createElement('div');
    this.root.id = 'voxel-hud';

    const crosshair = document.createElement('div');
    crosshair.className = 'hud-crosshair';
    this.root.appendChild(crosshair);

    // F3 Debug Panel
    this.debugEl = document.createElement('div');
    this.debugEl.className = 'hud-debug';
    this.root.appendChild(this.debugEl);

    // Hotbar
    const hotbarWrap = document.createElement('div');
    hotbarWrap.className = 'hud-hotbar-wrap';

    this.selectedLabelEl = document.createElement('div');
    this.selectedLabelEl.className = 'hud-selected-label';
    hotbarWrap.appendChild(this.selectedLabelEl);

    const hotbar = document.createElement('div');
    hotbar.className = 'hud-hotbar';
    HOTBAR_BLOCK_IDS.forEach((blockId, idx) => {
      const meta = getBlockMeta(blockId);
      const slot = document.createElement('div');
      slot.className = idx === 0 ? 'hud-slot active' : 'hud-slot';
      slot.title = `${idx + 1}: ${meta.name}`;

      const key = document.createElement('span');
      key.className = 'hud-slot-key';
      key.textContent = String(idx + 1);

      const swatch = document.createElement('div');
      swatch.className = 'hud-slot-swatch';
      swatch.style.backgroundColor = BLOCK_PREVIEW_COLORS[blockId] ?? '#888888';

      slot.appendChild(key);
      slot.appendChild(swatch);
      hotbar.appendChild(slot);
      this.slotEls.push(slot);
    });
    hotbarWrap.appendChild(hotbar);
    this.root.appendChild(hotbarWrap);

    // Pause / Start Overlay
    this.pauseEl = document.createElement('div');
    this.pauseEl.className = 'hud-pause-overlay';

    const card = document.createElement('div');
    card.className = 'hud-pause-card';

    const title = document.createElement('h1');
    title.textContent = 'Voxel Web Foundation';

    const subtitle = document.createElement('p');
    subtitle.textContent = 'Haz clic para jugar y capturar el ratón. Pulsa Esc para pausar.';

    const controls = document.createElement('ul');
    controls.className = 'hud-controls-list';
    controls.innerHTML = [
      '<li><strong>WASD</strong>: Moverse &nbsp;|&nbsp; <strong>Shift</strong>: Correr &nbsp;|&nbsp; <strong>Espacio</strong>: Saltar</li>',
      '<li><strong>Clic Izq.</strong>: Romper bloque &nbsp;|&nbsp; <strong>Clic Der.</strong>: Colocar bloque</li>',
      '<li><strong>1-7 / Rueda</strong>: Cambiar bloque &nbsp;|&nbsp; <strong>F3</strong>: Panel técnico</li>'
    ].join('');

    const actions = document.createElement('div');
    actions.className = 'hud-actions';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'hud-btn hud-btn-primary';
    playBtn.textContent = 'Haz clic para jugar';
    playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onPlayClick();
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
    actions.appendChild(playBtn);
    actions.appendChild(seedRow);

    card.appendChild(title);
    card.appendChild(subtitle);
    card.appendChild(controls);
    card.appendChild(actions);
    this.pauseEl.appendChild(card);
    this.root.appendChild(this.pauseEl);

    document.body.appendChild(this.root);
    this.setSelectedSlot(0);
  }

  setPointerLocked(locked: boolean): void {
    this.pauseEl.classList.toggle('hidden', locked);
  }

  setSelectedSlot(slotIndex: number): void {
    for (let i = 0; i < this.slotEls.length; i++) {
      this.slotEls[i]?.classList.toggle('active', i === slotIndex);
    }
    const blockId = HOTBAR_BLOCK_IDS[slotIndex] ?? HOTBAR_BLOCK_IDS[0]!;
    this.selectedLabelEl.textContent = getBlockMeta(blockId).name;
  }

  toggleDebug(): void {
    this.debugVisible = !this.debugVisible;
    this.debugEl.classList.toggle('visible', this.debugVisible);
  }

  update(telemetry: VoxelTelemetry, selectedSlot: number, nowMs: number): void {
    this.setSelectedSlot(selectedSlot);

    if (!this.debugVisible || nowMs - this.lastDebugUpdateMs < 100) {
      return;
    }
    this.lastDebugUpdateMs = nowMs;

    const [px, py, pz] = telemetry.playerPos;
    const cx = worldToChunkCoord(px);
    const cz = worldToChunkCoord(pz);
    const targetText = telemetry.targetedBlock
      ? `${telemetry.targetedBlock.x}, ${telemetry.targetedBlock.y}, ${telemetry.targetedBlock.z} (${getBlockMeta(telemetry.targetedBlock.id).name})`
      : 'Ninguno';

    this.debugEl.innerHTML = [
      `<div><strong>FPS:</strong> ${telemetry.fps} (${telemetry.frameTimeMs.toFixed(1)} ms)</div>`,
      `<div><strong>Pos:</strong> ${px.toFixed(2)}, ${py.toFixed(2)}, ${pz.toFixed(2)}</div>`,
      `<div><strong>Chunk:</strong> (${cx}, ${cz}) | Cargados: ${telemetry.loadedChunks}</div>`,
      `<div><strong>Bloque:</strong> ${targetText}</div>`,
      `<div><strong>Draw Calls:</strong> ${telemetry.drawCalls} | Tri: ${telemetry.triangles}</div>`,
      `<div><strong>Geometrías GPU:</strong> ${telemetry.gpuGeometries}</div>`
    ].join('');
  }

  dispose(): void {
    this.root.remove();
  }
}
