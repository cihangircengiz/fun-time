import { buildHubTtsUrl, getHubVoiceSettings } from '@fun-time/shared';

type SfxKind =
  | 'doorSelect'
  | 'powerPlayThrow'
  | 'iceCrack'
  | 'iceShatter'
  | 'slimeWipe'
  | 'bugSquash'
  | 'zipperPull'
  | 'bombBoom'
  | 'lockPop'
  | 'answerLock'
  | 'correct'
  | 'wrong'
  | 'challengeMatch'
  | 'pyramidStep'
  | 'victory'
  | 'tick'
  | 'drumroll'
  | 'heartbeat'
  | 'pileOnSiren'
  | 'sabotageBoom'
  | 'shieldReflect';

export interface PreparedSpeech {
  audio: HTMLAudioElement;
  text: string;
}

const MAX_SPEECH_LEN = 360;
const SPEECH_FAILSAFE_MS = 24_000;

function truncateSpeechText(text: string, maxLen = MAX_SPEECH_LEN): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen);
  const lastSentence = Math.max(slice.lastIndexOf('.'), slice.lastIndexOf('!'), slice.lastIndexOf('?'), slice.lastIndexOf('…'));
  if (lastSentence >= maxLen * 0.45) {
    return slice.slice(0, lastSentence + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  if (lastSpace >= maxLen * 0.5) {
    return slice.slice(0, lastSpace).trim();
  }
  return slice.trim();
}

class KnowledgeSoundEngine {
  private ctx: AudioContext | null = null;
  private sfxMuted = false;
  private voiceEnabled = true;
  private duckListener: ((active: boolean) => void) | null = null;
  private currentAudio: HTMLAudioElement | null = null;
  private currentOnDone: (() => void) | null = null;
  private speechFailsafeTimer: number | null = null;

  setDuckListener(cb: ((active: boolean) => void) | null): void {
    this.duckListener = cb;
  }

  setSfxMuted(muted: boolean): void {
    this.sfxMuted = muted;
  }

  isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  setVoiceEnabled(enabled: boolean): void {
    this.voiceEnabled = enabled;
    if (!enabled) this.stopSpeech();
  }

  isVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(freq: number, endFreq: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.14): void {
    if (this.sfxMuted) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  play(kind: SfxKind): void {
    switch (kind) {
      case 'doorSelect':
        this.tone(360, 720, 0.18, 'triangle', 0.15);
        break;
      case 'powerPlayThrow':
        this.tone(680, 180, 0.24, 'sawtooth', 0.12);
        break;
      case 'iceCrack':
        this.tone(1800, 900, 0.08, 'square', 0.08);
        break;
      case 'iceShatter':
        this.tone(2400, 600, 0.16, 'triangle', 0.14);
        window.setTimeout(() => this.tone(1600, 300, 0.2, 'sawtooth', 0.09), 50);
        break;
      case 'slimeWipe':
        this.tone(220, 340, 0.09, 'sine', 0.08);
        break;
      case 'bugSquash':
        this.tone(420, 110, 0.09, 'square', 0.11);
        break;
      case 'zipperPull':
        this.tone(900, 1300, 0.05, 'sawtooth', 0.05);
        break;
      case 'bombBoom':
        this.tone(150, 38, 0.42, 'sawtooth', 0.22);
        break;
      case 'lockPop':
        this.tone(640, 960, 0.09, 'triangle', 0.12);
        break;
      case 'answerLock':
        this.tone(520, 660, 0.12, 'triangle', 0.12);
        break;
      case 'correct':
        this.tone(523, 523, 0.12, 'triangle', 0.14);
        window.setTimeout(() => this.tone(659, 659, 0.12, 'triangle', 0.14), 90);
        window.setTimeout(() => this.tone(784, 1046, 0.25, 'triangle', 0.16), 180);
        break;
      case 'wrong':
        this.tone(220, 140, 0.32, 'sawtooth', 0.14);
        break;
      case 'challengeMatch':
        this.tone(620, 930, 0.14, 'triangle', 0.13);
        break;
      case 'pyramidStep':
        this.tone(440, 880, 0.19, 'triangle', 0.14);
        break;
      case 'victory': {
        const notes = [523, 659, 784, 1046, 784, 1046];
        notes.forEach((n, idx) => {
          window.setTimeout(() => this.tone(n, n, idx === notes.length - 1 ? 0.55 : 0.14, 'triangle', 0.16), idx * 130);
        });
        break;
      }
      case 'tick':
        this.tone(860, 620, 0.04, 'sine', 0.05);
        break;
      case 'drumroll': {
        // 1.7s accelerating suspense timpani + snare roll
        let delay = 0;
        let step = 120;
        let idx = 0;
        while (delay < 1680) {
          const d = delay;
          const freq = idx % 2 === 0 ? 115 + d * 0.08 : 165 + d * 0.09;
          const gain = Math.min(0.16, 0.05 + (d / 1700) * 0.11);
          window.setTimeout(() => this.tone(freq, freq * 0.72, 0.065, 'triangle', gain), d);
          delay += step;
          step = Math.max(42, step * 0.88);
          idx += 1;
        }
        window.setTimeout(() => this.tone(95, 52, 0.22, 'sawtooth', 0.18), 1700);
        break;
      }
      case 'heartbeat':
        this.tone(78, 42, 0.16, 'sine', 0.24);
        window.setTimeout(() => this.tone(68, 38, 0.2, 'sine', 0.19), 190);
        break;
      case 'pileOnSiren':
        this.tone(520, 880, 0.22, 'sawtooth', 0.13);
        window.setTimeout(() => this.tone(880, 520, 0.22, 'sawtooth', 0.13), 210);
        window.setTimeout(() => this.tone(520, 940, 0.26, 'sawtooth', 0.14), 420);
        break;
      case 'sabotageBoom':
        this.tone(240, 52, 0.28, 'sawtooth', 0.18);
        window.setTimeout(() => this.tone(620, 180, 0.18, 'triangle', 0.12), 40);
        break;
      case 'shieldReflect':
        this.tone(720, 1480, 0.18, 'triangle', 0.16);
        window.setTimeout(() => this.tone(1120, 2120, 0.22, 'sine', 0.14), 90);
        break;
    }
  }

  private finishCurrentSpeech(): void {
    if (this.speechFailsafeTimer !== null) {
      window.clearTimeout(this.speechFailsafeTimer);
      this.speechFailsafeTimer = null;
    }
    const audio = this.currentAudio;
    const onDone = this.currentOnDone;
    this.currentAudio = null;
    this.currentOnDone = null;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.onabort = null;
      audio.pause();
    }
    this.duckListener?.(false);
    if (onDone) onDone();
  }

  stopSpeech(): void {
    this.finishCurrentSpeech();
  }

  prepareSpeech(text: string): PreparedSpeech | null {
    if (typeof window === 'undefined') return null;
    const vs = getHubVoiceSettings();
    if (!vs.enabled || !this.voiceEnabled) return null;
    const trimmed = truncateSpeechText(text);
    if (!trimmed) return null;
    const audio = new Audio(buildHubTtsUrl(trimmed));
    audio.preload = 'auto';
    audio.load();
    return { audio, text: trimmed };
  }

  speak(textOrPrepared: string | PreparedSpeech, onDone?: () => void): boolean {
    if (typeof window === 'undefined') {
      onDone?.();
      return false;
    }
    const vs = getHubVoiceSettings();
    if (!vs.enabled || !this.voiceEnabled) {
      onDone?.();
      return false;
    }

    let audio: HTMLAudioElement;
    if (typeof textOrPrepared === 'string') {
      const trimmed = truncateSpeechText(textOrPrepared);
      if (!trimmed) {
        onDone?.();
        return false;
      }
      audio = new Audio(buildHubTtsUrl(trimmed));
    } else {
      audio = textOrPrepared.audio;
    }

    this.stopSpeech();
    this.currentAudio = audio;
    this.currentOnDone = onDone ?? null;
    this.duckListener?.(true);

    const done = () => {
      if (this.currentAudio === audio) {
        this.finishCurrentSpeech();
      }
    };
    audio.onended = done;
    audio.onerror = done;
    audio.onabort = done;
    this.speechFailsafeTimer = window.setTimeout(done, SPEECH_FAILSAFE_MS);
    audio.play().catch(done);
    return true;
  }
}

export const knowledgeSound = new KnowledgeSoundEngine();
