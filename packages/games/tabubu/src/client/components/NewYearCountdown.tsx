import { useEffect, useRef, useState } from 'react';

interface NewYearCountdownProps {
  variant?: 'lobby' | 'hud';
  onMidnight?: () => void;
}

interface CountdownState {
  isCelebration: boolean;
  targetYear: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  remainingMs: number;
}

function computeCountdown(now: Date): CountdownState {
  const year = now.getFullYear();
  const isNewYearMorning =
    now.getMonth() === 0 && now.getDate() === 1 && now.getHours() < 6;

  if (isNewYearMorning) {
    return {
      isCelebration: true,
      targetYear: year,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      remainingMs: 0,
    };
  }

  const targetYear = year + 1;
  const target = new Date(targetYear, 0, 1, 0, 0, 0, 0);
  const remainingMs = Math.max(0, target.getTime() - now.getTime());
  const totalSec = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  return {
    isCelebration: remainingMs <= 0,
    targetYear,
    days,
    hours,
    minutes,
    seconds,
    remainingMs,
  };
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function NewYearCountdown({ variant = 'hud', onMidnight }: NewYearCountdownProps) {
  const [cd, setCd] = useState<CountdownState>(() => computeCountdown(new Date()));
  const wasCountingRef = useRef(!cd.isCelebration && cd.remainingMs > 0);
  const midnightFiredRef = useRef(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = computeCountdown(new Date());
      setCd(next);
      if (
        wasCountingRef.current &&
        !midnightFiredRef.current &&
        (next.isCelebration || next.remainingMs <= 0)
      ) {
        midnightFiredRef.current = true;
        onMidnight?.();
      }
      if (!next.isCelebration && next.remainingMs > 0) {
        wasCountingRef.current = true;
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [onMidnight]);

  const isFinalMinute = !cd.isCelebration && cd.days === 0 && cd.hours === 0 && cd.minutes === 0;
  const timeText =
    cd.days > 0
      ? `${cd.days}g ${pad(cd.hours)}:${pad(cd.minutes)}:${pad(cd.seconds)}`
      : `${pad(cd.hours)}:${pad(cd.minutes)}:${pad(cd.seconds)}`;

  if (variant === 'lobby') {
    return (
      <div
        className={`glass-panel gold-rim flex flex-col items-center rounded-2xl px-5 py-2 text-center ${
          isFinalMinute ? 'animate-urgent-pulse border-red-400/80' : ''
        }`}
      >
        {cd.isCelebration ? (
          <span className="font-display text-lg font-black tracking-wide text-amber-200 sm:text-xl">
            🎆 HOŞ GELDİN {cd.targetYear}! MUTLU YILLAR! 🎆
          </span>
        ) : (
          <>
            <span className="text-[10px] font-black tracking-[0.2em] text-amber-200/90 uppercase">
              ✨ {cd.targetYear}&apos;ye Kalan Süre ✨
            </span>
            <span
              className={`font-display text-2xl font-black tracking-wider tabular-nums sm:text-3xl ${
                isFinalMinute ? 'text-red-300' : 'text-white'
              }`}
            >
              {timeText}
            </span>
          </>
        )}
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-auto flex items-center gap-2 rounded-full border border-amber-300/45 bg-slate-950/80 px-3.5 py-1 shadow-lg backdrop-blur-md ${
        isFinalMinute ? 'animate-urgent-pulse border-red-400/80' : ''
      }`}
    >
      {cd.isCelebration ? (
        <span className="font-display text-xs font-black tracking-wide text-amber-200">
          🎆 HOŞ GELDİN {cd.targetYear}! MUTLU YILLAR! 🎆
        </span>
      ) : (
        <>
          <span className="text-[10px] font-black tracking-[0.14em] text-amber-200 uppercase">
            ✨ {cd.targetYear}&apos;ye
          </span>
          <span
            className={`font-display text-sm font-black tracking-wider tabular-nums ${
              isFinalMinute ? 'text-red-300' : 'text-white'
            }`}
          >
            {timeText}
          </span>
        </>
      )}
    </div>
  );
}
