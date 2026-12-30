import type { GamePhase, TeamId } from '../../shared/types';

export const PHASE_MUSIC_LABELS: Record<GamePhase, string> = {
  lobby: 'Yılbaşı Valsi',
  role_reveal: 'Gizemli Gerilim',
  night: 'Gece Ninnisi',
  morning_report: 'Sabah Uyanışı',
  day_discussion: 'Köy Sabahı',
  day_voting: 'Oylama Gerilimi',
  day_defense: 'Sanık Kürsüsü',
  vote_result: 'Karar Anı',
  game_over: 'Zafer Kutlaması',
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class MusicComposer {
  private ctx: AudioContext;
  private outGain: GainNode;
  private noiseBuffer: AudioBuffer;
  private intervalId: number | null = null;
  private startTimerId: number | null = null;
  private currentKey = '';
  private step = 0;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.outGain = ctx.createGain();
    this.outGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.outGain.connect(destination);

    // Reusable soft white-noise buffer for sleigh bells, breeze, & percussion
    const len = ctx.sampleRate * 0.5;
    this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  public start(phase: GamePhase, winner?: TeamId | null): void {
    const key = phase === 'game_over' ? `game_over:${winner ?? 'koyluler'}` : phase;
    if (this.currentKey === key && this.intervalId !== null) return;
    this.currentKey = key;
    this.clearLoop();
    this.step = 0;

    // Gentle crossfade swell
    const now = this.ctx.currentTime;
    this.outGain.gain.cancelScheduledValues(now);
    this.outGain.gain.setValueAtTime(Math.max(0.0001, this.outGain.gain.value), now);
    this.outGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    this.outGain.gain.linearRampToValueAtTime(0.85, now + 0.55);

    const stepMs = this.getStepMs(phase);
    // Fire first beat shortly after crossfade starts
    const tick = () => {
      if (this.ctx.state !== 'running') return;
      this.playStep(phase, winner ?? null, this.step);
      this.step += 1;
    };
    this.startTimerId = window.setTimeout(() => {
      this.startTimerId = null;
      if (this.currentKey === key) tick();
    }, 150);
    this.intervalId = window.setInterval(tick, stepMs);
  }

  public stop(): void {
    this.currentKey = '';
    this.clearLoop();
    const now = this.ctx.currentTime;
    this.outGain.gain.cancelScheduledValues(now);
    this.outGain.gain.setValueAtTime(Math.max(0.0001, this.outGain.gain.value), now);
    this.outGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
  }

  public dispose(): void {
    this.stop();
    this.outGain.disconnect();
  }

  private clearLoop(): void {
    if (this.startTimerId !== null) {
      window.clearTimeout(this.startTimerId);
      this.startTimerId = null;
    }
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private getStepMs(phase: GamePhase): number {
    switch (phase) {
      case 'lobby':
        return 420; // Cozy 3/4 waltz
      case 'role_reveal':
        return 520; // Slow suspense pulse
      case 'night':
        return 500; // Calm 6/8 lullaby
      case 'morning_report':
        return 460; // Bright sunrise harp & birds
      case 'day_discussion':
        return 390; // Warm village morning pluck
      case 'day_voting':
        return 270; // Driving dramatic tension
      case 'day_defense':
        return 210; // Fast heartbeat courtroom pulse!
      case 'vote_result':
        return 540; // Heavy suspense swell
      case 'game_over':
        return 290; // Upbeat celebration
    }
  }

  // --- Voices ---

  private celesta(midi: number, dur = 1.1, gain = 0.09, delay = 0): void {
    const t = this.ctx.currentTime + delay;
    const freq = midiToFreq(midi);

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.frequency.setValueAtTime(freq * 2, t);

    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.18, t);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc1.connect(g);
    osc2.connect(g2);
    g2.connect(g);
    g.connect(this.outGain);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.05);
    osc2.stop(t + dur + 0.05);
  }

  private padChord(midis: number[], dur = 2.6, gain = 0.045, cutoff = 900): void {
    const t = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + Math.min(0.6, dur * 0.25));
    g.gain.linearRampToValueAtTime(gain * 0.72, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    filter.connect(g);
    g.connect(this.outGain);

    for (const m of midis) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(m), t);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.08);
    }
  }

  private pluck(midi: number, dur = 0.34, gain = 0.08, delay = 0): void {
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToFreq(midi), t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, t);
    filter.frequency.exponentialRampToValueAtTime(480, t + dur);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.outGain);
    osc.start(t);
    osc.stop(t + dur + 0.04);
  }

  private timpani(midi = 41, dur = 0.5, gain = 0.14): void {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const base = midiToFreq(midi);
    osc.frequency.setValueAtTime(base * 1.45, t);
    osc.frequency.exponentialRampToValueAtTime(base, t + 0.09);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(g);
    g.connect(this.outGain);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private sleighBell(gain = 0.03, dur = 0.08): void {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(6800, t);
    filter.Q.setValueAtTime(2.5, t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.outGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  private birdChirp(delay = 0, pitch = 2100): void {
    const t = this.ctx.currentTime + delay;
    for (let i = 0; i < 2; i++) {
      const s = t + i * 0.11;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pitch + i * 240, s);
      osc.frequency.exponentialRampToValueAtTime(pitch + 650 + i * 180, s + 0.055);
      osc.frequency.exponentialRampToValueAtTime(pitch + 120, s + 0.095);

      g.gain.setValueAtTime(0.0001, s);
      g.gain.linearRampToValueAtTime(0.035, s + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.1);

      osc.connect(g);
      g.connect(this.outGain);
      osc.start(s);
      osc.stop(s + 0.11);
    }
  }

  // --- Phase Score Sequencer ---

  private playStep(phase: GamePhase, winner: TeamId | null, step: number): void {
    if (phase === 'lobby') {
      // Cozy 3/4 New Year's Waltz: Cmaj7 - Am7 - Fmaj7 - G7
      const chords = [
        [48, 55, 59, 64],
        [45, 52, 57, 60],
        [41, 48, 53, 57],
        [43, 50, 55, 59],
      ];
      const melodies = [72, 76, 79, 76, 74, 72, 71, 74, 76, 72, 69, 72];
      const bar = Math.floor(step / 3) % chords.length;
      const beat = step % 3;
      if (beat === 0) {
        this.padChord(chords[bar], 1.5, 0.04, 1100);
        this.pluck(chords[bar][0] - 12, 0.45, 0.08);
      } else {
        this.sleighBell(0.025, 0.07);
        this.pluck(chords[bar][1 + (beat % 2)], 0.25, 0.045);
      }
      if (beat === 0 || beat === 2) {
        this.celesta(melodies[step % melodies.length], 0.95, 0.075);
      }
      return;
    }

    if (phase === 'role_reveal') {
      // Mysterious D-minor tension
      const chords = [
        [38, 45, 50, 53],
        [34, 41, 46, 50],
        [36, 43, 48, 52],
        [33, 40, 45, 49],
      ];
      const beat = step % 4;
      const bar = Math.floor(step / 4) % chords.length;
      if (beat === 0) {
        this.padChord(chords[bar], 2.2, 0.055, 680);
        this.timpani(chords[bar][0], 0.65, 0.11);
      }
      if (beat === 2) {
        this.timpani(chords[bar][0] + 7, 0.42, 0.07);
      }
      const shimmer = [74, 77, 81, 76, 73, 76, 79, 81];
      this.celesta(shimmer[step % shimmer.length], 1.2, 0.055);
      return;
    }

    if (phase === 'night') {
      // Gentle 6/8 Music-Box Lullaby ("Gece Ninnisi"): Am - Fmaj7 - C - E7
      const chords = [
        [45, 52, 57, 60],
        [41, 48, 52, 57],
        [48, 55, 60, 64],
        [40, 47, 52, 56],
      ];
      const lullaby: Array<number | null> = [
        72, 71, 69, 72, null, 69,
        69, 72, 76, 74, null, 72,
        76, 79, 76, 72, 74, 72,
        71, 68, 71, 69, null, null,
      ];
      const bar = Math.floor(step / 6) % chords.length;
      const beat = step % 6;
      if (beat === 0) {
        this.padChord(chords[bar], 3.2, 0.048, 580);
      }
      // Soft rocking music-box accompaniment
      const arpNotes = [chords[bar][0] + 12, chords[bar][1] + 12, chords[bar][2] + 12];
      this.celesta(arpNotes[beat % 3], 1.05, 0.036);

      const note = lullaby[step % lullaby.length];
      if (note !== null) {
        this.celesta(note, 1.55, 0.088);
      }
      return;
    }

    if (phase === 'morning_report') {
      // Sunrise Awakening ("Sabah Uyanışı"): ascending harp & morning birds!
      const bar = Math.floor(step / 4) % 2;
      const arp = bar === 0 ? [60, 64, 67, 72, 76] : [65, 69, 72, 76, 79];
      const beat = step % 4;
      if (beat === 0) {
        this.padChord(bar === 0 ? [48, 55, 60, 64] : [41, 48, 53, 57], 2.1, 0.055, 1600);
        arp.forEach((n, idx) => this.celesta(n, 1.25, 0.065, idx * 0.085));
      }
      if (beat === 2) {
        this.birdChirp(0, bar === 0 ? 2200 : 2500);
      }
      if (beat === 3 && bar === 1) {
        this.birdChirp(0.08, 1980);
      }
      return;
    }

    if (phase === 'day_discussion') {
      // Cozy bright G-major Village Morning
      const chords = [
        [43, 50, 55, 59], // G
        [40, 47, 52, 55], // Em
        [48, 55, 60, 64], // C
        [45, 50, 57, 62], // D
      ];
      const melody = [67, 71, 74, 71, 69, 71, 72, 74, 76, 74, 71, 67, 69, 72, 74, 71];
      const bar = Math.floor(step / 4) % chords.length;
      const beat = step % 4;
      if (beat === 0) {
        this.padChord(chords[bar], 1.75, 0.036, 1300);
        this.pluck(chords[bar][0], 0.4, 0.07);
      }
      this.pluck(melody[step % melody.length], 0.3, 0.065);
      if (step % 12 === 5) {
        this.birdChirp(0.02, 2350);
      }
      return;
    }

    if (phase === 'day_voting') {
      // Driving E-minor dramatic ostinato & clock tick
      const bass = [40, 40, 43, 40, 45, 40, 43, 42];
      const note = bass[step % bass.length];
      const beat = step % 4;
      this.pluck(note, 0.22, 0.1);
      if (beat === 0 || beat === 2) {
        this.timpani(note - 12, 0.26, 0.11);
      }
      if (beat === 1 || beat === 3) {
        this.sleighBell(0.022, 0.04); // crisp clock-tick pulse
      }
      if (step % 8 === 0) {
        this.padChord([52, 55, 59, 64], 2.2, 0.05, 850);
      }
      this.celesta(beat === 0 ? 76 : beat === 2 ? 79 : 71, 0.25, 0.035);
      return;
    }

    if (phase === 'day_defense') {
      // Intense courtroom heartbeat timpani + high minor suspense drone
      const beat = step % 4;
      if (beat === 0) {
        this.timpani(36, 0.24, 0.16);
      } else if (beat === 1) {
        this.timpani(33, 0.18, 0.1);
      }
      if (step % 8 === 0) {
        this.padChord([45, 52, 57, 60], 2.0, 0.055, 720);
      }
      this.sleighBell(0.018, 0.035);
      if (beat === 2) {
        this.celesta(step % 8 < 4 ? 81 : 80, 0.35, 0.038);
      }
      return;
    }

    if (phase === 'vote_result') {
      const beat = step % 4;
      if (beat === 0) {
        this.padChord([38, 45, 50, 53], 2.3, 0.058, 620);
        this.timpani(38, 0.65, 0.13);
      }
      if (beat === 2) {
        this.timpani(36, 0.48, 0.09);
      }
      return;
    }

    if (phase === 'game_over') {
      const beat = step % 4;
      if (winner === 'katiller') {
        const chords = [
          [38, 45, 50, 53],
          [33, 40, 45, 49],
        ];
        if (beat === 0) {
          const c = chords[Math.floor(step / 4) % 2];
          this.padChord(c, 1.35, 0.065, 950);
          this.timpani(c[0], 0.5, 0.14);
        }
        const dark = [62, 65, 69, 68, 65, 64, 62, 61];
        this.celesta(dark[step % dark.length], 0.6, 0.075);
      } else if (winner === 'soytari') {
        const carnival = [72, 75, 78, 81, 84, 78, 75, 72];
        this.celesta(carnival[step % carnival.length], 0.35, 0.085);
        this.pluck(carnival[step % carnival.length] - 24, 0.25, 0.08);
        if (beat === 0 || beat === 2) this.sleighBell(0.04, 0.07);
      } else {
        // Joyful major New Year's Victory celebration!
        const chords = [
          [48, 55, 60, 64], // C
          [41, 48, 53, 57], // F
          [43, 50, 55, 59], // G
          [48, 55, 60, 64], // C
        ];
        const fanfare = [72, 76, 79, 84, 79, 76, 77, 81, 84, 79, 74, 79, 83, 84, 79, 72];
        if (beat === 0) {
          const c = chords[Math.floor(step / 4) % chords.length];
          this.padChord(c, 1.3, 0.055, 1900);
          this.timpani(c[0], 0.38, 0.12);
        }
        this.celesta(fanfare[step % fanfare.length], 0.55, 0.09);
        this.sleighBell(0.032, 0.06);
      }
    }
  }
}
