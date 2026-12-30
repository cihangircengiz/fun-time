import type { Server, Socket, Namespace } from 'socket.io';
import type {
  GameInitOptions,
  GameMatchRanking,
  GameMatchResult,
  GamePluginContext,
  HubPlayer,
  ServerGamePlugin,
} from '@fun-time/shared';
import {
  addHistory,
  areAllNightActionsLocked,
  buildDisplaySnapshot,
  buildPlayerSnapshot,
  createId,
  createRoom,
  disconnectPlayer,
  enterDayDiscussion,
  enterDayVoting,
  enterNight,
  fillWithBots,
  joinOrReconnectPlayer,
  removeBots,
  resetToLobby,
  resolveDefense,
  resolveNight,
  resolveVoting,
  revealMayor,
  sendWhisper,
  setGhostGuess,
  setLastWill,
  setPlayerReady,
  setSurpriseEventsEnabled,
  startGame,
  submitAccusation,
  submitDefenseVerdict,
  submitNightAction,
  submitVote,
  triggerGhostBoo,
  updatePlayerAvatar,
  type Room,
} from './gameEngine.ts';
import {
  performBotDefenseVerdict,
  performBotDiscussionAction,
  performBotNightAction,
  performBotVote,
  runAllBotsForCurrentPhase,
} from './botRunner.ts';
import { generateOracleComment, generateVillageNewspaper } from './aiDirector.ts';
import type {
  AckResult,
  AvatarConfig,
  DefenseVerdict,
  GameEventEffect,
} from '../shared/types.ts';

const SPOKEN_PHASES = new Set([
  'role_reveal',
  'night',
  'morning_report',
  'day_discussion',
  'day_voting',
  'day_defense',
  'vote_result',
]);

interface SpeechGateState {
  displayVoiceEnabled: boolean;
  speaking: boolean;
  awaitingSpeechStart: boolean;
  pendingAdvance: boolean;
  pendingBots: boolean;
  startGraceTimer: NodeJS.Timeout | null;
  maxWaitTimer: NodeJS.Timeout | null;
}

interface SocketData {
  roomCode?: string;
  actingPlayerId?: string;
  originalHostId?: string;
  isDisplay?: boolean;
  pin?: string;
}

interface RoomCallbacks {
  onGameFinished: (result: GameMatchResult) => void;
  onReturnRequested: () => void;
  reportedMatchKeys: Set<string>;
  matchSeq: number;
}

class HirsizvarPlugin implements ServerGamePlugin {
  id = 'hirsizvar' as const;
  namespace = '/game/hirsizvar';

  private ctx!: GamePluginContext;
  private nsp!: Namespace;
  private rooms = new Map<string, Room>();
  private callbacks = new Map<string, RoomCallbacks>();
  private phaseTimers = new Map<string, NodeJS.Timeout>();
  private transitionTimers = new Map<string, NodeJS.Timeout>();
  private botTimers = new Map<string, NodeJS.Timeout[]>();
  private speechGates = new Map<string, SpeechGateState>();

  register(ctx: GamePluginContext): void {
    this.ctx = ctx;
    this.nsp = ctx.io.of(this.namespace);
    this.nsp.on('connection', (socket) => this.handleConnection(socket));
  }

  initRoom(roomCode: string, players: HubPlayer[], opts: GameInitOptions): void {
    const code = roomCode.toUpperCase();
    this.destroyRoom(code);

    const room = createRoom(code, false, true);
    room.surpriseEventsEnabled = opts.newYearMode;
    for (const hp of players) {
      joinOrReconnectPlayer(room, {
        playerId: hp.playerId,
        name: hp.name,
        avatar: hp.avatar,
        isHost: opts.remoteHostIds.includes(hp.playerId),
      });
    }
    this.rooms.set(code, room);
    this.callbacks.set(code, {
      onGameFinished: opts.onGameFinished,
      onReturnRequested: opts.onReturnRequested,
      reportedMatchKeys: new Set(),
      matchSeq: 1,
    });
    this.broadcastRoom(room);
  }

  syncRoomSettings(roomCode: string, patch: { newYearMode?: boolean; remoteHostIds?: string[] }): void {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return;
    if (typeof patch.newYearMode === 'boolean' && room.phase === 'lobby') {
      room.surpriseEventsEnabled = patch.newYearMode;
    }
    if (Array.isArray(patch.remoteHostIds)) {
      const allowed = new Set(patch.remoteHostIds);
      for (const p of room.players) {
        p.isHost = allowed.has(p.id);
      }
      if (room.originalHostId && !allowed.has(room.originalHostId)) {
        room.originalHostId = null;
      }
      const sids = this.nsp.adapter.rooms.get(room.roomCode);
      if (sids) {
        for (const sid of sids) {
          const s = this.nsp.sockets.get(sid);
          if (!s) continue;
          const sData = this.getSocketData(s);
          if (sData.isDisplay) continue;
          const pid = sData.originalHostId || sData.actingPlayerId;
          if (pid && !allowed.has(pid)) {
            sData.pin = undefined;
            sData.originalHostId = undefined;
          }
        }
      }
    }
    this.broadcastRoom(room);
  }

