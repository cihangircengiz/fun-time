export type SoundMode = 'tv' | 'phone';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private unlocked = false;

  public get isUnlocked(): boolean {
    return this.unlocked && this.ctx?.state === 'running';
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noiseBuffer) {
      const length = Math.floor(ctx.sampleRate * 1.2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.noiseBuffer;
  }

  public async unlock(): Promise<boolean> {
    try {
      const nav = navigator as unknown as { audioSession?: { type: string } };
      if (nav.audioSession) {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Desteklemeyen tarayıcılarda yoksay
    }
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      // iOS Safari sessiz buffer ile ses kanalını aç
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      this.unlocked = ctx.state === 'running';
      return this.unlocked;
    } catch {
      return false;
    }
  }

  public playTick(heat: number, isTock: boolean, mode: SoundMode = 'tv'): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const h = Math.max(0, Math.min(1, heat));

    // Keskin mutfak saati tik-tak klik sesi
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = mode === 'phone' ? 'square' : 'triangle';
    const baseFreq = isTock ? 680 + h * 420 : 980 + h * 540;
    clickOsc.frequency.setValueAtTime(baseFreq, now);
    clickOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.35, now + 0.045);

    const vol = mode === 'phone' ? 0.24 + h * 0.2 : 0.14 + h * 0.16;
    clickGain.gain.setValueAtTime(0.001, now);
    clickGain.gain.linearRampToValueAtTime(vol, now + 0.004);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    clickOsc.connect(clickGain);
    clickGain.connect(ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.065);

    // Heyecan veren kalp atışı / sub-bass nabzı
    const thumpOsc = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thumpOsc.type = 'sine';
    const thumpFreq = mode === 'phone' ? 135 + h * 45 : 75 + h * 45;
    thumpOsc.frequency.setValueAtTime(thumpFreq, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(mode === 'phone' ? 46 : 38, now + (mode === 'phone' ? 0.13 : 0.11));

    const thumpVol =
      mode === 'phone'
        ? 0.38 * (0.55 + h * 0.7)
        : 0.2 * (0.45 + h * 0.75);
    const thumpDur = mode === 'phone' ? 0.13 : 0.12;
    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.linearRampToValueAtTime(thumpVol, now + 0.008);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + thumpDur);

    thumpOsc.connect(thumpGain);
    thumpGain.connect(ctx.destination);
    thumpOsc.start(now);
    thumpOsc.stop(now + thumpDur + 0.01);

    // TV'de hafif fitil / kızartma cızırtısı
    if (mode === 'tv' && h > 0.2) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200 + h * 2600, now);
      filter.Q.setValueAtTime(2.5, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.03 + h * 0.08, now + 0.01);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now, Math.random() * 0.4, 0.1);
    }
  }

  public playPass(): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.18);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playUndo(): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Hakem düdüğü / komik geri sarma
    [0, 0.11].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const f = i === 0 ? 520 : 340;
      osc.frequency.setValueAtTime(f, now + offset);
      osc.frequency.linearRampToValueAtTime(f * 0.72, now + offset + 0.09);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now + offset);

      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.18, now + offset + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.095);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.1);
    });
  }

  public playChaos(): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const notes = [440, 587.33, 880, 622.25];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const start = now + i * 0.075;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.22, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.19);
    });
  }

  public playExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // 1. Sub-bass boom
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(130, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.75);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.65, now + 0.01);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.95);

    // 2. Patlama gürültü patırtısı
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.95);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.55, now + 0.012);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now, 0, 1.1);

    // 3. Komik düşüş ıslığı ("piiuuuu!")
    const whistle = ctx.createOscillator();
    const wGain = ctx.createGain();
    whistle.type = 'sine';
    whistle.frequency.setValueAtTime(980, now + 0.12);
    whistle.frequency.exponentialRampToValueAtTime(180, now + 0.75);
    wGain.gain.setValueAtTime(0.001, now + 0.12);
    wGain.gain.linearRampToValueAtTime(0.14, now + 0.18);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    whistle.connect(wGain);
    wGain.connect(ctx.destination);
    whistle.start(now + 0.12);
    whistle.stop(now + 0.8);
  }

  public playVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const times = [0, 0.12, 0.24, 0.36, 0.56, 0.68];

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + times[i];
      const dur = i === notes.length - 1 ? 0.55 : 0.18;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.24, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
  }
}

export const soundEngine = new SoundEngine();

// Buzzer SFX uzantıları SoundEngine üzerine prototype ile eklemek yerine dışa aktarılan yardımcılar olarak
export function playBuzzerSfx(
  kind: 'press' | 'unlock' | 'correct' | 'wrong' | 'hint',
): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  const win = window as unknown as { __buzzerSfxCtx?: AudioContext };
  if (!win.__buzzerSfxCtx) {
    win.__buzzerSfxCtx = new AudioCtx();
  }
  const ctx = win.__buzzerSfxCtx;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  if (ctx.state !== 'running') return;
  const now = ctx.currentTime;

  const beep = (
    freq: number,
    endFreq: number,
    startOffset: number,
    dur: number,
    type: OscillatorType,
    vol: number,
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    const t = now + startOffset;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t + dur);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  };

  if (kind === 'press') {
    beep(580, 920, 0, 0.14, 'square', 0.22);
    beep(880, 1180, 0.08, 0.18, 'triangle', 0.22);
  } else if (kind === 'unlock') {
    beep(520, 680, 0, 0.1, 'sine', 0.18);
  } else if (kind === 'correct') {
    beep(523.25, 523.25, 0, 0.12, 'triangle', 0.22);
    beep(659.25, 659.25, 0.1, 0.12, 'triangle', 0.22);
    beep(783.99, 783.99, 0.2, 0.14, 'triangle', 0.24);
    beep(1046.5, 1046.5, 0.31, 0.32, 'triangle', 0.24);
  } else if (kind === 'wrong') {
    beep(230, 150, 0, 0.22, 'sawtooth', 0.22);
    beep(175, 110, 0.18, 0.32, 'sawtooth', 0.22);
  } else if (kind === 'hint') {
    beep(740, 880, 0, 0.1, 'sine', 0.14);
    beep(988, 1046, 0.09, 0.16, 'sine', 0.14);
  }
}
