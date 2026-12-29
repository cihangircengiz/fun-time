import crypto from 'crypto';
import type { Namespace, Server } from 'socket.io';
import type { GameMatchRanking, GameMatchResult, HubPlayer } from '@fun-time/shared';
import { avatarToEmoji } from '@fun-time/shared';
import { TURKISH_CATEGORIES } from '../shared/categories';
import {
  DEFAULT_BUZZER_SETTINGS,
  applyJudgeDecision,
  buildBuzzerSummary,
  clearBuzzerTimers,
  createBuzzerRuntime,
  emptyBuzzerStats,
  pickNextBuzzerItem,
  submitBuzzCandidate,
  toPublicBuzzerState,
  type BuzzerRuntime,
} from './buzzerManager';
import { computeHeatLevel, rollOptimizedDurationMs } from './timing';
import type {
  BuzzerCatalogItem,
  BuzzerMediaCommand,
  BuzzerQuestionType,
  BuzzerSettings,
  CategoryItem,
  ChaosEventInfo,
  ChaosEventType,
  ClientToServerEvents,
  ExplosionSummary,
  GameMode,
  GamePhase,
  GameStatsSummary,
  Player,
  RoomPublicState,
  RoomSettings,
  ServerToClientEvents,
  StatAward,
  Tempo,
} from '../shared/types';

type TypedIO = Server<ClientToServerEvents, ServerToClientEvents> | Namespace<ClientToServerEvents, ServerToClientEvents>;

interface PassRecord {
  fromId: string;
  toId: string;
  holdMs: number;
  prevTurnStartedAt: number;
  prevFastestPassMs: number | null;
  hadChaos: boolean;
}