  destroyRoom(roomCode: string): void {
    const code = roomCode.toUpperCase();
    this.clearRoomTimers(code);
    this.resetSpeechGate(code, false);
    this.rooms.delete(code);
    this.callbacks.delete(code);
  }

  private getSocketData(socket: Socket): SocketData {
    return socket.data as SocketData;
  }

  private getSpeechGate(roomCode: string): SpeechGateState {
    let gate = this.speechGates.get(roomCode);
    if (!gate) {
      gate = {
        displayVoiceEnabled: false,
        speaking: false,
        awaitingSpeechStart: false,
        pendingAdvance: false,
        pendingBots: false,
        startGraceTimer: null,
        maxWaitTimer: null,
      };
      this.speechGates.set(roomCode, gate);
    }
    return gate;
  }

  private clearSpeechGateTimers(gate: SpeechGateState): void {
    if (gate.startGraceTimer) {
      clearTimeout(gate.startGraceTimer);
      gate.startGraceTimer = null;
    }
    if (gate.maxWaitTimer) {
      clearTimeout(gate.maxWaitTimer);
      gate.maxWaitTimer = null;
    }
  }

  private resetSpeechGate(roomCode: string, keepVoicePref = true): void {
    const gate = this.speechGates.get(roomCode);
    if (!gate) return;
    this.clearSpeechGateTimers(gate);
    gate.speaking = false;
    gate.awaitingSpeechStart = false;
    gate.pendingAdvance = false;
    gate.pendingBots = false;
    if (!keepVoicePref) this.speechGates.delete(roomCode);
  }

  private hasConnectedDisplay(roomCode: string, excludeSocketId?: string): boolean {
    const sids = this.nsp.adapter.rooms.get(roomCode);
    if (!sids) return false;
    for (const sid of sids) {
      if (excludeSocketId && sid === excludeSocketId) continue;
      const s = this.nsp.sockets.get(sid);
      if (s && this.getSocketData(s).isDisplay) return true;
    }
    return false;
  }

  private isSpeechBlocking(roomCode: string): boolean {
    const gate = this.speechGates.get(roomCode);
    return Boolean(gate && (gate.speaking || gate.awaitingSpeechStart));
  }

  private flushAfterSpeech(room: Room): void {
    if (!this.rooms.has(room.roomCode) || this.isSpeechBlocking(room.roomCode)) return;
    const gate = this.speechGates.get(room.roomCode);
    if (!gate) return;
    this.clearSpeechGateTimers(gate);

    if (gate.pendingAdvance) {
      gate.pendingAdvance = false;
      gate.pendingBots = false;
      this.scheduleQuickAdvance(room, 450);
    } else if (gate.pendingBots) {
      gate.pendingBots = false;
      const existing = this.botTimers.get(room.roomCode) ?? [];
      const wakeTimer = setTimeout(() => {
        if (!this.rooms.has(room.roomCode) || this.isSpeechBlocking(room.roomCode)) return;
        this.scheduleBots(room);
      }, 300);
      existing.push(wakeTimer);
      this.botTimers.set(room.roomCode, existing);
    }
  }

  private refreshSpeechMaxWaitTimer(room: Room, gate: SpeechGateState): void {
    if (gate.maxWaitTimer) clearTimeout(gate.maxWaitTimer);
    gate.maxWaitTimer = setTimeout(() => {
      gate.maxWaitTimer = null;
      if (!this.rooms.has(room.roomCode)) return;
      gate.speaking = false;
      gate.awaitingSpeechStart = false;
      this.flushAfterSpeech(room);
    }, 38_000);
  }

  private armSpeechGateForPhase(room: Room): void {
    if (!SPOKEN_PHASES.has(room.phase) || !this.hasConnectedDisplay(room.roomCode)) return;
    const gate = this.getSpeechGate(room.roomCode);
    if (!gate.displayVoiceEnabled) return;

    if (gate.startGraceTimer) {
      clearTimeout(gate.startGraceTimer);
      gate.startGraceTimer = null;
    }
    gate.awaitingSpeechStart = true;
    gate.pendingAdvance = false;
    gate.startGraceTimer = setTimeout(() => {
      gate.startGraceTimer = null;
      if (!this.rooms.has(room.roomCode)) return;
      if (!gate.speaking) {
        gate.awaitingSpeechStart = false;
        this.flushAfterSpeech(room);
      }
    }, 2200);
    this.refreshSpeechMaxWaitTimer(room, gate);
  }

  private clearRoomTimers(roomCode: string): void {
    const pt = this.phaseTimers.get(roomCode);
    if (pt) {
      clearTimeout(pt);
      this.phaseTimers.delete(roomCode);
    }
    const tt = this.transitionTimers.get(roomCode);
    if (tt) {
      clearTimeout(tt);
      this.transitionTimers.delete(roomCode);
    }
    this.clearBotTimers(roomCode);
    this.resetSpeechGate(roomCode, true);
  }

