import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  HUB_C2S,
  HUB_S2C,
  HUB_REACTION_EMOJIS,
  RADIO_PRESETS,
  calculatePartyPoints,
  isGameId,
  sanitizeAvatar,
  type GameId,
  type GameMatchResult,
  type GamePluginHostAuth,
  type HubAck,
  type HubPlayer,
  type HubRadioCommand,
  type HubRadioState,
  type HubReactionEvent,
  type HubRoomSnapshot,
  type MatchHistoryEntry,
  type NightScoreEntry,
  type ServerGamePlugin,
} from '@fun-time/shared';
import { getMaxActiveRooms, getRoomTtlMs, getTrustProxySetting } from '../config/env.ts';
import { aiService } from '../services/ai.ts';
import { cleanupRoomPhotos, getRoomPhotos } from '../services/photoStore.ts';
import { getSocketClientIp, RateLimiter, safePinEquals } from '../services/rateLimit.ts';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface InternalHubRoom {
  roomCode: string;
  hostPin: string;
  createdAt: number;
  lastActivityAt: number;
  status: 'lobby' | 'in_game';
  activeGame: GameId | null;
  newYearMode: boolean;
  ceremonyOpen: boolean;
  players: Map<string, HubPlayer>;
  playerSockets: Map<string, string>; // playerId -> socketId
  tvSocketIds: Set<string>;
  remoteHostPlayerIds: Set<string>;
  radio: HubRadioState;
  scores: Map<string, NightScoreEntry>;
  processedMatchIds: Set<string>;
  gameHistory: MatchHistoryEntry[];
  lastMatchNotice: HubRoomSnapshot['lastMatchNotice'];
  reactionCooldowns: Map<string, number>;
  selectedIp: string | null;
}

