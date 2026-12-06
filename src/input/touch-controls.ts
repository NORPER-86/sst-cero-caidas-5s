import { normalizeJoystick, type JoystickVector } from '../core/input/intent';

export interface TouchControlsCallbacks {
  onJump: () => void;
  onInspect: () => void;
  onUseTool: () => void;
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
const LOOK_SENSITIVITY = 0.0045;

/**
 * Full-immersion mobile touch overlay:
 * - Left half: floating virtual joystick (multi-touch pointerId isolated)
 * - Right half: smooth camera look drag (pointerId isolated)
 * - Right-bottom: >=56px action buttons (Saltar, Inspeccionar, Usar, Correr)
 */
export class TouchControls {
  private readonly root: HTMLDivElement;
  private readonly moveZone: HTMLDivElement;
  private readonly lookZone: HTMLDivElement;
  private readonly joystickBase: HTMLDivElement;
  private readonly joystickKnob: HTMLDivElement;
  private readonly sprintBtn: HTMLButtonElement;

  private movePointerId: number | null = null;
  private moveOriginX = 0;
  private moveOriginY = 0;
  private vector: JoystickVector = { x: 0, y: 0, magnitude: 0 };

  private lookPointerId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private lookDeltaYaw = 0;
  private lookDeltaPitch = 0;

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

    this.lookZone = document.createElement('div');
    this.lookZone.className = 'touch-zone touch-zone-look';
    this.lookZone.setAttribute('aria-label', 'Control de cámara');

    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'touch-actions';

    this.sprintBtn = this.createActionButton('Correr', 'touch-btn touch-btn-sprint');
    const inspectBtn = this.createActionButton('Inspeccionar', 'touch-btn touch-btn-inspect');
    const useBtn = this.createActionButton('Usar', 'touch-btn touch-btn-use');
    const jumpBtn = this.createActionButton('Saltar', 'touch-btn touch-btn-jump');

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

    actionsWrap.appendChild(this.sprintBtn);
    actionsWrap.appendChild(inspectBtn);
    actionsWrap.appendChild(useBtn);
    actionsWrap.appendChild(jumpBtn);

    this.root.appendChild(this.moveZone);
    this.root.appendChild(this.lookZone);
    this.root.appendChild(actionsWrap);

    this.bindMoveEvents();
    this.bindLookEvents();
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

  private bindLookEvents(): void {
    this.lookZone.addEventListener('pointerdown', (e) => {
      if (this.lookPointerId !== null) {
        return;
      }
      this.callbacks.onAudioUnlock();
      this.lookPointerId = e.pointerId;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.lookZone.setPointerCapture?.(e.pointerId);
    });

    this.lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) {
        return;
      }
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.lookDeltaYaw -= dx * LOOK_SENSITIVITY;
      this.lookDeltaPitch -= dy * LOOK_SENSITIVITY;
    });

    const resetLook = (e: PointerEvent): void => {
      if (e.pointerId !== this.lookPointerId) {
        return;
      }
      this.lookPointerId = null;
    };

    this.lookZone.addEventListener('pointerup', resetLook);
    this.lookZone.addEventListener('pointercancel', resetLook);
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
    const snap: TouchSnapshot = {
      vector: this.vector,
      lookDeltaYaw: this.lookDeltaYaw,
      lookDeltaPitch: this.lookDeltaPitch,
      sprint: this.sprintActive,
      jumpPressed: this.jumpActive
    };
    this.lookDeltaYaw = 0;
    this.lookDeltaPitch = 0;
    return snap;
  }

  resetAll(): void {
    this.movePointerId = null;
    this.lookPointerId = null;
    this.vector = { x: 0, y: 0, magnitude: 0 };
    this.lookDeltaYaw = 0;
    this.lookDeltaPitch = 0;
    this.jumpActive = false;
    this.joystickBase.classList.remove('active');
  }

  dispose(): void {
    this.root.remove();
  }
}
