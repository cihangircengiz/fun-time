import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/types.ts';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socketInstance: GameSocket | null = null;
let socketAuthKey = '';

export function initHotPotatoSocket(auth: { roomCode: string; mode: 'tv' | 'player'; playerId?: string; pin?: string }): GameSocket {
  const key = `${auth.roomCode}:${auth.mode}:${auth.playerId || ''}:${auth.pin || ''}`;
  if (socketInstance && socketAuthKey === key) return socketInstance;
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
  socketAuthKey = key;
  socketInstance = io('/game/hot-potato', {
    autoConnect: true,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 600,
    reconnectionDelayMax: 3000,
    auth,
  });
  return socketInstance;
}

export function disposeHotPotatoSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
    socketAuthKey = '';
  }
}

export function getSocket(): GameSocket {
  if (!socketInstance) {
    socketInstance = io('/game/hot-potato', {
      autoConnect: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
  }
  return socketInstance;
}
