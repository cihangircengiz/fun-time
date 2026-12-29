// 100% offline procedural Web Audio API sound effects + gentle winter music-box loop

const STORAGE_SFX = 'tabubu_sfx_enabled';
const STORAGE_MUSIC = 'tabubu_music_enabled';

// Soft festive music-box melody (midi notes, quarter-note steps)
const MELODY_NOTES: Array<{ midi: number; dur: number }> = [
  { midi: 76, dur: 0.45 }, // E5
  { midi: 76, dur: 0.45 }, // E5
  { midi: 76, dur: 0.9 }, // E5
  { midi: 76, dur: 0.45 },
  { midi: 76, dur: 0.45 },
  { midi: 76, dur: 0.9 },
  { midi: 76, dur: 0.45 }, // E5
  { midi: 79, dur: 0.45 }, // G5
  { midi: 72, dur: 0.65 }, // C5
  { midi: 74, dur: 0.25 }, // D5
  { midi: 76, dur: 1.5 }, // E5
  { midi: 77, dur: 0.45 }, // F5
  { midi: 77, dur: 0.45 },
  { midi: 77, dur: 0.65 },
  { midi: 77, dur: 0.25 },
  { midi: 77, dur: 0.45 },
  { midi: 76, dur: 0.45 },
  { midi: 76, dur: 0.45 },
  { midi: 76, dur: 0.25 },
  { midi: 76, dur: 0.25 },
  { midi: 76, dur: 0.45 },
  { midi: 74, dur: 0.45 },
  { midi: 74, dur: 0.45 },
  { midi: 76, dur: 0.45 },
  { midi: 74, dur: 0.9 },
  { midi: 79, dur: 0.9 },
  { midi: 0, dur: 0.6 },
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxEnabled: boolean;
  private musicEnabled: boolean;
  private musicTimer: number | null = null;
  private musicStep = 0;

  constructor() {
    this.sfxEnabled = this.readBool(STORAGE_SFX, true);
    this.musicEnabled = this.readBool(STORAGE_MUSIC, false);
  }

  private readBool(key: string, fallback: boolean): boolean {
    try {
      const val = localStorage.getItem(key);
      if (val === null) return fallback;
      return val === '1';
    } catch {
      return fallback;
    }
  }

  public isSfxEnabled(): boolean {
    return this.sfxEnabled;
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    try {
      localStorage.setItem(STORAGE_SFX, enabled ? '1' : '0');
    } catch {
      // Ignore
    }
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    try {
      localStorage.setItem(STORAGE_MUSIC, enabled ? '1' : '0');
    } catch {
      // Ignore
    }
    if (enabled) {
      this.unlock();
      this.startMusicLoop();
    } else {
      this.stopMusicLoop();
    }
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (this.musicEnabled && this.musicTimer === null) {
      this.startMusicLoop();
    }
  }

  private getContext(): AudioContext | null {
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state === 'suspended') return null;
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.16,
    delay = 0,
    endFreq?: number,
  ): void {
    if (!this.sfxEnabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  public countdownTick(): void {
    this.playTone(660, 0.14, 'triangle', 0.14);
  }

  public go(): void {
    this.playTone(523.25, 0.16, 'triangle', 0.16, 0);
    this.playTone(659.25, 0.16, 'triangle', 0.16, 0.08);
    this.playTone(1046.5, 0.35, 'sine', 0.18, 0.16);
  }

  public correct(): void {
    this.playTone(659.25, 0.14, 'sine', 0.16, 0);
    this.playTone(880, 0.22, 'sine', 0.18, 0.07);
    this.playTone(1318.5, 0.28, 'triangle', 0.12, 0.13);
  }

  public correctDouble(): void {
    this.playTone(587.33, 0.13, 'sine', 0.16, 0);
    this.playTone(783.99, 0.14, 'sine', 0.18, 0.06);
    this.playTone(1046.5, 0.18, 'triangle', 0.18, 0.12);
    this.playTone(1567.98, 0.36, 'sine', 0.16, 0.19);
  }

  public comboCorrect(combo: number): void {
    const pitchBoost = Math.pow(1.06, Math.min(8, Math.max(0, combo - 2)));
    this.playTone(659.25 * pitchBoost, 0.12, 'sine', 0.16, 0);
    this.playTone(880 * pitchBoost, 0.15, 'triangle', 0.18, 0.06);
    this.playTone(1174.66 * pitchBoost, 0.28, 'sine', 0.17, 0.12);
  }

  public jingleBell(): void {
    [1318.5, 1567.98, 1760, 1567.98].forEach((f, i) => {
      this.playTone(f, 0.18, 'sine', 0.09, i * 0.055);
      this.playTone(f * 2, 0.11, 'triangle', 0.035, i * 0.055);
    });
  }

  public snowballThrow(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bufSize = Math.floor(ctx.sampleRate * 0.18);
    const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufSize) * Math.PI);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(480, now + 0.18);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  public reactionPop(): void {
    this.playTone(720, 0.09, 'sine', 0.065, 0, 980);
  }

  public sabotageAlert(type: 'freeze' | 'flip' | 'storm' | 'blackout'): void {
    if (type === 'freeze') {
      this.playTone(1760, 0.16, 'sine', 0.11, 0, 2093);
      this.playTone(2349, 0.24, 'triangle', 0.08, 0.08, 1760);
    } else if (type === 'flip') {
      this.playTone(520, 0.22, 'sawtooth', 0.09, 0, 240);
      this.playTone(240, 0.22, 'triangle', 0.09, 0.14, 620);
    } else if (type === 'blackout') {
      this.playTone(300, 0.34, 'sawtooth', 0.11, 0, 62);
      this.playTone(180, 0.28, 'sine', 0.09, 0.05, 50);
    } else {
      this.playTone(320, 0.26, 'sawtooth', 0.08, 0, 190);
      this.playTone(880, 0.18, 'triangle', 0.07, 0.08, 440);
    }
  }

  public shieldBlock(): void {
    this.playTone(523.25, 0.18, 'triangle', 0.14, 0, 783.99);
    this.playTone(1046.5, 0.26, 'sine', 0.16, 0.06);
    this.playTone(1567.98, 0.38, 'sine', 0.13, 0.13);
  }

  public taboo(): void {
    this.playTone(185, 0.32, 'sawtooth', 0.13, 0, 118);
    this.playTone(145, 0.34, 'square', 0.08, 0.06, 98);
  }

  public pass(): void {
    this.playTone(440, 0.14, 'triangle', 0.11, 0, 290);
  }

  public timerTick(): void {
    this.playTone(900, 0.045, 'square', 0.05);
  }

  public timerTickUrgent(): void {
    this.playTone(1180, 0.065, 'square', 0.085);
    this.playTone(880, 0.06, 'triangle', 0.05, 0.07);
  }

  public turnEnd(): void {
    // Festive sleigh bell chime cascade
    [1046.5, 987.77, 880, 783.99].forEach((f, idx) => {
      this.playTone(f, 0.35, 'sine', 0.14, idx * 0.09);
      this.playTone(f * 2, 0.2, 'triangle', 0.05, idx * 0.09);
    });
  }

  public specialTile(): void {
    this.playTone(783.99, 0.16, 'sine', 0.14, 0);
    this.playTone(987.77, 0.16, 'sine', 0.14, 0.09);
    this.playTone(1174.66, 0.2, 'sine', 0.15, 0.18);
    this.playTone(1567.98, 0.4, 'triangle', 0.16, 0.27);
  }

  public fireworkPop(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const bufSize = Math.floor(ctx.sampleRate * 0.28);
    const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.22));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(600 + Math.random() * 900, now);
    filter.Q.setValueAtTime(1.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  public victory(): void {
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5];
    const delays = [0, 0.11, 0.22, 0.34, 0.5, 0.62, 0.78];
    fanfare.forEach((freq, i) => {
      this.playTone(freq, i === fanfare.length - 1 ? 0.75 : 0.22, 'triangle', 0.18, delays[i]);
      this.playTone(freq * 1.5, 0.2, 'sine', 0.05, delays[i]);
    });
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    const playNext = () => {
      if (!this.musicEnabled) {
        this.musicTimer = null;
        return;
      }
      const step = MELODY_NOTES[this.musicStep % MELODY_NOTES.length];
      this.musicStep++;

      if (step.midi > 0) {
        const ctx = this.getContext();
        if (ctx) {
          const now = ctx.currentTime;
          const freq = midiToFreq(step.midi);
          const osc = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          const gain = ctx.createGain();

          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now);
          osc2.type = 'triangle';
          osc2.frequency.setValueAtTime(freq * 2, now);

          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(0.032, now + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + step.dur * 1.25);

          const g2 = ctx.createGain();
          g2.gain.setValueAtTime(0.2, now);

          osc.connect(gain);
          osc2.connect(g2);
          g2.connect(gain);
          gain.connect(ctx.destination);

          osc.start(now);
          osc2.start(now);
          osc.stop(now + step.dur * 1.3 + 0.05);
          osc2.stop(now + step.dur * 1.3 + 0.05);
        }
      }

      this.musicTimer = window.setTimeout(playNext, step.dur * 1000);
    };

    playNext();
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null) {
      window.clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