interface InternalRoom {
  roomCode: string;
  gameMode: GameMode;
  hostSocketIds: Set<string>;
  phase: GamePhase;
  tempo: Tempo;
  startingLives: number;
  autoNextRound: boolean;
  players: Player[];
  playerSocketMap: Map<string, string>;
  socketPlayerMap: Map<string, { playerId: string; roomCode: string }>;
  roundNumber: number;
  roundId: string;
  turnSeq: number;
  currentHolderId: string | null;
  direction: 1 | -1;
  category: CategoryItem | null;
  usedCategoryIds: Set<string>;
  chaosEvent: ChaosEventInfo;
  heat: number;
  roundStartedAt: number;
  roundDurationMs: number;
  panicThreshold: number;
  turnStartedAt: number;
  passesInRound: number;
  passStack: PassRecord[];
  lastVictimId: string | null;
  lastStarterId: string | null;
  starterCounts: Map<string, number>;
  lastExplosion: ExplosionSummary | null;
  gameSummary: GameStatsSummary | null;
  reactionCooldowns: Map<string, number>;
  tickTimer: NodeJS.Timeout | null;
  explosionTimer: NodeJS.Timeout | null;
  postExplosionTimer: NodeJS.Timeout | null;
  buzzerSettings: BuzzerSettings;
  customBuzzerQuestions: BuzzerCatalogItem[];
  buzzerRuntime: BuzzerRuntime | null;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const EXPLOSION_QUIPS = [
  'Fırından taze çıktı, eline yapıştı!',
  'Patates püresine dönüştün, şef ağlıyor!',
  'Tereyağı eridi, fitil bitti, geçmiş olsun!',
  'Mutfakta acil durum ilan edildi!',
  'Altın sarısı kızardın, tuzunu unutma!',
  'Kumpir oldun ama malzemesiz!',
  'Bir saniye erken bassaydın kahramandın!',
  'Düdüklü tencere gibi patladı!',
  'Soğumaya bırakalım, fena yandı!',
  'Sıradaki sipariş: Kızarmış sabırsızlık!',
];

const NO_CHAOS: ChaosEventInfo = {
  type: 'none',
  title: '',
  description: '',
};

const CHAOS_POOL: Record<Exclude<ChaosEventType, 'none'>, ChaosEventInfo> = {
  reverse: {
    type: 'reverse',
    title: 'TERS YÖN!',
    description: 'Sıra bu tur tersine akıyor, gözünü dört aç!',
  },
  double_answer: {
    type: 'double_answer',
    title: '2 CEVAP VER!',
    description: 'Pas geçmeden önce sesli 2 geçerli cevap söyle!',
  },
  turbo_cook: {
    type: 'turbo_cook',
    title: 'HIZLI PİŞİRME!',
    description: 'Ocak son ayarda! Fitil normalden çok daha hızlı yanıyor!',
  },
};

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function normalizeCode(code: string | undefined): string {
  return (code ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function emptyStats(): Player['stats'] {
  return {
    passCount: 0,
    fastestPassMs: null,
    totalHoldMs: 0,
    chaosSurvived: 0,
    explosionsTaken: 0,
  };
}

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(2)} sn`;
}

export class GameManager {
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly socketToRoomHost = new Map<string, string>();
  private readonly socketToPlayer = new Map<string, { roomCode: string; playerId: string }>();
  private readonly finishCallbacks = new Map<string, { onFinished: (result: GameMatchResult) => void; matchSeq: number }>();

  constructor(private readonly io: TypedIO, private readonly lockedMode?: GameMode) {}

  public initHubRoom(
    roomCode: string,
    players: HubPlayer[],
    onFinished: (result: GameMatchResult) => void,
    mode: GameMode = this.lockedMode ?? 'buzzer',
  ): RoomPublicState {
    const code = normalizeCode(roomCode);
    this.destroyRoom(code);

    const room: InternalRoom = {
      roomCode: code,
      gameMode: mode,
      hostSocketIds: new Set(),
      phase: 'lobby',
      tempo: 'orta',
      startingLives: 3,
      autoNextRound: false,
      players: players.map((hp) => ({
        id: hp.playerId,
        name: hp.name.slice(0, 18),
        avatar: avatarToEmoji(hp.avatar),
        lives: 3,
        maxLives: 3,
        eliminated: false,
        connected: hp.connected,
        stats: emptyStats(),
        buzzerStats: emptyBuzzerStats(),
      })),
      playerSocketMap: new Map(),
      socketPlayerMap: new Map(),
      roundNumber: 0,
      roundId: '',
      turnSeq: 0,
      currentHolderId: null,
      direction: 1,
      category: null,
      usedCategoryIds: new Set(),
      chaosEvent: NO_CHAOS,
      heat: 0,
      roundStartedAt: 0,
      roundDurationMs: 0,
      panicThreshold: 0.88,
      turnStartedAt: 0,
      passesInRound: 0,
      passStack: [],
      lastVictimId: null,
      lastStarterId: null,
      starterCounts: new Map(),
      lastExplosion: null,
      gameSummary: null,
      reactionCooldowns: new Map(),
      tickTimer: null,
      explosionTimer: null,
      postExplosionTimer: null,
      buzzerSettings: { ...DEFAULT_BUZZER_SETTINGS },
      customBuzzerQuestions: [],
      buzzerRuntime: null,
    };

    this.rooms.set(code, room);
    this.finishCallbacks.set(code, { onFinished, matchSeq: 1 });
    this.emitState(room);
    return this.toPublicState(room);
  }

  public destroyRoom(rawCode: string): void {
    const code = normalizeCode(rawCode);
    const room = this.rooms.get(code);
    if (room) {
      this.clearTimers(room);
      this.rooms.delete(code);
    }
    this.finishCallbacks.delete(code);
  }

  public getModeratorId(rawCode: string): string | null {
    return this.rooms.get(normalizeCode(rawCode))?.buzzerSettings.moderatorPlayerId ?? null;
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    return crypto.randomBytes(2).toString('hex').toUpperCase();
  }

  private clearTimers(room: InternalRoom): void {
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = null;
    }
    if (room.explosionTimer) {
      clearTimeout(room.explosionTimer);
      room.explosionTimer = null;
    }
    if (room.postExplosionTimer) {
      clearTimeout(room.postExplosionTimer);
      room.postExplosionTimer = null;
    }
    clearBuzzerTimers(room.buzzerRuntime);
  }

  public toPublicState(room: InternalRoom): RoomPublicState {
    const lastPass = room.passStack[room.passStack.length - 1];
    return {
      roomCode: room.roomCode,
      gameMode: room.gameMode,
      phase: room.phase,
      tempo: room.tempo,
      startingLives: room.startingLives,
      autoNextRound: room.autoNextRound,
      players: room.players.map((p) => ({
        ...p,
        stats: { ...p.stats },
        buzzerStats: { ...p.buzzerStats },
      })),
      roundNumber: room.roundNumber,
      roundId: room.roundId,
      turnSeq: room.turnSeq,
      currentHolderId: room.currentHolderId,
      previousHolderId: lastPass ? lastPass.fromId : null,
      canUndo: room.phase === 'playing' && room.passStack.length > 0,
      direction: room.direction,
      category: room.category,
      chaosEvent: room.chaosEvent,
      heat: room.heat,
      lastExplosion: room.lastExplosion,
      gameSummary: room.gameSummary,
      usedCategoryCount: room.usedCategoryIds.size,
      totalCategoryCount: TURKISH_CATEGORIES.length,
      buzzerSettings: { ...room.buzzerSettings },
      customBuzzerQuestions: [...room.customBuzzerQuestions],
      buzzer: toPublicBuzzerState(room.buzzerRuntime, room.buzzerSettings),
    };
  }

  private emitState(room: InternalRoom): void {
    this.io.to(room.roomCode).emit('room_state', this.toPublicState(room));
  }

  public createRoom(socketId: string, preferredCode?: string): RoomPublicState {
    const normalized = normalizeCode(preferredCode);
    if (normalized && this.rooms.has(normalized)) {
      const existing = this.rooms.get(normalized)!;
      existing.hostSocketIds.add(socketId);
      this.socketToRoomHost.set(socketId, normalized);
      return this.toPublicState(existing);
    }

    const roomCode = normalized.length === 4 ? normalized : this.generateRoomCode();
    const room: InternalRoom = {
      roomCode,
      gameMode: 'hot-potato',
      hostSocketIds: new Set([socketId]),
      phase: 'lobby',
      tempo: 'orta',
      startingLives: 3,
      autoNextRound: false,
      players: [],
      playerSocketMap: new Map(),
      socketPlayerMap: new Map(),
      roundNumber: 0,
      roundId: '',
      turnSeq: 0,
      currentHolderId: null,
      direction: 1,
      category: null,
      usedCategoryIds: new Set(),
      chaosEvent: NO_CHAOS,
      heat: 0,
      roundStartedAt: 0,
      roundDurationMs: 0,
      panicThreshold: 0.88,
      turnStartedAt: 0,
      passesInRound: 0,
      passStack: [],
      lastVictimId: null,
      lastStarterId: null,
      starterCounts: new Map(),
      lastExplosion: null,
      gameSummary: null,
      reactionCooldowns: new Map(),
      tickTimer: null,
      explosionTimer: null,
      postExplosionTimer: null,
      buzzerSettings: { ...DEFAULT_BUZZER_SETTINGS },
      customBuzzerQuestions: [],
      buzzerRuntime: null,
    };

    this.rooms.set(roomCode, room);
    this.socketToRoomHost.set(socketId, roomCode);
    return this.toPublicState(room);
  }

  public attachHost(socketId: string, rawCode: string): RoomPublicState | null {
    const code = normalizeCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) return null;
    room.hostSocketIds.add(socketId);
    this.socketToRoomHost.set(socketId, code);
    return this.toPublicState(room);
  }

  public joinRoom(
    socketId: string,
    rawCode: string,
    rawName: string,
    avatar: string,
  ): { ok: true; playerId: string; roomCode: string; state: RoomPublicState } | { ok: false; error: string } {
    const code = normalizeCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: 'Oda bulunamadı. TV ekranındaki 4 haneli kodu kontrol et.' };
    }
    const name = rawName.trim().slice(0, 18);
    if (!name) {
      return { ok: false, error: 'Lütfen bir oyuncu adı gir.' };
    }
    if (room.players.length >= 16) {
      return { ok: false, error: 'Oda dolu (en fazla 16 oyuncu).' };
    }

    const eliminatedOnLateJoin = room.gameMode === 'hot-potato' && room.phase !== 'lobby';
    const playerId = crypto.randomUUID();
    const player: Player = {
      id: playerId,
      name,
      avatar: avatar || '🥔',
      lives: eliminatedOnLateJoin ? 0 : room.startingLives,
      maxLives: room.startingLives,
      eliminated: eliminatedOnLateJoin,
      connected: true,
      stats: emptyStats(),
      buzzerStats: emptyBuzzerStats(),
    };

    room.players.push(player);
    room.playerSocketMap.set(playerId, socketId);
    room.socketPlayerMap.set(socketId, { playerId, roomCode: code });
    this.socketToPlayer.set(socketId, { playerId, roomCode: code });

    this.emitState(room);
    if (
      room.gameMode === 'buzzer' &&
      room.buzzerSettings.moderatorPlayerId === playerId
    ) {
      this.sendModeratorBrief(room);
    }
    return { ok: true, playerId, roomCode: code, state: this.toPublicState(room) };
  }

  public reconnectPlayer(
    socketId: string,
    rawCode: string,
    playerId: string,
  ): { ok: true; playerId: string; roomCode: string; state: RoomPublicState } | { ok: false; error: string } {
    const code = normalizeCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: 'Oda artık mevcut değil.' };
    }
    const player = room.players.find((p) => p.id === playerId);
    if (!player) {
      return { ok: false, error: 'Oyuncu kaydı bulunamadı.' };
    }

    const oldSocketId = room.playerSocketMap.get(playerId);
    if (oldSocketId && oldSocketId !== socketId) {
      room.socketPlayerMap.delete(oldSocketId);
      this.socketToPlayer.delete(oldSocketId);
    }

    player.connected = true;
    room.playerSocketMap.set(playerId, socketId);
    room.socketPlayerMap.set(socketId, { playerId, roomCode: code });
    this.socketToPlayer.set(socketId, { playerId, roomCode: code });

    this.emitState(room);
    if (
      room.gameMode === 'buzzer' &&
      room.buzzerSettings.moderatorPlayerId === playerId
    ) {
      this.sendModeratorBrief(room);
    }
    return { ok: true, playerId, roomCode: code, state: this.toPublicState(room) };
  }

  public updateSettings(rawCode: string, settings: Partial<RoomSettings>): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };

    if (settings.tempo && ['yavas', 'orta', 'kaos'].includes(settings.tempo)) {
      room.tempo = settings.tempo;
    }
    if (typeof settings.startingLives === 'number') {
      const clamped = Math.max(1, Math.min(5, Math.round(settings.startingLives)));
      room.startingLives = clamped;
      if (room.phase === 'lobby') {
        for (const p of room.players) {
          p.lives = clamped;
          p.maxLives = clamped;
        }
      }
    }
    if (typeof settings.autoNextRound === 'boolean') {
      room.autoNextRound = settings.autoNextRound;
    }

    this.emitState(room);
    return { ok: true };
  }

  public kickPlayer(rawCode: string, targetPlayerId: string): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    const idx = room.players.findIndex((p) => p.id === targetPlayerId);
    if (idx === -1) return { ok: false, error: 'Oyuncu bulunamadı.' };

    const targetSocketId = room.playerSocketMap.get(targetPlayerId);
    if (targetSocketId) {
      this.io.to(targetSocketId).emit('player_kicked', {
        reason: 'Moderatör tarafından odadan çıkarıldın.',
      });
      room.socketPlayerMap.delete(targetSocketId);
      this.socketToPlayer.delete(targetSocketId);
      room.playerSocketMap.delete(targetPlayerId);
    }

    const wasHolder = room.currentHolderId === targetPlayerId;
    if (room.buzzerSettings.moderatorPlayerId === targetPlayerId) {
      room.buzzerSettings.moderatorPlayerId = null;
    }
    room.players.splice(idx, 1);

    if (room.phase === 'playing') {
      if (room.gameMode === 'buzzer' && room.buzzerRuntime) {
        const rt = room.buzzerRuntime;
        rt.lockedOutPlayerIds.delete(targetPlayerId);
        if (rt.buzzedPlayerId === targetPlayerId && rt.roundPhase === 'buzzed') {
          rt.buzzedPlayerId = null;
          rt.buzzedAtMs = null;
          rt.buzzReactionMs = null;
          rt.answerDeadlineMs = null;
          rt.lockVersion += 1;
          rt.roundPhase = 'listening';
          rt.mediaPlaying = true;
          this.io.to(room.roomCode).emit('buzzer_unlocked', {
            lockVersion: rt.lockVersion,
            reason: 'Oyuncu odadan ayrıldı.',
          });
        }
      } else {
        const alive = this.getAlivePlayers(room);
        if (alive.length <= 1) {
          this.clearTimers(room);
          this.finishGame(room);
          return { ok: true };
        }
        if (wasHolder) {
          room.currentHolderId = alive[0].id;
          room.turnSeq += 1;
          room.turnStartedAt = Date.now();
          room.passStack = [];
        }
      }
    }

    this.emitState(room);
    return { ok: true };
  }

  public setGameMode(rawCode: string, mode: GameMode): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    if (mode !== 'hot-potato' && mode !== 'buzzer') {
      return { ok: false, error: 'Geçersiz oyun modu.' };
    }
    this.clearTimers(room);
    room.gameMode = mode;
    room.phase = 'lobby';
    room.buzzerRuntime = null;
    this.emitState(room);
    return { ok: true };
  }

  public updateBuzzerSettings(
    rawCode: string,
    patch: Partial<BuzzerSettings>,
  ): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };

    if (
      patch.pack &&
      [
        'mixed',
        'custom',
        'tr_pop',
        'yesilcam_tr_film',
        'tr_diziler',
        'magazin_tv',
        'music',
        'film',
      ].includes(patch.pack)
    ) {
      room.buzzerSettings.pack = patch.pack;
    }
    if (typeof patch.totalRounds === 'number') {
      room.buzzerSettings.totalRounds = Math.max(3, Math.min(20, Math.round(patch.totalRounds)));
    }
    if (
      patch.wrongRule &&
      ['lockout', 'lockout_penalty', 'penalty_only'].includes(patch.wrongRule)
    ) {
      room.buzzerSettings.wrongRule = patch.wrongRule;
    }
    if (typeof patch.speedBonus === 'boolean') {
      room.buzzerSettings.speedBonus = patch.speedBonus;
    }
    if (typeof patch.answerTimeSec === 'number') {
      room.buzzerSettings.answerTimeSec = Math.max(5, Math.min(25, Math.round(patch.answerTimeSec)));
    }
    if ('moderatorPlayerId' in patch) {
      if (patch.moderatorPlayerId === null) {
        room.buzzerSettings.moderatorPlayerId = null;
      } else if (
        typeof patch.moderatorPlayerId === 'string' &&
        room.players.some((p) => p.id === patch.moderatorPlayerId)
      ) {
        room.buzzerSettings.moderatorPlayerId = patch.moderatorPlayerId;
      }
    }

    this.emitState(room);
    if (room.phase === 'playing' && room.gameMode === 'buzzer') {
      this.sendModeratorBrief(room);
    }
    return { ok: true };
  }

  public startGame(rawCode: string): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    if (room.gameMode === 'buzzer') {
      const modId = room.buzzerSettings.moderatorPlayerId;
      if (modId && !room.players.some((p) => p.id === modId)) {
        room.buzzerSettings.moderatorPlayerId = null;
      }
      const contestants = room.players.filter(
        (p) => p.id !== room.buzzerSettings.moderatorPlayerId,
      );
      if (contestants.length < 1) {
        return {
          ok: false,
          error: room.buzzerSettings.moderatorPlayerId
            ? 'Moderatör dışında en az 1 yarışmacı oyuncu gerekli.'
            : 'Buzzer için en az 1 oyuncu gerekli.',
        };
      }
      this.clearTimers(room);
      for (const p of room.players) {
        p.eliminated = false;
        p.buzzerStats = emptyBuzzerStats();
      }
      room.buzzerRuntime = createBuzzerRuntime();
      this.startNextBuzzerQuestion(room);
      return { ok: true };
    }

    if (room.players.length < 2) {
      return { ok: false, error: 'Oyunu başlatmak için en az 2 oyuncu gerekli.' };
    }

    this.clearTimers(room);
    room.usedCategoryIds.clear();
    room.roundNumber = 0;
    room.direction = 1;
    room.lastVictimId = null;
    room.lastStarterId = null;
    room.starterCounts.clear();
    room.lastExplosion = null;
    room.gameSummary = null;

    for (const p of room.players) {
      p.lives = room.startingLives;
      p.maxLives = room.startingLives;
      p.eliminated = false;
      p.stats = emptyStats();
    }

    this.startRound(room);
    return { ok: true };
  }

  private getAlivePlayers(room: InternalRoom): Player[] {
    return room.players.filter((p) => !p.eliminated && p.lives > 0);
  }

  private pickCategory(room: InternalRoom): CategoryItem {
    let available = TURKISH_CATEGORIES.filter((c) => !room.usedCategoryIds.has(c.id));
    if (available.length === 0) {
      room.usedCategoryIds.clear();
      available = [...TURKISH_CATEGORIES];
    }
    const chosen = pickRandom(available);
    room.usedCategoryIds.add(chosen.id);
    return chosen;
  }

  private pickChaosEvent(tempo: Tempo): ChaosEventInfo {
    const chance = tempo === 'yavas' ? 0.15 : tempo === 'orta' ? 0.35 : 0.75;
    if (Math.random() > chance) {
      return NO_CHAOS;
    }
    const types: Exclude<ChaosEventType, 'none'>[] = ['reverse', 'double_answer', 'turbo_cook'];
    return CHAOS_POOL[pickRandom(types)];
  }

  private pickFairStarter(room: InternalRoom, alive: Player[]): Player {
    let candidates = alive;
    if (alive.length > 2) {
      const filtered = alive.filter(
        (p) => p.id !== room.lastVictimId && p.id !== room.lastStarterId,
      );
      if (filtered.length > 0) candidates = filtered;
    } else if (alive.length === 2 && room.lastVictimId) {
      const filtered = alive.filter((p) => p.id !== room.lastVictimId);
      if (filtered.length > 0) candidates = filtered;
    }

    let minStarts = Infinity;
    for (const p of candidates) {
      const count = room.starterCounts.get(p.id) ?? 0;
      if (count < minStarts) minStarts = count;
    }
    const leastStarted = candidates.filter(
      (p) => (room.starterCounts.get(p.id) ?? 0) === minStarts,
    );
    const starter = pickRandom(leastStarted.length > 0 ? leastStarted : candidates);
    room.starterCounts.set(starter.id, (room.starterCounts.get(starter.id) ?? 0) + 1);
    room.lastStarterId = starter.id;
    return starter;
  }

  private startRound(room: InternalRoom): void {
    this.clearTimers(room);
    const alive = this.getAlivePlayers(room);
    if (alive.length <= 1) {
      this.finishGame(room);
      return;
    }

    room.roundNumber += 1;
    room.roundId = crypto.randomUUID();
    room.turnSeq = 1;
    room.phase = 'playing';
    room.category = this.pickCategory(room);
    room.chaosEvent = this.pickChaosEvent(room.tempo);
    if (room.chaosEvent.type === 'reverse') {
      room.direction = room.direction === 1 ? -1 : 1;
    }

    const starter = this.pickFairStarter(room, alive);

    room.currentHolderId = starter.id;
    room.passStack = [];
    room.passesInRound = 0;
    room.lastExplosion = null;
    room.heat = 0;
    room.roundStartedAt = Date.now();
    room.turnStartedAt = room.roundStartedAt;
    room.roundDurationMs = rollOptimizedDurationMs(
      room.tempo,
      alive.length,
      room.chaosEvent.type,
    );
    room.panicThreshold = 0.76 + Math.random() * 0.19;

    this.emitState(room);

    room.tickTimer = setInterval(() => {
      if (room.phase !== 'playing') return;
      const elapsed = Date.now() - room.roundStartedAt;
      const clampedHeat = computeHeatLevel(elapsed, room.roundDurationMs, room.panicThreshold);
      room.heat = clampedHeat;
      this.io.to(room.roomCode).emit('heat_update', {
        roomCode: room.roomCode,
        roundId: room.roundId,
        turnSeq: room.turnSeq,
        heat: clampedHeat,
      });
    }, 150);

    room.explosionTimer = setTimeout(() => {
      this.triggerExplosion(room);
    }, room.roundDurationMs);
  }

  private getNextAliveHolderId(room: InternalRoom, fromId: string): string | null {
    const len = room.players.length;
    if (len === 0) return null;
    const startIdx = room.players.findIndex((p) => p.id === fromId);
    if (startIdx === -1) return this.getAlivePlayers(room)[0]?.id ?? null;

    for (let step = 1; step <= len; step++) {
      const nextIdx = (startIdx + step * room.direction + len * 2) % len;
      const candidate = room.players[nextIdx];
      if (candidate && !candidate.eliminated && candidate.lives > 0 && candidate.id !== fromId) {
        return candidate.id;
      }
    }
    return fromId;
  }

  public passPotato(payload: {
    roomCode: string;
    playerId: string;
    roundId: string;
    turnSeq: number;
  }): { ok: boolean; error?: string; turnSeq?: number } {
    const room = this.rooms.get(normalizeCode(payload.roomCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    if (room.phase !== 'playing') return { ok: false, error: 'Tur aktif değil.' };
    if (room.roundId !== payload.roundId) return { ok: false, error: 'Eski tur paketi reddedildi.' };
    if (room.turnSeq !== payload.turnSeq) return { ok: false, error: 'Sıra çoktan geçti.' };
    if (room.currentHolderId !== payload.playerId) return { ok: false, error: 'Sıra sende değil.' };

    const now = Date.now();
    const holdMs = now - room.turnStartedAt;
    if (holdMs < 250) {
      return { ok: false, error: 'Çok hızlı basıldı, tekrar dene.' };
    }

    const fromPlayer = room.players.find((p) => p.id === payload.playerId);
    const nextHolderId = this.getNextAliveHolderId(room, payload.playerId);
    if (!fromPlayer || !nextHolderId || nextHolderId === payload.playerId) {
      return { ok: false, error: 'Geçilecek oyuncu bulunamadı.' };
    }

    const hadChaos = room.chaosEvent.type !== 'none';
    const record: PassRecord = {
      fromId: payload.playerId,
      toId: nextHolderId,
      holdMs,
      prevTurnStartedAt: room.turnStartedAt,
      prevFastestPassMs: fromPlayer.stats.fastestPassMs,
      hadChaos,
    };

    room.passStack.push(record);
    room.passesInRound += 1;

    fromPlayer.stats.passCount += 1;
    fromPlayer.stats.totalHoldMs += holdMs;
    if (fromPlayer.stats.fastestPassMs === null || holdMs < fromPlayer.stats.fastestPassMs) {
      fromPlayer.stats.fastestPassMs = holdMs;
    }
    if (hadChaos) {
      fromPlayer.stats.chaosSurvived += 1;
    }

    room.currentHolderId = nextHolderId;
    room.turnSeq += 1;
    room.turnStartedAt = now;

    this.io.to(room.roomCode).emit('turn_passed', {
      roomCode: room.roomCode,
      roundId: room.roundId,
      turnSeq: room.turnSeq,
      fromId: payload.playerId,
      toId: nextHolderId,
      holdMs,
    });
    this.emitState(room);
    return { ok: true, turnSeq: room.turnSeq };
  }

  public undoPass(rawCode: string): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    if (room.phase !== 'playing') return { ok: false, error: 'Sadece aktif turda geri alınabilir.' };
    const last = room.passStack.pop();
    if (!last) return { ok: false, error: 'Geri alınacak bir pas yok.' };

    const fromPlayer = room.players.find((p) => p.id === last.fromId);
    if (fromPlayer) {
      fromPlayer.stats.passCount = Math.max(0, fromPlayer.stats.passCount - 1);
      fromPlayer.stats.totalHoldMs = Math.max(0, fromPlayer.stats.totalHoldMs - last.holdMs);
      fromPlayer.stats.fastestPassMs = last.prevFastestPassMs;
      if (last.hadChaos) {
        fromPlayer.stats.chaosSurvived = Math.max(0, fromPlayer.stats.chaosSurvived - 1);
      }
    }

    room.passesInRound = Math.max(0, room.passesInRound - 1);
    room.currentHolderId = last.fromId;
    room.turnSeq += 1;
    room.turnStartedAt = Date.now();

    this.io.to(room.roomCode).emit('pass_undone', {
      roomCode: room.roomCode,
      roundId: room.roundId,
      turnSeq: room.turnSeq,
      restoredHolderId: last.fromId,
      revertedFromId: last.toId,
    });
    this.emitState(room);
    return { ok: true };
  }

  private triggerExplosion(room: InternalRoom): void {
    if (room.phase !== 'playing') return;
    this.clearTimers(room);

    const victim = room.players.find((p) => p.id === room.currentHolderId);
    if (!victim) {
      this.finishGame(room);
      return;
    }

    victim.lives = Math.max(0, victim.lives - 1);
    victim.stats.explosionsTaken += 1;
    if (victim.lives === 0) {
      victim.eliminated = true;
    }

    room.lastVictimId = victim.id;
    room.heat = 1;
    room.phase = 'exploded';

    const aliveAfter = this.getAlivePlayers(room);
    const shouldFinish = aliveAfter.length <= 1;
    const autoDelayMs = shouldFinish ? 4_500 : room.autoNextRound ? 5_000 : undefined;

    const summary: ExplosionSummary = {
      victimId: victim.id,
      victimName: victim.name,
      victimAvatar: victim.avatar,
      remainingLives: victim.lives,
      eliminated: victim.eliminated,
      categoryText: room.category?.text ?? '',
      quip: pickRandom(EXPLOSION_QUIPS),
      passesInRound: room.passesInRound,
      autoNextAtMs: autoDelayMs ? Date.now() + autoDelayMs : undefined,
    };

    room.lastExplosion = summary;
    this.io.to(room.roomCode).emit('bomb_exploded', summary);
    this.emitState(room);

    if (shouldFinish) {
      room.postExplosionTimer = setTimeout(() => {
        if (room.phase === 'exploded') {
          this.finishGame(room);
        }
      }, autoDelayMs);
    } else if (room.autoNextRound && autoDelayMs) {
      room.postExplosionTimer = setTimeout(() => {
        if (room.phase === 'exploded') {
          this.startRound(room);
        }
      }, autoDelayMs);
    }
  }

  public nextRound(rawCode: string): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    if (room.phase !== 'exploded') return { ok: false, error: 'Sonraki tur şu an başlatılamaz.' };

    const alive = this.getAlivePlayers(room);
    if (alive.length <= 1) {
      this.clearTimers(room);
      this.finishGame(room);
      return { ok: true };
    }

    this.startRound(room);
    return { ok: true };
  }

  private buildAward(
    players: Player[],
    pick: (p: Player) => number | null,
    mode: 'max' | 'min',
    format: (v: number) => string,
  ): StatAward | null {
    let bestPlayer: Player | null = null;
    let bestValue: number | null = null;

    for (const p of players) {
      const value = pick(p);
      if (value === null || value <= 0) continue;
      if (
        bestValue === null ||
        (mode === 'max' ? value > bestValue : value < bestValue)
      ) {
        bestValue = value;
        bestPlayer = p;
      }
    }

    if (!bestPlayer || bestValue === null) return null;
    return {
      playerId: bestPlayer.id,
      name: bestPlayer.name,
      avatar: bestPlayer.avatar,
      valueLabel: format(bestValue),
    };
  }

  private finishGame(room: InternalRoom): void {
    this.clearTimers(room);
    room.phase = 'finished';
    room.heat = 0;

    const rankings = [...room.players].sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (b.lives !== a.lives) return b.lives - a.lives;
      if (b.stats.passCount !== a.stats.passCount) return b.stats.passCount - a.stats.passCount;
      return a.stats.explosionsTaken - b.stats.explosionsTaken;
    });

    const winner = rankings[0] ?? null;
    const totalPasses = room.players.reduce((sum, p) => sum + p.stats.passCount, 0);

    room.gameSummary = {
      winner: winner ? { ...winner, stats: { ...winner.stats } } : null,
      mostPasses: this.buildAward(room.players, (p) => p.stats.passCount, 'max', (v) => `${v} pas`),
      fastestPass: this.buildAward(room.players, (p) => p.stats.fastestPassMs, 'min', formatSeconds),
      longestHold: this.buildAward(room.players, (p) => p.stats.totalHoldMs, 'max', formatSeconds),
      mostChaosSurvived: this.buildAward(
        room.players,
        (p) => p.stats.chaosSurvived,
        'max',
        (v) => `${v} kaos pası`,
      ),
      totalPasses,
      totalRounds: room.roundNumber,
      rankings: rankings.map((p) => ({ ...p, stats: { ...p.stats } })),
    };

    this.emitState(room);
  }

  public playAgain(rawCode: string): { ok: boolean; error?: string } {
    return this.startGame(rawCode);
  }

  public returnToLobby(rawCode: string): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    this.clearTimers(room);
    room.phase = 'lobby';
    room.roundNumber = 0;
    room.roundId = '';
    room.turnSeq = 0;
    room.currentHolderId = null;
    room.category = null;
    room.chaosEvent = NO_CHAOS;
    room.heat = 0;
    room.passStack = [];
    room.lastVictimId = null;
    room.lastStarterId = null;
    room.starterCounts.clear();
    room.lastExplosion = null;
    room.gameSummary = null;
    room.direction = 1;
    room.buzzerRuntime = null;

    for (const p of room.players) {
      p.lives = room.startingLives;
      p.maxLives = room.startingLives;
      p.eliminated = false;
      p.stats = emptyStats();
      p.buzzerStats = emptyBuzzerStats();
    }

    this.emitState(room);
    return { ok: true };
  }

  // ==================== BUZZER OYUN AKIŞI ====================
  private sendModeratorBrief(room: InternalRoom): void {
    const modId = room.buzzerSettings.moderatorPlayerId;
    const item = room.buzzerRuntime?.currentItem;
    if (!modId || !item) return;
    const modSocketId = room.playerSocketMap.get(modId);
    if (!modSocketId) return;
    this.io.to(modSocketId).emit('buzzer_moderator_brief', {
      questionId: item.id,
      title: item.title,
      year: item.year,
      hint: item.hint,
      introText: item.introText,
    });
  }

  private startNextBuzzerQuestion(room: InternalRoom): void {
    const rt = room.buzzerRuntime;
    if (!rt) return;
    clearBuzzerTimers(rt);

    if (rt.roundNumber >= room.buzzerSettings.totalRounds) {
      room.phase = 'finished';
      rt.mediaPlaying = false;
      rt.answerDeadlineMs = null;
      rt.reopenDeadlineMs = null;
      const contestants = room.players.filter(
        (p) => p.id !== room.buzzerSettings.moderatorPlayerId,
      );
      rt.summary = buildBuzzerSummary(
        contestants.length > 0 ? contestants : room.players,
        rt.roundNumber,
      );
      const cb = this.finishCallbacks.get(room.roomCode);
      if (cb) {
        const awardsByPlayer = new Map<string, Array<{ id: string; title: string; emoji: string }>>();
        const addAward = (award: StatAward | null, id: string, title: string, emoji: string) => {
          if (!award) return;
          const list = awardsByPlayer.get(award.playerId) || [];
          list.push({ id, title, emoji });
          awardsByPlayer.set(award.playerId, list);
        };
        addAward(rt.summary.fastestBuzzer, 'fastest_buzzer', 'Işık Hızı', '⚡');
        addAward(rt.summary.bestAccuracy, 'best_accuracy', 'Keskin Nişancı', '🎯');
        addAward(rt.summary.mostCorrect, 'most_correct', 'Bilgi Şampiyonu', '🧠');
        addAward(rt.summary.mostBuzzes, 'most_buzzes', 'Buzzer Canavarı', '🔔');

        const hubRankings: GameMatchRanking[] = rt.summary.rankings.map((p, idx) => ({
          playerId: p.id,
          rank: idx + 1,
          won: idx === 0,
          gameScore: p.buzzerStats.score,
          awards: awardsByPlayer.get(p.id) || [],
        }));
        cb.onFinished({
          gameId: 'buzzer',
          matchId: `bz_${room.roomCode}_${cb.matchSeq++}_${Date.now()}`,
          summaryTitle: `Buzzer Arena — ${rt.summary.rankings[0]?.name || 'Bitti'}`,
          completedAt: Date.now(),
          rankings: hubRankings,
        });
      }
      this.emitState(room);
      return;
    }

    const item = pickNextBuzzerItem(
      rt,
      room.buzzerSettings.pack,
      room.customBuzzerQuestions,
    );
    rt.roundNumber += 1;
    rt.questionId = item.id;
    rt.lockVersion += 1;
    rt.roundPhase = 'listening';
    rt.currentItem = item;
    rt.questionStartedAtMs = Date.now();
    rt.hintRevealed = false;
    rt.answerRevealed = false;
    rt.buzzedPlayerId = null;
    rt.buzzedAtMs = null;
    rt.buzzReactionMs = null;
    rt.answerDeadlineMs = null;
    rt.reopenDeadlineMs = null;
    rt.lockedOutPlayerIds.clear();
    rt.lastJudge = null;
    rt.mediaPlaying = true;
    rt.mediaProgress = 0;
    rt.mediaFallbackActive = false;
    rt.summary = null;
    room.phase = 'playing';

    this.io.to(room.roomCode).emit('buzzer_question_started', {
      roundNumber: rt.roundNumber,
      questionId: rt.questionId,
      type: item.type,
      lockVersion: rt.lockVersion,
    });
    this.emitState(room);
    this.sendModeratorBrief(room);
  }

  public handleBuzzerPress(
    payload: { roomCode: string; playerId: string; questionId: string; lockVersion: number },
    ack?: (res: { ok: boolean; error?: string; data?: { won?: boolean } }) => void,
  ): void {
    const room = this.rooms.get(normalizeCode(payload.roomCode));
    if (!room || room.gameMode !== 'buzzer' || room.phase !== 'playing' || !room.buzzerRuntime) {
      ack?.({ ok: false, error: 'Aktif bir Buzzer sorusu yok.' });
      return;
    }
    if (room.buzzerSettings.moderatorPlayerId === payload.playerId) {
      ack?.({ ok: false, error: 'Moderatör buzzer butonuna basamaz.' });
      return;
    }

    const rt = room.buzzerRuntime;
    submitBuzzCandidate(rt, room.players, payload, ack, (_winner, player, reactionMs) => {
      if (rt.reopenTimer) {
        clearTimeout(rt.reopenTimer);
        rt.reopenTimer = null;
      }
      rt.reopenDeadlineMs = null;
      rt.roundPhase = 'buzzed';
      rt.buzzedPlayerId = player.id;
      rt.buzzedAtMs = Date.now();
      rt.buzzReactionMs = reactionMs;
      rt.answerDeadlineMs = rt.buzzedAtMs + room.buzzerSettings.answerTimeSec * 1000;
      rt.mediaPlaying = false;
      player.buzzerStats.buzzCount += 1;

      this.io.to(room.roomCode).emit('buzzer_locked', {
        playerId: player.id,
        playerName: player.name,
        playerAvatar: player.avatar,
        reactionMs,
        lockVersion: rt.lockVersion,
      });
      this.emitState(room);
    });
  }

  public buzzerRevealHint(rawCode: string): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room || room.gameMode !== 'buzzer' || !room.buzzerRuntime) {
      return { ok: false, error: 'Buzzer oyunu aktif değil.' };
    }
    if (!room.buzzerRuntime.currentItem) return { ok: false, error: 'Aktif soru yok.' };
    room.buzzerRuntime.hintRevealed = true;
    this.emitState(room);
    return { ok: true };
  }

  public buzzerJudge(rawCode: string, correct: boolean): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room || room.gameMode !== 'buzzer' || !room.buzzerRuntime) {
      return { ok: false, error: 'Buzzer oyunu aktif değil.' };
    }
    const rt = room.buzzerRuntime;
    if (rt.reopenTimer) {
      clearTimeout(rt.reopenTimer);
      rt.reopenTimer = null;
    }

    const outcome = applyJudgeDecision(rt, room.players, room.buzzerSettings, correct);
    if (!outcome.ok || !outcome.result) {
      return { ok: false, error: outcome.error };
    }

    this.io.to(room.roomCode).emit('buzzer_judged', outcome.result);
    if (outcome.unlocked) {
      const unlockVersion = rt.lockVersion;
      const unlockQuestionId = rt.questionId;
      const reopenMs = room.buzzerSettings.answerTimeSec * 1000;
      rt.reopenTimer = setTimeout(() => {
        rt.reopenTimer = null;
        if (
          room.phase !== 'playing' ||
          room.buzzerRuntime !== rt ||
          rt.roundPhase !== 'listening' ||
          rt.questionId !== unlockQuestionId ||
          rt.lockVersion !== unlockVersion
        ) {
          return;
        }
        rt.reopenDeadlineMs = null;
        rt.roundPhase = 'revealed';
        rt.answerRevealed = true;
        rt.mediaPlaying = false;
        this.emitState(room);
      }, reopenMs);

      this.io.to(room.roomCode).emit('buzzer_unlocked', {
        lockVersion: rt.lockVersion,
        reason: `${outcome.result.playerName} yanlış cevapladı — diğer oyuncular için ${room.buzzerSettings.answerTimeSec} sn söz hakkı açıldı!`,
      });
    } else {
      rt.reopenDeadlineMs = null;
    }
    this.emitState(room);
    return { ok: true };
  }

  public buzzerSkipReveal(rawCode: string): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room || room.gameMode !== 'buzzer' || !room.buzzerRuntime) {
      return { ok: false, error: 'Buzzer oyunu aktif değil.' };
    }
    const rt = room.buzzerRuntime;
    clearBuzzerTimers(rt);
    rt.roundPhase = 'revealed';
    rt.answerRevealed = true;
    rt.buzzedPlayerId = null;
    rt.answerDeadlineMs = null;
    rt.reopenDeadlineMs = null;
    rt.mediaPlaying = false;
    this.emitState(room);
    return { ok: true };
  }

  public buzzerNextQuestion(rawCode: string): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room || room.gameMode !== 'buzzer' || !room.buzzerRuntime) {
      return { ok: false, error: 'Buzzer oyunu aktif değil.' };
    }
    this.startNextBuzzerQuestion(room);
    return { ok: true };
  }

  public buzzerMediaCommand(
    rawCode: string,
    command: BuzzerMediaCommand,
  ): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room || room.gameMode !== 'buzzer' || !room.buzzerRuntime) {
      return { ok: false, error: 'Buzzer oyunu aktif değil.' };
    }
    const allowed: BuzzerMediaCommand[] = [
      'toggle_play',
      'play_full',
      'replay_intro',
      'pause',
      'resume',
    ];
    if (!allowed.includes(command)) {
      return { ok: false, error: 'Geçersiz medya komutu.' };
    }
    for (const hostSid of room.hostSocketIds) {
      this.io.to(hostSid).emit('buzzer_media_command', { command });
    }
    return { ok: true };
  }

  public buzzerMediaSync(payload: {
    roomCode: string;
    playing: boolean;
    progress: number;
    fallbackActive: boolean;
  }): void {
    const room = this.rooms.get(normalizeCode(payload.roomCode));
    if (!room || room.gameMode !== 'buzzer' || !room.buzzerRuntime) return;
    const rt = room.buzzerRuntime;
    rt.mediaPlaying = payload.playing;
    rt.mediaProgress = Math.max(0, Math.min(1, payload.progress));
    rt.mediaFallbackActive = payload.fallbackActive;
    // Yalnızca önemli durum güncellemeleri emit edilir
    this.emitState(room);
  }

  public addCustomBuzzerQuestion(payload: {
    roomCode: string;
    type: BuzzerQuestionType;
    title: string;
    year?: number;
    hint?: string;
    youtubeId?: string;
    musicQuery?: string;
    youtubeStartSec?: number;
    youtubeIntroSec?: number;
  }): { ok: true; item: BuzzerCatalogItem } | { ok: false; error: string } {
    const room = this.rooms.get(normalizeCode(payload.roomCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    if (room.customBuzzerQuestions.length >= 60) {
      return { ok: false, error: 'Bir odaya en fazla 60 özel soru eklenebilir.' };
    }
    const ytId = (payload.youtubeId ?? '').trim();
    const musicQuery = (payload.musicQuery ?? '').trim();
    if (!ytId && !musicQuery) {
      return { ok: false, error: 'YouTube video ID veya müzik arama sorgusu gerekli.' };
    }
    if (ytId && !/^[a-zA-Z0-9_-]{11}$/.test(ytId)) {
      return { ok: false, error: 'Geçersiz YouTube video ID.' };
    }
    const title = payload.title.trim().slice(0, 80);
    if (!title) {
      return { ok: false, error: 'Lütfen cevap / başlık yaz.' };
    }
    const startSec = Math.max(0, Math.round(payload.youtubeStartSec ?? 0));
    const introSec = Math.max(3, Math.min(15, Math.round(payload.youtubeIntroSec ?? 6)));
    const type: BuzzerQuestionType =
      payload.type === 'quote' || payload.type === 'scene' ? payload.type : 'music';

    const item: BuzzerCatalogItem = {
      id: `custom-${crypto.randomUUID().slice(0, 8)}`,
      type,
      title,
      year: payload.year && payload.year > 1900 ? Math.round(payload.year) : new Date().getFullYear(),
      hint: payload.hint?.trim().slice(0, 140) || 'Moderatörün eklediği özel soru!',
      youtubeId: ytId || undefined,
      musicQuery: musicQuery || undefined,
      youtubeStartSec: startSec,
      youtubeIntroSec: introSec,
      youtubeEndSec: startSec + 35,
      isCustom: true,
      posterEmoji: type === 'music' ? '🎵' : type === 'quote' ? '🎬' : '✨',
      tags: ['Özel', musicQuery ? 'Müzik' : 'YouTube'],
    };

    room.customBuzzerQuestions.push(item);
    this.emitState(room);
    return { ok: true, item };
  }

  public removeCustomBuzzerQuestion(rawCode: string, questionId: string): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    const idx = room.customBuzzerQuestions.findIndex((q) => q.id === questionId);
    if (idx === -1) return { ok: false, error: 'Soru bulunamadı.' };
    room.customBuzzerQuestions.splice(idx, 1);
    if (room.customBuzzerQuestions.length === 0 && room.buzzerSettings.pack === 'custom') {
      room.buzzerSettings.pack = 'mixed';
    }
    this.emitState(room);
    return { ok: true };
  }

  public addBulkCustomBuzzerQuestions(
    rawCode: string,
    items: BuzzerCatalogItem[],
    switchToCustomPack = false,
  ): { ok: true; added: number; total: number } | { ok: false; error: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    if (!Array.isArray(items) || items.length === 0) {
      return { ok: false, error: 'Eklenecek soru bulunamadı.' };
    }

    let added = 0;
    const existingTitles = new Set(
      room.customBuzzerQuestions.map((q) => q.title.trim().toLowerCase()),
    );

    for (const raw of items) {
      if (room.customBuzzerQuestions.length >= 60) break;
      const title = (raw.title ?? '').trim().slice(0, 84);
      if (!title || existingTitles.has(title.toLowerCase())) continue;
      existingTitles.add(title.toLowerCase());

      const type: BuzzerQuestionType =
        raw.type === 'quote' || raw.type === 'scene' ? raw.type : 'music';
      const ytId = raw.youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(raw.youtubeId)
        ? raw.youtubeId
        : undefined;
      const backupIds = Array.isArray(raw.backupYoutubeIds)
        ? raw.backupYoutubeIds.filter((id) => /^[a-zA-Z0-9_-]{11}$/.test(id)).slice(0, 3)
        : undefined;

      room.customBuzzerQuestions.push({
        id: `ai-${crypto.randomUUID().slice(0, 8)}`,
        type,
        title,
        year:
          typeof raw.year === 'number' && raw.year > 1920
            ? Math.round(raw.year)
            : new Date().getFullYear(),
        hint: (raw.hint ?? 'AI tarafından oluşturuldu!').trim().slice(0, 140),
        musicQuery: raw.musicQuery?.trim() || undefined,
        youtubeId: ytId,
        backupYoutubeIds: backupIds && backupIds.length > 0 ? backupIds : undefined,
        youtubeStartSec: Math.max(0, Math.round(raw.youtubeStartSec ?? 0)),
        youtubeIntroSec: Math.max(3, Math.min(15, Math.round(raw.youtubeIntroSec ?? 7))),
        youtubeEndSec: Math.max(15, Math.round(raw.youtubeEndSec ?? 35)),
        introText: raw.introText?.trim().slice(0, 140) || undefined,
        isCustom: true,
        posterEmoji: raw.posterEmoji || (type === 'music' ? '🎵' : type === 'quote' ? '🎬' : '✨'),
        tags: Array.isArray(raw.tags) && raw.tags.length > 0 ? raw.tags.slice(0, 3) : ['AI'],
      });
      added += 1;
    }

    if (switchToCustomPack && room.customBuzzerQuestions.length > 0) {
      room.buzzerSettings.pack = 'custom';
    }
    this.emitState(room);
    return { ok: true, added, total: room.customBuzzerQuestions.length };
  }

  public clearCustomBuzzerQuestions(rawCode: string): { ok: boolean; error?: string } {
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    room.customBuzzerQuestions = [];
    if (room.buzzerSettings.pack === 'custom') {
      room.buzzerSettings.pack = 'mixed';
    }
    this.emitState(room);
    return { ok: true };
  }

  public resetRoom(socketId: string, oldRawCode: string): RoomPublicState {
    const oldCode = normalizeCode(oldRawCode);
    const oldRoom = this.rooms.get(oldCode);
    if (oldRoom) {
      this.clearTimers(oldRoom);
      for (const p of oldRoom.players) {
        const sid = oldRoom.playerSocketMap.get(p.id);
        if (sid) {
          this.io.to(sid).emit('player_kicked', {
            reason: 'Oda moderatör tarafından sıfırlandı.',
          });
          this.socketToPlayer.delete(sid);
        }
      }
      this.rooms.delete(oldCode);
    }
    return this.createRoom(socketId);
  }

  public sendReaction(rawCode: string, playerId: string, emoji: string): { ok: boolean } {
    const allowed = new Set(['🔥', '😂', '😱', '👏', '🔔', '💥', '💀', '❤️']);
    const room = this.rooms.get(normalizeCode(rawCode));
    if (!room || !allowed.has(emoji)) return { ok: false };
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { ok: false };

    const now = Date.now();
    const last = room.reactionCooldowns.get(playerId) ?? 0;
    if (now - last < 550) return { ok: false };
    room.reactionCooldowns.set(playerId, now);

    this.io.to(room.roomCode).emit('reaction_event', {
      id: crypto.randomUUID(),
      playerId,
      playerName: player.name,
      emoji,
      timestamp: now,
    });
    return { ok: true };
  }

  public handleDisconnect(socketId: string): void {
    const hostCode = this.socketToRoomHost.get(socketId);
    if (hostCode) {
      this.socketToRoomHost.delete(socketId);
      const room = this.rooms.get(hostCode);
      room?.hostSocketIds.delete(socketId);
    }

    const playerInfo = this.socketToPlayer.get(socketId);
    if (playerInfo) {
      this.socketToPlayer.delete(socketId);
      const room = this.rooms.get(playerInfo.roomCode);
      if (room) {
        room.socketPlayerMap.delete(socketId);
        const mappedSocket = room.playerSocketMap.get(playerInfo.playerId);
        if (mappedSocket === socketId) {
          room.playerSocketMap.delete(playerInfo.playerId);
          const player = room.players.find((p) => p.id === playerInfo.playerId);
          if (player) {
            player.connected = false;
            this.emitState(room);
          }
        }
      }
    }
  }
}
