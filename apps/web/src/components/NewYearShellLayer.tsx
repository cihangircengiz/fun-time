import { useCallback, useEffect, useRef, useState } from 'react';
import { FastForward, PartyPopper, Sparkles, Volume2, X } from 'lucide-react';
import { buildHubTtsUrl, getHubVoiceSettings } from '@fun-time/shared';
import { audioBus } from '../platform/audioBus.ts';

interface NewYearShellLayerProps {
  enabled: boolean;
  midnightTriggerSeq: number;
  showCountdownBadge?: boolean;
  playerNames?: string[];
}

type ShowStage = 'idle' | 'countdown' | 'celebration';

const COUNTDOWN_START = 15;
const MIN_CELEBRATION_MS = 16_000;
const POST_SPEECH_GRACE_MS = 3_000;
const RING_RADIUS = 132;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const PALETTE = ['#fbbf24', '#fde047', '#f43f5e', '#34d399', '#38bdf8', '#c084fc', '#fb923c', '#fff7ed'];

function getNextNewYearInfo(nowMs: number) {
  const now = new Date(nowMs);
  const nextYear = now.getFullYear() + 1;
  const target = new Date(nextYear, 0, 1, 0, 0, 0, 0).getTime();
  const diff = Math.max(0, target - nowMs);
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return { nextYear, diff, days, hours, mins, secs };
}

function formatShortPlayerList(names: string[]): string {
  const clean = names.map((n) => n.trim()).filter(Boolean).slice(0, 4);
  if (clean.length === 0) return '';
  if (clean.length === 1) return `${clean[0]}, `;
  if (clean.length === 2) return `${clean[0]} ve ${clean[1]}, `;
  return `${clean.slice(0, -1).join(', ')} ve ${clean[clean.length - 1]}, `;
}

function buildNewYearWish(nextYear: number, names: string[], seed: number): string {
  const namesPrefix = formatShortPlayerList(names);
  const templates = [
    `Mutlu yıllar ${nextYear}! ${namesPrefix}yeni yıl herkese sağlık, huzur, bereket, bitmeyen kahkahalar ve unutulmaz anılar getirsin. Hayallerinizin gerçek olduğu şahane bir yıl olsun! İyi seneler!`,
    `Hoş geldin ${nextYear}! ${namesPrefix}geride kalan tüm yorgunlukları unutuyoruz. Yeni yılda bol şans, aşk, başarı ve birlikte nice eğlenceli geceler bizimle olsun! Mutlu yıllar!`,
    `${nextYear} yılına merhaba! ${namesPrefix}kalbinizden geçen her güzel dilek gerçek olsun. Yüzünüzden gülümseme, sofranızdan bereket hiç eksik olmasın. Harika bir yıl dilerim, iyi seneler!`,
  ];
  return templates[Math.abs(seed) % templates.length].slice(0, 320);
}

function getCountdownCaption(sec: number): string {
  if (sec > 10) return 'Kadehler ve dilekler hazır mı?';
  if (sec > 5) return 'Son saniyelere giriyoruz!';
  if (sec === 5) return 'HAZIRLANIN!';
  if (sec === 4) return 'DÖRT!';
  if (sec === 3) return 'ÜÇ!';
  if (sec === 2) return 'İKİ!';
  return 'BİR!';
}

// ---- Lightweight Procedural Web Audio SFX ----
function ensureAudioCtx(ref: { current: AudioContext | null }): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ref.current || ref.current.state === 'closed') {
    ref.current = new Ctor();
  }
  if (ref.current.state === 'suspended') {
    ref.current.resume().catch(() => {});
  }
  return ref.current;
}

function playNoiseBurst(
  ctx: AudioContext,
  opts: { delay?: number; duration: number; freq: number; endFreq?: number; type: BiquadFilterType; volume: number },
) {
  const start = ctx.currentTime + (opts.delay ?? 0);
  const len = Math.max(1, Math.floor(ctx.sampleRate * opts.duration));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = opts.type;
  filter.frequency.setValueAtTime(opts.freq, start);
  if (opts.endFreq) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), start + opts.duration);
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(opts.volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(start);
  src.stop(start + opts.duration + 0.04);
}

