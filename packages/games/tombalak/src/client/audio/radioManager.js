import { RADIO_PRESETS } from '../../shared/constants.js';

const LS_STATION = 'tombalak_radio_station';
const LS_VOLUME = 'tombalak_radio_volume';

class RadioManager {
  constructor() {
    this.audio = null;
    this.ambientCtx = null;
    this.ambientGain = null;
    this.ambientTimer = null;
    this.listeners = new Set();

    let savedStation = RADIO_PRESETS[6]; // Christmas Lounge default
    try {
      const raw = localStorage.getItem(LS_STATION);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.url) savedStation = parsed;
      }
    } catch {
      // ignore
    }

    let savedVol = 0.18; // Quieter than announcer by default!
    try {
      const v = Number(localStorage.getItem(LS_VOLUME));
      if (Number.isFinite(v) && v >= 0 && v <= 0.75) savedVol = v;
    } catch {
      // ignore
    }

    this.station = savedStation;
    this.volume = savedVol;
    this.playing = false;
    this.buffering = false;
    this.ducked = false;
    this.tensionDucked = false;
    this.error = '';
    this.effectiveVolume = savedVol;
    this.fadeRaf = null;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    fn(this.getState());
    return () => this.listeners.delete(fn);
  }

  _emit() {
    const snap = this.getState();
    for (const fn of this.listeners) {
      try {
        fn(snap);
      } catch {
        // ignore
      }
    }
  }

  getState() {
    return {
      station: this.station,
      volume: this.volume,
      playing: this.playing,
      buffering: this.buffering,
      ducked: this.ducked,
      error: this.error,
    };
  }

  _ensureAudio() {
    if (!this.audio && typeof Audio !== 'undefined') {
      const a = new Audio();
      a.preload = 'none';
      a.crossOrigin = 'anonymous';
      a.addEventListener('playing', () => {
        this.buffering = false;
        this.error = '';
        this._emit();
      });
      a.addEventListener('waiting', () => {
        if (this.playing) {
          this.buffering = true;
          this._emit();
        }
      });
      a.addEventListener('error', () => {
        // Retry without crossOrigin attribute in case station blocks CORS headers
        if (a.crossOrigin) {
          a.removeAttribute('crossorigin');
          a.src = this.station?.url || '';
          a.play().catch(() => {
            this.buffering = false;
            this.playing = false;
            this.error = 'Yayın açılamadı. Başka bir radyo deneyin.';
            this._emit();
          });
          return;
        }
        this.buffering = false;
        this.playing = false;
        this.error = 'Yayın açılamadı. Başka bir radyo deneyin.';
        this._emit();
      });
      this.audio = a;
    }
    return this.audio;
  }

  _targetVolume() {
    if (this.ducked) return this.volume * 0.22;
    if (this.tensionDucked) return this.volume * 0.45;
    return this.volume;
  }

  _animateVolume(durationMs = 240) {
    if (this.fadeRaf) cancelAnimationFrame(this.fadeRaf);
    const startVol = this.effectiveVolume;
    const endVol = this._targetVolume();
    const startTime = performance.now();

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / Math.max(1, durationMs));
      const eased = t * (2 - t);
      const next = startVol + (endVol - startVol) * eased;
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
      if (t < 1) {
        this.fadeRaf = requestAnimationFrame(step);
      } else {
        this.fadeRaf = null;
      }
    };
    this.fadeRaf = requestAnimationFrame(step);
  }

  _stopAmbient() {
    if (this.ambientTimer) {
      clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
    if (this.ambientGain && this.ambientCtx) {
      try {
        this.ambientGain.gain.setTargetAtTime(0.0001, this.ambientCtx.currentTime, 0.15);
      } catch {
        // ignore
      }
    }
  }

  _startAmbient() {
    this._stopAmbient();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      this.error = 'Tarayıcı ses desteği yok.';
      this.playing = false;
      this._emit();
      return;
    }
    if (!this.ambientCtx) {
      this.ambientCtx = new AudioCtx();
      this.ambientGain = this.ambientCtx.createGain();
      this.ambientGain.gain.value = 0.0001;
      this.ambientGain.connect(this.ambientCtx.destination);
    }
    if (this.ambientCtx.state === 'suspended') {
      this.ambientCtx.resume().catch(() => {});
    }

    // Warm festive ambient chord progression (Cmaj7 -> Am7 -> Fmaj7 -> G6)
    const chords = [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 329.63],
    ];
    let idx = 0;

    const playChord = () => {
      if (!this.playing || this.station?.url !== 'builtin://ambient' || !this.ambientCtx) return;
      const now = this.ambientCtx.currentTime;
      const notes = chords[idx % chords.length];
      idx += 1;

      notes.forEach((freq, i) => {
        const osc = this.ambientCtx.createOscillator();
        const noteGain = this.ambientCtx.createGain();
        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        noteGain.gain.setValueAtTime(0.0001, now + i * 0.14);
        noteGain.gain.linearRampToValueAtTime(0.18, now + i * 0.14 + 0.45);
        noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 4.2);
        osc.connect(noteGain);
        noteGain.connect(this.ambientGain);
        osc.start(now + i * 0.14);
        osc.stop(now + 4.35);
      });
    };

    this.buffering = false;
    this.error = '';
    this.playing = true;
    this._animateVolume(320);
    playChord();
    this.ambientTimer = setInterval(playChord, 4200);
    this._emit();
  }

  async play(station = null) {
    if (station && station.url) {
      this.station = {
        id: station.id || station.url,
        name: station.name || 'Özel Radyo',
        url: station.url.trim(),
      };
      try {
        localStorage.setItem(LS_STATION, JSON.stringify(this.station));
      } catch {
        // ignore
      }
    }

    this.error = '';
    if (!this.station?.url) return;

    if (this.station.url === 'builtin://ambient') {
      if (this.audio) {
        this.audio.pause();
        this.audio.src = '';
      }
      this._startAmbient();
      return;
    }

    this._stopAmbient();
    const a = this._ensureAudio();
    if (!a) return;

    this.playing = true;
    this.buffering = true;
    this.effectiveVolume = this._targetVolume();
    a.volume = Math.max(0, Math.min(1, this.effectiveVolume));
    a.src = this.station.url;
    this._emit();

    try {
      await a.play();
    } catch (err) {
      this.buffering = false;
      this.playing = false;
      this.error = err?.name === 'NotAllowedError'
        ? 'Oynatmak için tekrar tıklayın.'
        : 'Yayın açılamadı. Başka bir radyo deneyin.';
      this._emit();
    }
  }

  pause() {
    this.playing = false;
    this.buffering = false;
    this._stopAmbient();
    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.src = '';
      } catch {
        // ignore
      }
    }
    this._emit();
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  setVolume(val) {
    const v = Math.max(0, Math.min(0.75, Number(val)));
    this.volume = v;
    try {
      localStorage.setItem(LS_VOLUME, String(v));
    } catch {
      // ignore
    }
    this._animateVolume(100);
    this._emit();
  }

  setDucked(isDucked) {
    const next = Boolean(isDucked);
    if (this.ducked === next) return;
    this.ducked = next;
    this._animateVolume(next ? 160 : 480);
    this._emit();
  }

  setTensionDucked(isDucked) {
    const next = Boolean(isDucked);
    if (this.tensionDucked === next) return;
    this.tensionDucked = next;
    this._animateVolume(next ? 320 : 520);
  }
}

export const radioManager = new RadioManager();
