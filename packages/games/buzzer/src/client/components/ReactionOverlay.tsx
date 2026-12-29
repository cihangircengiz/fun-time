import type { ReactionPayload } from '../../shared/types';

interface FloatingReaction extends ReactionPayload {
  leftPercent: number;
}

interface ReactionOverlayProps {
  reactions: FloatingReaction[];
}

export type { FloatingReaction };

export function ReactionOverlay({ reactions }: ReactionOverlayProps) {
  if (reactions.length === 0) return null;

  return (
    <div className="reaction-overlay" aria-hidden="true">
      {reactions.map((r) => (
        <div
          key={r.id}
          className="reaction-bubble"
          style={{ left: `${r.leftPercent}%` }}
        >
          <span className="reaction-emoji">{r.emoji}</span>
          <span className="reaction-sender">{r.playerName}</span>
        </div>
      ))}
    </div>
  );
}
