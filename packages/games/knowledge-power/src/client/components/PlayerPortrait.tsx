import { AvatarBadge } from '@fun-time/game-hirsizvar/client';
import type { AvatarConfig } from '@fun-time/shared';
import { SELFIE_PROPS } from '../../shared/constants.ts';
import type { SelfiePropId } from '../../shared/types.ts';

interface PlayerPortraitProps {
  avatar: AvatarConfig;
  selfieDataUrl?: string | null;
  selfieProp?: SelfiePropId;
  size?: number;
  className?: string;
}

export function PlayerPortrait({
  avatar,
  selfieDataUrl,
  selfieProp = 'none',
  size = 48,
  className = '',
}: PlayerPortraitProps) {
  const propMeta = SELFIE_PROPS.find((p) => p.id === selfieProp);

  if (selfieDataUrl) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden rounded-2xl border-2 border-amber-300/70 bg-slate-900 shadow-lg ${className}`}
        style={{ width: size, height: size }}
      >
        <img src={selfieDataUrl} alt="Oyuncu selfie" className="h-full w-full object-cover" />
      </div>
    );
  }

  return (
    <div className={`relative inline-flex shrink-0 items-center justify-center ${className}`} style={{ width: size, height: size }}>
      <AvatarBadge avatar={avatar} size={size} />
      {propMeta && propMeta.id !== 'none' && (
        <span
          className="pointer-events-none absolute -top-2 -right-1 drop-shadow"
          style={{ fontSize: Math.max(12, Math.round(size * 0.36)) }}
        >
          {propMeta.emoji}
        </span>
      )}
    </div>
  );
}