  private clearBotTimers(roomCode: string): void {
    const bts = this.botTimers.get(roomCode);
    if (bts) {
      bts.forEach((t) => clearTimeout(t));
      this.botTimers.delete(roomCode);
    }
  }

  private reportGameFinished(room: Room): void {
    if (room.phase !== 'game_over' || !room.winner) return;
    const cb = this.callbacks.get(room.roomCode);
    if (!cb) return;
    const matchKey = `${room.roomCode}:${room.createdAt}:${cb.matchSeq}`;
    if (cb.reportedMatchKeys.has(matchKey)) return;
    cb.reportedMatchKeys.add(matchKey);

    const awardsByPlayer = new Map<string, Array<{ id: string; title: string; emoji: string }>>();
    for (const a of room.awards) {
      const list = awardsByPlayer.get(a.winnerPlayerId) || [];
      list.push({ id: a.id, title: a.title, emoji: a.emoji });
      awardsByPlayer.set(a.winnerPlayerId, list);
    }

    const rankings: GameMatchRanking[] = room.players
      .filter((p) => !p.isBot)
      .map((p) => {
        const won =
          (room.winner === 'katiller' && p.role === 'katil') ||
          (room.winner === 'soytari' && p.role === 'soytari') ||
          (room.winner === 'koyluler' && p.role !== 'katil' && p.role !== 'soytari');
        return {
          playerId: p.id,
          rank: won ? 1 : p.alive ? 2 : 3,
          won,
          awards: awardsByPlayer.get(p.id) || [],
        };
      });

    const winnerLabel =
      room.winner === 'katiller'
        ? 'Katiller Kazandı'
        : room.winner === 'soytari'
          ? 'Soytarı Kazandı'
          : 'Köylüler Kazandı';

    cb.onGameFinished({
      gameId: 'hirsizvar',
      matchId: `hv_${room.roomCode}_${cb.matchSeq++}_${Date.now()}`,
      summaryTitle: `Hırsız Var — ${winnerLabel}`,
      completedAt: Date.now(),
      rankings,
    });
  }

  private broadcastRoom(room: Room): void {
    const socketsInRoom = this.nsp.adapter.rooms.get(room.roomCode);
    if (!socketsInRoom) return;

    const displaySnap = buildDisplaySnapshot(room);

    for (const sid of socketsInRoom) {
      const s = this.nsp.sockets.get(sid);
      if (!s) continue;
      const data = this.getSocketData(s);
      if (data.isDisplay) {
        s.emit('display:state', displaySnap);
        continue;
      }
      const viewerId = data.actingPlayerId;
      if (!viewerId) continue;
      const isHost = this.isHostSocket(room, s);
      s.emit('game:state', buildPlayerSnapshot(room, viewerId, { isOriginalHost: isHost }));
    }
  }

  private emitEffect(roomCode: string, effect: GameEventEffect, onlyPlayerId?: string): void {
    if (onlyPlayerId) {
      const socketsInRoom = this.nsp.adapter.rooms.get(roomCode);
      if (!socketsInRoom) return;
      for (const sid of socketsInRoom) {
        const s = this.nsp.sockets.get(sid);
        if (s && this.getSocketData(s).actingPlayerId === onlyPlayerId) {
          s.emit('game:effect', { effect });
        }
      }
      return;
    }
    this.nsp.to(roomCode).emit('game:effect', { effect });
  }

  private emitToast(roomCode: string, message: string, kind: 'info' | 'success' | 'warning' = 'info'): void {
    this.nsp.to(roomCode).emit('game:toast', { message, kind });
  }

  private isHostSocket(room: Room, socket: Socket): boolean {
    const data = this.getSocketData(socket);
    if (data.isDisplay) return true;
    if (
      this.ctx.hostAuth.isAuthorizedHost(room.roomCode, {
        playerId: data.actingPlayerId || data.originalHostId,
        pin: data.pin,
        isTv: data.isDisplay,
      })
    ) {
      return true;
    }
    if (data.originalHostId && data.originalHostId === room.originalHostId) return true;
    const acting = room.players.find((p) => p.id === data.actingPlayerId);
    return Boolean(acting?.isHost);
  }

  private findControlledBotIds(room: Room): Set<string> {
    const controlled = new Set<string>();
    const socketsInRoom = this.nsp.adapter.rooms.get(room.roomCode);
    if (!socketsInRoom) return controlled;
    for (const sid of socketsInRoom) {
      const s = this.nsp.sockets.get(sid);
      if (!s) continue;
      const id = this.getSocketData(s).actingPlayerId;
      if (id) controlled.add(id);
    }
    return controlled;
  }

  private schedulePhaseTimer(room: Room): void {
    const existing = this.phaseTimers.get(room.roomCode);
    if (existing) {
      clearTimeout(existing);
      this.phaseTimers.delete(room.roomCode);
    }
    if (!room.phaseEndsAt) return;
    const delay = Math.max(200, room.phaseEndsAt - Date.now());
    const timer = setTimeout(() => {
      if (this.isSpeechBlocking(room.roomCode)) {
        this.getSpeechGate(room.roomCode).pendingAdvance = true;
        return;
      }
      this.advancePhase(room);
    }, delay);
    this.phaseTimers.set(room.roomCode, timer);
  }

