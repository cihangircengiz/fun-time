import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';

interface NewYearShellLayerProps {
  enabled: boolean;
  midnightTriggerSeq: number;
  showCountdownBadge?: boolean;
}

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

export function NewYearShellLayer({
  enabled,
  midnightTriggerSeq,
  showCountdownBadge = true,
}: NewYearShellLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [celebrating, setCelebrating] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (midnightTriggerSeq <= 0) return;
    setCelebrating(true);
    const timer = window.setTimeout(() => setCelebrating(false), 7500);
    return () => window.clearTimeout(timer);
  }, [midnightTriggerSeq]);

  // Snow + celebration fireworks canvas
  useEffect(() => {
    if (!enabled && !celebrating) return;
    const canvas = canvasRef.current;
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

    const sparks: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }> = [];
    const palette = ['#fbbf24', '#f43f5e', '#34d399', '#38bdf8', '#c084fc', '#fff7ed'];
    let lastBurst = 0;

    let raf = 0;
    const draw = (t: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (enabled) {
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
      }

      if (celebrating) {
        if (t - lastBurst > 380) {
          lastBurst = t;
          const cx = canvas.width * (0.15 + Math.random() * 0.7);
          const cy = canvas.height * (0.15 + Math.random() * 0.45);
          const color = palette[Math.floor(Math.random() * palette.length)];
          for (let i = 0; i < 36; i++) {
            const ang = (Math.PI * 2 * i) / 36 + Math.random() * 0.2;
            const spd = 2 + Math.random() * 5.2;
            sparks.push({ x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 1, color });
          }
        }
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i];
          s.x += s.vx;
          s.y += s.vy;
          s.vy += 0.06;
          s.life -= 0.015;
          if (s.life <= 0) {
            sparks.splice(i, 1);
            continue;
          }
          ctx.beginPath();
          ctx.arc(s.x, s.y, 2.6 * s.life, 0, Math.PI * 2);
          ctx.fillStyle = s.color;
          ctx.globalAlpha = Math.max(0, s.life);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [enabled, celebrating]);

  const info = getNextNewYearInfo(nowMs);
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <>
      {(enabled || celebrating) && (
        <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-[90]" aria-hidden="true" />
      )}

      {enabled && showCountdownBadge && (
        <div className="pointer-events-none fixed bottom-3 left-3 z-[92] flex items-center gap-2 rounded-full border border-amber-300/35 bg-slate-950/75 px-3.5 py-1.5 text-xs font-extrabold text-amber-100 shadow-lg backdrop-blur-md">
          <Sparkles className="h-3.5 w-3.5 text-amber-300" />
          <span>{info.nextYear}’e</span>
          <span className="font-mono text-amber-300">
            {info.days > 0 ? `${info.days}g ` : ''}
            {pad(info.hours)}:{pad(info.mins)}:{pad(info.secs)}
          </span>
        </div>
      )}

      {celebrating && (
        <div className="pointer-events-none fixed inset-0 z-[130] flex items-center justify-center">
          <div className="animate-bounce rounded-3xl border-2 border-amber-300/80 bg-slate-950/85 px-8 py-6 text-center shadow-[0_0_80px_rgba(251,191,36,0.55)] backdrop-blur-lg">
            <div className="text-5xl mb-2">🎆🥂🎉</div>
            <div className="text-4xl font-black tracking-tight text-amber-300 sm:text-5xl">
              MUTLU YILLAR {info.nextYear}!
            </div>
            <div className="mt-1 text-base font-bold text-white/90">
              Yeni yıl sağlık, neşe ve bol kahkaha getirsin!
            </div>
          </div>
        </div>
      )}
    </>
  );
}
