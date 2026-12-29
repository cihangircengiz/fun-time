import type { HubReactionEvent } from '@fun-time/shared';

interface FloatingItem extends HubReactionEvent {
  leftPercent: number;
}

export function GlobalReactionOverlay({ reactions }: { reactions: FloatingItem[] }) {
  if (reactions.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[110] overflow-hidden" aria-hidden="true">
      {reactions.map((rx) => (
        <div
          key={rx.id}
          className="ft-reaction-float fixed bottom-8 flex flex-col items-center gap-1"
          style={{ left: `${rx.leftPercent}%` }}
        >
          <span className="text-4xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.6)] sm:text-5xl">
            {rx.emoji}
          </span>
          <span className="rounded-full bg-slate-950/80 px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow">
            {rx.playerName}
          </span>
        </div>
      ))}
    </div>
  );
}
