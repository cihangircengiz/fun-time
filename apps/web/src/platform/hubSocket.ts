import { io, type Socket } from 'socket.io-client';
import { DEFAULT_AVATAR, type AvatarConfig } from '@fun-time/shared';

const PLAYER_KEY = 'ft_player_session_v1';
const TV_KEY = 'ft_tv_room_v1';
const REMOTE_PIN_KEY = 'ft_remote_pin_v1';

export interface SavedPlayerSession {
  playerId: string;
  name: string;
  avatar: AvatarConfig;
  lastRoomCode?: string;
}

export interface SavedTvSession {
  roomCode: string;
  hostPin: string;
}

let hubSocketInstance: Socket | null = null;

export function getHubSocket(): Socket {
  if (!hubSocketInstance) {
    hubSocketInstance = io('/', {
      autoConnect: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 600,
      reconnectionDelayMax: 3000,
    });
  }
  return hubSocketInstance;
}

export function getOrCreatePlayerId(): string {
  const existing = loadPlayerSession()?.playerId;
  if (existing) return existing;
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `ft_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function loadPlayerSession(): SavedPlayerSession | null {
  try {
    const raw = localStorage.getItem(PLAYER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPlayerSession>;
    if (!parsed.playerId) return null;
    return {
      playerId: parsed.playerId,
      name: parsed.name || '',
      avatar: parsed.avatar || DEFAULT_AVATAR,
      lastRoomCode: parsed.lastRoomCode,
    };
  } catch {
    return null;
  }
}

export function savePlayerSession(session: SavedPlayerSession): void {
  try {
    localStorage.setItem(PLAYER_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function loadTvSession(): SavedTvSession | null {
  try {
    const raw = sessionStorage.getItem(TV_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedTvSession;
    return parsed?.roomCode && parsed?.hostPin ? parsed : null;
  } catch {
    return null;
  }
}

export function saveTvSession(session: SavedTvSession | null): void {
  try {
    if (session) sessionStorage.setItem(TV_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(TV_KEY);
  } catch {
    // ignore
  }
}

export function loadRemotePin(): string {
  try {
    return sessionStorage.getItem(REMOTE_PIN_KEY) || '';
  } catch {
    return '';
  }
}

export function saveRemotePin(pin: string): void {
  try {
    if (pin) sessionStorage.setItem(REMOTE_PIN_KEY, pin);
    else sessionStorage.removeItem(REMOTE_PIN_KEY);
  } catch {
    // ignore
  }
}
