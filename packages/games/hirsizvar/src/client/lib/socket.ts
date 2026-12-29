import { io, type Socket } from 'socket.io-client';
import type { AvatarConfig } from '../../shared/types';

export interface SavedSession {
  roomCode: string;
  playerId: string;
  playerName: string;
  avatar: AvatarConfig;
}

const SESSION_KEY = 'hk_session_v1';

export const socket: Socket = io(window.location.origin, {
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 600,
  reconnectionDelayMax: 3000,
});

export function loadSavedSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSession;
    if (parsed && parsed.roomCode && parsed.playerName) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSession(session: SavedSession): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}
