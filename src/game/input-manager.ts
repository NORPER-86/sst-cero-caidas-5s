import { HOTBAR_BLOCK_IDS, type BlockId } from '../core/blocks';

export const MAX_PITCH_RAD = (89.9 * Math.PI) / 180;
const DEFAULT_SENSITIVITY = 0.0022;
const JUMP_BUFFER_SECONDS = 0.12;

export interface InputSnapshot {
  readonly forward: number; // -1..+1
  readonly strafe: number;  // -1..+1
  readonly jumpPressed: boolean;
  readonly jumpBuffered: boolean;
  readonly sprint: boolean;
  readonly yaw: number;
  readonly pitch: number;
  readonly selectedSlot: number;
  readonly selectedBlockId: BlockId;
  readonly pointerX: number | null;
  readonly pointerY: number | null;
}

export class InputManager {
  private readonly keys = new Set<string>();
  private yaw = 0;
  private pitch = 0;
  private selectedSlot = 0;
  private pointerLocked = false;
  private activeSession = false;
  private jumpBufferRemaining = 0;
  private pointerX: number | null = null;
  private pointerY: number | null = null;
  private readonly sensitivity: number;

  private element: HTMLElement | null = null;
  private onPointerLockChangeCallback?: (locked: boolean) => void;
  private onDebugToggleCallback?: () => void;
  private onPrimaryActionCallback?: () => void;
  private onSecondaryActionCallback?: () => void;
  private onInspectCallback?: () => void;
  private onRotateCameraCallback?: (step: 1 | -1) => void;
  private onZoomCallback?: (deltaY: number) => void;
  private onPauseToggleCallback?: () => void;
  private onDropCarriedCallback?: () => void;

  private readonly boundKeyDown = (e: KeyboardEvent): void => this.handleKeyDown(e.code, e.repeat);
  private readonly boundKeyUp = (e: KeyboardEvent): void => this.handleKeyUp(e.code);
  private readonly boundMouseMove = (e: MouseEvent): void => {
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    if (this.pointerLocked) {
      this.handleMouseMove(e.movementX, e.movementY);
    }
  };
  private readonly boundWheel = (e: WheelEvent): void => {
    if (this.activeSession) {
      this.onZoomCallback?.(e.deltaY);
    } else if (this.pointerLocked) {
      this.handleWheel(e.deltaY);
    }
  };
  private readonly boundMouseDown = (e: MouseEvent): void => {
    const target = e.target;
    if (this.element && target !== this.element) {
      return;
    }
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    if (!this.activeSession && !this.pointerLocked) {
      return;
    }
    if (e.button === 0) {
      this.onPrimaryActionCallback?.();
    } else if (e.button === 2) {
      this.onSecondaryActionCallback?.();
    }
  };
  private readonly boundContextMenu = (e: Event): void => {
    e.preventDefault();
  };
  private readonly boundBlur = (): void => {
    this.clearKeys();
  };
  private readonly boundPointerLockChange = (): void => {
    const locked = typeof document !== 'undefined' && document.pointerLockElement === this.element;
    this.setPointerLocked(locked);
  };

  constructor(sensitivity = DEFAULT_SENSITIVITY) {
    this.sensitivity = sensitivity;
  }

  attach(
    element: HTMLElement,
    callbacks?: {
      onPointerLockChange?: (locked: boolean) => void;
      onDebugToggle?: () => void;
      onPrimaryAction?: () => void;
      onSecondaryAction?: () => void;
      onInspect?: () => void;
      onRotateCamera?: (step: 1 | -1) => void;
      onZoom?: (deltaY: number) => void;
      onPauseToggle?: () => void;
      onDropCarried?: () => void;
    }
  ): void {
    this.element = element;
    this.onPointerLockChangeCallback = callbacks?.onPointerLockChange;
    this.onDebugToggleCallback = callbacks?.onDebugToggle;
    this.onPrimaryActionCallback = callbacks?.onPrimaryAction;
    this.onSecondaryActionCallback = callbacks?.onSecondaryAction;
    this.onInspectCallback = callbacks?.onInspect;
    this.onRotateCameraCallback = callbacks?.onRotateCamera;
    this.onZoomCallback = callbacks?.onZoom;
    this.onPauseToggleCallback = callbacks?.onPauseToggle;
    this.onDropCarriedCallback = callbacks?.onDropCarried;

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('mousemove', this.boundMouseMove);
    window.addEventListener('wheel', this.boundWheel, { passive: true });
    window.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('blur', this.boundBlur);
    element.addEventListener('contextmenu', this.boundContextMenu);
    document.addEventListener('pointerlockchange', this.boundPointerLockChange);
  }