  private scheduleQuickAdvance(room: Room, delayMs = 650): void {
    if (this.transitionTimers.has(room.roomCode)) return;
    const timer = setTimeout(() => {
      this.transitionTimers.delete(room.roomCode);
      if (this.isSpeechBlocking(room.roomCode)) {
        this.getSpeechGate(room.roomCode).pendingAdvance = true;
        return;
      }
      this.advancePhase(room);
    }, delayMs);
    this.transitionTimers.set(room.roomCode, timer);
  }

  private scheduleBots(room: Room): void {
    this.clearBotTimers(room.roomCode);
    if (!room.players.some((p) => p.isBot)) return;
    if (this.isSpeechBlocking(room.roomCode)) {
      this.getSpeechGate(room.roomCode).pendingBots = true;
      return;
    }

    const timers: NodeJS.Timeout[] = [];
    const isFast = room.simulationSpeed === 'fast';
    const minDelay = isFast ? 350 : 1200;
    const span = isFast ? 900 : 4500;

    for (const player of room.players) {
      if (!player.isBot) continue;
      const delay = minDelay + Math.floor(Math.random() * span);

      const t = setTimeout(() => {
        if (!this.rooms.has(room.roomCode)) return;
        const controlled = this.findControlledBotIds(room);
        if (controlled.has(player.id)) return;

        if (room.phase === 'role_reveal') {
          const res = performBotDiscussionAction(room, player);
          if (res.readied) {
            this.broadcastRoom(room);
            if (room.players.every((p) => p.ready)) this.scheduleQuickAdvance(room, 450);
          }
        } else if (room.phase === 'night') {
          const changed = performBotNightAction(room, player);
          if (changed) {
            this.broadcastRoom(room);
            if (areAllNightActionsLocked(room)) this.scheduleQuickAdvance(room, 650);
          }
        } else if (room.phase === 'day_discussion') {
          const res = performBotDiscussionAction(room, player);
          if (res.revealedMayor) {
            this.emitEffect(room.roomCode, 'mayor');
            this.emitToast(room.roomCode, `👑 ${player.name} Başkanlığını ilan etti!`, 'warning');
          }
          if (res.revealedMayor || res.readied) {
            this.broadcastRoom(room);
            if (room.players.filter((p) => p.alive).every((p) => p.ready)) this.scheduleQuickAdvance(room, 450);
          }
        } else if (room.phase === 'day_voting') {
          const changed = performBotVote(room, player);
          if (changed) {
            this.broadcastRoom(room);
            if (room.players.filter((p) => p.alive).every((p) => p.voteTarget !== null)) {
              this.scheduleQuickAdvance(room, 650);
            }
          }
        } else if (room.phase === 'day_defense') {
          const changed = performBotDefenseVerdict(room, player);
          if (changed) {
            this.broadcastRoom(room);
            const eligible = room.players.filter((p) => p.alive && p.id !== room.defenseAccusedId);
            if (eligible.every((p) => p.defenseVerdict !== null)) this.scheduleQuickAdvance(room, 650);
          }
        }
      }, delay);

      timers.push(t);
    }

    this.botTimers.set(room.roomCode, timers);
  }

  private triggerOracleForRoom(room: Room, force = false): { ok: boolean; error?: string } {
    const now = Date.now();
    if (room.phase !== 'day_discussion') {
      return { ok: false, error: 'Köy Kahini sadece gündüz tartışmasında konuşabilir.' };
    }
    if (room.oracleLoading) return { ok: false, error: 'Köy Kahini şu an kehanet hazırlıyor...' };
    if (force && room.lastOracleAt > 0 && now - room.lastOracleAt < 10_000) {
      const left = Math.ceil((10_000 - (now - room.lastOracleAt)) / 1000);
      return { ok: false, error: `Yeni kehanet için ${left}sn bekle.` };
    }

    const targetRound = room.round;
    room.oracleLoading = true;
    room.lastOracleAt = now;
    this.broadcastRoom(room);

    void generateOracleComment(room)
      .then(({ text, isAi }) => {
        if (
          !this.rooms.has(room.roomCode) ||
          room.round !== targetRound ||
          (room.phase !== 'day_discussion' && room.phase !== 'day_voting')
        ) {
          room.oracleLoading = false;
          return;
        }
        room.oracleComment = { id: createId(), round: room.round, text, isAi, timestamp: Date.now() };
        room.oracleLoading = false;
        room.whispers.push({ id: createId(), round: room.round, text, fromGhost: false, fromOracle: true, timestamp: Date.now() });
        if (room.whispers.length > 15) room.whispers = room.whispers.slice(-15);
        this.emitToast(room.roomCode, `🔮 Köy Kahini: "${text}"`, 'warning');
        this.broadcastRoom(room);
      })
      .catch(() => {
        room.oracleLoading = false;
        this.broadcastRoom(room);
      });

    return { ok: true };
  }