function playTone(
  ctx: AudioContext,
  opts: { freq: number; endFreq?: number; delay?: number; duration: number; type: OscillatorType; volume: number },
) {
  const start = ctx.currentTime + (opts.delay ?? 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.freq, start);
  if (opts.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, opts.endFreq), start + opts.duration);
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(opts.volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + opts.duration + 0.04);
}

function playTickSfx(ref: { current: AudioContext | null }, sec: number) {
  const ctx = ensureAudioCtx(ref);
  if (!ctx) return;

  if (sec > 5) {
    playTone(ctx, { freq: 920, endFreq: 680, duration: 0.06, type: 'triangle', volume: 0.09 });
    playTone(ctx, { freq: 110, endFreq: 62, duration: 0.14, type: 'sine', volume: 0.12 });
    return;
  }

  // Final 5 seconds: rising golden chime + dramatic heartbeat
  const chimeFreqs = [0, 987.77, 783.99, 659.25, 587.33, 523.25];
  const f = chimeFreqs[sec] || 523.25;
  playTone(ctx, { freq: f, duration: 0.34, type: 'triangle', volume: 0.16 });
  playTone(ctx, { freq: f * 2, duration: 0.22, type: 'sine', volume: 0.06 });
  playTone(ctx, { freq: 90, endFreq: 42, duration: 0.18, type: 'sine', volume: 0.2 });
  playTone(ctx, { freq: 76, endFreq: 38, delay: 0.22, duration: 0.18, type: 'sine', volume: 0.15 });
}

function playMidnightExplosionAndFanfare(ref: { current: AudioContext | null }) {
  const ctx = ensureAudioCtx(ref);
  if (!ctx) return;

  // Champagne cork pop
  playTone(ctx, { freq: 240, endFreq: 960, duration: 0.085, type: 'triangle', volume: 0.22 });
  // Big firework booms
  playNoiseBurst(ctx, { delay: 0.04, duration: 0.65, freq: 1400, endFreq: 180, type: 'lowpass', volume: 0.24 });
  playTone(ctx, { freq: 120, endFreq: 34, delay: 0.04, duration: 0.52, type: 'sine', volume: 0.28 });
  playNoiseBurst(ctx, { delay: 0.32, duration: 0.55, freq: 1900, endFreq: 260, type: 'bandpass', volume: 0.18 });
  playNoiseBurst(ctx, { delay: 0.62, duration: 0.45, freq: 2400, endFreq: 420, type: 'bandpass', volume: 0.14 });

  // Triumphant New Year fanfare arpeggio
  const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5];
  const times = [0.06, 0.16, 0.26, 0.38, 0.54, 0.66, 0.8];
  notes.forEach((n, i) => {
    playTone(ctx, {
      freq: n,
      delay: times[i],
      duration: i === notes.length - 1 ? 0.95 : 0.28,
      type: 'triangle',
      volume: 0.15,
    });
  });
}

function playFireworkPop(ref: { current: AudioContext | null }) {
  const ctx = ensureAudioCtx(ref);
  if (!ctx) return;
  playNoiseBurst(ctx, {
    duration: 0.28,
    freq: 900 + Math.random() * 1400,
    endFreq: 180,
    type: 'bandpass',
    volume: 0.055,
  });
}

