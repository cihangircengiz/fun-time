import { buildHubTtsUrl, getHubVoiceOption, getHubVoiceSettings, subscribeHubVoiceSettings } from '@fun-time/shared';
import { getNumberRhyme, getNumberWord } from '../../shared/rhymes.js';
function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let externalDuckListener = null;
export function setTombalakDuckListener(fn) {
  externalDuckListener = typeof fn === 'function' ? fn : null;
}

const radioShim = {
  setDucked(active) {
    try { externalDuckListener?.(Boolean(active)); } catch {}
  },
};

class SoundManager {
  constructor() {
    this.ctx = null;
    this.soundEnabled = true;
    this.voiceEnabled = true;
    this.rhymesEnabled = true;
    this.voiceProfile = 'ahmet';
    this.currentAudio = null;
    this.speechToken = 0;
    this.heartbeatTimer = null;
    this._queue = [];
    this._processing = false;
    this._activeKind = null;
    this._speakingListeners = new Set();
    this._hubVoiceMode = false;
    if (typeof window !== 'undefined') {
      const initial = getHubVoiceSettings();
      this.voiceEnabled = initial.enabled;
      this.voiceProfile = getHubVoiceOption(initial.voiceId).tombalakClipProfile;
      this._hubUnsub = subscribeHubVoiceSettings((next) => {
        if (!this._hubVoiceMode) return;
        this.voiceEnabled = next.enabled;
        this.voiceProfile = getHubVoiceOption(next.voiceId).tombalakClipProfile;
        if (!next.enabled) this.stopVoice?.();
      });
    }
  }

  setHubVoiceMode(enabled) {
    this._hubVoiceMode = Boolean(enabled);
    if (this._hubVoiceMode && typeof window !== 'undefined') {
      const s = getHubVoiceSettings();
      this.voiceEnabled = s.enabled;
      this.voiceProfile = getHubVoiceOption(s.voiceId).tombalakClipProfile;
    }
  }

  subscribeSpeaking(fn) {
    if (typeof fn !== 'function') return () => {};
    this._speakingListeners.add(fn);
    try {
      fn({ speaking: this._processing, kind: this._activeKind });
    } catch {
      // ignore listener errors
    }
    return () => {
      this._speakingListeners.delete(fn);
    };
  }

  _notifySpeaking() {
    const payload = { speaking: this._processing, kind: this._activeKind };
    for (const fn of this._speakingListeners) {
      try {
        fn(payload);
      } catch {
        // ignore listener errors
      }
    }
  }

