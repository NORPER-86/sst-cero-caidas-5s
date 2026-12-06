import type { ProcedureChallenge, DecisionOption } from '../core/missions/mission-engine';
import type { RadioMessage } from '../core/radio/supervisor-radio';
import type { InjuryRecord } from '../core/player/vitals';
import type { IncidentInvestigationReport } from '../core/replay/replay-buffer';
import { SST_MEDALS } from '../core/medals/medals';

export class SstOverlays {
  private readonly root: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private readonly inspectEl: HTMLDivElement;
  private readonly radioEl: HTMLDivElement;
  private readonly decisionModal: HTMLDivElement;
  private readonly accidentModal: HTMLDivElement;
  private readonly summaryModal: HTMLDivElement;
  private toastTimer: number | null = null;

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'sst-overlays';

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'sst-toast hidden';

    this.inspectEl = document.createElement('div');
    this.inspectEl.className = 'sst-inspect-card hidden';

    this.radioEl = document.createElement('div');
    this.radioEl.className = 'sst-radio-banner hidden';

    this.decisionModal = document.createElement('div');
    this.decisionModal.className = 'sst-modal hidden';

    this.accidentModal = document.createElement('div');
    this.accidentModal.className = 'sst-modal hidden';

    this.summaryModal = document.createElement('div');
    this.summaryModal.className = 'sst-modal hidden';

