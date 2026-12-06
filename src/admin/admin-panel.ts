import type { TournamentClient } from '../game/net/tournament-client';
import type { TournamentSnapshot } from '../shared/protocol/tournament';

export class AdminPanelModal {
  private readonly root: HTMLDivElement;
  private readonly listEl: HTMLDivElement;
  private readonly detailEl: HTMLDivElement;
  private readonly companyInput: HTMLInputElement;
  private readonly titleInput: HTMLInputElement;
  private readonly difficultySelect: HTMLSelectElement;
  private readonly nightCheck: HTMLInputElement;
  private stopWatch: (() => void) | null = null;
  private currentSnap: TournamentSnapshot | null = null;

  constructor(
    private readonly client: TournamentClient,
    private readonly onClose: () => void
  ) {
    this.root = document.createElement('div');
    this.root.id = 'sst-admin-modal';
    this.root.className = 'sst-modal hidden';

    const card = document.createElement('div');
    card.className = 'sst-modal-card sst-admin-card';

    const header = document.createElement('div');
    header.className = 'sst-admin-header';
    const h2 = document.createElement('h2');
    h2.textContent = 'Panel de Control del Administrador (Torneos SST)';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hud-btn hud-btn-secondary';
    closeBtn.textContent = 'Cerrar';
    closeBtn.addEventListener('click', () => {
      this.hide();
      this.onClose();
    });
    header.append(h2, closeBtn);

    // Create Tournament Form
    const form = document.createElement('div');
    form.className = 'sst-admin-form';

    this.companyInput = document.createElement('input');
    this.companyInput.placeholder = 'Empresa (ej. Solmex S.A.)';
    this.companyInput.value = 'Solmex S.A. — ARL SURA';

    this.titleInput = document.createElement('input');
    this.titleInput.placeholder = 'Nombre del Torneo';
    this.titleInput.value = 'Jornada Cero Caídas y 5S';

    this.difficultySelect = document.createElement('select');
    this.difficultySelect.innerHTML = [
      '<option value="induccion">Inducción</option>',
      '<option value="operario" selected>Operario</option>',
      '<option value="inspector">Inspector (Noche)</option>'
    ].join('');

    const nightLabel = document.createElement('label');
    nightLabel.className = 'sst-check-label';
    this.nightCheck = document.createElement('input');
    this.nightCheck.type = 'checkbox';
    nightLabel.append(this.nightCheck, document.createTextNode(' Turno Nocturno'));

    const createBtn = document.createElement('button');
    createBtn.type = 'button';
    createBtn.className = 'hud-btn hud-btn-primary';
    createBtn.textContent = 'Crear Torneo';
    createBtn.addEventListener('click', () => void this.handleCreate());

    form.append(this.companyInput, this.titleInput, this.difficultySelect, nightLabel, createBtn);

    this.listEl = document.createElement('div');
    this.listEl.className = 'sst-admin-list';

    this.detailEl = document.createElement('div');
    this.detailEl.className = 'sst-admin-detail';
    this.detailEl.innerHTML = '<p>Crea o selecciona un torneo para ver métricas y avances en vivo.</p>';

    card.append(header, form, this.listEl, this.detailEl);
    this.root.appendChild(card);
    document.body.appendChild(this.root);
  }

  async show(): Promise<void> {
    this.root.classList.remove('hidden');
    await this.refreshList();
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.stopWatch?.();
    this.stopWatch = null;
  }

  private async handleCreate(): Promise<void> {
    const snap = await this.client.createTournament({
      companyName: this.companyInput.value.trim() || 'Empresa Cliente',
      title: this.titleInput.value.trim() || 'Torneo SST 5S',
      seed: Math.floor(Date.now() % 100000),
      difficulty: (this.difficultySelect.value as 'induccion' | 'operario' | 'inspector') ?? 'operario',
      nightShift: this.nightCheck.checked,
      durationMinutes: 15
    });
    await this.refreshList();
    this.selectTournament(snap);
  }

  private async refreshList(): Promise<void> {
    const items = await this.client.listTournaments();
    this.listEl.innerHTML = '';
    for (const t of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sst-tournament-chip';
      btn.textContent = `${t.code} · ${t.companyName} (${t.participants.length} jugadores)`;
      btn.addEventListener('click', () => this.selectTournament(t));
      this.listEl.appendChild(btn);
    }
  }

  private selectTournament(snap: TournamentSnapshot): void {
    this.stopWatch?.();
    this.renderSnapshot(snap);
    this.stopWatch = this.client.watchTournament(snap.code, (updated) => {
      this.renderSnapshot(updated);
    });
  }

  private renderSnapshot(snap: TournamentSnapshot): void {
    this.currentSnap = snap;
    const rows = snap.participants
      .map(
        (p) => `
      <tr>
        <td>${p.workerName}</td>
        <td>${p.area}</td>
        <td>${p.device === 'mobile' ? 'Celular' : 'PC'}</td>
        <td>${p.currentZone}</td>
        <td>${p.health}%</td>
        <td><strong>${p.score}</strong></td>
        <td>${p.controlsApplied}</td>
        <td>${p.fallsCount}</td>
      </tr>`
      )
      .join('');

    const errorsHtml =
      snap.frequentErrors.length > 0
        ? snap.frequentErrors.map((e) => `<li>${e.detail} (${e.count}x)</li>`).join('')
        : '<li>Sin errores frecuentes registrados aún.</li>';

    this.detailEl.innerHTML = `
      <div class="sst-admin-summary">
        <div><strong>Código de Sala:</strong> <span class="sst-code-badge">${snap.code}</span></div>
        <div><strong>Empresa:</strong> ${snap.companyName}</div>
        <div><strong>Dificultad:</strong> ${snap.difficulty} ${snap.nightShift ? '(Noche)' : '(Día)'}</div>
        <div class="sst-admin-actions">
          <button type="button" id="sst-download-csv" class="hud-btn hud-btn-primary">Descargar Excel (CSV)</button>
          <button type="button" id="sst-print-pdf" class="hud-btn hud-btn-secondary">Imprimir PDF</button>
        </div>
      </div>
      <table class="sst-admin-table">
        <thead>
          <tr><th>Trabajador</th><th>Área</th><th>Equipo</th><th>Zona</th><th>Vida</th><th>Puntaje</th><th>Controles</th><th>Caídas</th></tr>
        </thead>
        <tbody>${rows || '<tr><td colspan="8">Esperando trabajadores...</td></tr>'}</tbody>
      </table>
      <div class="sst-admin-errors">
        <h4>Errores de procedimiento más frecuentes</h4>
        <ul>${errorsHtml}</ul>
      </div>
    `;

    this.detailEl.querySelector('#sst-download-csv')?.addEventListener('click', () => {
      if (!this.currentSnap) return;
      const url = this.client.getCsvUrl(this.currentSnap.code);
      if (url) {
        window.open(url, '_blank');
        return;
      }
      const csv = this.client.getLocalCsv(this.currentSnap.code);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `reporte-sst-${this.currentSnap.code}.csv`;
      a.click();
    });

    this.detailEl.querySelector('#sst-print-pdf')?.addEventListener('click', () => {
      window.print();
    });
  }

  dispose(): void {
    this.stopWatch?.();
    this.root.remove();
  }
}