  setPreferences({ soundEnabled, voiceEnabled, rhymesEnabled, voiceProfile }) {
    if (typeof soundEnabled === 'boolean') {
      this.soundEnabled = soundEnabled;
      if (!soundEnabled) this.setTensionHeartbeat(false);
    }
    if (typeof rhymesEnabled === 'boolean') this.rhymesEnabled = rhymesEnabled;
    if (!this._hubVoiceMode) {
      if (typeof voiceEnabled === 'boolean') this.voiceEnabled = voiceEnabled;
      if (voiceProfile === 'ahmet' || voiceProfile === 'emel') {
        this.voiceProfile = voiceProfile;
      }
    }
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore autoplay errors
    }
  }

  _tone({ freq = 440, endFreq = null, duration = 0.16, type = 'sine', volume = 0.12, delay = 0 }) {
    if (!this.soundEnabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  playSphereSpin() {
    if (!this.soundEnabled) return;
    for (let i = 0; i < 4; i++) {
      this._tone({
        freq: 260 + i * 75,
        endFreq: 180 + i * 50,
        duration: 0.06,
        type: 'triangle',
        volume: 0.06,
        delay: i * 0.055,
      });
    }
  }

  playBallPop() {
    this._tone({ freq: 380, endFreq: 760, duration: 0.14, type: 'sine', volume: 0.13 });
    this._tone({ freq: 1046, duration: 0.22, type: 'triangle', volume: 0.08, delay: 0.09 });
  }

  playMatchPing() {
    this._tone({ freq: 880, duration: 0.18, type: 'sine', volume: 0.08, delay: 0.18 });
    this._tone({ freq: 1318, duration: 0.22, type: 'triangle', volume: 0.06, delay: 0.26 });
  }

  playNearWinPulse() {
    this._tone({ freq: 587, duration: 0.18, type: 'triangle', volume: 0.09, delay: 0.35 });
    this._tone({ freq: 880, duration: 0.25, type: 'triangle', volume: 0.09, delay: 0.5 });
  }

  playCinkoFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this._tone({ freq: f, duration: 0.34, type: 'triangle', volume: 0.14, delay: idx * 0.09 });
    });
  }

  playTombalaFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.5];
    notes.forEach((f, idx) => {
      this._tone({ freq: f, duration: idx === notes.length - 1 ? 0.85 : 0.24, type: 'triangle', volume: 0.15, delay: idx * 0.1 });
    });
  }

  playReactionPop() {
    this._tone({ freq: 620, endFreq: 960, duration: 0.09, type: 'sine', volume: 0.05 });
  }

  _noiseBurst({ duration = 0.14, delay = 0, volume = 0.08, filterType = 'bandpass', freq = 1000, q = 1.2 }) {
    if (!this.soundEnabled) return;
    this.unlock();
    if (!this.ctx) return;

    const sampleRate = this.ctx.sampleRate;
    const len = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playReaction(type) {
    if (!this.soundEnabled) return;
    if (type === 'snow') {
      // Soft air whoosh -> crunchy snowball glass splat at 340ms!
      this._noiseBurst({ duration: 0.28, delay: 0, volume: 0.04, filterType: 'bandpass', freq: 650, q: 0.9 });
      this._noiseBurst({ duration: 0.22, delay: 0.34, volume: 0.14, filterType: 'lowpass', freq: 950, q: 0.7 });
      this._tone({ freq: 150, endFreq: 52, duration: 0.16, type: 'sine', volume: 0.11, delay: 0.34 });
    } else if (type === 'firework') {
      // Rising whistle -> boom -> sparkle crackle
      this._tone({ freq: 480, endFreq: 1680, duration: 0.36, type: 'sine', volume: 0.04 });
      this._tone({ freq: 135, endFreq: 40, duration: 0.34, type: 'sawtooth', volume: 0.08, delay: 0.4 });
      this._noiseBurst({ duration: 0.38, delay: 0.42, volume: 0.075, filterType: 'highpass', freq: 2400, q: 0.8 });
    } else if (type === 'cheers') {
      // Crystalline champagne flute clink + gentle fizz
      this._tone({ freq: 2480, duration: 0.55, type: 'sine', volume: 0.07, delay: 0.22 });
      this._tone({ freq: 3720, duration: 0.42, type: 'sine', volume: 0.05, delay: 0.22 });
      this._tone({ freq: 5180, duration: 0.26, type: 'sine', volume: 0.028, delay: 0.22 });
      this._noiseBurst({ duration: 0.36, delay: 0.28, volume: 0.03, filterType: 'highpass', freq: 5200, q: 0.7 });
    } else if (type === 'clap') {
      // Crisp 3-hit applause burst
      this._noiseBurst({ duration: 0.065, delay: 0, volume: 0.09, filterType: 'bandpass', freq: 1100, q: 1.4 });
      this._noiseBurst({ duration: 0.065, delay: 0.095, volume: 0.11, filterType: 'bandpass', freq: 1220, q: 1.4 });
      this._noiseBurst({ duration: 0.08, delay: 0.19, volume: 0.1, filterType: 'bandpass', freq: 1050, q: 1.3 });
    } else if (type === 'oneaway') {
      // Dramatic double-heartbeat + rising alert chime
      this._tone({ freq: 95, endFreq: 48, duration: 0.16, type: 'sine', volume: 0.13, delay: 0 });
      this._tone({ freq: 98, endFreq: 46, duration: 0.18, type: 'sine', volume: 0.14, delay: 0.2 });
      this._tone({ freq: 587, duration: 0.16, type: 'triangle', volume: 0.08, delay: 0.34 });
      this._tone({ freq: 880, duration: 0.26, type: 'triangle', volume: 0.09, delay: 0.48 });
    } else {
      this.playReactionPop();
    }
  }

  playFireworkBoom() {
    if (!this.soundEnabled) return;
    this._tone({ freq: 140, endFreq: 42, duration: 0.32, type: 'sawtooth', volume: 0.07 });
    this._tone({ freq: 1200, endFreq: 320, duration: 0.2, type: 'triangle', volume: 0.04, delay: 0.06 });
  }

  setTensionHeartbeat(active) {
    const shouldPlay = Boolean(active) && this.soundEnabled;
    if (!shouldPlay) {
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      return;
    }
    if (this.heartbeatTimer) return;
    const pulse = () => {
      if (!this.soundEnabled) {
        this.setTensionHeartbeat(false);
        return;
      }
      this._tone({ freq: 88, endFreq: 44, duration: 0.14, type: 'sine', volume: 0.075, delay: 0 });
      this._tone({ freq: 82, endFreq: 40, duration: 0.16, type: 'sine', volume: 0.065, delay: 0.19 });
    };
    pulse();
    this.heartbeatTimer = setInterval(pulse, 1350);
  }

  playTotemCall() {
    if (!this.soundEnabled) return;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((f, idx) => {
      this._tone({ freq: f, duration: 0.24, type: 'sine', volume: 0.075, delay: idx * 0.065 });
    });
  }

  playTotemHit() {
    if (!this.soundEnabled) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, idx) => {
      this._tone({ freq: f, duration: 0.42, type: 'triangle', volume: 0.11, delay: idx * 0.07 });
    });
    this._noiseBurst({ duration: 0.35, delay: 0.2, volume: 0.05, filterType: 'highpass', freq: 3800, q: 0.8 });
  }

  playSurpriseChime() {
    if (!this.soundEnabled) return;
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((f, idx) => {
      this._tone({ freq: f, duration: 0.26, type: 'triangle', volume: 0.1, delay: idx * 0.08 });
    });
  }

  playCameraShutter() {
    if (!this.soundEnabled) return;
    this._noiseBurst({ duration: 0.04, delay: 0, volume: 0.11, filterType: 'bandpass', freq: 2400, q: 1.6 });
    this._noiseBurst({ duration: 0.05, delay: 0.065, volume: 0.09, filterType: 'bandpass', freq: 1800, q: 1.4 });
  }

  playRoastPop() {
    if (!this.soundEnabled) return;
    this._tone({ freq: 340, endFreq: 880, duration: 0.13, type: 'triangle', volume: 0.09 });
    this._tone({ freq: 988, endFreq: 659, duration: 0.16, type: 'sine', volume: 0.075, delay: 0.12 });
  }

  stopVoice() {
    this._queue = [];
    this.speechToken += 1;
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch {
        // Ignore
      }
      this.currentAudio = null;
    }
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore
    }
    this._processing = false;
    this._activeKind = null;
    radioShim.setDucked(false);
    this._notifySpeaking();
  }

  _enqueue(job, { interrupt = false } = {}) {
    if (interrupt) {
      this.stopVoice();
      this._queue.push(job);
    } else {
      if (job.kind === 'number') {
        // Drop stale unstarted commentary, never cut off active speech
        this._queue = this._queue.filter((item) => item.kind !== 'commentary');
        const numItems = this._queue.filter((item) => item.kind === 'number');
        if (numItems.length >= 2) {
          const keep = numItems[numItems.length - 1];
          this._queue = this._queue.filter((item) => item.kind !== 'number' || item === keep);
        }
      } else if (job.kind === 'commentary') {
        this._queue = this._queue.filter((item) => item.kind !== 'commentary');
      } else if (job.kind === 'roast') {
        const roasts = this._queue.filter((item) => item.kind === 'roast');
        if (roasts.length >= 2) {
          const keep = roasts[roasts.length - 1];
          this._queue = this._queue.filter((item) => item.kind !== 'roast' || item === keep);
        }
      }
      this._queue.push(job);
    }
    this._drainQueue();
  }

  async _drainQueue() {
    if (this._processing) return;
    while (this._queue.length > 0) {
      const job = this._queue.shift();
      this._processing = true;
      this._activeKind = job.kind || 'dynamic';
      this._notifySpeaking();
      radioShim.setDucked(true);
      const token = this.speechToken;
      let result = false;
      try {
        result = await job.run(token);
      } catch {
        result = false;
      }
      job.resolve?.(Boolean(result));
      if (token !== this.speechToken) {
        return;
      }
      if (this._queue.length > 0) {
        await waitMs(220);
        if (token !== this.speechToken) {
          return;
        }
      }
    }
    this._processing = false;
    this._activeKind = null;
    radioShim.setDucked(false);
    this._notifySpeaking();
  }

  _playMp3(url, token) {
    return new Promise((resolve) => {
      if (token !== this.speechToken) return resolve(false);
      const audio = new Audio(url);
      audio.volume = 1.0;
      if (this._hubVoiceMode && url.startsWith('/api/tts')) {
        const vs = getHubVoiceSettings();
        if (vs.provider === 'google') {
          audio.playbackRate = vs.speed;
        }
      }
      this.currentAudio = audio;
      const done = (ok) => {
        if (this.currentAudio === audio) this.currentAudio = null;
        resolve(ok);
      };
      audio.addEventListener('ended', () => done(true), { once: true });
      audio.addEventListener('error', () => done(false), { once: true });
      audio.play().catch(() => done(false));
    });
  }

  async _playProfileFile(filename, token, profileOverride = null) {
    const profile = profileOverride || this.voiceProfile || 'ahmet';
    const okPrimary = await this._playMp3(`/audio/tr/${profile}/${filename}`, token);
    if (okPrimary) return true;
    // Fallback to legacy root audio folder if profile folder missing
    return this._playMp3(`/audio/tr/${filename}`, token);
  }

  _speakFallback(text, token) {
    return new Promise((resolve) => {
      if (token !== this.speechToken || typeof window === 'undefined' || !window.speechSynthesis) {
        return resolve();
      }
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'tr-TR';
        utter.rate = 0.92;
        const voices = window.speechSynthesis.getVoices();
        const trVoice = voices.find((v) => v.lang?.toLowerCase().startsWith('tr'));
        if (trVoice) utter.voice = trVoice;
        utter.onend = () => resolve();
        utter.onerror = () => resolve();
        window.speechSynthesis.speak(utter);
      } catch {
        resolve();
      }
    });
  }

  _buildTtsUrl(text) {
    if (this._hubVoiceMode) {
      return buildHubTtsUrl(text);
    }
    const profile = this.voiceProfile || 'ahmet';
    return `/api/tts?voice=${encodeURIComponent(profile)}&text=${encodeURIComponent(text)}`;
  }

  prefetchSpeech(text) {
    if (!this.voiceEnabled || !text) return;
    fetch(this._buildTtsUrl(text)).catch(() => {});
  }

  speakDynamicText(text, { interrupt = true } = {}) {
    if (!this.voiceEnabled || !text) return Promise.resolve(false);
    const ttsUrl = this._buildTtsUrl(text);
    this.prefetchSpeech(text);
    return new Promise((resolve) => {
      this._enqueue(
        {
          kind: 'dynamic',
          resolve,
          run: async (token) => {
            const ok = await this._playMp3(ttsUrl, token);
            if (!ok && token === this.speechToken) {
              await this._speakFallback(text, token);
            }
            return token === this.speechToken;
          },
        },
        { interrupt }
      );
    });
  }

  queueCommentary(text) {
    if (!this.voiceEnabled || !text) return;
    const ttsUrl = this._buildTtsUrl(text);
    this.prefetchSpeech(text);
    this._enqueue(
      {
        kind: 'commentary',
        run: async (token) => {
          const ok = await this._playMp3(ttsUrl, token);
          if (!ok && token === this.speechToken) {
            await this._speakFallback(text, token);
          }
          return token === this.speechToken;
        },
      },
      { interrupt: false }
    );
  }

  queueRoast(text) {
    if (!this.voiceEnabled || !text) return;
    const ttsUrl = this._buildTtsUrl(text);
    this.prefetchSpeech(text);
    this._enqueue(
      {
        kind: 'roast',
        run: async (token) => {
          const ok = await this._playMp3(ttsUrl, token);
          if (!ok && token === this.speechToken) {
            await this._speakFallback(text, token);
          }
          return token === this.speechToken;
        },
      },
      { interrupt: false }
    );
  }

  announceNumber(num, commentaryText = '', { rhymeText = '', rhymeIsAi = false } = {}) {
    if (!this.voiceEnabled) return;
    if (this.rhymesEnabled && rhymeIsAi && rhymeText) {
      this.prefetchSpeech(rhymeText);
    }
    if (commentaryText) {
      this.prefetchSpeech(commentaryText);
    }
    this._enqueue(
      {
        kind: 'number',
        run: async (token) => {
          const okNum = await this._playProfileFile(`n${num}.mp3`, token);
          if (!okNum && token === this.speechToken) {
            await this._speakFallback(getNumberWord(num), token);
          }

          if (this.rhymesEnabled && token === this.speechToken) {
            await waitMs(220);
            if (token !== this.speechToken) return false;
            let okRhyme = false;
            if (rhymeIsAi && rhymeText) {
              okRhyme = await this._playMp3(this._buildTtsUrl(rhymeText), token);
            }
            if (!okRhyme && token === this.speechToken) {
              okRhyme = await this._playProfileFile(`r${num}.mp3`, token);
            }
            if (!okRhyme && token === this.speechToken) {
              await this._speakFallback(rhymeText || getNumberRhyme(num), token);
            }
          }

          if (commentaryText && token === this.speechToken) {
            await waitMs(200);
            if (token !== this.speechToken) return false;
            const okCom = await this._playMp3(this._buildTtsUrl(commentaryText), token);
            if (!okCom && token === this.speechToken) {
              await this._speakFallback(commentaryText, token);
            }
          }
          return token === this.speechToken;
        },
      },
      { interrupt: false }
    );
  }

  announceClip(clipKey, fallbackText) {
    if (!this.voiceEnabled) return;
    this._enqueue(
      {
        kind: 'clip',
        run: async (token) => {
          const ok = await this._playProfileFile(`${clipKey}.mp3`, token);
          if (!ok && token === this.speechToken && fallbackText) {
            await this._speakFallback(fallbackText, token);
          }
          return token === this.speechToken;
        },
      },
      { interrupt: true }
    );
  }

  formatTurkishNameList(entries = []) {
    const unique = [];
    for (const entry of entries) {
      const clean = String(entry?.playerName || '').trim();
      if (clean && !unique.includes(clean)) unique.push(clean);
    }
    if (unique.length === 0) return '';
    if (unique.length === 1) return unique[0];
    if (unique.length === 2) return `${unique[0]} ve ${unique[1]}`;
    return `${unique.slice(0, -1).join(', ')} ve ${unique[unique.length - 1]}`;
  }

  buildCelebrationSpeech(celebration) {
    const names = this.formatTurkishNameList(celebration?.entries || []);
    const type = celebration?.type;
    if (type === 'cinko1') {
      return names ? `Birinci çinko! Tebrikler ${names}!` : 'Birinci çinko! Tebrikler!';
    }
    if (type === 'cinko2') {
      return names
        ? `İkinci çinko! Tebrikler ${names}! Heyecan dorukta!`
        : 'İkinci çinko! Heyecan dorukta!';
    }
    if (type === 'tulum') {
      return names
        ? `İnanılmaz! ${names} tulum yaptı! Tombala! Tebrikler!`
        : 'İnanılmaz! Tulum yaptı! Tebrikler!';
    }
    return names
      ? `Tombala! Büyük kazanan ${names}! Mutlu yıllar!`
      : 'Tombala! Mutlu yıllar!';
  }

  prefetchCelebration(celebration) {
    if (!this.voiceEnabled || !celebration) return;
    const phrase = this.buildCelebrationSpeech(celebration);
    fetch(this._buildTtsUrl(phrase)).catch(() => {});
  }

  announceCelebration(celebration) {
    if (!this.voiceEnabled || !celebration) return;
    const names = this.formatTurkishNameList(celebration.entries || []);
    const phrase = this.buildCelebrationSpeech(celebration);
    const ttsUrl = this._buildTtsUrl(phrase);
    this.prefetchCelebration(celebration);

    this._enqueue(
      {
        kind: 'celebration',
        run: async (token) => {
          const okDynamic = await this._playMp3(ttsUrl, token);
          if (okDynamic) return true;

          if (token !== this.speechToken) return false;
          const clipKey = celebration.type || 'tombala';
          const okStatic = await this._playProfileFile(`${clipKey}.mp3`, token);
          if (token !== this.speechToken) return false;
          if (!okStatic) {
            await this._speakFallback(phrase, token);
          } else if (names) {
            await waitMs(180);
            if (token === this.speechToken) {
              await this._speakFallback(`Tebrikler ${names}!`, token);
            }
          }
          return token === this.speechToken;
        },
      },
      { interrupt: true }
    );
  }

  previewVoice(profileId) {
    this._enqueue(
      {
        kind: 'clip',
        run: async (token) => {
          await this._playProfileFile('n42.mp3', token, profileId);
          if (token !== this.speechToken) return false;
          await waitMs(220);
          await this._playProfileFile('r42.mp3', token, profileId);
          return token === this.speechToken;
        },
      },
      { interrupt: true }
    );
  }
}

export const soundManager = new SoundManager();
