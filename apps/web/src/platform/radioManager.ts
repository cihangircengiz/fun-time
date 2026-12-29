import { RADIO_PRESETS, type RadioStation } from '@fun-time/shared';
import { audioBus } from './audioBus.ts';

const LS_STATION = 'ft_radio_station_v1';
const LS_VOLUME = 'ft_radio_volume_v1';

export interface RadioState {
  station: RadioStation;
  volume: number;
  playing: boolean;
  buffering: boolean;
  ducked: boolean;
  mutedByMedia: boolean;
  error: string;
}

class HubRadioManager {
  private audio: HTMLAudioElement | null = null;
  private ambientCtx: AudioContext | null = null;
  private ambientGain: GainNode | null = null;
  private ambientTimer: number | null = null;
  private listeners = new Set<(state: RadioState) => void>();

  private station: RadioStation;
  private volume: number;
  private playing = false;
  private buffering = false;
  private busMultiplier = 1;
  private effectiveVolume = 0.2;
  private error = '';
  private fadeRaf: number | null = null;
  private triedProxy = false;

  constructor() {
    let saved = RADIO_PRESETS[6] || RADIO_PRESETS[0];
    try {
      const raw = localStorage.getItem(LS_STATION);
      if (raw) {
        const parsed = JSON.parse(raw) as RadioStation;
        if (parsed?.url) saved = parsed;
      }
    } catch {
      // ignore
    }
    let vol = 0.2;
    try {
      const v = Number(localStorage.getItem(LS_VOLUME));
      if (Number.isFinite(v) && v >= 0 && v <= 0.8) vol = v;
    } catch {
      // ignore
    }
    this.station = saved;
    this.volume = vol;
    this.effectiveVolume = vol;

    audioBus.subscribe((mul) => {
      this.busMultiplier = mul;
      this.animateVolume(220);
      this.emit();
    });
  }

  subscribe(fn: (state: RadioState) => void): () => void {
    this.listeners.add(fn);
    fn(this.getState());
    return () => {
      this.listeners.delete(fn);
    };
  }

  getState(): RadioState {
    return {
      station: this.station,
      volume: this.volume,
      playing: this.playing,
      buffering: this.buffering,
      ducked: this.busMultiplier > 0 && this.busMultiplier < 1,
      mutedByMedia: this.busMultiplier === 0,
      error: this.error,
    };
  }

  private emit(): void {
    const snap = this.getState();
    for (const fn of this.listeners) {
      try {
        fn(snap);
      } catch {
        // ignore
      }
    }
  }

