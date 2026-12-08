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

  playMopSwish(): void {
    this.playNoiseSweep(340, 880, 0.24, 'bandpass', 0.18);
    setTimeout(() => this.playTone(420, 290, 0.08, 'sine', 0.06), 70);
  }

  playTapeRip(): void {
    this.playNoiseSweep(1600, 950, 0.13, 'highpass', 0.14);
  }

  playMetalSnap(): void {
    this.playTone(320, 140, 0.07, 'square', 0.1);
    this.playTone(640, 480, 0.06, 'triangle', 0.08);
  }

  playGranules(): void {
    this.playNoiseSweep(2400, 1400, 0.18, 'bandpass', 0.14);
  }

  playShutter(): void {
    this.playTone(1100, 520, 0.04, 'triangle', 0.1);
    setTimeout(() => this.playTone(880, 420, 0.05, 'triangle', 0.08), 55);
  }

  private playNoiseSweep(
    startFreq: number,
    endFreq: number,
    durationSec: number,
    filterType: BiquadFilterType,
    volume: number
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') {
      return;
    }
    const sampleRate = this.ctx.sampleRate;
    const frameCount = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = this.ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    const now = this.ctx.currentTime;
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), now + durationSec);
    filter.Q.value = 1.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + durationSec + 0.01);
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
