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
  const [tiltEnabled, setTiltEnabled] = useState(false);
  const hasOrientationApi =
    typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;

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
    if (!tiltEnabled) return;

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
  }, [tiltEnabled]);

  const toggleTilt = async () => {
    if (tiltEnabled) {
      setTiltEnabled(false);
      return;
    }
    try {
      const ctor = window.DeviceOrientationEvent as OrientationCtorWithPerm;
      if (typeof ctor?.requestPermission === 'function') {
        const res = await ctor.requestPermission();
        if (res === 'granted') {
          armedRef.current = true;
          setTiltEnabled(true);
        }
        return;
      }
      armedRef.current = true;
      setTiltEnabled(true);
    } catch {
      setTiltEnabled(false);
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
          {hasOrientationApi && (
            <button
              type="button"
              onClick={() => void toggleTilt()}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black transition ${
                tiltEnabled
                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                  : 'border border-white/20 bg-white/10 text-slate-300 hover:bg-white/20'
              }`}
              title="Telefonu öne/arkaya eğerek Doğru/Pas ver"
            >
              <Smartphone className="h-3 w-3" /> {tiltEnabled ? 'Eğme: Açık' : 'Eğme: Kapalı'}
            </button>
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

      {/* Giant Full-Bleed Forehead Portrait Card */}
      <div className="relative flex min-h-[360px] flex-1 items-center justify-center overflow-hidden rounded-[28px] border-4 border-rose-400/80 bg-slate-950 shadow-[0_18px_48px_rgba(244,63,94,0.28)]">
        {comboCount >= 3 && (
          <div className="animate-combo-fire absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full border border-amber-200 bg-gradient-to-r from-orange-500 to-amber-400 px-3 py-0.5 font-display text-xs font-black text-slate-950 shadow-lg">
            🔥 {comboCount}&apos;LÜ SERİ!
          </div>
        )}

        {rotated ? (
          <div className="relative flex h-[min(86vw,440px)] w-[min(64dvh,460px)] rotate-90 flex-col justify-end overflow-hidden rounded-2xl bg-slate-950">
            {card.imageUrl && !imgError ? (
              <>
                {!imgLoaded && (
                  <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-rose-900/70 to-slate-900 text-8xl">
                    {card.emoji || '🎩'}
                  </div>
                )}
                <img
                  key={card.id}
                  src={card.imageUrl}
                  alt={card.word}
                  onLoad={() => setImgLoaded(true)}
                  onError={() => setImgError(true)}
                  className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-200 ${
                    imgLoaded ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              </>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-rose-900/60 via-amber-900/30 to-slate-950 text-8xl">
                {card.emoji || '🎩'}
              </div>
            )}
            <div className="relative z-10 bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent px-4 pb-4 pt-16 text-center">
              {card.category && (
                <span className="mb-1 inline-flex items-center gap-1 rounded-full border border-amber-300/45 bg-black/50 px-3 py-0.5 text-[11px] font-black tracking-wide text-amber-200 uppercase">
                  <span>{card.emoji || '🎩'}</span>
                  <span>{card.category}</span>
                </span>
              )}
              <h2 className="font-display max-w-full break-words text-3xl font-black tracking-wide text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)] sm:text-5xl">
                {toUpperTR(card.word)}
              </h2>
              {tiltEnabled && (
                <p className="mt-1 text-[10px] font-bold text-rose-200/90">
                  📱 Öne eğ = Bildi · Arkaya eğ = Pas
                </p>
              )}
            </div>
          </div>
        ) : (
          <>
            {card.imageUrl && !imgError ? (
              <>
                {!imgLoaded && (
                  <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-rose-900/70 to-slate-900 text-8xl">
                    {card.emoji || '🎩'}
                  </div>
                )}
                <img
                  key={card.id}
                  src={card.imageUrl}
                  alt={card.word}
                  onLoad={() => setImgLoaded(true)}
                  onError={() => setImgError(true)}
                  className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-200 ${
                    imgLoaded ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              </>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-rose-900/60 via-amber-900/30 to-slate-950 text-8xl">
                {card.emoji || '🎩'}
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent px-4 pb-4 pt-16 text-center">
              {card.category && (
                <span className="mb-1 inline-flex items-center gap-1 rounded-full border border-amber-300/45 bg-black/50 px-3 py-0.5 text-[11px] font-black tracking-wide text-amber-200 uppercase">
                  <span>{card.emoji || '🎩'}</span>
                  <span>{card.category}</span>
                </span>
              )}
              <h2 className="font-display max-w-full break-words text-3xl font-black tracking-wide text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)] sm:text-5xl">
                {toUpperTR(card.word)}
              </h2>
              {tiltEnabled && (
                <p className="mt-1 text-[10px] font-bold text-rose-200/90">
                  📱 Öne eğ = Bildi · Arkaya eğ = Pas
                </p>
              )}
            </div>
          </>
        )}
      </div>

      {/* Compact Single-Row Manual Controls (gives maximum height to the portrait!) */}
      <div className="grid grid-cols-2 gap-2.5 pb-1">
        <button
          type="button"
          disabled={paused || passesLeft <= 0}
          onClick={handleManualPass}
          className="btn-3d-amber flex cursor-pointer flex-row items-center justify-center gap-1.5 rounded-2xl py-2.5 font-display text-sm font-black text-slate-950 disabled:opacity-35"
        >
          <FastForward className="h-4 w-4" />
          <span>PAS ({passesLeft})</span>
        </button>
        <button
          type="button"
          disabled={paused}
          onClick={handleManualCorrect}
          className="btn-3d-emerald flex cursor-pointer flex-row items-center justify-center gap-1.5 rounded-2xl py-2.5 font-display text-sm font-black text-slate-950 disabled:opacity-35"
        >
          <Check className="h-4 w-4 stroke-[3]" />
          <span>BİLDİM (+{pointsPerCorrect})</span>
        </button>
      </div>
    </div>
  );
}
