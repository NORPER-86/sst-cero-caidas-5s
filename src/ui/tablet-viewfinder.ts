/**
 * Lightweight DOM viewfinder reticle shown when the Report Tablet is equipped,
 * plus single-frame downscaled thumbnail capture (no extra WebGL render pass).
 */
export class TabletViewfinder {
  private readonly root: HTMLDivElement;
  private readonly flashEl: HTMLDivElement;
  private readonly thumbEl: HTMLImageElement;
  private active = false;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'sst-tablet-viewfinder hidden';
    this.root.innerHTML = `
      <div class="sst-vf-badge">VISOR TABLETA SST · ENFOCA Y PULSA USAR</div>
      <div class="sst-vf-reticle"></div>
    `;

    this.flashEl = document.createElement('div');
    this.flashEl.className = 'sst-vf-flash hidden';

    this.thumbEl = document.createElement('img');
    this.thumbEl.className = 'sst-vf-thumb hidden';
    this.thumbEl.alt = 'Último reporte capturado';

    this.root.append(this.thumbEl);
    document.body.append(this.root, this.flashEl);
  }

  setActive(next: boolean): void {
    if (this.active === next) return;
    this.active = next;
    this.root.classList.toggle('hidden', !next);
  }

  captureThumbnail(sourceCanvas: HTMLCanvasElement): string | null {
    this.flashEl.classList.remove('hidden');
    setTimeout(() => this.flashEl.classList.add('hidden'), 140);

    try {
      const off = document.createElement('canvas');
      off.width = 128;
      off.height = 72;
      const ctx = off.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(sourceCanvas, 0, 0, off.width, off.height);
      const url = off.toDataURL('image/jpeg', 0.65);
      this.thumbEl.src = url;
      this.thumbEl.classList.remove('hidden');
      return url;
    } catch {
      return null;
    }
  }

  dispose(): void {
    this.root.remove();
    this.flashEl.remove();
  }
}
