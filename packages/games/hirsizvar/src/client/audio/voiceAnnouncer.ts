import {
  buildHubTtsUrl,
  getHubVoiceSettings,
  setHubVoiceSettings,
  subscribeHubVoiceSettings,
} from '@fun-time/shared';
import {
  DEFAULT_VOICE_PRESET_ID,
  VOICE_PRESETS,
  VOICE_PRESET_LIST,
  type VoicePreset,
  type VoicePresetId,
} from '../../shared/constants';
import { soundEngine } from './soundEngine';

const VOICE_ENABLED_KEY = 'hk_voice_enabled';
const VOICE_PRESET_KEY = 'hk_voice_preset';

function stripForSpeech(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ')
    .replace(/[*_`~#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickFallbackTurkishVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const all = window.speechSynthesis.getVoices();
  const tr = all.filter((v) => v.lang.toLowerCase().startsWith('tr'));
  if (tr.length === 0) return null;
  tr.sort((a, b) => {
    const score = (v: SpeechSynthesisVoice) => {
      const n = v.name.toLowerCase();
      let s = 0;
      if (n.includes('natural') || n.includes('neural')) s += 100;
      if (n.includes('online')) s += 80;
      if (n.includes('google')) s += 60;
      return s;
    };
    return score(b) - score(a);
  });
  return tr[0];
}

class VoiceAnnouncer {
  private enabled: boolean;
  private hasExplicitPref: boolean;
  private selectedPresetId: VoicePresetId;
  private speaking = false;
  private queue: Array<{ text: string; force: boolean }> = [];
  private currentText: string | null = null;
  private playSeq = 0;
  private queueGapTimer: number | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private abortController: AbortController | null = null;
  private duckFallbackTimer: number | null = null;
  private listeners = new Set<() => void>();
  private duckListener: ((active: boolean) => void) | null = null;

  public setDuckListener(fn: ((active: boolean) => void) | null): void {
    this.duckListener = fn;
  }

  constructor() {
    let initialPreset: VoicePresetId = DEFAULT_VOICE_PRESET_ID;
    const hubVoice = getHubVoiceSettings();
    this.enabled = hubVoice.enabled;
    this.hasExplicitPref = true;
    try {
      const savedPreset = localStorage.getItem(VOICE_PRESET_KEY);
      if (savedPreset && Object.prototype.hasOwnProperty.call(VOICE_PRESETS, savedPreset)) {
        initialPreset = savedPreset as VoicePresetId;
      }
    } catch {
      // ignore
    }
    this.selectedPresetId = initialPreset;

    if (typeof window !== 'undefined') {
      subscribeHubVoiceSettings((next) => {
        if (this.enabled !== next.enabled) {
          this.enabled = next.enabled;
          if (!next.enabled) this.cancel();
        }
        this.emit();
      });
    }
  }

  public init(): void {
    // No-op kept for lifecycle compatibility
  }

  public setRoleDefault(enabledByDefault: boolean): void {
    if (!this.hasExplicitPref) {
      this.enabled = enabledByDefault;
      this.emit();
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

  public getPresets(): VoicePreset[] {
    return VOICE_PRESET_LIST;
  }

  public getSelectedPresetId(): VoicePresetId {
    return this.selectedPresetId;
  }

  public getSelectedPreset(): VoicePreset {
    return VOICE_PRESETS[this.selectedPresetId] ?? VOICE_PRESETS[DEFAULT_VOICE_PRESET_ID];
  }

  public setPresetId(id: VoicePresetId): void {
    if (!Object.prototype.hasOwnProperty.call(VOICE_PRESETS, id)) return;
    this.selectedPresetId = id;
    try {
      localStorage.setItem(VOICE_PRESET_KEY, id);
    } catch {
      // ignore
    }
    this.emit();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public isBusy(): boolean {
    return this.speaking || this.queue.length > 0;
  }

  public toggleEnabled(): boolean {
    this.enabled = !this.enabled;
    this.hasExplicitPref = true;
    try {
      localStorage.setItem(VOICE_ENABLED_KEY, this.enabled ? '1' : '0');
    } catch {
      // ignore
    }
    setHubVoiceSettings({ enabled: this.enabled });
    if (!this.enabled) {
      this.cancel();
    }
    this.emit();
    return this.enabled;
  }

  private setSpeaking(active: boolean): void {
    this.speaking = active;
    soundEngine.setDucking(active);
    try {
      this.duckListener?.(active);
    } catch {
      // ignore
    }
    this.emit();
  }

  private clearFallbackTimer(): void {
    if (this.duckFallbackTimer !== null) {
      window.clearTimeout(this.duckFallbackTimer);
      this.duckFallbackTimer = null;
    }
  }

  private revokeObjectUrl(): void {
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
  }

  public cancel(): void {
    this.playSeq += 1;
    if (this.queueGapTimer !== null) {
      window.clearTimeout(this.queueGapTimer);
      this.queueGapTimer = null;
    }
    this.queue = [];
    this.currentText = null;
    this.clearFallbackTimer();
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.src = '';
      } catch {
        // ignore
      }
    }
    this.revokeObjectUrl();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    if (this.speaking) {
      this.setSpeaking(false);
    } else {
      soundEngine.setDucking(false);
    }
  }

  private finishCurrent(seq: number): void {
    if (seq !== this.playSeq) return;
    this.clearFallbackTimer();
    this.revokeObjectUrl();
    this.abortController = null;
    this.currentText = null;

    let next: { text: string; force: boolean } | undefined;
    while (this.queue.length > 0) {
      const candidate = this.queue.shift();
      if (candidate && (candidate.force || this.enabled)) {
        next = candidate;
        break;
      }
    }

    if (next) {
      this.speaking = true;
      soundEngine.setDucking(true);
      this.emit();
      this.queueGapTimer = window.setTimeout(() => {
        this.queueGapTimer = null;
        if (seq === this.playSeq) {
          this.playItem(next);
        }
      }, 180);
    } else {
      this.setSpeaking(false);
    }
  }

  private speakFallbackBrowser(clean: string, seq: number): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.finishCurrent(seq);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(clean);
    const chosen = pickFallbackTurkishVoice();
    if (chosen) {
      utterance.voice = chosen;
      utterance.lang = chosen.lang || 'tr-TR';
    } else {
      utterance.lang = 'tr-TR';
    }
    utterance.rate = 0.96;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    const done = () => {
      if (seq !== this.playSeq) return;
      this.finishCurrent(seq);
    };
    utterance.onend = done;
    utterance.onerror = done;

    this.duckFallbackTimer = window.setTimeout(done, Math.max(4000, clean.length * 130));
    this.setSpeaking(true);
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      done();
    }
  }

  private playItem(item: { text: string; force: boolean }): void {
    if (!item.force && !this.enabled) {
      this.cancel();
      return;
    }

    const seq = ++this.playSeq;
    this.currentText = item.text;
    this.clearFallbackTimer();

    const controller = new AbortController();
    this.abortController = controller;
    const ttsUrl = buildHubTtsUrl(item.text);

    this.setSpeaking(true);
    this.duckFallbackTimer = window.setTimeout(
      () => this.finishCurrent(seq),
      Math.max(12_000, item.text.length * 180),
    );

    fetch(ttsUrl, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        if (controller.signal.aborted || seq !== this.playSeq) return;
        if (!item.force && !this.enabled) {
          this.cancel();
          return;
        }
        this.revokeObjectUrl();
        const url = URL.createObjectURL(blob);
        this.activeObjectUrl = url;

        if (!this.audioEl) {
          this.audioEl = new Audio();
        }
        const el = this.audioEl;
        const done = () => {
          this.finishCurrent(seq);
        };
        el.onended = done;
        el.onerror = done;
        el.src = url;
        el.play().catch((playErr) => {
          if (playErr instanceof DOMException && playErr.name === 'NotAllowedError') {
            this.queue = [];
          }
          done();
        });
      })
      .catch((err) => {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        console.warn('Nöral TTS kullanılamadı, tarayıcı sesine geçiliyor:', err);
        this.speakFallbackBrowser(item.text, seq);
      });
  }

  public speak(text: string, options?: { force?: boolean; interrupt?: boolean }): void {
    if (typeof window === 'undefined') return;
    if (!options?.force && !this.enabled) return;

    const clean = stripForSpeech(text);
    if (!clean) return;

    if (options?.interrupt) {
      this.cancel();
    } else if (this.speaking) {
      if (
        clean === this.currentText ||
        this.queue[this.queue.length - 1]?.text === clean
      ) {
        return;
      }
      if (this.queue.length >= 6) {
        this.queue.shift();
      }
      this.queue.push({ text: clean, force: Boolean(options?.force) });
      this.emit();
      return;
    }

    this.playItem({ text: clean, force: Boolean(options?.force) });
  }

  public testVoice(): void {
    soundEngine.unlock();
    this.speak(
      'Hoş geldiniz! Gece çöktü, köy uyuyor. Mutlu yıllar ve keyifli oyunlar dilerim.',
      { force: true, interrupt: true },
    );
  }
}

export const voiceAnnouncer = new VoiceAnnouncer();