  private resolveStreamUrl(rawUrl: string, forceProxy = false): string {
    if (rawUrl.startsWith('builtin://')) return rawUrl;
    const isHttpsPage = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const isHttpStream = /^http:\/\//i.test(rawUrl);
    if (forceProxy || (isHttpsPage && isHttpStream)) {
      return `/api/radio/stream?url=${encodeURIComponent(rawUrl)}`;
    }
    return rawUrl;
  }

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof Audio === 'undefined') return null;
    if (!this.audio) {
      const a = new Audio();
      a.preload = 'none';
      a.addEventListener('playing', () => {
        this.buffering = false;
        this.error = '';
        this.emit();
      });
      a.addEventListener('waiting', () => {
        if (this.playing) {
          this.buffering = true;
          this.emit();
        }
      });
      a.addEventListener('error', () => {
        if (!this.playing) return;
        const url = this.station?.url || '';
        if (!this.triedProxy && /^https?:\/\//i.test(url)) {
          this.triedProxy = true;
          a.src = this.resolveStreamUrl(url, true);
          a.play().catch(() => {
            this.buffering = false;
            this.playing = false;
            this.error = 'Yayın açılamadı. Başka bir istasyon deneyin.';
            this.emit();
          });
          return;
        }
        this.buffering = false;
        this.playing = false;
        this.error = 'Yayın açılamadı. Başka bir istasyon deneyin.';
        this.emit();
      });
      this.audio = a;
    }
    return this.audio;
  }

  private targetVolume(): number {
    return this.volume * this.busMultiplier;
  }

  private animateVolume(durationMs = 220): void {
    if (this.fadeRaf) cancelAnimationFrame(this.fadeRaf);
    const start = this.effectiveVolume;
    const end = this.targetVolume();
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / Math.max(1, durationMs));
      const eased = t * (2 - t);
      const next = start + (end - start) * eased;
      this.effectiveVolume = next;
      if (this.audio) {
        try {
          this.audio.volume = Math.max(0, Math.min(1, next));
        } catch {
          // ignore
        }
      }
      if (this.ambientGain && this.ambientCtx) {
        try {
          this.ambientGain.gain.setTargetAtTime(Math.max(0.0001, next * 0.35), this.ambientCtx.currentTime, 0.05);
        } catch {
          // ignore
        }
      }
      if (t < 1) this.fadeRaf = requestAnimationFrame(step);
      else this.fadeRaf = null;
    };
    this.fadeRaf = requestAnimationFrame(step);
  }

  private stopAmbient(): void {
    if (this.ambientTimer) {
      clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
    if (this.ambientGain && this.ambientCtx) {
      try {
        this.ambientGain.gain.setTargetAtTime(0.0001, this.ambientCtx.currentTime, 0.12);
      } catch {
        // ignore
      }
    }
  }

  private startAmbient(): void {
    this.stopAmbient();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ambientCtx) this.ambientCtx = new AudioCtx();
    const ctx = this.ambientCtx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const gain = ctx.createGain();
    gain.gain.value = Math.max(0.0001, this.targetVolume() * 0.35);
    gain.connect(ctx.destination);
    this.ambientGain = gain;

    const chords = [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
    ];
    let step = 0;
    const playChord = () => {
      const chord = chords[step % chords.length];
      step += 1;
      const now = ctx.currentTime;
      for (const freq of chord) {
        const osc = ctx.createOscillator();
        const noteGain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        noteGain.gain.setValueAtTime(0.0001, now);
        noteGain.gain.linearRampToValueAtTime(0.09, now + 0.45);
        noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 3.1);
        osc.connect(noteGain);
        noteGain.connect(gain);
        osc.start(now);
        osc.stop(now + 3.2);
      }
    };
    playChord();
    this.ambientTimer = window.setInterval(playChord, 3200);
  }

  play(): void {
    this.error = '';
    this.triedProxy = false;
    const url = this.station?.url || '';
    if (url === 'builtin://ambient') {
      if (this.audio) {
        this.audio.pause();
        this.audio.src = '';
      }
      this.startAmbient();
      this.playing = true;
      this.buffering = false;
      this.emit();
      return;
    }
    this.stopAmbient();
    const a = this.ensureAudio();
    if (!a) return;
    this.buffering = true;
    this.playing = true;
    a.volume = Math.max(0, Math.min(1, this.targetVolume()));
    a.src = this.resolveStreamUrl(url, false);
    this.emit();
    a.play().catch(() => {
      if (!this.triedProxy) {
        this.triedProxy = true;
        a.src = this.resolveStreamUrl(url, true);
        a.play().catch(() => {
          this.playing = false;
          this.buffering = false;
          this.error = 'Otomatik oynatma engellendi veya istasyon kapalı.';
          this.emit();
        });
      }
    });
  }

  pause(): void {
    this.playing = false;
    this.buffering = false;
    this.stopAmbient();
    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.src = '';
      } catch {
        // ignore
      }
    }
    this.emit();
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  setStation(station: RadioStation, autoPlay = true): void {
    this.station = station;
    try {
      localStorage.setItem(LS_STATION, JSON.stringify(station));
    } catch {
      // ignore
    }
    if (autoPlay || this.playing) this.play();
    else this.emit();
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(0.8, vol));
    try {
      localStorage.setItem(LS_VOLUME, String(this.volume));
    } catch {
      // ignore
    }
    this.animateVolume(100);
    this.emit();
  }

  applyRemoteSync(state: { station?: RadioStation; volume?: number; playing?: boolean }): void {
    let stationChanged = false;
    if (state.station?.url && state.station.url !== this.station.url) {
      this.station = state.station;
      stationChanged = true;
    }
    if (typeof state.volume === 'number') {
      this.volume = Math.max(0, Math.min(0.8, state.volume));
      this.animateVolume(120);
    }
    if (typeof state.playing === 'boolean') {
      if (state.playing && (!this.playing || stationChanged)) this.play();
      else if (!state.playing && this.playing) this.pause();
      else this.emit();
    } else {
      this.emit();
    }
  }
}

export const radioManager = new HubRadioManager();
