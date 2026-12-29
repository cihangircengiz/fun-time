import { formatClock } from '../utils/haptics';

interface CountdownRingProps {
  remainingMs: number;
  durationSec: number;
  paused?: boolean;
  size?: 'lg' | 'sm';
}

const TICK_INDICES = Array.from({ length: 12 }, (_, i) => i);

export function CountdownRing({
  remainingMs,
  durationSec,
  paused = false,
  size = 'lg',
}: CountdownRingProps) {
  const totalMs = Math.max(1000, durationSec * 1000);
  const progress = Math.max(0, Math.min(1, remainingMs / totalMs));
  const isUrgent = remainingMs > 0 && remainingMs <= 15000 && !paused;
  const isWarn = remainingMs > 15000 && remainingMs <= 30000 && !paused;

  const px = size === 'lg' ? 132 : 72;
  const stroke = size === 'lg' ? 10 : 6;
  const radius = (px - stroke * 2 - (size === 'lg' ? 8 : 2)) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const strokeColor = paused
    ? '#94a3b8'
    : isUrgent
      ? '#ef4444'
      : isWarn
        ? '#f59e0b'
        : '#34d399';

  const glowColor = paused
    ? 'rgba(148,163,184,0.2)'
    : isUrgent
      ? 'rgba(239,68,68,0.55)'
      : isWarn
        ? 'rgba(245,158,11,0.38)'
        : 'rgba(52,211,153,0.38)';

  return (
    <div
      className={`relative flex items-center justify-center rounded-full bg-gradient-to-b from-[#0b1936]/95 to-[#050b19]/95 backdrop-blur-md transition-colors ${
        isUrgent
          ? 'animate-urgent-pulse border-2 border-red-400/90'
          : 'border-2 border-amber-200/45'
      }`}
      style={{
        width: px,
        height: px,
        boxShadow: `0 0 32px ${glowColor}, inset 0 2px 12px rgba(255,255,255,0.08)`,
      }}
    >
      <svg className="h-full w-full -rotate-90" viewBox={`0 0 ${px} ${px}`}>
        {/* Delicate 12-hour clock tick marks */}
        {size === 'lg' &&
          TICK_INDICES.map((i) => {
            const angle = (i / 12) * Math.PI * 2;
            const innerR = radius - 11;
            const outerR = radius - 6;
            const x1 = px / 2 + Math.cos(angle) * innerR;
            const y1 = px / 2 + Math.sin(angle) * innerR;
            const x2 = px / 2 + Math.cos(angle) * outerR;
            const y2 = px / 2 + Math.sin(angle) * outerR;
            return (
              <line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={i % 3 === 0 ? 'rgba(254,240,138,0.65)' : 'rgba(255,255,255,0.22)'}
                strokeWidth={i % 3 === 0 ? 2.4 : 1.3}
                strokeLinecap="round"
              />
            );
          })}

        <circle
          cx={px / 2}
          cy={px / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.11)"
          strokeWidth={stroke}
        />
        <circle
          cx={px / 2}
          cy={px / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            transition: 'stroke 0.25s ease',
            filter: `drop-shadow(0 0 6px ${strokeColor})`,
          }}
        />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={`font-display font-black leading-none tabular-nums drop-shadow ${
            size === 'lg' ? 'text-[44px]' : 'text-xl'
          } ${isUrgent ? 'text-red-300' : paused ? 'text-slate-300' : 'text-white'}`}
        >
          {formatClock(remainingMs)}
        </span>
        {paused && size === 'lg' && (
          <span className="mt-1 rounded-full border border-amber-300/40 bg-amber-500/25 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-amber-200">
            DURDU
          </span>
        )}
      </div>
    </div>
  );
}
