import type { ProcedureChallenge, DecisionOption } from '../core/missions/mission-engine';
import type { RadioMessage } from '../core/radio/supervisor-radio';
import type { InjuryRecord } from '../core/player/vitals';
import type { IncidentInvestigationReport } from '../core/replay/replay-buffer';
import { SST_MEDALS } from '../core/medals/medals';
import {
  HIERARCHY_PYRAMID,
  SITUATION_PROFILES
} from '../core/sst/gtc45-hierarchy';

function renderSpeakerSvg(bgHex: string, helmetHex: string): string {
  return `<svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="30" fill="${bgHex}"/>
    <circle cx="32" cy="34" r="14" fill="#f1c27d"/>
    <path d="M18 30 C18 18 46 18 46 30 Z" fill="${helmetHex}"/>
    <rect x="14" y="28" width="36" height="5" rx="2.5" fill="${helmetHex}"/>
    <circle cx="27" cy="35" r="2" fill="#0f172a"/>
    <circle cx="37" cy="35" r="2" fill="#0f172a"/>
    <path d="M27 41 Q32 45 37 41" stroke="#0f172a" stroke-width="2" fill="none" stroke-linecap="round"/>
  </svg>`;
}

export class SstOverlays {
  private readonly root: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private readonly inspectEl: HTMLDivElement;
  private readonly carryGuideEl: HTMLDivElement;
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

