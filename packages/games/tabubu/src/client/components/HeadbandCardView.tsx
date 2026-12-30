import { useEffect, useRef, useState } from 'react';
import { Check, FastForward, RotateCw, Smartphone } from 'lucide-react';
import type { TabooCard } from '../../shared/types';
import { triggerHaptic } from '../utils/haptics';

export interface HeadbandCardViewProps {
  card: TabooCard;
  remainingMs: number;
  durationSec: number;
  passesLeft: number;
  passLimit: number;
  pointsPerCorrect: number;
  comboCount: number;
  paused: boolean;
  onCorrect: () => Promise<unknown>;
  onPass: () => Promise<unknown>;
}

type OrientationCtorWithPerm = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

function toUpperTR(text: string): string {
  return text.toLocaleUpperCase('tr-TR');
}

export function HeadbandCardView({
  card,
  remainingMs,
  passesLeft,
  pointsPerCorrect,
  comboCount,
  paused,
  onCorrect,
  onPass,
}: HeadbandCardViewProps) {
  const [rotated, setRotated] = useState(false);
  const [flash, setFlash] = useState<'correct' | 'pass' | null>(null);
  const [imgError, setImgError] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [tiltState, setTiltState] = useState<'unavailable' | 'needs_permission' | 'active' | 'denied'>(() => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return 'unavailable';
    const ctor = window.DeviceOrientationEvent as OrientationCtorWithPerm;
    return typeof ctor?.requestPermission === 'function' ? 'needs_permission' : 'active';
  });

  const armedRef = useRef(true);
  const cooldownUntilRef = useRef(0);
  const flashTimerRef = useRef<number | null>(null);
  const pausedRef = useRef(paused);
  const passesLeftRef = useRef(passesLeft);
  const onCorrectRef = useRef(onCorrect);
  const onPassRef = useRef(onPass);
  pausedRef.current = paused;
  passesLeftRef.current = passesLeft;
  onCorrectRef.current = onCorrect;
  onPassRef.current = onPass;

  const triggerFeedback = (kind: 'correct' | 'pass') => {
    setFlash(kind);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlash(null), 650);
  };

  useEffect(() => {
    setImgError(false);
    setImgLoaded(false);
  }, [card.id]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (tiltState !== 'active') return;

    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      const betaRad = (e.beta * Math.PI) / 180;
      const gammaRad = (e.gamma * Math.PI) / 180;
      // Gimbal-lock-free screen vertical normal component (works in portrait AND landscape!)
      const nz = Math.cos(betaRad) * Math.cos(gammaRad);

      if (Math.abs(nz) < 0.35) {
        armedRef.current = true;
        return;
      }

      if (!armedRef.current || pausedRef.current || Date.now() < cooldownUntilRef.current) {
        return;
      }

      if (nz < -0.62) {
        armedRef.current = false;
        cooldownUntilRef.current = Date.now() + 1150;
        triggerHaptic('correct');
        triggerFeedback('correct');
        void onCorrectRef.current();
      } else if (nz > 0.62 && passesLeftRef.current > 0) {
        armedRef.current = false;
        cooldownUntilRef.current = Date.now() + 1150;
        triggerHaptic('pass');
        triggerFeedback('pass');
        void onPassRef.current();
      }
    };

    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [tiltState]);

  const requestTiltPermission = async () => {
    try {
      const ctor = window.DeviceOrientationEvent as OrientationCtorWithPerm;
      if (typeof ctor?.requestPermission === 'function') {
        const res = await ctor.requestPermission();
        setTiltState(res === 'granted' ? 'active' : 'denied');
      } else {
        setTiltState('active');
      }
    } catch {
      setTiltState('denied');
    }
  };

  const handleManualCorrect = () => {
    if (paused || Date.now() < cooldownUntilRef.current) return;
    cooldownUntilRef.current = Date.now() + 450;
    triggerHaptic('correct');
    triggerFeedback('correct');
    void onCorrect();
  };

  const handleManualPass = () => {
    if (paused || passesLeft <= 0 || Date.now() < cooldownUntilRef.current) return;
    cooldownUntilRef.current = Date.now() + 450;
    triggerHaptic('pass');
    triggerFeedback('pass');
    void onPass();
  };

  const secondsLeft = Math.max(0, Math.ceil(remainingMs / 1000));

  return (
    <div className="relative flex w-full flex-1 flex-col justify-between gap-3">
      {/* Full-bleed flash overlay visible across the room! */}
      {flash && (
        <div
          className={`pointer-events-none fixed inset-0 z-50 flex items-center justify-center backdrop-blur-[1px] ${
            flash === 'correct' ? 'bg-emerald-500/85' : 'bg-amber-400/85'
          }`}
        >
          <div className="font-display text-center text-5xl font-black tracking-wide text-slate-950 drop-shadow-lg sm:text-6xl">
            {flash === 'correct' ? `✅ BİLDİN! +${pointsPerCorrect}` : '⏭️ PAS!'}
          </div>
        </div>
      )}

      {/* Top Headband Status & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300/60 bg-rose-500/25 px-3 py-1 text-[11px] font-black text-rose-100">
          <span>🎩</span>
          <span>ALIN BANDI · +{pointsPerCorrect} ADIM</span>
        </span>
        <div className="flex items-center gap-1.5">
          <span
            className={`rounded-full px-2.5 py-1 font-mono text-xs font-black tabular-nums ${
              secondsLeft <= 10 ? 'bg-rose-500 text-white' : 'bg-white/15 text-amber-200'
            }`}
          >
            {secondsLeft}s
          </span>
          {tiltState === 'needs_permission' && (
            <button
              type="button"
              onClick={() => void requestTiltPermission()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-amber-300/70 bg-amber-400/20 px-2.5 py-1 text-[10px] font-black text-amber-100"
            >
              <Smartphone className="h-3 w-3" /> Eğme Sensörünü Aç
            </button>
          )}
          {tiltState === 'active' && (
            <span className="rounded-full bg-emerald-500/20 px-2 py-1 text-[10px] font-extrabold text-emerald-200">
              📱 Eğme Aktif
            </span>
          )}
          <button
            type="button"
            onClick={() => setRotated((v) => !v)}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black transition ${
              rotated
                ? 'bg-rose-500 text-white'
                : 'border border-white/20 bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
            title="Ekranı 90° döndür (dikey kilitli telefonlar için)"
          >
            <RotateCw className="h-3 w-3" /> 90°
          </button>
        </div>
      </div>

      {/* Giant High-Contrast Forehead Card */}
      <div className="relative flex min-h-[240px] flex-1 flex-col items-center justify-center overflow-hidden rounded-[28px] border-4 border-rose-400/80 bg-gradient-to-br from-slate-950 via-rose-950/75 to-slate-900 p-5 text-center shadow-[0_18px_48px_rgba(244,63,94,0.28)]">
        {comboCount >= 3 && (
          <div className="animate-combo-fire absolute top-3 rounded-full border border-amber-200 bg-gradient-to-r from-orange-500 to-amber-400 px-3 py-0.5 font-display text-xs font-black text-slate-950">
            🔥 {comboCount}&apos;LÜ SERİ!
          </div>
        )}
        <div
          className={`flex flex-col items-center justify-center transition-transform duration-300 ${
            rotated ? 'rotate-90' : ''
          }`}
        >
          {card.imageUrl && !imgError ? (
            <div className="relative mb-3 h-40 w-40 overflow-hidden rounded-3xl border-4 border-amber-300/85 bg-slate-900 shadow-[0_14px_34px_rgba(0,0,0,0.5)] sm:h-48 sm:w-48">
              {!imgLoaded && (
                <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-rose-900/70 to-slate-900 text-5xl">
                  {card.emoji || '🎩'}
                </div>
              )}
              <img
                key={card.id}
                src={card.imageUrl}
                alt={card.word}
                onLoad={() => setImgLoaded(true)}
                onError={() => setImgError(true)}
                className={`h-full w-full object-cover object-top transition-opacity duration-200 ${
                  imgLoaded ? 'opacity-100' : 'opacity-0'
                }`}
              />
            </div>
          ) : (
            <div className="mb-3 flex h-32 w-32 items-center justify-center rounded-3xl border-4 border-amber-300/75 bg-gradient-to-br from-rose-500/40 via-amber-500/25 to-slate-900 text-6xl shadow-2xl sm:h-36 sm:w-36">
              {card.emoji || '🎩'}
            </div>
          )}
          {card.category && (
            <span className="mb-1.5 inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-black/35 px-3 py-0.5 text-[11px] font-black tracking-wide text-amber-200 uppercase">
              <span>{card.emoji || '🎩'}</span>
              <span>{card.category}</span>
            </span>
          )}
          <h2 className="font-display max-w-full break-words text-3xl font-black tracking-wide text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.6)] sm:text-5xl">
            {toUpperTR(card.word)}
          </h2>
          <p className="mt-2.5 max-w-xs text-[11px] font-bold text-rose-200/90">
            Telefonu alnına tut · Öne eğ = Bildi · Arkaya eğ = Pas
          </p>
        </div>
      </div>

      {/* Bottom Giant Manual Fallback Controls */}
      <div className="grid grid-cols-2 gap-3 pb-1">
        <button
          type="button"
          disabled={paused || passesLeft <= 0}
          onClick={handleManualPass}
          className="btn-3d-amber flex cursor-pointer flex-col items-center justify-center rounded-2xl py-4 font-display text-lg font-black text-slate-950 disabled:opacity-35"
        >
          <FastForward className="h-6 w-6" />
          <span>PAS ({passesLeft})</span>
        </button>
        <button
          type="button"
          disabled={paused}
          onClick={handleManualCorrect}
          className="btn-3d-emerald flex cursor-pointer flex-col items-center justify-center rounded-2xl py-4 font-display text-lg font-black text-slate-950 disabled:opacity-35"
        >
          <Check className="h-6 w-6 stroke-[3]" />
          <span>BİLDİM (+{pointsPerCorrect})</span>
        </button>
      </div>
    </div>
  );
}
