import { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';

interface NewYearCountdownProps {
  onMidnight: (year: number) => void;
}

interface TimeParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
  targetYear: number;
  inCelebrationWindow: boolean;
}

function computeTimeParts(nowDate: Date): TimeParts {
  const year = nowDate.getFullYear();
  const isNewYearMorning =
    nowDate.getMonth() === 0 && nowDate.getDate() === 1 && nowDate.getHours() < 3;

  if (isNewYearMorning) {
    return {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      totalMs: 0,
      targetYear: year,
      inCelebrationWindow: true,
    };
  }

  const targetYear = year + 1;
  const target = new Date(targetYear, 0, 1, 0, 0, 0, 0);
  const totalMs = Math.max(0, target.getTime() - nowDate.getTime());
  const totalSec = Math.floor(totalMs / 1000);

  return {
    days: Math.floor(totalSec / 86400),
    hours: Math.floor((totalSec % 86400) / 3600),
    minutes: Math.floor((totalSec % 3600) / 60),
    seconds: totalSec % 60,
    totalMs,
    targetYear,
    inCelebrationWindow: false,
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function NewYearCountdown({ onMidnight }: NewYearCountdownProps) {
  const [parts, setParts] = useState<TimeParts>(() => computeTimeParts(new Date()));
  const [demoSecondsLeft, setDemoSecondsLeft] = useState<number | null>(null);
  const [celebratingYear, setCelebratingYear] = useState<number | null>(null);

  const realMidnightFiredRef = useRef<number | null>(null);
  const lastTickRef = useRef<number | null>(null);
  const celebrationTimerRef = useRef<number | null>(null);

  const triggerCelebration = (year: number) => {
    setCelebratingYear(year);
    onMidnight(year);
    if (celebrationTimerRef.current !== null) {
      window.clearTimeout(celebrationTimerRef.current);
    }
    celebrationTimerRef.current = window.setTimeout(() => {
      setCelebratingYear(null);
      celebrationTimerRef.current = null;
    }, 6200);
  };

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = computeTimeParts(new Date());
      setParts(next);

      if (
        next.inCelebrationWindow &&
        realMidnightFiredRef.current !== next.targetYear
      ) {
        realMidnightFiredRef.current = next.targetYear;
        triggerCelebration(next.targetYear);
      }
    }, 250);

    return () => {
      window.clearInterval(id);
      if (celebrationTimerRef.current !== null) {
        window.clearTimeout(celebrationTimerRef.current);
      }
    };
  }, []);

  // Demo 10-second countdown timer
  useEffect(() => {
    if (demoSecondsLeft === null) return;

    if (demoSecondsLeft <= 0) {
      setDemoSecondsLeft(null);
      lastTickRef.current = null;
      triggerCelebration(parts.targetYear);
      return;
    }

    if (lastTickRef.current !== demoSecondsLeft) {
      lastTickRef.current = demoSecondsLeft;
      soundEngine.play('tick');
    }

    const t = window.setTimeout(() => {
      setDemoSecondsLeft((prev) => (prev === null ? null : prev - 1));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [demoSecondsLeft, parts.targetYear]);

  // Real final 10-second tick
  const realFinalTen =
    !parts.inCelebrationWindow &&
    parts.totalMs > 0 &&
    parts.totalMs <= 10_500
      ? Math.max(1, Math.ceil(parts.totalMs / 1000))
      : null;

  useEffect(() => {
    if (demoSecondsLeft !== null || realFinalTen === null) return;
    if (lastTickRef.current !== realFinalTen) {
      lastTickRef.current = realFinalTen;
      soundEngine.play('tick');
    }
  }, [demoSecondsLeft, realFinalTen]);

  const activeFinalTen = demoSecondsLeft !== null && demoSecondsLeft > 0 ? demoSecondsLeft : realFinalTen;
  const isDemoRunning = demoSecondsLeft !== null;

  const startDemo = () => {
    soundEngine.unlock();
    lastTickRef.current = null;
    setCelebratingYear(null);
    setDemoSecondsLeft(10);
  };

  return (
    <>
      {/* Sleek readable countdown strip */}
      <div className="glass-panel festive-border flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3 sm:px-6">
        <div className="flex items-center gap-2.5 text-sm font-extrabold text-amber-200 sm:text-base">
          <span className="text-2xl">🎆</span>
          <span>
            {parts.inCelebrationWindow
              ? `Mutlu Yıllar ${parts.targetYear}! 🥂`
              : `${parts.targetYear} Yılına Kalan`}
          </span>
        </div>

        {parts.inCelebrationWindow ? (
          <div className="text-lg font-black tracking-wide text-amber-100 sm:text-xl">
            Yeni yılın kutlu olsun!
          </div>
        ) : (
          <div className="flex items-center gap-2 font-mono sm:gap-2.5">
            {parts.days > 0 && (
              <div className="flex items-baseline gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-1.5">
                <span className="text-xl font-black tabular-nums text-white sm:text-2xl">
                  {parts.days}
                </span>
                <span className="text-xs font-bold uppercase text-slate-300">
                  Gün
                </span>
              </div>
            )}
            <div className="flex items-baseline gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-1.5">
              <span className="text-xl font-black tabular-nums text-white sm:text-2xl">
                {pad2(parts.hours)}
              </span>
              <span className="text-xs font-bold uppercase text-slate-300">
                Sa
              </span>
            </div>
            <span className="text-lg font-black text-amber-300/80">:</span>
            <div className="flex items-baseline gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-1.5">
              <span className="text-xl font-black tabular-nums text-white sm:text-2xl">
                {pad2(parts.minutes)}
              </span>
              <span className="text-xs font-bold uppercase text-slate-300">
                Dk
              </span>
            </div>
            <span className="text-lg font-black text-amber-300/80">:</span>
            <div className="flex items-baseline gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 py-1.5">
              <span className="text-xl font-black tabular-nums text-amber-200 sm:text-2xl">
                {pad2(parts.seconds)}
              </span>
              <span className="text-xs font-bold uppercase text-amber-300/90">
                Sn
              </span>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={startDemo}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-300/45 bg-amber-400/15 px-3.5 py-2 text-xs font-extrabold text-amber-100 transition hover:bg-amber-400/25 active:scale-95 sm:text-sm"
          title="10 saniyelik yılbaşı kutlama geri sayımını prova et"
        >
          <Sparkles className="h-4 w-4" />
          10sn Prova
        </button>
      </div>

      {/* Final 10-second dramatic overlay (Real midnight OR 10sn Prova) */}
      {activeFinalTen !== null && celebratingYear === null && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/65 p-6 backdrop-blur-sm">
          {isDemoRunning && (
            <button
              type="button"
              onClick={() => {
                setDemoSecondsLeft(null);
                lastTickRef.current = null;
              }}
              className="fixed right-5 top-5 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-900/85 px-4 py-2 text-xs font-bold text-slate-100 hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
              Kapat
            </button>
          )}
          <div className="glass-panel festive-border flex flex-col items-center gap-3 rounded-[2.5rem] border-amber-300/60 px-12 py-10 text-center shadow-[0_0_90px_rgba(251,191,36,0.35)]">
            <div className="text-sm font-extrabold uppercase tracking-[0.28em] text-amber-300">
              {isDemoRunning ? '✨ Yılbaşı Provası' : `🎆 ${parts.targetYear} Geliyor!`}
            </div>
            <div
              key={activeFinalTen}
              className="font-mono text-8xl font-black leading-none text-white drop-shadow-[0_6px_30px_rgba(251,191,36,0.65)] animate-pop-in sm:text-9xl"
            >
              {activeFinalTen}
            </div>
            <div className="text-xs font-medium text-slate-200">
              Geri sayım başladı!
            </div>
          </div>
        </div>
      )}

      {/* Midnight celebration banner */}
      {celebratingYear !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-6 backdrop-blur-[2px]"
          onClick={() => setCelebratingYear(null)}
        >
          <div className="glass-panel festive-border space-y-3 rounded-[2.5rem] border-amber-300/75 px-10 py-9 text-center shadow-[0_0_110px_rgba(251,191,36,0.5)] animate-pop-in">
            <div className="text-6xl">🎆🥂🎉</div>
            <h2 className="text-4xl font-black tracking-tight text-amber-200 sm:text-6xl">
              MUTLU YILLAR {celebratingYear}!
            </h2>
            <p className="text-sm font-medium text-white sm:text-base">
              Yeni yıl sağlık, mutluluk ve bol kahkaha getirsin!
            </p>
            <div className="pt-1 text-[11px] text-slate-300">
              Kapatmak için dokun
            </div>
          </div>
        </div>
      )}
    </>
  );
}
