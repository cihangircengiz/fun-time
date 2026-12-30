import { useEffect, useState } from 'react';
import { HostDisplayPage } from './pages/HostDisplayPage.tsx';
import { PlayerPhonePage } from './pages/PlayerPhonePage.tsx';
import { RemoteModeratorPage } from './pages/RemoteModeratorPage.tsx';
import './styles/index.css';

export interface TabubuTvProps {
  roomCode: string;
  hostPin?: string;
  onReturnToHub?: () => void;
}

export interface TabubuPhoneProps {
  roomCode: string;
  playerId: string;
  hostPin?: string;
  isRemoteHost?: boolean;
  onOpenPhoto?: () => void;
}

export function TabubuTvView({ roomCode, hostPin, onReturnToHub }: TabubuTvProps) {
  return (
    <div className="ft-scope-tabubu fixed inset-0 overflow-hidden">
      <HostDisplayPage hubRoomCode={roomCode} hubHostPin={hostPin} embeddedInHub onReturnToHub={onReturnToHub} />
    </div>
  );
}

export function TabubuPhoneView({ roomCode, playerId, hostPin, isRemoteHost, onOpenPhoto }: TabubuPhoneProps) {
  const [modMode, setModMode] = useState(false);

  useEffect(() => {
    if (!isRemoteHost && !hostPin) setModMode(false);
  }, [isRemoteHost, hostPin]);

  return (
    <div className="ft-scope-tabubu fixed inset-0 flex flex-col overflow-hidden">
      {(isRemoteHost || hostPin) && (
        <div className="sticky top-0 z-50 flex shrink-0 items-center justify-between border-b border-white/10 bg-slate-950/92 px-3 py-2 backdrop-blur-md">
          <span className="text-[11px] font-black tracking-wide text-amber-300">
            {modMode ? '👑 Uzak Moderatör' : '🎄 Tabubu'}
          </span>
          <button
            type="button"
            onClick={() => setModMode((v) => !v)}
            className="rounded-full border border-amber-300/60 bg-amber-400/15 px-3 py-1 text-xs font-extrabold text-amber-200 shadow"
          >
            {modMode ? '🎮 Oyuncu Ekranı' : '👑 Tabubu Kumanda'}
          </button>
        </div>
      )}
      <div className="flex-1 overflow-auto pb-20">
        {modMode && (isRemoteHost || hostPin) ? (
          <RemoteModeratorPage hubRoomCode={roomCode} hubPlayerId={playerId} hubHostPin={hostPin} />
        ) : (
          <PlayerPhonePage hubRoomCode={roomCode} hubPlayerId={playerId} hubHostPin={hostPin} onOpenPhoto={onOpenPhoto} />
        )}
      </div>
    </div>
  );
}