    this.carryGuideEl = document.createElement('div');
    this.carryGuideEl.className = 'sst-carry-guide hidden';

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
      this.carryGuideEl,
      this.radioEl,
      this.decisionModal,
      this.accidentModal,
      this.summaryModal
    );
    document.body.appendChild(this.root);
  }

  showToast(message: string, tone: 'info' | 'success' | 'warning' | 'danger' = 'info'): void {
    const icon = tone === 'success' ? '✓' : tone === 'danger' ? '✕' : tone === 'warning' ? '!' : 'ℹ';
    this.toastEl.innerHTML = `<span class="sst-toast-icon">${icon}</span><span>${message}</span>`;
    this.toastEl.className = `sst-toast sst-toast-${tone}`;
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, 4200);
  }

  showInspectionCard(title: string, riskLevel: string, description: string, hint: string): void {
    const filledBars = riskLevel === 'I' ? 4 : riskLevel === 'II' ? 3 : riskLevel === 'III' ? 2 : 1;
    const barsHtml = [1, 2, 3, 4]
      .map((i) => `<span class="sst-meter-seg ${i <= filledBars ? `lvl-${riskLevel}` : ''}"></span>`)
      .join('');
    this.inspectEl.innerHTML = `
      <div class="sst-inspect-head">
        <strong>${title}</strong>
        <span class="sst-risk-badge sst-risk-${riskLevel}">GTC 45 · Nivel ${riskLevel}</span>
      </div>
      <div class="sst-risk-meter" aria-label="Nivel de riesgo">${barsHtml}</div>
      <p class="sst-inspect-desc">${description}</p>
      <div class="sst-inspect-action">
        <span class="sst-action-tag">Acción recomendada</span>
        <span>${hint}</span>
      </div>
    `;
    this.inspectEl.classList.remove('hidden');
    window.setTimeout(() => this.inspectEl.classList.add('hidden'), 5200);
  }

  private lastCarryKey = '';

  showCarryGuide(
    itemLabel: string,
    destinationLabel: string,
    isAtDestination: boolean,
    onDropClick: () => void
  ): void {
    const stateKey = `${itemLabel}|${destinationLabel}|${isAtDestination}`;
    if (this.lastCarryKey === stateKey && !this.carryGuideEl.classList.contains('hidden')) {
      return;
    }
    this.lastCarryKey = stateKey;
    this.carryGuideEl.className = `sst-carry-guide${isAtDestination ? ' at-destination' : ''}`;
    if (isAtDestination) {
      this.carryGuideEl.innerHTML = `
        <span class="sst-carry-badge">✓ Punto seguro alcanzado</span>
        <span class="sst-carry-text">Deja <strong>${itemLabel}</strong> en <strong>${destinationLabel}</strong></span>
        <button type="button" class="sst-carry-btn" id="sst-carry-drop-btn"><kbd class="sst-carry-key">F</kbd> Dejar aquí</button>
      `;
      this.carryGuideEl
        .querySelector('#sst-carry-drop-btn')
        ?.addEventListener('click', (e) => {
          e.stopPropagation();
          onDropClick();
        });
    } else {
      this.carryGuideEl.innerHTML = `
        <span class="sst-carry-badge">📦 Cargando</span>
        <span class="sst-carry-text"><strong>${itemLabel}</strong> — Sigue la ruta verde hacia <strong>${destinationLabel}</strong></span>
      `;
    }
  }

  hideCarryGuide(): void {
    if (this.lastCarryKey === '' && this.carryGuideEl.classList.contains('hidden')) {
      return;
    }
    this.lastCarryKey = '';
    this.carryGuideEl.classList.add('hidden');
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
    onChoose: (opt: DecisionOption, evidenceBonusApplied: boolean) => void,
    discoveredClues?: ReadonlySet<string>
  ): void {
    this.decisionModal.innerHTML = '';
    const profile = SITUATION_PROFILES[challenge.id];
    const cluesFound = profile
      ? profile.expectedClues.filter((c) => discoveredClues?.has(c.key)).length
      : 0;
    const hasEvidenceBonus = cluesFound > 0;

    const card = document.createElement('div');
    card.className = 'sst-modal-card sst-situation-card';

    const headerHtml = profile
      ? `<div class="sst-situation-header">
          <div class="sst-avatar-badge">${renderSpeakerSvg(profile.avatarBg, profile.helmetHex)}</div>
          <div>
            <div class="sst-norm-tag">${challenge.normRef}</div>
            <div class="sst-speaker-line"><strong>${profile.speakerName}</strong> · ${profile.speakerRole}</div>
            <h3>${challenge.title}</h3>
          </div>
        </div>
        <div class="sst-clues-row">
          ${profile.expectedClues
            .map((c) => {
              const found = discoveredClues?.has(c.key);
              return `<span class="sst-clue-chip ${found ? 'found' : ''}">${found ? '✓' : '🔒'} ${c.label}</span>`;
            })
            .join('')}
          ${hasEvidenceBonus ? '<span class="sst-clue-chip bonus">Bono evidencia ×1.25</span>' : ''}
        </div>`
      : `<div class="sst-norm-tag">${challenge.normRef}</div><h3>${challenge.title}</h3>`;

    card.innerHTML = `${headerHtml}<p class="sst-situation-prompt">${challenge.prompt}</p>`;

    const list = document.createElement('div');
    list.className = 'sst-options-list';

    for (const opt of challenge.options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sst-option-btn';
      btn.textContent = opt.text;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const highlightRank = opt.isCorrect ? 1 : 5;
        const gtcBefore = profile?.beforeRisk;
        const gtcAfter = opt.isCorrect ? profile?.afterRisk : profile?.beforeRisk;

        const pyramidHtml = HIERARCHY_PYRAMID.map(
          (tier) =>
            `<div class="sst-pyr-tier ${tier.rank === highlightRank ? 'active' : ''}" style="border-left: 4px solid ${tier.color};">
              <span>${tier.rank}. ${tier.label}</span>
            </div>`
        ).join('');

        const compareHtml =
          gtcBefore && gtcAfter
            ? `<div class="sst-gtc-compare">
                <div><span>Riesgo Inicial</span><strong style="color:${gtcBefore.colorHex}">${gtcBefore.label}</strong></div>
                <div class="sst-gtc-arrow">➔</div>
                <div><span>Tras tu decisión</span><strong style="color:${gtcAfter.colorHex}">${gtcAfter.label}</strong></div>
              </div>`
            : '';

        list.innerHTML = `
          <div class="sst-feedback-box ${opt.isCorrect ? 'ok' : 'bad'}">
            <strong>${opt.isCorrect ? '✓ Decisión segura' : '⚠ Riesgo latente'}</strong>
            <p>${opt.feedback}</p>
          </div>
          ${compareHtml}
          <div class="sst-pyramid-list">${pyramidHtml}</div>
          <button type="button" id="sst-situation-next" class="hud-btn hud-btn-primary" style="margin-top:10px;">Continuar Turno</button>
        `;
        list.querySelector('#sst-situation-next')?.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.decisionModal.classList.add('hidden');
          onChoose(opt, hasEvidenceBonus && opt.isCorrect);
        });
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

  showFinishConfirm(openHazardsCount: number, onConfirm: () => void): void {
    this.summaryModal.innerHTML = `
      <div class="sst-modal-card">
        <div class="sst-norm-tag">Confirmación de Cierre de Turno</div>
        <h3>Aún quedan ${openHazardsCount} peligro(s) sin controlar</h3>
        <p>Si finalizas el turno ahora, los riesgos pendientes seguirán expuestos en la planta. ¿Deseas cerrar el turno o seguir inspeccionando?</p>
        <div style="margin-top:16px; display:flex; gap:10px;">
          <button type="button" id="sst-confirm-finish" class="hud-btn hud-btn-primary">Finalizar de todas formas</button>
          <button type="button" id="sst-cancel-finish" class="hud-btn hud-btn-secondary">Seguir en Planta</button>
        </div>
      </div>
    `;
    this.summaryModal.classList.remove('hidden');
    this.summaryModal.querySelector('#sst-confirm-finish')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.summaryModal.classList.add('hidden');
      onConfirm();
    });
    this.summaryModal.querySelector('#sst-cancel-finish')?.addEventListener('click', (e) => {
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
