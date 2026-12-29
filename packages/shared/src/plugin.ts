import type { Express, Request } from 'express';
import type { Server, Socket } from 'socket.io';
import type { GameId, GameMatchResult } from './games.ts';
import type { HubPlayer } from './hub.ts';

export interface GamePluginHostAuth {
  isTvSocket(roomCode: string, socketId: string): boolean;
  isAuthorizedHost(roomCode: string, opts: { playerId?: string | null; pin?: string | null; isTv?: boolean }): boolean;
  getHostPin(roomCode: string): string | null;
  getRemoteHostIds(roomCode: string): Set<string>;
}

export interface GameAiService {
  isConfigured(): boolean;
  chatJson<T = unknown>(params: {
    systemPrompt: string;
    userPrompt: string;
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
  }): Promise<T | null>;
  chatText(params: {
    systemPrompt: string;
    userPrompt: string;
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
  }): Promise<string | null>;
}

export interface GamePluginContext {
  app: Express;
  io: Server;
  hostAuth: GamePluginHostAuth;
  ai: GameAiService;
  rateLimit: {
    check(bucket: string, key: string, max: number, windowMs: number): boolean;
  };
  isLocalRequest(req: Request): boolean;
  getClientIp(req: Request): string;
  onGameFinished(roomCode: string, result: GameMatchResult): void;
  onReturnRequested(roomCode: string): void;
}

export interface GameInitOptions {
  hostPin: string;
  newYearMode: boolean;
  remoteHostIds: string[];
  onGameFinished: (result: GameMatchResult) => void;
  onReturnRequested: () => void;
}

export interface GameSettingsPatch {
  newYearMode?: boolean;
  hostPin?: string;
  remoteHostIds?: string[];
}

export interface ServerGamePlugin {
  id: GameId;
  namespace: string;
  register(ctx: GamePluginContext): void;
  initRoom(roomCode: string, players: HubPlayer[], opts: GameInitOptions): void;
  syncRoomSettings?(roomCode: string, patch: GameSettingsPatch): void;
  destroyRoom(roomCode: string): void;
}

export interface HubSocketIdentity {
  roomCode: string;
  role: 'tv' | 'player';
  playerId?: string;
  pin?: string;
}

export function extractSocketRoomCode(socket: Socket): string {
  const authCode = socket.handshake.auth?.roomCode;
  const queryCode = socket.handshake.query?.roomCode;
  const raw = typeof authCode === 'string' ? authCode : typeof queryCode === 'string' ? queryCode : '';
  return raw.trim().toUpperCase().slice(0, 6);
}
