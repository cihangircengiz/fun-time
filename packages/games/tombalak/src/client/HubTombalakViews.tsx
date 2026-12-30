import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import MainScreen from './pages/MainScreen.jsx';
import PlayerApp from './pages/PlayerApp.jsx';
import { setTombalakDuckListener } from './audio/soundManager.js';
import './styles/scoped.css';

export interface TombalakTvProps {
  roomCode: string;
  hostPin?: string;
  onDuckAudio?: (active: boolean) => void;
  onOpenRadio?: () => void;
  onOpenPhotos?: () => void;
  onOpenAwards?: () => void;
}

export interface TombalakPhoneProps {
  roomCode: string;
  playerId: string;
  playerName: string;
  hostPin?: string;
  isRemoteHost?: boolean;
}

export function TombalakTvView({
  roomCode,
  hostPin,
  onDuckAudio,
  onOpenRadio,
  onOpenPhotos,
  onOpenAwards,
}: TombalakTvProps) {
  useEffect(() => {
    setTombalakDuckListener(onDuckAudio ?? null);
    return () => setTombalakDuckListener(null);
  }, [onDuckAudio]);

  return (
    <div className="ft-scope-tombalak fixed inset-0 overflow-auto">
      <MainScreen
        hubRoomCode={roomCode}
        hubHostPin={hostPin}
        embeddedInHub
        onOpenRadio={onOpenRadio}
        onOpenPhotos={onOpenPhotos}
        onOpenAwards={onOpenAwards}
        onDuckAudio={onDuckAudio}
      />
    </div>
  );
}

export function TombalakPhoneView({
  roomCode,
  playerId,
  playerName,
  hostPin,
  isRemoteHost,
}: TombalakPhoneProps) {
  const [hostBarOpen, setHostBarOpen] = useState(false);
  const [hostSock, setHostSock] = useState<Socket | null>(null);

  useEffect(() => {
    if (!isRemoteHost && !hostPin) {
      setHostBarOpen(false);
      return;
    }
    const s = io('/game/tombalak', {
      auth: { roomCode, role: 'player', playerId, pin: hostPin },
    });
    setHostSock(s);
    return () => {
      s.disconnect();
      setHostSock(null);
    };
  }, [roomCode, playerId, hostPin, isRemoteHost]);

  const emitHost = (event: string, payload?: unknown) => {
    hostSock?.emit(event, payload ?? {});
  };

  return (
    <div className="ft-scope-tombalak fixed inset-0 flex flex-col overflow-hidden">
      {(isRemoteHost || hostPin) && (
        <div className="sticky top-0 z-[80] shrink-0 border-b border-amber-300/25 bg-slate-950/92 px-3 py-2 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black tracking-wide text-amber-300">
              🎱 Tombalak · {roomCode}
            </span>
            <button
              type="button"
              onClick={() => setHostBarOpen((v) => !v)}
              className="rounded-full border border-amber-300/70 bg-amber-400/15 px-3 py-1 text-xs font-extrabold text-amber-200 shadow"
            >
              👑 Tombalak Kumanda
            </button>
          </div>
          {hostBarOpen && (
            <div className="mt-2 flex flex-wrap gap-1.5 rounded-xl border border-amber-300/35 bg-slate-900/95 p-2 shadow-xl">
              <button type="button" onClick={() => emitHost('host:startRound')} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white">Başlat</button>
              <button type="button" onClick={() => emitHost('host:draw')} className="rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-bold text-slate-950">Sayı Çek</button>
              <button type="button" onClick={() => emitHost('host:toggleAutoDraw')} className="rounded-lg bg-sky-600 px-2.5 py-1.5 text-xs font-bold text-white">Oto Çekim</button>
              <button type="button" onClick={() => emitHost('host:resume')} className="rounded-lg bg-purple-600 px-2.5 py-1.5 text-xs font-bold text-white">Devam</button>
              <button type="button" onClick={() => emitHost('host:newRound', { mode: 'keep-cards' })} className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white">Yeni El</button>
            </div>
          )}
        </div>
      )}
      <div className="flex-1 overflow-auto pb-24">
        <PlayerApp
          hubRoomCode={roomCode}
          hubPlayerId={playerId}
          hubPlayerName={playerName}
          hubHostPin={hostPin}
          isRemoteHost={isRemoteHost}
          embeddedInHub
        />
      </div>
    </div>
  );
}
