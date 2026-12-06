/**
 * Procedural Web Audio synthesizer with ±10% pitch micro-variation.
 * Covers voxel interactions plus SST hazard, slip, trip, radio and alarm cues.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;

  unlock(): void {
    if (typeof window === 'undefined') {
      return;
    }
    if (!this.ctx) {
      const AudioCtx = window.AudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  playBreak(): void {
    this.playTone(170, 85, 0.09, 'triangle', 0.14);
  }

  playPlace(): void {
    this.playTone(240, 320, 0.06, 'sine', 0.11);
  }

  playJump(): void {
    this.playTone(190, 360, 0.09, 'sine', 0.08);
  }

  playLand(): void {
    this.playTone(110, 58, 0.07, 'triangle', 0.09);
  }

  playSuccess(): void {
    this.playTone(523, 659, 0.09, 'sine', 0.12);
    setTimeout(() => this.playTone(659, 784, 0.12, 'sine', 0.12), 75);
  }

  playWarning(): void {
    this.playTone(440, 310, 0.14, 'sawtooth', 0.09);
  }

  playSlip(): void {
    this.playTone(620, 220, 0.18, 'sine', 0.14);
  }

  playFallThud(): void {
    this.playTone(95, 32, 0.25, 'triangle', 0.22);
  }

  playRadio(): void {
    this.playTone(880, 920, 0.06, 'square', 0.06);
    setTimeout(() => this.playTone(660, 680, 0.07, 'square', 0.05), 80);
  }

  playAlarm(): void {
    this.playTone(740, 520, 0.22, 'sawtooth', 0.1);
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') {
      return;
    }
    const pitchJitter = 0.9 + Math.random() * 0.2;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq * pitchJitter), now + durationSec);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.01);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