export function NewYearShellLayer({
  enabled,
  midnightTriggerSeq,
  showCountdownBadge = true,
  playerNames,
}: NewYearShellLayerProps) {
  const snowCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const playerNamesRef = useRef<string[]>(playerNames ?? []);
  playerNamesRef.current = playerNames ?? [];

  const [nowMs, setNowMs] = useState(Date.now());
  const [localAutoSeq, setLocalAutoSeq] = useState(0);
  const autoTriggeredYearRef = useRef<number | null>(null);
  const [stage, setStage] = useState<ShowStage>('idle');
  const [countdownSec, setCountdownSec] = useState(COUNTDOWN_START);
  const [wishText, setWishText] = useState('');
  const [speakingWish, setSpeakingWish] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [blastSeq, setBlastSeq] = useState(0);
  const [flashKey, setFlashKey] = useState(0);

  const stageRef = useRef<ShowStage>('idle');
  stageRef.current = stage;
  const countdownSecRef = useRef(COUNTDOWN_START);
  countdownSecRef.current = countdownSec;

  const tickTimerRef = useRef<number | null>(null);
  const speechDelayRef = useRef<number | null>(null);
  const autoCloseRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const prefetchPromiseRef = useRef<Promise<Blob | null> | null>(null);
  const prefetchedBlobRef = useRef<Blob | null>(null);
  const prefetchedSpeedAppliedRef = useRef(true);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const objUrlRef = useRef<string | null>(null);
  const celebrationStartedAtRef = useRef(0);
  const showSeqRef = useRef(0);

  const cleanupShowResources = useCallback(() => {
    showSeqRef.current += 1;
    if (tickTimerRef.current !== null) {
      window.clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    if (speechDelayRef.current !== null) {
      window.clearTimeout(speechDelayRef.current);
      speechDelayRef.current = null;
    }
    if (autoCloseRef.current !== null) {
      window.clearTimeout(autoCloseRef.current);
      autoCloseRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    if (objUrlRef.current) {
      URL.revokeObjectURL(objUrlRef.current);
      objUrlRef.current = null;
    }
    prefetchPromiseRef.current = null;
    prefetchedBlobRef.current = null;
    audioBus.release('midnight-celebration');
    setSpeakingWish(false);
    setAudioError('');
  }, []);

  const closeShow = useCallback(() => {
    cleanupShowResources();
    setStage('idle');
  }, [cleanupShowResources]);

  const scheduleAutoCloseAfterSpeech = useCallback(
    (seq: number) => {
      if (autoCloseRef.current !== null) {
        window.clearTimeout(autoCloseRef.current);
      }
      const elapsed = Date.now() - celebrationStartedAtRef.current;
      const waitMs = Math.max(POST_SPEECH_GRACE_MS, MIN_CELEBRATION_MS - elapsed);
      autoCloseRef.current = window.setTimeout(() => {
        if (seq === showSeqRef.current) {
          closeShow();
        }
      }, waitMs);
    },
    [closeShow],
  );

  const playWishBlob = useCallback(
    async (seq: number) => {
      if (seq !== showSeqRef.current) return;
      setAudioError('');
      let blob = prefetchedBlobRef.current;
      if (!blob && prefetchPromiseRef.current) {
        blob = await prefetchPromiseRef.current;
      }
      if (seq !== showSeqRef.current) return;
      if (!blob) {
        setAudioError('Sesli dilek hazırlanamadı (TTS bağlantısını kontrol edin).');
        scheduleAutoCloseAfterSpeech(seq);
        return;
      }

      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      if (objUrlRef.current) {
        URL.revokeObjectURL(objUrlRef.current);
        objUrlRef.current = null;
      }

      const url = URL.createObjectURL(blob);
      objUrlRef.current = url;
      const el = new Audio(url);
      if (!prefetchedSpeedAppliedRef.current) {
        el.playbackRate = getHubVoiceSettings().speed;
      }
      audioElRef.current = el;
      setSpeakingWish(true);

      const done = () => {
        if (seq !== showSeqRef.current) return;
        setSpeakingWish(false);
        scheduleAutoCloseAfterSpeech(seq);
      };
      el.onended = done;
      el.onerror = () => {
        if (seq !== showSeqRef.current) return;
        setSpeakingWish(false);
        setAudioError('Ses oynatılamadı (tarayıcı izinlerini kontrol edin).');
        scheduleAutoCloseAfterSpeech(seq);
      };
      try {
        await el.play();
      } catch {
        if (seq !== showSeqRef.current) return;
        setSpeakingWish(false);
        setAudioError('Otomatik ses oynatma engellendi. "Dilekleri Tekrar Oku" düğmesine basın.');
        scheduleAutoCloseAfterSpeech(seq);
      }
    },
    [scheduleAutoCloseAfterSpeech],
  );

  const startCelebrationStage = useCallback(() => {
    if (tickTimerRef.current !== null) {
      window.clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    const seq = showSeqRef.current;
    celebrationStartedAtRef.current = Date.now();
    setStage('celebration');
    setBlastSeq((s) => s + 1);
    setFlashKey((k) => k + 1);
    playMidnightExplosionAndFanfare(audioCtxRef);

    if (speechDelayRef.current !== null) {
      window.clearTimeout(speechDelayRef.current);
    }
    speechDelayRef.current = window.setTimeout(() => {
      speechDelayRef.current = null;
      void playWishBlob(seq);
    }, 850);
  }, [playWishBlob]);

  // Ambient clock for lobby countdown badge + automatic real-midnight 15s trigger
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (!enabled) return;
      const info = getNextNewYearInfo(now);
      if (
        info.diff > 0 &&
        info.diff <= 15_500 &&
        autoTriggeredYearRef.current !== info.nextYear
      ) {
        autoTriggeredYearRef.current = info.nextYear;
        setLocalAutoSeq((s) => s + 1);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [enabled]);

  const effectiveTriggerSeq = midnightTriggerSeq + localAutoSeq;

  // Trigger full 15s countdown -> celebration -> spoken wishes show
  useEffect(() => {
    if (effectiveTriggerSeq <= 0) return;

    cleanupShowResources();
    const seq = showSeqRef.current;
    const year = getNextNewYearInfo(Date.now()).nextYear;
    const wish = buildNewYearWish(year, playerNamesRef.current, effectiveTriggerSeq);

    setWishText(wish);
    setCountdownSec(COUNTDOWN_START);
    setStage('countdown');
    playTickSfx(audioCtxRef, COUNTDOWN_START);

    // Duck background radio & prefetch Piper Turkish TTS during the 15s countdown!
    audioBus.acquire('midnight-celebration', 'duck');
    const controller = new AbortController();
    abortRef.current = controller;
    prefetchPromiseRef.current = fetch(buildHubTtsUrl(wish, { enabled: true }), {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const speedApplied = res.headers.get('x-tts-speed-applied') === '1';
        const b = await res.blob();
        if (controller.signal.aborted || seq !== showSeqRef.current) return null;
        prefetchedSpeedAppliedRef.current = speedApplied;
        prefetchedBlobRef.current = b;
        return b;
      })
      .catch(() => null);

    let remaining = COUNTDOWN_START;
    tickTimerRef.current = window.setInterval(() => {
      if (seq !== showSeqRef.current) return;
      remaining -= 1;
      if (remaining > 0) {
        setCountdownSec(remaining);
        playTickSfx(audioCtxRef, remaining);
      } else {
        startCelebrationStage();
      }
    }, 1000);
  }, [effectiveTriggerSeq, cleanupShowResources, startCelebrationStage]);

  // Escape key closes active overlay
  useEffect(() => {
    if (stage === 'idle') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeShow();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stage, closeShow]);

  // Cleanup on unmount
  useEffect(() => cleanupShowResources, [cleanupShowResources]);

  // Ambient snowfall canvas (idle + New Year Mode on)
  useEffect(() => {
    if (!enabled || stage !== 'idle') return;
    const canvas = snowCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const flakes = Array.from({ length: 85 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1.2 + Math.random() * 2.8,
      vy: 0.45 + Math.random() * 1.15,
      vx: -0.35 + Math.random() * 0.7,
      alpha: 0.25 + Math.random() * 0.55,
    }));

    let raf = 0;
    const draw = (t: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx + Math.sin(t * 0.001 + f.r) * 0.25;
        if (f.y > canvas.height + 6) {
          f.y = -6;
          f.x = Math.random() * canvas.width;
        }
        if (f.x < -6) f.x = canvas.width + 6;
        if (f.x > canvas.width + 6) f.x = -6;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 250, 240, ${f.alpha})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [enabled, stage]);

  // Extra salvo ref for live fireworks/confetti canvas
  const pendingSalvoRef = useRef(0);
  useEffect(() => {
    if (blastSeq > 0) pendingSalvoRef.current += 1;
  }, [blastSeq]);

  // Dedicated Fullscreen Pyrotechnics, Rockets & 3D Tumbling Confetti Canvas
  useEffect(() => {
    if (stage === 'idle') return;
    const canvas = fxCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    type Spark = {
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
      decay: number;
      size: number;
      color: string;
    };
    type Rocket = { x: number; y: number; vx: number; vy: number; targetY: number; color: string };
    type Confetti = {
      x: number;
      y: number;
      vx: number;
      vy: number;
      w: number;
      h: number;
      rot: number;
      vrot: number;
      tilt: number;
      vtilt: number;
      color: string;
      drag: number;
    };
    type Ember = { x: number; y: number; r: number; vy: number; vx: number; alpha: number; color: string };

    const sparks: Spark[] = [];
    const rockets: Rocket[] = [];
    const confetti: Confetti[] = [];
    const embers: Ember[] = Array.from({ length: 72 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1.5 + Math.random() * 3.2,
      vy: -(0.6 + Math.random() * 1.4),
      vx: (Math.random() - 0.5) * 0.5,
      alpha: 0.25 + Math.random() * 0.6,
      color: PALETTE[Math.floor(Math.random() * 3)],
    }));

    const explodeAt = (cx: number, cy: number, color: string, count = 58) => {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.24;
        const spd = 2.2 + Math.random() * 7.4;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 1,
          decay: 0.011 + Math.random() * 0.009,
          size: 2 + Math.random() * 2.8,
          color: i % 5 === 0 ? '#ffffff' : color,
        });
      }
    };

    const launchRocket = () => {
      rockets.push({
        x: canvas.width * (0.12 + Math.random() * 0.76),
        y: canvas.height + 12,
        vx: (Math.random() - 0.5) * 2.6,
        vy: -(11 + Math.random() * 5),
        targetY: canvas.height * (0.12 + Math.random() * 0.34),
        color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
      });
    };

    const fireConfettiCannon = (originX: number, originY: number, dirX: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI * 0.5 + dirX * (0.18 + Math.random() * 0.68) + (Math.random() - 0.5) * 0.35;
        const speed = 7 + Math.random() * 14;
        confetti.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          w: 7 + Math.random() * 9,
          h: 5 + Math.random() * 10,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.25,
          tilt: Math.random() * Math.PI,
          vtilt: 0.08 + Math.random() * 0.14,
          color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
          drag: 0.982 + Math.random() * 0.01,
        });
      }
    };

    const fireMegaSalvo = () => {
      fireConfettiCannon(canvas.width * 0.03, canvas.height * 0.98, 1, 110);
      fireConfettiCannon(canvas.width * 0.97, canvas.height * 0.98, -1, 110);
      explodeAt(canvas.width * 0.28, canvas.height * 0.26, '#fbbf24', 64);
      explodeAt(canvas.width * 0.72, canvas.height * 0.24, '#f43f5e', 64);
      explodeAt(canvas.width * 0.5, canvas.height * 0.18, '#38bdf8', 72);
      launchRocket();
      launchRocket();
    };

    let lastRocketAt = 0;
    let lastPopAt = 0;
    let lastShowerAt = 0;
    let raf = 0;

    const draw = (t: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const curStage = stageRef.current;
      const curSec = countdownSecRef.current;

      // Consume pending cannon salvos
      if (pendingSalvoRef.current > 0) {
        pendingSalvoRef.current -= 1;
        fireMegaSalvo();
      }

      if (curStage === 'countdown') {
        const boost = curSec <= 5 ? 2.6 : 1.0;
        for (const e of embers) {
          e.y += e.vy * boost;
          e.x += e.vx + Math.sin(t * 0.002 + e.r) * 0.35;
          if (e.y < -12) {
            e.y = canvas.height + 12;
            e.x = Math.random() * canvas.width;
          }
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r * (curSec <= 5 ? 1.3 : 1), 0, Math.PI * 2);
          ctx.fillStyle = curSec <= 5 && Math.random() > 0.6 ? '#fb7185' : e.color;
          ctx.globalAlpha = e.alpha;
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (curStage === 'celebration') {
        // Periodic firework rockets
        if (t - lastRocketAt > 560) {
          lastRocketAt = t;
          launchRocket();
          if (Math.random() > 0.5) launchRocket();
        }

        // Gentle continuous top confetti shower
        if (t - lastShowerAt > 260 && confetti.length < 360) {
          lastShowerAt = t;
          for (let i = 0; i < 6; i++) {
            confetti.push({
              x: Math.random() * canvas.width,
              y: -16,
              vx: (Math.random() - 0.5) * 2.4,
              vy: 2.2 + Math.random() * 2.8,
              w: 7 + Math.random() * 8,
              h: 5 + Math.random() * 9,
              rot: Math.random() * Math.PI * 2,
              vrot: (Math.random() - 0.5) * 0.16,
              tilt: Math.random() * Math.PI,
              vtilt: 0.07 + Math.random() * 0.1,
              color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
              drag: 0.995,
            });
          }
        }

        // Update rockets
        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i];
          r.x += r.vx;
          r.y += r.vy;
          r.vy += 0.08;
          ctx.beginPath();
          ctx.arc(r.x, r.y, 3.2, 0, Math.PI * 2);
          ctx.fillStyle = '#fff7ed';
          ctx.fill();
          sparks.push({
            x: r.x,
            y: r.y,
            vx: (Math.random() - 0.5) * 0.7,
            vy: 0.8 + Math.random() * 1.4,
            life: 0.55,
            decay: 0.045,
            size: 1.8,
            color: r.color,
          });
          if (r.y <= r.targetY || r.vy >= -1.2) {
            explodeAt(r.x, r.y, r.color, 52);
            if (t - lastPopAt > 420) {
              lastPopAt = t;
              playFireworkPop(audioCtxRef);
            }
            rockets.splice(i, 1);
          }
        }

        // Update explosion sparks
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i];
          s.x += s.vx;
          s.y += s.vy;
          s.vx *= 0.985;
          s.vy += 0.065;
          s.life -= s.decay;
          if (s.life <= 0) {
            sparks.splice(i, 1);
            continue;
          }
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * s.life, 0, Math.PI * 2);
          ctx.fillStyle = s.color;
          ctx.globalAlpha = Math.max(0, s.life);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Update 3D tumbling confetti ribbons
        for (let i = confetti.length - 1; i >= 0; i--) {
          const c = confetti[i];
          c.x += c.vx + Math.sin(t * 0.004 + c.tilt) * 0.75;
          c.y += c.vy;
          c.vx *= c.drag;
          c.vy = Math.min(5.8, c.vy * c.drag + 0.14);
          c.rot += c.vrot;
          c.tilt += c.vtilt;
          if (c.y > canvas.height + 30) {
            confetti.splice(i, 1);
            continue;
          }
          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.rotate(c.rot);
          ctx.scale(1, Math.max(0.18, Math.abs(Math.cos(c.tilt))));
          ctx.fillStyle = c.color;
          ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
          ctx.restore();
        }
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [stage]);

  const info = getNextNewYearInfo(nowMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  const isUrgent = stage === 'countdown' && countdownSec <= 5;
  const progress = countdownSec / COUNTDOWN_START;
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress);
  const activePlayers = (playerNames ?? []).filter(Boolean);

  return (
    <>
      {enabled && stage === 'idle' && (
        <canvas ref={snowCanvasRef} className="pointer-events-none fixed inset-0 z-[90]" aria-hidden="true" />
      )}

      {enabled && showCountdownBadge && stage === 'idle' && (
        <div className="pointer-events-none fixed bottom-3 left-3 z-[92] flex items-center gap-2 rounded-full border border-amber-300/35 bg-slate-950/75 px-3.5 py-1.5 text-xs font-extrabold text-amber-100 shadow-lg backdrop-blur-md">
          <Sparkles className="h-3.5 w-3.5 text-amber-300" />
          <span>{info.nextYear}’e</span>
          <span className="font-mono text-amber-300">
            {info.days > 0 ? `${info.days}g ` : ''}
            {pad(info.hours)}:{pad(info.mins)}:{pad(info.secs)}
          </span>
        </div>
      )}

      {stage !== 'idle' && (
        <div
          className={`fixed inset-0 z-[155] flex flex-col items-center justify-center overflow-hidden p-5 text-center ${
            stage === 'celebration' ? 'ft-ny-shake' : ''
          }`}
          style={{
            background:
              stage === 'celebration'
                ? 'radial-gradient(ellipse 85% 75% at 50% 45%, rgba(245,158,11,0.34), rgba(190,18,60,0.22) 42%, rgba(7,11,26,0.96) 82%)'
                : isUrgent
                  ? 'radial-gradient(ellipse 80% 70% at 50% 50%, rgba(225,29,72,0.38), rgba(15,23,42,0.96) 72%)'
                  : 'radial-gradient(ellipse 80% 70% at 50% 48%, rgba(79,70,229,0.34), rgba(245,158,11,0.12) 38%, rgba(7,11,26,0.96) 78%)',
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Yılbaşı Kutlama Geri Sayımı"
        >
          {/* Slow rotating spotlight rays */}
          <div
            className="ft-ny-rays pointer-events-none fixed left-1/2 top-1/2 h-[180vmax] w-[180vmax] opacity-65"
            aria-hidden="true"
          />

          {/* Fullscreen fireworks & 3D confetti canvas */}
          <canvas
            ref={fxCanvasRef}
            className="pointer-events-none fixed inset-0 z-[156]"
            aria-hidden="true"
          />

          {/* Golden-white explosion flash at 0 */}
          {stage === 'celebration' && (
            <div
              key={flashKey}
              className="ft-ny-flash pointer-events-none fixed inset-0 z-[159] bg-gradient-to-b from-amber-100 via-yellow-200 to-rose-200"
              aria-hidden="true"
            />
          )}

          {/* Top-right controls */}
          <div className="fixed right-5 top-5 z-[160] flex flex-wrap items-center justify-end gap-2">
            {stage === 'countdown' && (
              <button
                type="button"
                onClick={startCelebrationStage}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-400/25 px-4 py-2 text-xs font-black text-amber-100 backdrop-blur-md transition hover:bg-amber-400/40"
              >
                <FastForward className="h-3.5 w-3.5" /> Şimdi Patlat
              </button>
            )}
            {stage === 'celebration' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setBlastSeq((s) => s + 1);
                    setFlashKey((k) => k + 1);
                    playMidnightExplosionAndFanfare(audioCtxRef);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-400/25 px-4 py-2 text-xs font-black text-amber-100 backdrop-blur-md transition hover:bg-amber-400/40"
                >
                  <PartyPopper className="h-3.5 w-3.5" /> Konfeti Patlat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (autoCloseRef.current !== null) {
                      window.clearTimeout(autoCloseRef.current);
                      autoCloseRef.current = null;
                    }
                    void playWishBlob(showSeqRef.current);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/50 bg-emerald-500/25 px-4 py-2 text-xs font-black text-emerald-100 backdrop-blur-md transition hover:bg-emerald-500/40"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Dilekleri Tekrar Oku
                </button>
              </>
            )}
            <button
              type="button"
              onClick={closeShow}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-slate-950/65 px-4 py-2 text-xs font-black text-white backdrop-blur-md transition hover:bg-white/20"
            >
              <X className="h-4 w-4" /> Kapat
            </button>
          </div>

          {/* CENTER STAGE */}
          {stage === 'countdown' ? (
            <div className="relative z-[157] flex flex-col items-center gap-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/45 bg-slate-950/60 px-5 py-2 text-xs font-black uppercase tracking-[0.25em] text-amber-200 backdrop-blur-md sm:text-sm">
                <Sparkles className="h-4 w-4 text-amber-300" />
                {info.nextYear} YILINA GERİ SAYIM
                <Sparkles className="h-4 w-4 text-amber-300" />
              </div>

              <div className="relative flex h-[290px] w-[290px] items-center justify-center sm:h-[340px] sm:w-[340px]">
                {/* Shockwave pulse ring per second */}
                <div
                  key={`ring-${countdownSec}`}
                  className={`ft-ny-ring-expand pointer-events-none absolute inset-4 rounded-full border-4 ${
                    isUrgent ? 'border-rose-400 shadow-[0_0_40px_rgba(244,63,94,0.85)]' : 'border-amber-300 shadow-[0_0_32px_rgba(251,191,36,0.65)]'
                  }`}
                />

                <svg className="h-full w-full -rotate-90" viewBox="0 0 300 300">
                  <circle
                    cx="150"
                    cy="150"
                    r={RING_RADIUS}
                    fill="rgba(7,11,26,0.52)"
                    stroke="rgba(255,255,255,0.12)"
                    strokeWidth="12"
                  />
                  <circle
                    cx="150"
                    cy="150"
                    r={RING_RADIUS}
                    fill="none"
                    stroke={isUrgent ? '#fb7185' : '#fbbf24'}
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={dashOffset}
                    style={{ transition: 'stroke-dashoffset 0.9s linear, stroke 0.25s ease' }}
                  />
                </svg>

                <span
                  key={`num-${countdownSec}`}
                  className={`ft-ny-num-pop absolute font-mono text-[8.5rem] font-black leading-none tabular-nums sm:text-[10.5rem] ${
                    isUrgent
                      ? 'text-rose-200 drop-shadow-[0_0_48px_rgba(244,63,94,0.95)]'
                      : 'text-amber-200 drop-shadow-[0_0_42px_rgba(251,191,36,0.85)]'
                  }`}
                >
                  {countdownSec}
                </span>
              </div>

              <p
                className={`text-2xl font-black tracking-wide sm:text-3xl ${
                  isUrgent ? 'text-rose-200' : 'text-amber-100'
                }`}
              >
                {getCountdownCaption(countdownSec)}
              </p>
            </div>
          ) : (
            <div className="ft-ny-title-in relative z-[157] mx-auto flex max-w-4xl flex-col items-center gap-5 px-2">
              <div className="text-6xl drop-shadow-[0_0_30px_rgba(251,191,36,0.7)] sm:text-7xl">
                🎆 🥂 🎉
              </div>

              <div>
                <div className="ft-ny-gold-shimmer text-5xl font-black uppercase tracking-tight sm:text-7xl md:text-8xl">
                  MUTLU YILLAR
                </div>
                <div className="ft-ny-gold-shimmer mt-1 font-mono text-7xl font-black leading-none tracking-wider drop-shadow-[0_0_45px_rgba(251,191,36,0.55)] sm:text-8xl md:text-9xl">
                  {info.nextYear}!
                </div>
              </div>

              <div className="w-full max-w-2xl rounded-3xl border border-amber-300/45 bg-slate-950/72 px-6 py-5 shadow-[0_0_80px_rgba(251,191,36,0.28)] backdrop-blur-xl">
                <p className="text-lg font-bold leading-relaxed text-amber-50 sm:text-xl">
                  {wishText}
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs font-extrabold">
                  {speakingWish ? (
                    <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/50 bg-emerald-500/25 px-3.5 py-1.5 text-emerald-100">
                      <span className="inline-block h-2.5 w-2.5 animate-ping rounded-full bg-emerald-300" />
                      İyi Dilekler Sesli Okunuyor...
                    </span>
                  ) : audioError ? (
                    <span className="rounded-full border border-rose-300/45 bg-rose-500/25 px-3.5 py-1.5 text-rose-100">
                      {audioError}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-400/20 px-3.5 py-1.5 text-amber-100">
                      <Sparkles className="h-3.5 w-3.5" /> Nice Mutlu, Sağlıklı Yıllara!
                    </span>
                  )}
                </div>
              </div>

              {activePlayers.length > 0 && (
                <div className="flex max-w-3xl flex-wrap items-center justify-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-amber-200/90">
                    🎉 Bu Gece Bizimle:
                  </span>
                  {activePlayers.slice(0, 12).map((name, i) => (
                    <span
                      key={`${name}-${i}`}
                      className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-extrabold text-white backdrop-blur-md"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
