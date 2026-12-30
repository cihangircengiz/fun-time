import type { GameEventEffect, GamePhase, TeamId } from '../../shared/types';
import { MusicComposer } from './musicComposer';

type SoundName = GameEventEffect | 'click' | 'vote' | 'tick';

const SFX_MUTE_KEY = 'hk_sfx_muted';
const MUSIC_MUTE_KEY = 'hk_music_muted';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private composer: MusicComposer | null = null;
  private sfxMuted: boolean;
  private musicMuted: boolean;
  private musicDucked = false;
  private hasExplicitMusicPref: boolean;
  private unlocked = false;
  private sessionActive = false;
  private desiredPhase: GamePhase = 'lobby';
  private desiredWinner: TeamId | null = null;
  private listeners = new Set<() => void>();

  constructor() {
    try {
      this.sfxMuted = localStorage.getItem(SFX_MUTE_KEY) === '1';
      const savedMusic = localStorage.getItem(MUSIC_MUTE_KEY);
      this.hasExplicitMusicPref = savedMusic !== null;
      this.musicMuted = savedMusic === '1';
    } catch {
      this.sfxMuted = false;
      this.musicMuted = false;
      this.hasExplicitMusicPref = false;
    }
  }

  public subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private emit(): void {
    for (const cb of this.listeners) cb();
  }

  public setMusicRoleDefault(enabledByDefault: boolean): void {
    if (!this.hasExplicitMusicPref) {
      this.musicMuted = !enabledByDefault;
      this.applyMusicGain();
      this.emit();
    }
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  // Backward-compatible helper
  public isMuted(): boolean {
    return this.sfxMuted;
  }

  public isMusicPlaying(): boolean {
    return this.unlocked && !this.musicMuted;
  }

  public toggleSfx(): boolean {
    this.sfxMuted = !this.sfxMuted;
    try {
      localStorage.setItem(SFX_MUTE_KEY, this.sfxMuted ? '1' : '0');
    } catch {
      // ignore
    }
    this.applySfxGain();
    this.emit();
    return this.sfxMuted;
  }

  public toggleMute(): boolean {
    return this.toggleSfx();
  }

  public toggleMusic(): boolean {
    this.unlock();
    this.musicMuted = !this.musicMuted;
    this.hasExplicitMusicPref = true;
    try {
      localStorage.setItem(MUSIC_MUTE_KEY, this.musicMuted ? '1' : '0');
    } catch {
      // ignore
    }
    this.applyMusicGain();
    if (this.sessionActive && !this.musicMuted) {
      this.composer?.start(this.desiredPhase, this.desiredWinner);
    } else {
      this.composer?.stop();
    }
    this.emit();
    return this.musicMuted;
  }

  public stopMusic(): void {
    this.composer?.stop();
    this.musicDucked = false;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
    }
  }

  public setSessionActive(active: boolean): void {
    this.sessionActive = active;
    if (!active) {
      this.stopMusic();
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => undefined);
      }
      return;
    }
    if (this.unlocked && !this.musicMuted) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx
          .resume()
          .then(() => {
            if (this.sessionActive && !this.musicMuted) {
              this.applyMusicGain();
              this.composer?.start(this.desiredPhase, this.desiredWinner);
            }
          })
          .catch(() => undefined);
      } else {
        this.applyMusicGain();
        this.composer?.start(this.desiredPhase, this.desiredWinner);
      }
    }
  }

  public setPhaseMusic(phase: GamePhase, winner?: TeamId | null): void {
    this.desiredPhase = phase;
    this.desiredWinner = winner ?? null;
    if (this.sessionActive && this.unlocked && !this.musicMuted) {
      this.composer?.start(this.desiredPhase, this.desiredWinner);
    }
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.ctx.destination);
      this.applySfxGain();

      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.ctx.destination);
      this.applyMusicGain();

      this.composer = new MusicComposer(this.ctx, this.musicGain);
    }

    const markReady = () => {
      if (!this.unlocked) {
        this.unlocked = true;
        if (this.sessionActive && !this.musicMuted) {
          this.composer?.start(this.desiredPhase, this.desiredWinner);
        }
        this.emit();
      } else if (this.sessionActive && !this.musicMuted) {
        this.composer?.start(this.desiredPhase, this.desiredWinner);
      }
    };

    if (this.ctx.state === 'suspended') {
      this.ctx
        .resume()
        .then(markReady)
        .catch(() => undefined);
    } else {
      markReady();
    }
  }

  private applySfxGain(): void {
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxMuted ? 0.0001 : 0.9, this.ctx.currentTime, 0.04);
    }
  }

  private applyMusicGain(): void {
    if (this.musicGain && this.ctx) {
      const target = this.musicMuted ? 0.0001 : this.musicDucked ? 0.14 : 0.55;
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.14);
    }
  }

  public setDucking(ducked: boolean): void {
    this.musicDucked = ducked;
    this.applyMusicGain();
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.14,
    delay = 0,
    endFreq?: number,
  ): void {
    if (this.sfxMuted) return;
    this.unlock();
    const ctx = this.ctx;
    const out = this.sfxGain;
    if (!ctx || !out) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  private noiseBurst(duration: number, filterFreq: number, gainPeak = 0.12, delay = 0): void {
    if (this.sfxMuted || !this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, ctx.currentTime + delay);

    const g = ctx.createGain();
    const t = ctx.currentTime + delay;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  public play(name: SoundName): void {
    if (this.sfxMuted) return;
    switch (name) {
      case 'click':
        this.tone(540, 0.055, 'triangle', 0.08, 0, 720);
        break;
      case 'vote':
        this.tone(330, 0.11, 'triangle', 0.13, 0, 494);
        this.tone(660, 0.08, 'sine', 0.05, 0.04);
        break;
      case 'tick':
        this.tone(920, 0.045, 'square', 0.045);
        this.tone(110, 0.07, 'sine', 0.08, 0, 65);
        break;
      case 'night_fall':
        // Mystical descending dusk chime into lullaby
        this.tone(659, 0.75, 'sine', 0.12, 0, 494);
        this.tone(440, 0.9, 'triangle', 0.1, 0.18, 220);
        this.tone(220, 1.1, 'sine', 0.13, 0.35, 110);
        break;
      case 'dawn':
        // Sunrise harp glissando + morning bell + sweet bird trill
        [392, 494, 587, 784, 988].forEach((f, idx) => {
          this.tone(f, 0.55, 'triangle', 0.09, idx * 0.075);
        });
        this.tone(2200, 0.08, 'sine', 0.04, 0.45, 2900);
        this.tone(2450, 0.09, 'sine', 0.04, 0.56, 3150);
        break;
      case 'kill':
        // Dramatic sub boom + ominous D-minor chord + resonant church bell toll
        this.tone(120, 0.95, 'sawtooth', 0.14, 0, 38);
        this.tone(146.8, 1.1, 'triangle', 0.16, 0.02, 52);
        this.tone(293.7, 1.2, 'sine', 0.14, 0.12); // D4
        this.tone(349.2, 1.1, 'sine', 0.1, 0.14); // F4
        this.tone(440, 1.35, 'triangle', 0.08, 0.16); // A4 bell overtone
        this.noiseBurst(0.35, 420, 0.12);
        break;
      case 'saved':
        // Angelic ascending major-9th shield shimmer
        [523.25, 659.25, 783.99, 987.77, 1174.66].forEach((f, idx) => {
          this.tone(f, 0.65, 'sine', 0.1, idx * 0.065);
        });
        break;
      case 'blocked':
        // Playful mischievous slide chime
        this.tone(523, 0.16, 'triangle', 0.11, 0, 392);
        this.tone(440, 0.22, 'sine', 0.1, 0.12, 293);
        this.tone(660, 0.14, 'triangle', 0.07, 0.24, 523);
        break;
      case 'mayor':
        // Royal 4-note brass trumpet fanfare + golden swell
        this.tone(392, 0.18, 'sawtooth', 0.075, 0);
        this.tone(523.25, 0.18, 'sawtooth', 0.08, 0.15);
        this.tone(659.25, 0.2, 'sawtooth', 0.085, 0.3);
        this.tone(783.99, 0.7, 'sawtooth', 0.095, 0.46);
        this.tone(392, 0.7, 'triangle', 0.11, 0.46);
        this.tone(523.25, 0.7, 'triangle', 0.1, 0.46);
        break;
      case 'jester_win':
        // Playful jester bells + circus calliope flourish
        [523, 622, 740, 880, 1046].forEach((f, idx) => {
          this.tone(f, 0.18, 'square', 0.065, idx * 0.085);
        });
        this.tone(1174, 0.55, 'triangle', 0.12, 0.48);
        break;
      case 'fireworks':
        // Whistle up + muffled pop + sparkle crackle
        this.tone(320, 0.34, 'sine', 0.07, 0, 1250);
        this.noiseBurst(0.45, 780, 0.16, 0.32);
        this.tone(110, 0.4, 'sine', 0.16, 0.32, 36);
        [1046, 1318, 1568, 1976].forEach((f, idx) => {
          this.tone(f, 0.16, 'triangle', 0.06, 0.38 + idx * 0.055);
        });
        break;
      case 'ghost_boo':
        // Playful spooky theremin glide + airy whisper
        this.tone(520, 0.42, 'sine', 0.11, 0, 290);
        this.tone(310, 0.48, 'sine', 0.09, 0.18, 610);
        this.tone(590, 0.55, 'triangle', 0.06, 0.42, 240);
        this.noiseBurst(0.55, 1100, 0.07, 0.04);
        break;
    }
  }
}

export const soundEngine = new SoundEngine();