function generateCode(existing: Map<string, unknown>, length = 4): string {
  for (let i = 0; i < 40; i++) {
    let code = '';
    for (let j = 0; j < length; j++) {
      code += ROOM_ALPHABET[crypto.randomInt(ROOM_ALPHABET.length)];
    }
    if (!existing.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

function generatePin(): string {
  return String(crypto.randomInt(1000, 10000));
}

function cleanName(raw: unknown): string {
  return String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 22);
}

function emptyBreakdown(): Record<GameId, number> {
  return {
    hirsizvar: 0,
    'hot-potato': 0,
    buzzer: 0,
    tabubu: 0,
    tombalak: 0,
    'knowledge-power': 0,
  };
}

export class HubRoomManager implements GamePluginHostAuth {
  private rooms = new Map<string, InternalHubRoom>();
  private plugins = new Map<GameId, ServerGamePlugin>();
  private sweepTimer: NodeJS.Timeout;

  constructor(
    private io: Server,
    private rateLimiter: RateLimiter,
  ) {
    this.sweepTimer = setInterval(() => this.sweepIdleRooms(), 10 * 60 * 1000);
    if (typeof this.sweepTimer.unref === 'function') this.sweepTimer.unref();
  }

  registerPlugin(plugin: ServerGamePlugin): void {
    this.plugins.set(plugin.id, plugin);
  }

  hasRoom(roomCode: string): boolean {
    return this.rooms.has(roomCode.toUpperCase());
  }

  getRoomSelectedIp(roomCode: string): string | null {
    return this.rooms.get(roomCode.toUpperCase())?.selectedIp || null;
  }

  setRoomSelectedIp(roomCode: string, ip: string): void {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (room) {
      room.selectedIp = ip;
      room.lastActivityAt = Date.now();
    }
  }

  isTvSocket(roomCode: string, socketId: string): boolean {
    const room = this.rooms.get(roomCode.toUpperCase());
    return Boolean(room?.tvSocketIds.has(socketId));
  }

  getHostPin(roomCode: string): string | null {
    return this.rooms.get(roomCode.toUpperCase())?.hostPin || null;
  }

  getRemoteHostIds(roomCode: string): Set<string> {
    const room = this.rooms.get(roomCode.toUpperCase());
    return new Set(room ? room.remoteHostPlayerIds : []);
  }

  isAuthorizedHost(
    roomCode: string,
    opts: { playerId?: string | null; pin?: string | null; isTv?: boolean },
  ): boolean {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return false;
    if (opts.isTv) return true;
    if (opts.pin && safePinEquals(opts.pin, room.hostPin)) return true;
    if (opts.playerId && room.remoteHostPlayerIds.has(opts.playerId)) return true;
    return false;
  }

  private getOrCreateScoreEntry(room: InternalHubRoom, player: HubPlayer): NightScoreEntry {
    let entry = room.scores.get(player.playerId);
    if (!entry) {
      entry = {
        playerId: player.playerId,
        name: player.name,
        avatar: player.avatar,
        totalPoints: 0,
        trophies: 0,
        badges: [],
        gamesPlayed: 0,
        breakdown: emptyBreakdown(),
      };
      room.scores.set(player.playerId, entry);
    } else {
      entry.name = player.name;
      entry.avatar = player.avatar;
    }
    return entry;
  }

  private buildSnapshot(room: InternalHubRoom, includePin: boolean): HubRoomSnapshot {
    const photos = getRoomPhotos(room.roomCode);
    const players = Array.from(room.players.values())
      .map((p) => ({ ...p, isRemoteHost: room.remoteHostPlayerIds.has(p.playerId) }))
      .sort((a, b) => a.joinedAt - b.joinedAt);

    const leaderboard = Array.from(room.scores.values())
      .map((e) => ({
        ...e,
        breakdown: { ...e.breakdown },
        badges: [...e.badges],
      }))
      .sort((a, b) => {
        if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
        if (b.trophies !== a.trophies) return b.trophies - a.trophies;
        return a.name.localeCompare(b.name, 'tr');
      });

    return {
      roomCode: room.roomCode,
      ...(includePin ? { hostPin: room.hostPin } : {}),
      status: room.status,
      activeGame: room.activeGame,
      newYearMode: room.newYearMode,
      ceremonyOpen: room.ceremonyOpen,
      players,
      radio: { ...room.radio },
      nightLeaderboard: leaderboard,
      gameHistory: room.gameHistory.slice(0, 30),
      photoCount: photos.length,
      recentPhotos: photos.slice(0, 6),
      aiConfigured: aiService.isConfigured(),
      serverNow: Date.now(),
      lastMatchNotice: room.lastMatchNotice,
    };
  }

  emitRoomState(roomCode: string): void {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return;
    const hostSnap = this.buildSnapshot(room, true);
    const publicSnap = this.buildSnapshot(room, false);
    const channel = `hub:${room.roomCode}`;
    const members = this.io.sockets.adapter.rooms.get(channel);
    if (!members) return;

    for (const sid of members) {
      const sock = this.io.sockets.sockets.get(sid);
      if (!sock) continue;
      const isHost = room.tvSocketIds.has(sid)
        ? true
        : sock.data.playerId
          ? room.remoteHostPlayerIds.has(sock.data.playerId)
          : sock.data.hostPin === room.hostPin;
      sock.emit(HUB_S2C.STATE, isHost ? hostSnap : publicSnap);
    }
  }

  notifyPhotoAdded(roomCode: string, photo: unknown): void {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return;
    room.lastActivityAt = Date.now();
    this.io.to(`hub:${room.roomCode}`).emit(HUB_S2C.PHOTO_ADDED, photo);
    this.emitRoomState(room.roomCode);
  }

  notifyPhotoDeleted(roomCode: string, photoId: string): void {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return;
    this.io.to(`hub:${room.roomCode}`).emit(HUB_S2C.PHOTO_DELETED, { id: photoId });
    this.emitRoomState(room.roomCode);
  }

  notifyNetworkUpdated(roomCode: string, info: unknown): void {
    this.io.to(`hub:${roomCode.toUpperCase()}`).emit(HUB_S2C.NETWORK_UPDATED, info);
  }

  recordMatchResult(roomCode: string, result: GameMatchResult): void {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return;
    if (!result.matchId || room.processedMatchIds.has(result.matchId)) return;
    room.processedMatchIds.add(result.matchId);
    room.lastActivityAt = Date.now();

    const calculated = calculatePartyPoints(result);
    const winnerNames: string[] = [];

    for (const item of calculated) {
      const player = room.players.get(item.playerId);
      if (!player) continue; // Ignore bots or players not in Hub
      const entry = this.getOrCreateScoreEntry(room, player);
      entry.totalPoints += item.points;
      entry.trophies += item.trophies;
      entry.gamesPlayed += 1;
      entry.breakdown[result.gameId] = (entry.breakdown[result.gameId] || 0) + item.points;
      for (const award of item.awards) {
        entry.badges.push({
          id: award.id,
          title: award.title,
          emoji: award.emoji,
          gameId: result.gameId,
          earnedAt: Date.now(),
        });
      }
      if (item.won) winnerNames.push(player.name);
    }

    room.gameHistory.unshift({
      matchId: result.matchId,
      gameId: result.gameId,
      summaryTitle: result.summaryTitle,
      completedAt: result.completedAt || Date.now(),
      winnerNames,
    });

    room.lastMatchNotice = {
      matchId: result.matchId,
      gameId: result.gameId,
      summaryTitle: result.summaryTitle,
      winnerNames,
      timestamp: Date.now(),
    };

    this.io.to(`hub:${room.roomCode}`).emit(HUB_S2C.TOAST, {
      kind: 'success',
      message: `${result.summaryTitle} bitti! Puanlar gece tablosuna eklendi.`,
    });
    this.emitRoomState(room.roomCode);
  }

  returnToLobby(roomCode: string): void {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return;
    if (room.activeGame) {
      const plugin = this.plugins.get(room.activeGame);
      try {
        plugin?.destroyRoom(room.roomCode);
      } catch (err) {
        console.warn(`[hub] destroyRoom error (${room.activeGame}):`, err);
      }
    }
    room.activeGame = null;
    room.status = 'lobby';
    room.lastActivityAt = Date.now();
    this.emitRoomState(room.roomCode);
  }

  private launchGame(room: InternalHubRoom, gameId: GameId): HubAck {
    const plugin = this.plugins.get(gameId);
    if (!plugin) return { ok: false, error: 'Oyun modülü bulunamadı.' };

    // Clean up any previous game instance first
    if (room.activeGame) {
      try {
        this.plugins.get(room.activeGame)?.destroyRoom(room.roomCode);
      } catch {
        // ignore
      }
    }

    const playerList = Array.from(room.players.values()).map((p) => ({
      ...p,
      isRemoteHost: room.remoteHostPlayerIds.has(p.playerId),
    }));

    try {
      plugin.initRoom(room.roomCode, playerList, {
        hostPin: room.hostPin,
        newYearMode: room.newYearMode,
        remoteHostIds: Array.from(room.remoteHostPlayerIds),
        onGameFinished: (result) => this.recordMatchResult(room.roomCode, result),
        onReturnRequested: () => this.returnToLobby(room.roomCode),
      });
    } catch (err) {
      return { ok: false, error: (err as Error).message || 'Oyun başlatılamadı.' };
    }

    room.activeGame = gameId;
    room.status = 'in_game';
    room.ceremonyOpen = false;
    room.lastActivityAt = Date.now();
    this.emitRoomState(room.roomCode);
    return { ok: true };
  }

  attachSocketHandlers(socket: Socket): void {
    const ip = getSocketClientIp(socket, getTrustProxySetting());

    const reply = <T,>(cb: ((res: HubAck<T>) => void) | undefined, res: HubAck<T>) => {
      if (typeof cb === 'function') cb(res);
    };

    const getRoomForSocket = (): InternalHubRoom | null => {
      const code = socket.data.roomCode as string | undefined;
      if (!code) return null;
      return this.rooms.get(code) || null;
    };

    const isSocketHost = (room: InternalHubRoom): boolean => {
      if (room.tvSocketIds.has(socket.id)) return true;
      if (socket.data.playerId) return room.remoteHostPlayerIds.has(socket.data.playerId);
      if (socket.data.hostPin && socket.data.hostPin === room.hostPin) return true;
      return false;
    };

    const syncPlayerHostPin = (room: InternalHubRoom, pid: string, pin: string | undefined) => {
      const channel = `hub:${room.roomCode}`;
      const members = this.io.sockets.adapter.rooms.get(channel);
      if (members) {
        for (const sid of members) {
          const sock = this.io.sockets.sockets.get(sid);
          if (sock && sock.data.playerId === pid && !room.tvSocketIds.has(sid)) {
            sock.data.hostPin = pin;
          }
        }
      }
      const mappedSid = room.playerSockets.get(pid);
      if (mappedSid) {
        const mappedSock = this.io.sockets.sockets.get(mappedSid);
        if (mappedSock && !room.tvSocketIds.has(mappedSid)) {
          mappedSock.data.hostPin = pin;
        }
      }
    };

    const leavePreviousChannel = () => {
      const prevCode = socket.data.roomCode as string | undefined;
      if (prevCode) {
        socket.leave(`hub:${prevCode}`);
        const prevRoom = this.rooms.get(prevCode);
        if (prevRoom) prevRoom.tvSocketIds.delete(socket.id);
      }
    };

    socket.on(HUB_C2S.CREATE_ROOM, (_payload, cb) => {
      if (!this.rateLimiter.check('create_room', ip, 30, 60 * 60 * 1000)) {
        return reply(cb, { ok: false, error: 'Çok fazla oda oluşturuldu, lütfen biraz bekleyin.' });
      }
      if (this.rooms.size >= getMaxActiveRooms()) {
        return reply(cb, { ok: false, error: 'Sunucu oda kapasitesi dolu, lütfen daha sonra tekrar deneyin.' });
      }
      leavePreviousChannel();
      const roomCode = generateCode(this.rooms, 4);
      const room: InternalHubRoom = {
        roomCode,
        hostPin: generatePin(),
        createdAt: Date.now(),
        lastActivityAt: Date.now(),
        status: 'lobby',
        activeGame: null,
        newYearMode: true,
        ceremonyOpen: false,
        players: new Map(),
        playerSockets: new Map(),
        tvSocketIds: new Set([socket.id]),
        remoteHostPlayerIds: new Set(),
        radio: {
          station: RADIO_PRESETS[6] || RADIO_PRESETS[0],
          volume: 0.2,
          playing: false,
        },
        scores: new Map(),
        processedMatchIds: new Set(),
        gameHistory: [],
        lastMatchNotice: null,
        reactionCooldowns: new Map(),
        selectedIp: null,
      };
      this.rooms.set(roomCode, room);
      socket.data.roomCode = roomCode;
      socket.data.role = 'tv';
      socket.data.hostPin = room.hostPin;
      socket.join(`hub:${roomCode}`);

      reply(cb, { ok: true, data: { roomCode, hostPin: room.hostPin } });
      this.emitRoomState(roomCode);
    });

    socket.on(HUB_C2S.ATTACH_TV, ({ roomCode, hostPin } = {}, cb) => {
      const code = String(roomCode || '').trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) {
        return reply(cb, { ok: false, error: 'Oda bulunamadı.' });
      }
      if (!this.rateLimiter.check('pin_auth', `${ip}:${code}`, 10, 5 * 60 * 1000)) {
        return reply(cb, { ok: false, error: 'Çok fazla hatalı PIN denemesi. Lütfen biraz bekleyin.' });
      }
      const suppliedPin = String(hostPin || '').trim();
      if (!suppliedPin || !safePinEquals(suppliedPin, room.hostPin)) {
        return reply(cb, { ok: false, error: 'Host PIN geçersiz veya eksik.' });
      }
      leavePreviousChannel();
      room.tvSocketIds.add(socket.id);
      room.lastActivityAt = Date.now();
      socket.data.roomCode = code;
      socket.data.role = 'tv';
      socket.data.hostPin = room.hostPin;
      socket.join(`hub:${code}`);
      reply(cb, { ok: true, data: { roomCode: code, hostPin: room.hostPin } });
      this.emitRoomState(code);
    });

    socket.on(HUB_C2S.JOIN_ROOM, ({ roomCode, playerId, name, avatar } = {}, cb) => {
      const code = String(roomCode || '').trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) {
        return reply(cb, { ok: false, error: 'Oda bulunamadı. Oda kodunu kontrol edin.' });
      }

      const pid = String(playerId || '').trim().slice(0, 64) || `p_${crypto.randomBytes(6).toString('hex')}`;
      const existing = room.players.get(pid);

      // Lock out NEW players while a game is running; existing players can always reconnect
      if (!existing && room.status === 'in_game') {
        return reply(cb, {
          ok: false,
          error: 'Oyun devam ediyor! Yeni oyuncular lobiye dönünce katılabilir.',
        });
      }
      if (!existing && room.players.size >= 32) {
        return reply(cb, { ok: false, error: 'Bu oda dolu (en fazla 32 oyuncu).' });
      }

      const clean = cleanName(name || existing?.name);
      if (!clean) {
        return reply(cb, { ok: false, error: 'Lütfen bir oyuncu adı girin.' });
      }

      // Check duplicate name among OTHER players
      const normalized = clean.toLocaleLowerCase('tr-TR');
      for (const other of room.players.values()) {
        if (other.playerId !== pid && other.name.toLocaleLowerCase('tr-TR') === normalized) {
          return reply(cb, { ok: false, error: `"${clean}" ismi bu odada zaten kullanılıyor.` });
        }
      }

      leavePreviousChannel();
      const safeAvatar = avatar ? sanitizeAvatar(avatar) : existing?.avatar || sanitizeAvatar(null);

      const player: HubPlayer = existing
        ? {
            ...existing,
            name: clean,
            avatar: safeAvatar,
            connected: true,
            isRemoteHost: room.remoteHostPlayerIds.has(pid),
          }
        : {
            playerId: pid,
            name: clean,
            avatar: safeAvatar,
            connected: true,
            joinedAt: Date.now(),
            isRemoteHost: false,
          };

      room.players.set(pid, player);
      room.playerSockets.set(pid, socket.id);
      this.getOrCreateScoreEntry(room, player);
      room.lastActivityAt = Date.now();

      socket.data.roomCode = code;
      socket.data.role = 'player';
      socket.data.playerId = pid;
      socket.data.hostPin = room.remoteHostPlayerIds.has(pid) ? room.hostPin : undefined;
      socket.join(`hub:${code}`);

      reply(cb, {
        ok: true,
        data: {
          roomCode: code,
          playerId: pid,
          isRemoteHost: room.remoteHostPlayerIds.has(pid),
          hostPin: room.remoteHostPlayerIds.has(pid) ? room.hostPin : undefined,
        },
      });
      this.emitRoomState(code);
    });

    socket.on(HUB_C2S.UPDATE_PROFILE, ({ name, avatar } = {}, cb) => {
      const room = getRoomForSocket();
      const pid = socket.data.playerId as string | undefined;
      if (!room || !pid) return reply(cb, { ok: false, error: 'Odada değilsiniz.' });
      const player = room.players.get(pid);
      if (!player) return reply(cb, { ok: false, error: 'Oyuncu bulunamadı.' });
      if (name) {
        const clean = cleanName(name);
        if (clean) {
          const norm = clean.toLocaleLowerCase('tr-TR');
          const clash = Array.from(room.players.values()).some(
            (o) => o.playerId !== pid && o.name.toLocaleLowerCase('tr-TR') === norm,
          );
          if (clash) return reply(cb, { ok: false, error: `"${clean}" ismi zaten alınmış.` });
          player.name = clean;
        }
      }
      if (avatar) player.avatar = sanitizeAvatar(avatar);
      this.getOrCreateScoreEntry(room, player);
      room.lastActivityAt = Date.now();
      reply(cb, { ok: true });
      this.emitRoomState(room.roomCode);
    });

    socket.on(HUB_C2S.LEAVE_ROOM, (_payload, cb) => {
      const room = getRoomForSocket();
      const pid = socket.data.playerId as string | undefined;
      if (room && pid) {
        if (room.status === 'lobby') {
          room.players.delete(pid);
          room.remoteHostPlayerIds.delete(pid);
        } else {
          const p = room.players.get(pid);
          if (p) p.connected = false;
        }
        room.playerSockets.delete(pid);
        socket.leave(`hub:${room.roomCode}`);
        socket.data.roomCode = undefined;
        socket.data.hostPin = undefined;
        this.emitRoomState(room.roomCode);
      }
      reply(cb, { ok: true });
    });

    socket.on(HUB_C2S.AUTH_HOST_PIN, ({ pin } = {}, cb) => {
      const room = getRoomForSocket();
      if (!room) return reply(cb, { ok: false, error: 'Oda bulunamadı.' });
      if (!this.rateLimiter.check('pin_auth', `${ip}:${room.roomCode}`, 10, 5 * 60 * 1000)) {
        return reply(cb, { ok: false, error: 'Çok fazla hatalı PIN denemesi. Lütfen biraz bekleyin.' });
      }
      const cleanPin = String(pin || '').trim();
      if (!safePinEquals(cleanPin, room.hostPin)) {
        return reply(cb, { ok: false, error: 'Hatalı Host PIN.' });
      }
      socket.data.hostPin = room.hostPin;
      if (socket.data.playerId) {
        room.remoteHostPlayerIds.add(socket.data.playerId);
        const p = room.players.get(socket.data.playerId);
        if (p) p.isRemoteHost = true;
        if (room.activeGame) {
          this.plugins.get(room.activeGame)?.syncRoomSettings?.(room.roomCode, {
            remoteHostIds: Array.from(room.remoteHostPlayerIds),
          });
        }
      }
      room.lastActivityAt = Date.now();
      reply(cb, { ok: true, data: { hostPin: room.hostPin } });
      this.emitRoomState(room.roomCode);
    });

    socket.on(HUB_C2S.GRANT_REMOTE, ({ playerId } = {}, cb) => {
      const room = getRoomForSocket();
      if (!room || !isSocketHost(room)) return reply(cb, { ok: false, error: 'Yetkisiz işlem.' });
      const pid = String(playerId || '');
      const player = room.players.get(pid);
      if (!player) return reply(cb, { ok: false, error: 'Oyuncu bulunamadı.' });
      room.remoteHostPlayerIds.add(pid);
      player.isRemoteHost = true;
      syncPlayerHostPin(room, pid, room.hostPin);
      if (room.activeGame) {
        this.plugins.get(room.activeGame)?.syncRoomSettings?.(room.roomCode, {
          remoteHostIds: Array.from(room.remoteHostPlayerIds),
        });
      }
      this.emitRoomState(room.roomCode);
      reply(cb, { ok: true });
    });

    socket.on(HUB_C2S.REVOKE_REMOTE, ({ playerId } = {}, cb) => {
      const room = getRoomForSocket();
      if (!room || !isSocketHost(room)) return reply(cb, { ok: false, error: 'Yetkisiz işlem.' });
      const pid = String(playerId || '');
      room.remoteHostPlayerIds.delete(pid);
      const player = room.players.get(pid);
      if (player) player.isRemoteHost = false;
      syncPlayerHostPin(room, pid, undefined);
      if (room.activeGame) {
        this.plugins.get(room.activeGame)?.syncRoomSettings?.(room.roomCode, {
          remoteHostIds: Array.from(room.remoteHostPlayerIds),
        });
      }
      this.emitRoomState(room.roomCode);
      reply(cb, { ok: true });
    });

    socket.on(HUB_C2S.KICK_PLAYER, ({ playerId } = {}, cb) => {
      const room = getRoomForSocket();
      if (!room || !isSocketHost(room)) return reply(cb, { ok: false, error: 'Yetkisiz işlem.' });
      const pid = String(playerId || '');
      const sid = room.playerSockets.get(pid);
      room.players.delete(pid);
      room.remoteHostPlayerIds.delete(pid);
      room.playerSockets.delete(pid);
      if (sid) {
        const target = this.io.sockets.sockets.get(sid);
        if (target) {
          target.emit(HUB_S2C.KICKED, { message: 'Host tarafından odadan çıkarıldınız.' });
          target.leave(`hub:${room.roomCode}`);
          target.data.roomCode = undefined;
          target.data.hostPin = undefined;
        }
      }
      this.emitRoomState(room.roomCode);
      reply(cb, { ok: true });
    });

    socket.on(HUB_C2S.LAUNCH_GAME, ({ gameId } = {}, cb) => {
      const room = getRoomForSocket();
      if (!room || !isSocketHost(room)) return reply(cb, { ok: false, error: 'Yetkisiz işlem.' });
      if (!isGameId(gameId)) return reply(cb, { ok: false, error: 'Geçersiz oyun.' });
      const res = this.launchGame(room, gameId);
      reply(cb, res);
    });

    socket.on(HUB_C2S.RETURN_TO_LOBBY, (_payload, cb) => {
      const room = getRoomForSocket();
      if (!room || !isSocketHost(room)) return reply(cb, { ok: false, error: 'Yetkisiz işlem.' });
      this.returnToLobby(room.roomCode);
      reply(cb, { ok: true });
    });

    socket.on(HUB_C2S.TOGGLE_NEW_YEAR, ({ enabled } = {}, cb) => {
      const room = getRoomForSocket();
      if (!room || !isSocketHost(room)) return reply(cb, { ok: false, error: 'Yetkisiz işlem.' });
      room.newYearMode = typeof enabled === 'boolean' ? enabled : !room.newYearMode;
      if (room.activeGame) {
        this.plugins.get(room.activeGame)?.syncRoomSettings?.(room.roomCode, {
          newYearMode: room.newYearMode,
        });
      }
      room.lastActivityAt = Date.now();
      this.emitRoomState(room.roomCode);
      reply(cb, { ok: true, data: { newYearMode: room.newYearMode } });
    });

    socket.on(HUB_C2S.TRIGGER_MIDNIGHT_TEST, (_payload, cb) => {
      const room = getRoomForSocket();
      if (!room || !isSocketHost(room)) return reply(cb, { ok: false, error: 'Yetkisiz işlem.' });
      this.io.to(`hub:${room.roomCode}`).emit(HUB_S2C.MIDNIGHT_CELEBRATION, {
        timestamp: Date.now(),
        test: true,
      });
      reply(cb, { ok: true });
    });

    socket.on(HUB_C2S.RADIO_COMMAND, (cmd: HubRadioCommand = { action: 'toggle' }, cb) => {
      const room = getRoomForSocket();
      if (!room || !isSocketHost(room)) return reply(cb, { ok: false, error: 'Yetkisiz işlem.' });
      if (cmd.action === 'play') room.radio.playing = true;
      else if (cmd.action === 'pause') room.radio.playing = false;
      else if (cmd.action === 'toggle') room.radio.playing = !room.radio.playing;
      else if (cmd.action === 'set_station' && cmd.station?.url) {
        const rawUrl = String(cmd.station.url || '').trim().slice(0, 500);
        if (!/^https?:\/\//i.test(rawUrl)) {
          return reply(cb, { ok: false, error: 'Geçersiz radyo istasyonu URL.' });
        }
        room.radio.station = {
          ...cmd.station,
          id: String(cmd.station.id || rawUrl).slice(0, 120),
          name: String(cmd.station.name || 'Radyo').trim().slice(0, 80),
          category: String(cmd.station.category || '').trim().slice(0, 80),
          url: rawUrl,
        };
        room.radio.playing = true;
      } else if (cmd.action === 'set_volume' && typeof cmd.volume === 'number') {
        room.radio.volume = Math.max(0, Math.min(0.8, cmd.volume));
      }
      room.lastActivityAt = Date.now();
      this.io.to(`hub:${room.roomCode}`).emit(HUB_S2C.RADIO_SYNC, room.radio);
      this.emitRoomState(room.roomCode);
      reply(cb, { ok: true, data: { radio: room.radio } });
    });

    socket.on(HUB_C2S.SEND_REACTION, ({ emoji, id } = {}, cb) => {
      const room = getRoomForSocket();
      if (!room) return reply(cb, { ok: false, error: 'Oda bulunamadı.' });
      const now = Date.now();
      const prev = room.reactionCooldowns.get(socket.id) || 0;
      if (now - prev < 500) return reply(cb, { ok: false, error: 'Biraz yavaş!' });
      room.reactionCooldowns.set(socket.id, now);

      const option =
        HUB_REACTION_EMOJIS.find((r) => r.id === id || r.emoji === emoji) ||
        HUB_REACTION_EMOJIS[0];

      const pid = socket.data.playerId as string | undefined;
      const player = pid ? room.players.get(pid) : null;
      const event: HubReactionEvent = {
        id: `rx_${now}_${crypto.randomBytes(2).toString('hex')}`,
        emoji: option.emoji,
        label: option.label,
        playerId: pid || 'tv',
        playerName: player?.name || 'TV',
        avatar: player?.avatar || sanitizeAvatar(null),
        createdAt: now,
      };
      this.io.to(`hub:${room.roomCode}`).emit(HUB_S2C.REACTION, event);
      reply(cb, { ok: true });
    });

    socket.on(HUB_C2S.OPEN_CEREMONY, (_payload, cb) => {
      const room = getRoomForSocket();
      if (!room || !isSocketHost(room)) return reply(cb, { ok: false, error: 'Yetkisiz işlem.' });
      room.ceremonyOpen = true;
      this.emitRoomState(room.roomCode);
      reply(cb, { ok: true });
    });

    socket.on(HUB_C2S.CLOSE_CEREMONY, (_payload, cb) => {
      const room = getRoomForSocket();
      if (!room || !isSocketHost(room)) return reply(cb, { ok: false, error: 'Yetkisiz işlem.' });
      room.ceremonyOpen = false;
      this.emitRoomState(room.roomCode);
      reply(cb, { ok: true });
    });

    socket.on(HUB_C2S.RESET_SCORES, (_payload, cb) => {
      const room = getRoomForSocket();
      if (!room || !isSocketHost(room)) return reply(cb, { ok: false, error: 'Yetkisiz işlem.' });
      room.scores.clear();
      room.processedMatchIds.clear();
      room.gameHistory = [];
      room.lastMatchNotice = null;
      for (const p of room.players.values()) this.getOrCreateScoreEntry(room, p);
      this.emitRoomState(room.roomCode);
      reply(cb, { ok: true });
    });

    socket.on(HUB_C2S.REQUEST_SYNC, () => {
      const room = getRoomForSocket();
      if (!room) return;
      socket.emit(HUB_S2C.STATE, this.buildSnapshot(room, isSocketHost(room)));
    });

    socket.on('disconnect', () => {
      const room = getRoomForSocket();
      if (!room) return;
      room.tvSocketIds.delete(socket.id);
      const pid = socket.data.playerId as string | undefined;
      if (pid && room.playerSockets.get(pid) === socket.id) {
        room.playerSockets.delete(pid);
        const player = room.players.get(pid);
        if (player) player.connected = false;
        this.emitRoomState(room.roomCode);
      }
    });
  }

  private sweepIdleRooms(): void {
    const ttl = getRoomTtlMs();
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      const hasConnected =
        room.tvSocketIds.size > 0 ||
        Array.from(room.players.values()).some((p) => p.connected);
      const maxIdle = hasConnected ? ttl * 2 : ttl;
      if (now - room.lastActivityAt > maxIdle) {
        if (room.activeGame) {
          try {
            this.plugins.get(room.activeGame)?.destroyRoom(code);
          } catch {
            // ignore
          }
        }
        cleanupRoomPhotos(code);
        this.rooms.delete(code);
        console.log(`[hub] Süresi dolan oda temizlendi: ${code}`);
      }
    }
  }

  dispose(): void {
    clearInterval(this.sweepTimer);
    for (const [code, room] of this.rooms.entries()) {
      if (room.activeGame) {
        try {
          this.plugins.get(room.activeGame)?.destroyRoom(code);
        } catch {
          // ignore
        }
      }
      cleanupRoomPhotos(code);
    }
    this.rooms.clear();
  }
}