  private triggerNewspaperForRoom(room: Room): void {
    if (room.phase !== 'game_over' || room.newspaperLoading) return;
    const gameCreatedAt = room.createdAt;
    const winRound = room.round;
    room.newspaperLoading = true;
    this.broadcastRoom(room);

    void generateVillageNewspaper(room)
      .then((paper) => {
        if (!this.rooms.has(room.roomCode) || room.phase !== 'game_over' || room.createdAt !== gameCreatedAt || room.round !== winRound) {
          room.newspaperLoading = false;
          return;
        }
        room.newspaper = paper;
        room.newspaperLoading = false;
        this.broadcastRoom(room);
      })
      .catch(() => {
        room.newspaperLoading = false;
        this.broadcastRoom(room);
      });
  }

  private advancePhase(room: Room): void {
    const pt = this.phaseTimers.get(room.roomCode);
    if (pt) {
      clearTimeout(pt);
      this.phaseTimers.delete(room.roomCode);
    }
    const tt = this.transitionTimers.get(room.roomCode);
    if (tt) {
      clearTimeout(tt);
      this.transitionTimers.delete(room.roomCode);
    }
    this.clearBotTimers(room.roomCode);

    if (room.phase === 'role_reveal') {
      enterNight(room, false);
      this.emitEffect(room.roomCode, 'night_fall');
    } else if (room.phase === 'night') {
      const outcome = resolveNight(room);
      for (const fx of outcome.effects) this.emitEffect(room.roomCode, fx);
      if (outcome.blockedPlayerId) this.emitEffect(room.roomCode, 'blocked', outcome.blockedPlayerId);
      if (outcome.phaseChangedTo === 'game_over') {
        this.reportGameFinished(room);
        this.triggerNewspaperForRoom(room);
      }
    } else if (room.phase === 'morning_report') {
      enterDayDiscussion(room);
      this.emitEffect(room.roomCode, 'dawn');
      this.triggerOracleForRoom(room, false);
    } else if (room.phase === 'day_discussion') {
      enterDayVoting(room);
    } else if (room.phase === 'day_voting') {
      const outcome = resolveVoting(room);
      for (const fx of outcome.effects) this.emitEffect(room.roomCode, fx);
    } else if (room.phase === 'day_defense') {
      const outcome = resolveDefense(room);
      for (const fx of outcome.effects) this.emitEffect(room.roomCode, fx);
      if (outcome.phaseChangedTo === 'game_over') {
        this.reportGameFinished(room);
        this.triggerNewspaperForRoom(room);
      }
    } else if (room.phase === 'vote_result') {
      enterNight(room, true);
      this.emitEffect(room.roomCode, 'night_fall');
    } else {
      this.broadcastRoom(room);
      return;
    }

    this.armSpeechGateForPhase(room);
    this.schedulePhaseTimer(room);
    this.scheduleBots(room);
    this.broadcastRoom(room);
  }

  private getRoomForSocket(socket: Socket): { room: Room; playerId: string } | null {
    const data = this.getSocketData(socket);
    if (!data.roomCode || !data.actingPlayerId) return null;
    const room = this.rooms.get(data.roomCode);
    if (!room) return null;
    return { room, playerId: data.actingPlayerId };
  }

  private getHostRoomForSocket(socket: Socket): { room: Room; playerId: string | null; isDisplay: boolean } | null {
    const data = this.getSocketData(socket);
    if (!data.roomCode) return null;
    const room = this.rooms.get(data.roomCode);
    if (!room || !this.isHostSocket(room, socket)) return null;
    return { room, playerId: data.actingPlayerId ?? null, isDisplay: Boolean(data.isDisplay) };
  }

  private handleConnection(socket: Socket): void {
    const auth = (socket.handshake.auth || {}) as { roomCode?: string; pin?: string; playerId?: string; mode?: string };
    const data = this.getSocketData(socket);
    if (auth.pin) data.pin = String(auth.pin);

    socket.on('display:attach', (payload: { roomCode: string; pin?: string }, ack?: (res: AckResult<{ roomCode: string }>) => void) => {
      const code = (payload?.roomCode ?? '').trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) return ack?.({ ok: false, error: `"${code}" kodlu oda bulunamadı.` });
      const pin = String(payload?.pin || data.pin || '').trim();
      if (!this.ctx.hostAuth.isAuthorizedHost(code, { pin })) {
        return ack?.({ ok: false, error: 'Yetkisiz TV bağlantısı.' });
      }
      room.hasDisplayHost = true;
      if (data.roomCode && data.roomCode !== code) socket.leave(data.roomCode);
      data.roomCode = code;
      data.isDisplay = true;
      data.pin = pin;
      data.actingPlayerId = undefined;
      socket.join(code);
      ack?.({ ok: true, data: { roomCode: code } });
      this.broadcastRoom(room);
    });

