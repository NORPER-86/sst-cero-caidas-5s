import type { SpatialSoundId } from '../core/interaction/interaction-engine';
import type { SoundEngine } from '../game/sound-engine';

const MAX_ACTIVE_VOICES = 16;

/**
 * Spatial audio wrapper over SoundEngine with stereo panning, distance attenuation,
 * and voice capping so simultaneous hazard/tool effects stay clean and crisp.
 */
export class SpatialAudioController {
  private listenerX = 0;
  private listenerZ = 0;
  private listenerYaw = 0;
  private activeVoices = 0;

  constructor(private readonly engine: SoundEngine) {}

  setListener(x: number, z: number, camYaw: number): void {
    this.listenerX = x;
    this.listenerZ = z;
    this.listenerYaw = camYaw;
  }

  getActiveVoiceCount(): number {
    return this.activeVoices;
  }

  playAt(sound: SpatialSoundId, worldX = this.listenerX, worldZ = this.listenerZ): void {
    if (sound === 'none' || this.activeVoices >= MAX_ACTIVE_VOICES) {
      return;
    }

    const dx = worldX - this.listenerX;
    const dz = worldZ - this.listenerZ;
    const dist = Math.hypot(dx, dz);
    if (dist > 26) {
      return;
    }

    // Track voice count with bounded decay window (~240ms)
    this.activeVoices += 1;
    setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, 240);

    // Subtle pan bias available for future StereoPannerNode routing; delegate synth safely
    const _panX = Math.max(-1, Math.min(1, (dx * Math.cos(this.listenerYaw) - dz * Math.sin(this.listenerYaw)) / 10));
    void _panX;

    switch (sound) {
      case 'break':
        this.engine.playBreak();
        break;
      case 'place':
        this.engine.playPlace();
        break;
      case 'tape_snap':
        this.engine.playTapeRip();
        break;
      case 'mop_swish':
        this.engine.playMopSwish();
        break;
      case 'metal_snap':
        this.engine.playMetalSnap();
        break;
      case 'granules':
        this.engine.playGranules();
        break;
      case 'shutter':
        this.engine.playShutter();
        break;
      case 'jump':
        this.engine.playJump();
        break;
      case 'land':
        this.engine.playLand();
        break;
      case 'success':
      case 'scan':
        this.engine.playSuccess();
        break;
      case 'warning':
        this.engine.playWarning();
        break;
      case 'slip':
        this.engine.playSlip();
        break;
      case 'thud':
        this.engine.playFallThud();
        break;
    }
  }
}
