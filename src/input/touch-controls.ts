import { normalizeJoystick, type JoystickVector } from '../core/input/intent';

export interface TouchControlsCallbacks {
  onJump: () => void;
  onInspect: () => void;
  onUseTool: () => void;
  onRotateCamera?: () => void;
  onFloorTap?: (clientX: number, clientY: number) => void;
  onAudioUnlock: () => void;
}

export interface TouchSnapshot {
  readonly vector: JoystickVector;
  readonly lookDeltaYaw: number;
  readonly lookDeltaPitch: number;
  readonly sprint: boolean;
  readonly jumpPressed: boolean;
}

const JOYSTICK_RADIUS_PX = 52;

/**
 * Ergonomic 3/4 mobile touch overlay:
 * - Left half: floating virtual joystick (multi-touch pointerId isolated)
 * - Right half: tap on floor/hazard to walk toward cell or interact
 * - Right-bottom: >=56px action buttons (Saltar, Inspeccionar, Usar, Correr, Rotar 90°)
 */
export class TouchControls {
  private readonly root: HTMLDivElement;
  private readonly moveZone: HTMLDivElement;
  private readonly tapZone: HTMLDivElement;
  private readonly joystickBase: HTMLDivElement;
  private readonly joystickKnob: HTMLDivElement;
  private readonly sprintBtn: HTMLButtonElement;

  private movePointerId: number | null = null;
  private moveOriginX = 0;
  private moveOriginY = 0;
  private vector: JoystickVector = { x: 0, y: 0, magnitude: 0 };

  private sprintActive = false;
  private jumpActive = false;
  private visible = false;

  constructor(private readonly callbacks: TouchControlsCallbacks) {
    this.root = document.createElement('div');
    this.root.id = 'touch-controls-root';
    this.root.className = 'touch-controls hidden';

    this.moveZone = document.createElement('div');
    this.moveZone.className = 'touch-zone touch-zone-move';
    this.moveZone.setAttribute('aria-label', 'Palanca de movimiento');

    this.joystickBase = document.createElement('div');
    this.joystickBase.className = 'touch-joystick-base';
    this.joystickKnob = document.createElement('div');
    this.joystickKnob.className = 'touch-joystick-knob';
    this.joystickBase.appendChild(this.joystickKnob);
    this.moveZone.appendChild(this.joystickBase);

    this.tapZone = document.createElement('div');
    this.tapZone.className = 'touch-zone touch-zone-look';
    this.tapZone.setAttribute('aria-label', 'Tocar piso o peligro');

    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'touch-actions';

    const rotateBtn = this.createActionButton('Rotar 90°', 'touch-btn touch-btn-rotate');
    this.sprintBtn = this.createActionButton('Correr', 'touch-btn touch-btn-sprint');
    const inspectBtn = this.createActionButton('Inspeccionar', 'touch-btn touch-btn-inspect');
    const useBtn = this.createActionButton('Usar', 'touch-btn touch-btn-use');
    const jumpBtn = this.createActionButton('Saltar', 'touch-btn touch-btn-jump');

    rotateBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onAudioUnlock();
      this.callbacks.onRotateCamera?.();
    });

    this.sprintBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onAudioUnlock();
      this.sprintActive = !this.sprintActive;
      this.sprintBtn.classList.toggle('active', this.sprintActive);
    });

    inspectBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onAudioUnlock();
      this.callbacks.onInspect();
    });

    useBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onAudioUnlock();
      this.callbacks.onUseTool();
    });

    jumpBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onAudioUnlock();
      this.jumpActive = true;
      this.callbacks.onJump();
    });
    jumpBtn.addEventListener('pointerup', () => {
      this.jumpActive = false;
    });
    jumpBtn.addEventListener('pointercancel', () => {
      this.jumpActive = false;
    });

    actionsWrap.appendChild(rotateBtn);
    actionsWrap.appendChild(this.sprintBtn);
    actionsWrap.appendChild(inspectBtn);
    actionsWrap.appendChild(useBtn);
    actionsWrap.appendChild(jumpBtn);

    this.root.appendChild(this.moveZone);
    this.root.appendChild(this.tapZone);
    this.root.appendChild(actionsWrap);

    this.bindMoveEvents();
    this.bindTapEvents();
    document.body.appendChild(this.root);
  }

  private createActionButton(label: string, className: string): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.textContent = label;
    return btn;
  }

  private bindMoveEvents(): void {
    this.moveZone.addEventListener('pointerdown', (e) => {
      if (this.movePointerId !== null) {
        return;
      }
      this.callbacks.onAudioUnlock();
      this.movePointerId = e.pointerId;
      this.moveOriginX = e.clientX;
      this.moveOriginY = e.clientY;
      this.moveZone.setPointerCapture?.(e.pointerId);
      this.joystickBase.style.left = `${e.clientX}px`;
      this.joystickBase.style.top = `${e.clientY}px`;
      this.joystickBase.classList.add('active');
      this.joystickKnob.style.transform = 'translate(-50%, -50%)';
    });

    this.moveZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.movePointerId) {
        return;
      }
      const dx = e.clientX - this.moveOriginX;
      const dy = e.clientY - this.moveOriginY;
      this.vector = normalizeJoystick(dx, dy, JOYSTICK_RADIUS_PX);
      const dist = Math.min(JOYSTICK_RADIUS_PX, Math.hypot(dx, dy));
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * dist;
      const ky = Math.sin(angle) * dist;
      this.joystickKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
    });

    const resetMove = (e: PointerEvent): void => {
      if (e.pointerId !== this.movePointerId) {
        return;
      }
      this.movePointerId = null;
      this.vector = { x: 0, y: 0, magnitude: 0 };
      this.joystickBase.classList.remove('active');
      this.joystickKnob.style.transform = 'translate(-50%, -50%)';
    };

    this.moveZone.addEventListener('pointerup', resetMove);
    this.moveZone.addEventListener('pointercancel', resetMove);
  }

  private bindTapEvents(): void {
    this.tapZone.addEventListener('pointerdown', (e) => {
      this.callbacks.onAudioUnlock();
      this.callbacks.onFloorTap?.(e.clientX, e.clientY);
    });
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.classList.toggle('hidden', !visible);
    if (!visible) {
      this.resetAll();
    }
  }

  isVisible(): boolean {
    return this.visible;
  }

  consumeSnapshot(): TouchSnapshot {
    return {
      vector: this.vector,
      lookDeltaYaw: 0,
      lookDeltaPitch: 0,
      sprint: this.sprintActive,
      jumpPressed: this.jumpActive
    };
  }

  resetAll(): void {
    this.movePointerId = null;
    this.vector = { x: 0, y: 0, magnitude: 0 };
    this.jumpActive = false;
    this.joystickBase.classList.remove('active');
  }

  dispose(): void {
    this.root.remove();
  }
}