  detach(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('mousemove', this.boundMouseMove);
    window.removeEventListener('wheel', this.boundWheel);
    window.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('blur', this.boundBlur);
    this.element?.removeEventListener('contextmenu', this.boundContextMenu);
    document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
    this.element = null;
    this.clearKeys();
  }

  setSessionActive(active: boolean): void {
    this.activeSession = active;
    if (!active) {
      this.clearKeys();
    }
    this.onPointerLockChangeCallback?.(active);
  }

  isSessionActive(): boolean {
    return this.activeSession;
  }

  requestPointerLock(): void {
    // In 3/4 Diorama mode we activate free-cursor play without trapping pointer lock
    this.setSessionActive(true);
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  setPointerLocked(locked: boolean): void {
    this.pointerLocked = locked;
    if (!locked) {
      this.clearKeys();
    }
    this.onPointerLockChangeCallback?.(locked);
  }

  handleKeyDown(code: string, repeat = false): void {
    // Ignore typing inside input fields
    if (
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement &&
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
    ) {
      return;
    }

    if (code === 'F3' && !repeat) {
      this.onDebugToggleCallback?.();
      return;
    }

    if (code === 'Escape' && !repeat) {
      this.onPauseToggleCallback?.();
      return;
    }

    if (code === 'KeyE' && !repeat) {
      this.onInspectCallback?.();
      return;
    }

    if (code === 'KeyF' && !repeat) {
      this.onDropCarriedCallback?.();
      return;
    }

    if (code === 'KeyQ' && !repeat) {
      this.onRotateCameraCallback?.(-1);
      return;
    }

    if (code === 'KeyR' && !repeat) {
      this.onRotateCameraCallback?.(1);
      return;
    }

    if (!this.keys.has(code)) {
      this.keys.add(code);
      if (code === 'Space') {
        this.jumpBufferRemaining = JUMP_BUFFER_SECONDS;
      }
    }

    if (code.startsWith('Digit')) {
      const digit = Number(code.slice(5));
      if (digit >= 1 && digit <= 7) {
        this.selectedSlot = digit - 1;
      }
    }
  }

  handleKeyUp(code: string): void {
    this.keys.delete(code);
  }

  handleMouseMove(movementX: number, movementY: number): void {
    this.yaw -= movementX * this.sensitivity;
    this.pitch = Math.max(
      -MAX_PITCH_RAD,
      Math.min(MAX_PITCH_RAD, this.pitch - movementY * this.sensitivity)
    );
  }

  handleWheel(deltaY: number): void {
    if (deltaY === 0) {
      return;
    }
    const count = HOTBAR_BLOCK_IDS.length;
    const step = deltaY > 0 ? 1 : -1;
    this.selectedSlot = ((this.selectedSlot + step) % count + count) % count;
  }

  setSelectedSlot(slot: number): void {
    const count = HOTBAR_BLOCK_IDS.length;
    if (slot >= 0 && slot < count) {
      this.selectedSlot = slot;
    }
  }

  setOrientation(yaw: number, pitch: number): void {
    this.yaw = yaw;
    this.pitch = Math.max(-MAX_PITCH_RAD, Math.min(MAX_PITCH_RAD, pitch));
  }

  applyLookDelta(deltaYaw: number, deltaPitch: number): void {
    this.setOrientation(this.yaw + deltaYaw, this.pitch + deltaPitch);
  }

  triggerJumpBuffer(): void {
    this.jumpBufferRemaining = JUMP_BUFFER_SECONDS;
  }

  clearKeys(): void {
    this.keys.clear();
    this.jumpBufferRemaining = 0;
  }

  tickTimers(dt: number): void {
    if (this.jumpBufferRemaining > 0) {
      this.jumpBufferRemaining = Math.max(0, this.jumpBufferRemaining - dt);
    }
  }

  consumeJumpBuffer(): void {
    this.jumpBufferRemaining = 0;
  }

  getSnapshot(): InputSnapshot {
    const forward =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const selectedBlockId = HOTBAR_BLOCK_IDS[this.selectedSlot] ?? HOTBAR_BLOCK_IDS[0]!;

    return {
      forward,
      strafe,
      jumpPressed: this.keys.has('Space'),
      jumpBuffered: this.jumpBufferRemaining > 0,
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      yaw: this.yaw,
      pitch: this.pitch,
      selectedSlot: this.selectedSlot,
      selectedBlockId,
      pointerX: this.pointerX,
      pointerY: this.pointerY
    };
  }
}
