import { ArrowLeftRight, Flame, Heart, Skull, WifiOff } from 'lucide-react';
import type { Player } from '../../shared/types';

interface PlayerRingProps {
  players: Player[];
  currentHolderId: string | null;
  direction: 1 | -1;
  heat: number;
  isPlaying: boolean;
}

export function PlayerRing({
  players,
  currentHolderId,
  direction,
  heat,
  isPlaying,
}: PlayerRingProps) {
  return (
    <div className="player-ring-wrapper">
      {isPlaying && (
        <div className={`direction-strip ${direction === -1 ? 'is-reverse' : ''}`}>
          <ArrowLeftRight size={16} />
          <span>
            {direction === 1 ? 'Sıra Akışı: Soldan Sağa ➜' : 'Sıra Akışı: ⬅ Sağdan Sola (TERS!)'}
          </span>
        </div>
      )}

      <div className="player-ring-grid">
        {players.map((player) => {
          const isHolder = isPlaying && player.id === currentHolderId;
          return (
            <div
              key={player.id}
              className={[
                'player-seat',
                isHolder ? 'is-holder' : '',
                player.eliminated ? 'is-eliminated' : '',
                !player.connected ? 'is-disconnected' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={
                isHolder
                  ? ({ '--holder-heat': heat } as React.CSSProperties)
                  : undefined
              }
            >
              {isHolder && (
                <div className="holder-badge">
                  <Flame size={14} /> PATATES ONDA!
                </div>
              )}

              <div className="seat-top">
                <span className="seat-avatar" role="img" aria-label={player.name}>
                  {player.eliminated ? '💀' : player.avatar}
                </span>
                {!player.connected && (
                  <span className="offline-dot" title="Bağlantı koptu">
                    <WifiOff size={13} />
                  </span>
                )}
              </div>

              <div className="seat-name">{player.name}</div>

              <div className="seat-lives" aria-label={`${player.lives} can`}>
                {player.eliminated ? (
                  <span className="eliminated-tag">
                    <Skull size={13} /> ELENDİ
                  </span>
                ) : (
                  Array.from({ length: player.maxLives }).map((_, i) => (
                    <Heart
                      key={i}
                      size={15}
                      className={i < player.lives ? 'heart-full' : 'heart-empty'}
                      fill={i < player.lives ? 'currentColor' : 'none'}
                    />
                  ))
                )}
              </div>

              {isPlaying && (
                <div className="seat-pass-count">{player.stats.passCount} pas</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
