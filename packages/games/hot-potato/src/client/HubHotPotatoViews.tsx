import { useEffect, useState } from 'react';
import { TvModeratorPage } from './pages/TvModeratorPage.tsx';
import { PlayerPhonePage } from './pages/PlayerPhonePage.tsx';
import { disposeHotPotatoSocket, initHotPotatoSocket } from './lib/socket.ts';
import './index.css';

export interface HotPotatoViewProps {
  roomCode: string;
  hostPin?: string;
  onReturnToHub?: () => void;
}

export interface HotPotatoPhoneProps extends HotPotatoViewProps {
  playerId: string;
  hostPin?: string;
}

export function HotPotatoTvView({ roomCode, hostPin, onReturnToHub }: HotPotatoViewProps) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    initHotPotatoSocket({ roomCode, mode: 'tv', pin: hostPin });
    setReady(true);
    return () => {
      disposeHotPotatoSocket();
    };
  }, [roomCode, hostPin]);

  return (
    <div className="ft-scope-hotpotato fixed inset-0 overflow-auto">
      {ready && <TvModeratorPage hubRoomCode={roomCode} embeddedInHub onReturnToHub={onReturnToHub} />}
    </div>
  );
}

export function HotPotatoPhoneView({ roomCode, playerId, hostPin, onReturnToHub }: HotPotatoPhoneProps) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    initHotPotatoSocket({ roomCode, mode: 'player', playerId, pin: hostPin });
    setReady(true);
    return () => {
      disposeHotPotatoSocket();
    };
  }, [roomCode, playerId, hostPin]);

  return (
    <div className="ft-scope-hotpotato fixed inset-0 overflow-auto">
      {ready && <PlayerPhonePage hubRoomCode={roomCode} hubPlayerId={playerId} embeddedInHub onReturnToHub={onReturnToHub} />}
    </div>
  );
}
