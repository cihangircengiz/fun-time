const LS_MOBILE_SFX = 'tombalak_mobile_sfx';

const HAPTIC_PATTERNS = {
  tap: 20,
  reaction: 28,
  match: [35, 30, 55],
  surprise: [45, 35, 70],
  totem: [30, 25, 45, 25, 70],
  oneaway: [70, 55, 95, 55, 130],
  win: [140, 60, 140, 60, 260, 80, 200],
};

class MobileFx {
  constructor() {
    this.ctx = null;
    this.iosLabel = null;
    let enabled = true;
    try {
      const saved = localStorage.getItem(LS_MOBILE_SFX);
      if (saved === '0' || saved === 'false') enabled = false;
    } catch {
      // ignore storage errors
    }
    this.soundEnabled = enabled;
  }

  isSoundEnabled() {
    return this.soundEnabled;
  }

  setSoundEnabled(enabled) {
    this.soundEnabled = Boolean(enabled);
    try {
      localStorage.setItem(LS_MOBILE_SFX, this.soundEnabled ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (this.soundEnabled) this.unlock();
  }

  unlock() {
    try {
      if (!this.ctx && typeof window !== 'undefined') {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // ignore autoplay errors
    }
  }

  _ensureIosSwitch() {
    if (this.iosLabel || typeof document === 'undefined' || !document.body) return this.iosLabel;
    try {
      const label = document.createElement('label');
      label.setAttribute('aria-hidden', 'true');
      label.style.position = 'fixed';
      label.style.left = '-9999px';
      label.style.top = '-9999px';
      label.style.width = '1px';
      label.style.height = '1px';
      label.style.opacity = '0';
      label.style.pointerEvents = 'none';

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.tabIndex = -1;
      label.appendChild(input);
      document.body.appendChild(label);
      this.iosLabel = label;
    } catch {
      return null;
    }
    return this.iosLabel;
  }

  _iosTapticPulse() {
    try {
      const label = this._ensureIosSwitch();
      if (label) label.click();
    } catch {
      // ignore unsupported iOS switch hack
    }
  }

  triggerHaptic(kind = 'tap') {
    const pattern = HAPTIC_PATTERNS[kind] ?? HAPTIC_PATTERNS.tap;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        const ok = navigator.vibrate(pattern);
        if (ok) return;
      }
    } catch {
      // fall through to iOS switch Taptic fallback
    }
    // iOS 17.4+ Safari Taptic Engine fallback (works reliably on user gestures)
    this._iosTapticPulse();
  }

  _tone({ freq = 440, endFreq = null, duration = 0.14, type = 'sine', volume = 0.08, delay = 0 }) {
    if (!this.soundEnabled) return;
    this.unlock();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // ignore synth errors
    }
  }

  playSound(kind = 'tap') {
    if (!this.soundEnabled) return;
    if (kind === 'match') {
      this._tone({ freq: 880, duration: 0.16, type: 'sine', volume: 0.09, delay: 0 });
      this._tone({ freq: 1318.5, duration: 0.24, type: 'triangle', volume: 0.075, delay: 0.07 });
    } else if (kind === 'oneaway') {
      this._tone({ freq: 96, endFreq: 46, duration: 0.14, type: 'sine', volume: 0.12, delay: 0 });
      this._tone({ freq: 96, endFreq: 46, duration: 0.15, type: 'sine', volume: 0.12, delay: 0.18 });
      this._tone({ freq: 659.25, duration: 0.2, type: 'triangle', volume: 0.06, delay: 0.34 });
    } else if (kind === 'win') {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((f, idx) => {
        this._tone({
          freq: f,
          duration: idx === notes.length - 1 ? 0.55 : 0.2,
          type: 'triangle',
          volume: 0.1,
          delay: idx * 0.08,
        });
      });
    } else if (kind === 'totem') {
      [554.37, 659.25, 880].forEach((f, idx) => {
        this._tone({ freq: f, duration: 0.2, type: 'sine', volume: 0.075, delay: idx * 0.06 });
      });
    } else if (kind === 'surprise') {
      [587.33, 739.99, 880, 1174.66].forEach((f, idx) => {
        this._tone({ freq: f, duration: 0.22, type: 'triangle', volume: 0.085, delay: idx * 0.07 });
      });
    } else {
      // 'tap' | 'reaction'
      this._tone({ freq: 580, endFreq: 860, duration: 0.08, type: 'sine', volume: 0.05 });
    }
  }
}

export const mobileFx = new MobileFx();