    this.root.append(
      this.toastEl,
      this.inspectEl,
      this.radioEl,
      this.decisionModal,
      this.accidentModal,
      this.summaryModal
    );
    document.body.appendChild(this.root);
  }

  showToast(message: string, tone: 'info' | 'success' | 'warning' | 'danger' = 'info'): void {
    this.toastEl.textContent = message;
    this.toastEl.className = `sst-toast sst-toast-${tone}`;
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, 3600);
  }

  showInspectionCard(title: string, riskLevel: string, description: string, hint: string): void {
    this.inspectEl.innerHTML = `
      <div class="sst-inspect-head">
        <strong>${title}</strong>
        <span class="sst-risk-badge sst-risk-${riskLevel}">GTC 45: Nivel ${riskLevel}</span>
      </div>
      <p>${description}</p>
      <small><strong>Control sugerido:</strong> ${hint}</small>
    `;
    this.inspectEl.classList.remove('hidden');
    window.setTimeout(() => this.inspectEl.classList.add('hidden'), 4500);
  }

  showRadioMessage(
    msg: RadioMessage,
    onAcceptSafe: () => void,
    onRejectUnsafe: () => void
  ): void {
    this.radioEl.innerHTML = `
      <div class="sst-radio-head">📻 <strong>${msg.sender}</strong></div>
      <p>${msg.text}</p>
      <div class="sst-radio-actions">
        ${
          msg.isUnsafeOrder
            ? '<button type="button" id="sst-radio-reject" class="hud-btn hud-btn-primary">Rechazar orden insegura (+50)</button>'
            : ''
        }
        <button type="button" id="sst-radio-ok" class="hud-btn hud-btn-secondary">Enterado</button>
      </div>
    `;
    this.radioEl.classList.remove('hidden');
    this.radioEl.querySelector('#sst-radio-reject')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.radioEl.classList.add('hidden');
      onRejectUnsafe();
    });
    this.radioEl.querySelector('#sst-radio-ok')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.radioEl.classList.add('hidden');
      onAcceptSafe();
    });
  }

  showDecisionChallenge(
    challenge: ProcedureChallenge,
    onChoose: (opt: DecisionOption) => void
  ): void {
    this.decisionModal.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'sst-modal-card';
    card.innerHTML = `
      <div class="sst-norm-tag">${challenge.normRef}</div>
      <h3>${challenge.title}</h3>
      <p>${challenge.prompt}</p>
    `;
    const list = document.createElement('div');
    list.className = 'sst-options-list';

    for (const opt of challenge.options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sst-option-btn';
      btn.textContent = opt.text;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.decisionModal.classList.add('hidden');
        onChoose(opt);
      });
      list.appendChild(btn);
    }

    card.appendChild(list);
    this.decisionModal.appendChild(card);
    this.decisionModal.classList.remove('hidden');
  }

  showAccidentReport(
    injury: InjuryRecord,
    report: IncidentInvestigationReport,
    gameOver: boolean,
    onContinue: () => void
  ): void {
    this.accidentModal.innerHTML = `
      <div class="sst-modal-card sst-accident-card">
        <div class="sst-norm-tag">Investigación de Incidente — Res. 1401 de 2007</div>
        <h3>${gameOver ? 'Accidente Laboral — Fin del Turno' : '¡Caída Registrada!'}</h3>
        <div class="sst-injury-box">
          <strong>Lesión:</strong> ${injury.injuryName} (${injury.bodyPart})<br/>
          <strong>Incapacidad estimada:</strong> ${injury.disabilityDays} días &nbsp;|&nbsp; <strong>Vida perdida:</strong> -${injury.healthLoss}
        </div>
        <div class="sst-res1401-grid">
          <div><strong>Acto Inseguro:</strong> ${report.unsafeAct}</div>
          <div><strong>Condición Insegura:</strong> ${report.unsafeCondition}</div>
          <div><strong>Control que faltó:</strong> ${report.missingControl}</div>
        </div>
        <small>Repetición registrada: ${report.frames.length} cuadros (~${(report.frames.length / 60).toFixed(1)}s previos al evento).</small>
        <div style="margin-top:14px;">
          <button type="button" id="sst-accident-continue" class="hud-btn hud-btn-primary">
            ${gameOver ? 'Ver Informe Final' : 'Reincorporarme al Turno'}
          </button>
        </div>
      </div>
    `;
    this.accidentModal.classList.remove('hidden');
    this.accidentModal.querySelector('#sst-accident-continue')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.accidentModal.classList.add('hidden');
      onContinue();
    });
  }

  showTurnSummary(
    score: number,
    health: number,
    controls: number,
    falls: number,
    unlockedMedals: string[],
    onRestart: () => void
  ): void {
    const medalBadges = SST_MEDALS.map((m) => {
      const has = unlockedMedals.includes(m.name);
      return `<div class="sst-medal-item ${has ? 'unlocked' : 'locked'}" title="${m.description}">
        ${has ? '🏅' : '🔒'} ${m.name}
      </div>`;
    }).join('');

    this.summaryModal.innerHTML = `
      <div class="sst-modal-card">
        <div class="sst-norm-tag">Informe de Turno SST — Res. 0312</div>
        <h3>Resumen de Desempeño</h3>
        <div class="sst-summary-stats">
          <div><span>Puntaje</span><strong>${score}</strong></div>
          <div><span>Vida Final</span><strong>${health}%</strong></div>
          <div><span>Controles</span><strong>${controls}</strong></div>
          <div><span>Caídas</span><strong>${falls}</strong></div>
        </div>
        <h4>Medallas 5S y Prevención</h4>
        <div class="sst-medals-grid">${medalBadges}</div>
        <div style="margin-top:16px; display:flex; gap:10px;">
          <button type="button" id="sst-summary-restart" class="hud-btn hud-btn-primary">Nuevo Turno</button>
          <button type="button" id="sst-summary-close" class="hud-btn hud-btn-secondary">Seguir Recorriendo</button>
        </div>
      </div>
    `;
    this.summaryModal.classList.remove('hidden');
    this.summaryModal.querySelector('#sst-summary-restart')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.summaryModal.classList.add('hidden');
      onRestart();
    });
    this.summaryModal.querySelector('#sst-summary-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.summaryModal.classList.add('hidden');
    });
  }

  hasOpenModal(): boolean {
    return (
      !this.decisionModal.classList.contains('hidden') ||
      !this.accidentModal.classList.contains('hidden') ||
      !this.summaryModal.classList.contains('hidden')
    );
  }

  dispose(): void {
    this.root.remove();
  }
}