    socket.on('display:start_sim_8', (payload: { autoStart?: boolean } | undefined, ack?: (res: AckResult) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Yetkisiz veya oda bulunamadı.' });
      if (ctx.room.phase !== 'lobby') return ack?.({ ok: false, error: 'Simülasyon sadece lobiden başlatılabilir.' });
      fillWithBots(ctx.room, 8);
      ctx.room.simulationMode = true;
      ctx.room.simulationSpeed = 'fast';
      if (payload?.autoStart) {
        const res = startGame(ctx.room);
        if (!res.ok) return ack?.(res);
        this.clearRoomTimers(ctx.room.roomCode);
        this.emitEffect(ctx.room.roomCode, 'fireworks');
        this.armSpeechGateForPhase(ctx.room);
        this.schedulePhaseTimer(ctx.room);
        this.scheduleBots(ctx.room);
      }
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on(
      'room:join',
      (
        payload: { roomCode: string; name?: string; avatar?: Partial<AvatarConfig>; playerId?: string },
        ack?: (res: AckResult<{ roomCode: string; playerId: string; reconnected: boolean }>) => void,
      ) => {
        const code = (payload?.roomCode ?? '').trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) return ack?.({ ok: false, error: `"${code}" kodlu oda bulunamadı.` });
        const joined = joinOrReconnectPlayer(room, {
          name: payload?.name,
          avatar: payload?.avatar,
          playerId: payload?.playerId,
        });
        if (!joined.ok) return ack?.({ ok: false, error: joined.error });
        data.roomCode = code;
        data.actingPlayerId = joined.player.id;
        const isRemote = this.ctx.hostAuth.getRemoteHostIds(code).has(joined.player.id);
        joined.player.isHost = isRemote;
        data.originalHostId = isRemote ? joined.player.id : undefined;
        socket.join(code);
        ack?.({ ok: true, data: { roomCode: code, playerId: joined.player.id, reconnected: joined.reconnected } });
        this.broadcastRoom(room);
      },
    );

    socket.on('player:update_avatar', (payload: { avatar: Partial<AvatarConfig> }, ack?: (res: AckResult) => void) => {
      const ctx = this.getRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Odada değilsin.' });
      const res = updatePlayerAvatar(ctx.room, ctx.playerId, payload.avatar);
      if (!res.ok) return ack?.(res);
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('lobby:fill_bots', (payload: { targetCount?: number }, ack?: (res: AckResult<{ added: number }>) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Sadece oda sahibi bot ekleyebilir.' });
      const res = fillWithBots(ctx.room, payload?.targetCount ?? 8);
      if (!res.ok) return ack?.(res);
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true, data: { added: res.added } });
    });

    socket.on('lobby:clear_bots', (ack?: (res: AckResult) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Sadece oda sahibi botları temizleyebilir.' });
      const res = removeBots(ctx.room);
      if (!res.ok) return ack?.(res);
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('lobby:set_surprise_events', (payload: { enabled: boolean }, ack?: (res: AckResult) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Sadece oda sahibi bu ayarı değiştirebilir.' });
      const res = setSurpriseEventsEnabled(ctx.room, Boolean(payload?.enabled));
      if (!res.ok) return ack?.(res);
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('game:set_last_will', (payload: { text: string }, ack?: (res: AckResult) => void) => {
      const ctx = this.getRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Odada değilsin.' });
      const res = setLastWill(ctx.room, ctx.playerId, payload?.text ?? '');
      if (!res.ok) return ack?.(res);
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('game:send_whisper', (payload: { text: string }, ack?: (res: AckResult) => void) => {
      const ctx = this.getRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Odada değilsin.' });
      const res = sendWhisper(ctx.room, ctx.playerId, payload?.text ?? '');
      if (!res.ok) return ack?.(res);
      this.emitToast(
        ctx.room.roomCode,
        res.message.fromGhost ? `👻 Hayaletten Fısıltı: "${res.message.text}"` : `🗣️ Köy Dedikodusu: "${res.message.text}"`,
        'info',
      );
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('game:ghost_guess', (payload: { targetId: string }, ack?: (res: AckResult) => void) => {
      const ctx = this.getRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Odada değilsin.' });
      const res = setGhostGuess(ctx.room, ctx.playerId, payload?.targetId ?? '');
      if (!res.ok) return ack?.(res);
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('game:ghost_boo', (ack?: (res: AckResult<{ cooldownUntil: number }>) => void) => {
      const ctx = this.getRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Odada değilsin.' });
      const res = triggerGhostBoo(ctx.room, ctx.playerId);
      if (!res.ok) return ack?.(res);
      this.nsp.to(ctx.room.roomCode).emit('game:ghost_boo', { playerId: res.player.id, playerName: res.player.name });
      this.emitEffect(ctx.room.roomCode, 'ghost_boo');
      this.emitToast(ctx.room.roomCode, `👻 ${res.player.name} hayaleti "Bööö!" yaptı!`, 'info');
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true, data: { cooldownUntil: res.cooldownUntil } });
    });

    socket.on('game:accuse', (payload: { targetId: string | null }, ack?: (res: AckResult) => void) => {
      const ctx = this.getRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Odada değilsin.' });
      const res = submitAccusation(ctx.room, ctx.playerId, payload?.targetId ?? null);
      if (!res.ok) return ack?.(res);
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('game:defense_verdict', (payload: { verdict: DefenseVerdict }, ack?: (res: AckResult) => void) => {
      const ctx = this.getRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Odada değilsin.' });
      const res = submitDefenseVerdict(ctx.room, ctx.playerId, payload?.verdict);
      if (!res.ok) return ack?.(res);
      this.broadcastRoom(ctx.room);
      if (res.allVoted) this.scheduleQuickAdvance(ctx.room, 650);
      ack?.({ ok: true });
    });

    socket.on('ai:ask_oracle', (ack?: (res: AckResult) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Sadece moderatör Köy Kahini çağırabilir.' });
      const res = this.triggerOracleForRoom(ctx.room, true);
      ack?.(res);
    });

    socket.on('ai:regenerate_newspaper', (ack?: (res: AckResult) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Sadece moderatör yeni gazete basabilir.' });
      if (ctx.room.phase !== 'game_over') return ack?.({ ok: false, error: 'Köy Gazetesi oyun sonunda basılır.' });
      this.triggerNewspaperForRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('game:start', (ack?: (res: AckResult) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Sadece oda sahibi oyunu başlatabilir.' });
      const res = startGame(ctx.room);
      if (!res.ok) return ack?.(res);
      this.clearRoomTimers(ctx.room.roomCode);
      this.emitEffect(ctx.room.roomCode, 'fireworks');
      this.armSpeechGateForPhase(ctx.room);
      this.schedulePhaseTimer(ctx.room);
      this.scheduleBots(ctx.room);
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('game:reset_lobby', (ack?: (res: AckResult) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Sadece oda sahibi yeni oyun başlatabilir.' });
      this.clearRoomTimers(ctx.room.roomCode);
      resetToLobby(ctx.room);
      if (!data.isDisplay && data.originalHostId) data.actingPlayerId = data.originalHostId;
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('game:extend_timer', (payload: { seconds?: number }, ack?: (res: AckResult) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Sadece oda sahibi süreyi uzatabilir.' });
      if (!ctx.room.phaseEndsAt) return ack?.({ ok: false, error: 'Bu fazda zamanlayıcı yok.' });
      const addMs = Math.max(5, Math.min(120, payload?.seconds ?? 30)) * 1000;
      ctx.room.phaseEndsAt = Math.max(Date.now() + 5000, ctx.room.phaseEndsAt) + addMs;
      this.schedulePhaseTimer(ctx.room);
      this.emitToast(ctx.room.roomCode, `Süre +${Math.round(addMs / 1000)}sn uzatıldı.`, 'info');
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('game:skip_phase', (ack?: (res: AckResult) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Sadece oda sahibi fazı geçebilir.' });
      if (ctx.room.phase === 'lobby' || ctx.room.phase === 'game_over') return ack?.({ ok: false, error: 'Bu faz atlanamaz.' });
      this.resetSpeechGate(ctx.room.roomCode, true);
      this.advancePhase(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('game:ready', (payload: { ready?: boolean }, ack?: (res: AckResult) => void) => {
      const ctx = this.getRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Odada değilsin.' });
      const res = setPlayerReady(ctx.room, ctx.playerId, payload?.ready ?? true);
      if (!res.ok) return ack?.(res);
      this.broadcastRoom(ctx.room);
      if (res.allReady) this.scheduleQuickAdvance(ctx.room, 450);
      ack?.({ ok: true });
    });

    socket.on('game:night_action', (payload: { targetId: string | null; lock?: boolean }, ack?: (res: AckResult) => void) => {
      const ctx = this.getRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Odada değilsin.' });
      const res = submitNightAction(ctx.room, ctx.playerId, payload?.targetId ?? null, payload?.lock ?? true);
      if (!res.ok) return ack?.(res);
      this.broadcastRoom(ctx.room);
      if (res.allLocked) this.scheduleQuickAdvance(ctx.room, 650);
      ack?.({ ok: true });
    });

    socket.on('game:mayor_reveal', (ack?: (res: AckResult) => void) => {
      const ctx = this.getRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Odada değilsin.' });
      const res = revealMayor(ctx.room, ctx.playerId);
      if (!res.ok) return ack?.(res);
      this.emitEffect(ctx.room.roomCode, 'mayor');
      this.emitToast(ctx.room.roomCode, `👑 ${res.player.name} Başkanlığını ilan etti! Oyu artık 2 sayılacak.`, 'warning');
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('game:vote', (payload: { targetId: string }, ack?: (res: AckResult) => void) => {
      const ctx = this.getRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Odada değilsin.' });
      const res = submitVote(ctx.room, ctx.playerId, payload.targetId);
      if (!res.ok) return ack?.(res);
      this.broadcastRoom(ctx.room);
      if (res.allVoted) this.scheduleQuickAdvance(ctx.room, 650);
      ack?.({ ok: true });
    });

    socket.on('sim:set_speed', (payload: { speed: 'normal' | 'fast' }, ack?: (res: AckResult) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Yetkisiz.' });
      ctx.room.simulationSpeed = payload.speed === 'fast' ? 'fast' : 'normal';
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('sim:set_reveal', (payload: { revealAll: boolean }, ack?: (res: AckResult) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx || !ctx.room.simulationMode) return ack?.({ ok: false, error: 'Kullanılamıyor.' });
      ctx.room.simulationRevealAll = Boolean(payload.revealAll);
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('sim:run_bots_now', (ack?: (res: AckResult) => void) => {
      const ctx = this.getHostRoomForSocket(socket);
      if (!ctx || !ctx.room.simulationMode) return ack?.({ ok: false, error: 'Kullanılamıyor.' });
      const { mayorRevealedIds, changed } = runAllBotsForCurrentPhase(ctx.room, ctx.playerId);
      for (const id of mayorRevealedIds) {
        const p = ctx.room.players.find((pl) => pl.id === id);
        if (p) {
          this.emitEffect(ctx.room.roomCode, 'mayor');
          this.emitToast(ctx.room.roomCode, `👑 ${p.name} Başkanlığını ilan etti!`, 'warning');
        }
      }
      if (changed) {
        this.broadcastRoom(ctx.room);
        if (ctx.room.phase === 'role_reveal' && ctx.room.players.every((p) => p.ready)) this.scheduleQuickAdvance(ctx.room, 400);
        else if (ctx.room.phase === 'night' && areAllNightActionsLocked(ctx.room)) this.scheduleQuickAdvance(ctx.room, 450);
        else if (ctx.room.phase === 'day_discussion' && ctx.room.players.filter((p) => p.alive).every((p) => p.ready)) this.scheduleQuickAdvance(ctx.room, 400);
        else if (ctx.room.phase === 'day_voting' && ctx.room.players.filter((p) => p.alive).every((p) => p.voteTarget !== null)) this.scheduleQuickAdvance(ctx.room, 450);
        else if (ctx.room.phase === 'day_defense' && ctx.room.players.filter((p) => p.alive && p.id !== ctx.room.defenseAccusedId).every((p) => p.defenseVerdict !== null)) this.scheduleQuickAdvance(ctx.room, 450);
      }
      ack?.({ ok: true });
    });

    socket.on('sim:switch_player', (payload: { targetPlayerId: string }, ack?: (res: AckResult) => void) => {
      const ctx = this.getRoomForSocket(socket);
      if (!ctx) return ack?.({ ok: false, error: 'Odada değilsin.' });
      if (!this.isHostSocket(ctx.room, socket) || !ctx.room.simulationMode) return ack?.({ ok: false, error: 'Yetkisiz.' });
      const target = ctx.room.players.find((p) => p.id === payload.targetPlayerId);
      if (!target) return ack?.({ ok: false, error: 'Hedef oyuncu bulunamadı.' });
      data.actingPlayerId = target.id;
      addHistory(ctx.room, 'info', `Simülasyon görünümü ${target.name} olarak değiştirildi.`);
      this.broadcastRoom(ctx.room);
      ack?.({ ok: true });
    });

    socket.on('display:speech_status', (payload: { speaking?: boolean; voiceEnabled?: boolean }) => {
      if (!data.isDisplay || !data.roomCode) return;
      const room = this.rooms.get(data.roomCode);
      if (!room) return;
      const gate = this.getSpeechGate(data.roomCode);
      if (typeof payload?.voiceEnabled === 'boolean') gate.displayVoiceEnabled = payload.voiceEnabled;
      if (Boolean(payload?.speaking) && gate.displayVoiceEnabled) {
        gate.speaking = true;
        gate.awaitingSpeechStart = false;
        if (gate.startGraceTimer) {
          clearTimeout(gate.startGraceTimer);
          gate.startGraceTimer = null;
        }
        this.refreshSpeechMaxWaitTimer(room, gate);
      } else {
        gate.speaking = false;
        gate.awaitingSpeechStart = false;
        this.clearSpeechGateTimers(gate);
        this.flushAfterSpeech(room);
      }
    });

    socket.on('disconnect', () => {
      if (data.isDisplay) {
        if (data.roomCode && !this.hasConnectedDisplay(data.roomCode, socket.id)) {
          const gate = this.speechGates.get(data.roomCode);
          if (gate) {
            gate.displayVoiceEnabled = false;
            gate.speaking = false;
            gate.awaitingSpeechStart = false;
            this.clearSpeechGateTimers(gate);
          }
          const room = this.rooms.get(data.roomCode);
          if (room) this.flushAfterSpeech(room);
        }
        return;
      }
      if (!data.roomCode || !data.actingPlayerId) return;
      const room = this.rooms.get(data.roomCode);
      if (!room) return;
      disconnectPlayer(room, data.actingPlayerId);
      this.broadcastRoom(room);
    });
  }
}

export const hirsizvarPlugin = new HirsizvarPlugin();
export type { Server };
