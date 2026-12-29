import { useEffect, useState } from 'react';
import { TvModeratorPage } from './pages/TvModeratorPage.tsx';
import { PlayerPhonePage } from './pages/PlayerPhonePage.tsx';
import { setBuzzerDuckListener } from './lib/buzzerMediaEngine.ts';
import { disposeBuzzerSocket, initBuzzerSocket } from './lib/socket.ts';
import './index.css';

export interface BuzzerViewProps {
  roomCode: string;
  hostPin?: string;
  onDuckAudio?: (active: boolean) => void;
  onReturnToHub?: () => void;
}

export interface BuzzerPhoneProps extends BuzzerViewProps {
  playerId: string;
  hostPin?: string;
}

export function BuzzerTvView({ roomCode, hostPin, onDuckAudio, onReturnToHub }: BuzzerViewProps) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setBuzzerDuckListener(onDuckAudio ?? null);
    initBuzzerSocket({ roomCode, mode: 'tv', pin: hostPin });
    setReady(true);
    return () => {
      setBuzzerDuckListener(null);
      disposeBuzzerSocket();
    };
  }, [roomCode, hostPin, onDuckAudio]);

  return (
    <div
      className="ft-scope-buzzer"
      style={{ position: 'fixed', inset: 0, overflow: 'auto' }}
    >
      {ready && <TvModeratorPage hubRoomCode={roomCode} embeddedInHub onReturnToHub={onReturnToHub} />}
    </div>
  );
}

export function BuzzerPhoneView({ roomCode, playerId, hostPin, onReturnToHub }: BuzzerPhoneProps) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    initBuzzerSocket({ roomCode, mode: 'player', playerId, pin: hostPin });
    setReady(true);
    return () => {
      disposeBuzzerSocket();
    };
  }, [roomCode, playerId, hostPin]);

  return (
    <div
      className="ft-scope-buzzer"
      style={{ position: 'fixed', inset: 0, overflow: 'auto', paddingBottom: 80 }}
    >
      {ready && <PlayerPhonePage hubRoomCode={roomCode} hubPlayerId={playerId} embeddedInHub onReturnToHub={onReturnToHub} />}
    </div>
  );
}
