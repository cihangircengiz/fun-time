import { io, type Socket } from 'socket.io-client';

let kpSocket: Socket | null = null;
let kpAuthKey = '';

export interface KnowledgeSocketAuth {
  roomCode: string;
  mode: 'tv' | 'player';
  playerId?: string;
  pin?: string;
}

export function initKnowledgeSocket(auth: KnowledgeSocketAuth): Socket {
  const key = `${auth.roomCode}:${auth.mode}:${auth.playerId || ''}:${auth.pin || ''}`;
  if (kpSocket && kpAuthKey === key) return kpSocket;
  if (kpSocket) {
    kpSocket.disconnect();
    kpSocket = null;
  }
  kpAuthKey = key;
  kpSocket = io('/game/knowledge-power', {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 600,
    reconnectionDelayMax: 3000,
    auth,
  });
  return kpSocket;
}

export function getKnowledgeSocket(): Socket | null {
  return kpSocket;
}

export function disposeKnowledgeSocket(): void {
  if (kpSocket) {
    kpSocket.disconnect();
    kpSocket = null;
    kpAuthKey = '';
  }
}
