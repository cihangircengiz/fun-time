import crypto from 'node:crypto';
import type { Namespace, Socket } from 'socket.io';
import type {
  GameInitOptions,
  GameMatchRanking,
  GameMatchResult,
  GamePluginContext,
  HubPlayer,
  ServerGamePlugin,
} from '@fun-time/shared';
import { REACTION_TYPES } from '../shared/constants.js';
import {
  addBots,
  addCard,
  buildPublicState,
  buildRoastContext,
  bumpPartyStat,
  callTotemNumber,
  clearBots,
  createInitialState,
  deleteLedgerRound,
  drawNextNumber,
  newRound,
  removeCard,
  resetNightLedger,
  resumeAfterCelebration,
  setOraclePrediction,
  setPlayerConnected,
  setPlayerNextRoundChoice,
  setRoundAiRhymes,
  startNextRoundDirect,
  startRound,
  updateCard,
  updateSettings,
  upsertPlayer,
} from './gameEngine.js';
import {
  generateAiCommentary,
  generateAiRhymesBatch,
  generateAiRoast,
} from './aiParty.js';

const CINKO_AUTO_RESUME_MS = Math.max(200, Number(process.env.CINKO_AUTO_RESUME_MS || 15000));
const MAX_SPEECH_HOLD_MS = 10000;
const VALID_REACTIONS = new Set(REACTION_TYPES.map((r) => r.id));

interface TombalakRoomRuntime {
  roomCode: string;
  state: ReturnType<typeof createInitialState>;
  autoDrawTimer: NodeJS.Timeout | null;
  autoDrawDeadline: number | null;
  celebrationResumeTimer: NodeJS.Timeout | null;
  celebrationResumeDeadline: number | null;
  hostSpeechActive: boolean;
  hostSpeechSocketId: string | null;
  hostSpeechSafetyTimer: NodeJS.Timeout | null;
  pendingAutoDrawAfterSpeech: boolean;
  postSpeechDrawTimer: NodeJS.Timeout | null;
  aiPrefetching: boolean;
  lastReactionBySocket: Map<string, number>;
  lastRoastBySocket: Map<string, number>;
  onGameFinished: (result: GameMatchResult) => void;
  matchSeq: number;
  reportedRounds: Set<number>;
}

function getAiConfigFromEnv() {
  return {
    apiKey: (process.env.NVIDIA_API_KEY || '').trim(),
    baseUrl: (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').trim().replace(/\/+$/, ''),
    model: (process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b').trim(),
  };
}

class TombalakPlugin implements ServerGamePlugin {
  id = 'tombalak' as const;
  namespace = '/game/tombalak';

  private ctx!: GamePluginContext;
  private nsp!: Namespace;
  private rooms = new Map<string, TombalakRoomRuntime>();

  register(ctx: GamePluginContext): void {
    this.ctx = ctx;
    this.nsp = ctx.io.of(this.namespace);
    this.nsp.on('connection', (socket) => this.handleConnection(socket));
  }

  initRoom(roomCode: string, players: HubPlayer[], opts: GameInitOptions): void {
    const code = roomCode.toUpperCase();
    this.destroyRoom(code);

    const state = createInitialState();
    for (const hp of players) {
      upsertPlayer(state, hp.playerId, hp.name, hp.avatar);
      setPlayerConnected(state, hp.playerId, hp.connected);
    }

    const rt: TombalakRoomRuntime = {
      roomCode: code,
      state,
      autoDrawTimer: null,
      autoDrawDeadline: null,
      celebrationResumeTimer: null,
      celebrationResumeDeadline: null,
      hostSpeechActive: false,
      hostSpeechSocketId: null,
      hostSpeechSafetyTimer: null,
      pendingAutoDrawAfterSpeech: false,
      postSpeechDrawTimer: null,
      aiPrefetching: false,
      lastReactionBySocket: new Map(),
      lastRoastBySocket: new Map(),
      onGameFinished: opts.onGameFinished,
      matchSeq: 1,
      reportedRounds: new Set(),
    };
    this.rooms.set(code, rt);
    this.emitState(rt);
  }

  destroyRoom(roomCode: string): void {
    const code = roomCode.toUpperCase();
    const rt = this.rooms.get(code);
    if (!rt) return;
    this.stopAutoDrawTimer(rt);
    this.clearCelebrationResumeTimer(rt);
    this.clearHostSpeechHold(rt, false);
    this.rooms.delete(code);
  }

  private emitState(rt: TombalakRoomRuntime): void {
    this.nsp.to(rt.roomCode).emit('game:state', {
      ...buildPublicState(rt.state),
      autoDrawDeadline: rt.autoDrawDeadline,
      celebrationResumeDeadline: rt.celebrationResumeDeadline,
      photoCount: 0,
    });
  }

  private stopAutoDrawTimer(rt: TombalakRoomRuntime): void {
    if (rt.autoDrawTimer) {
      clearTimeout(rt.autoDrawTimer);
      rt.autoDrawTimer = null;
    }
    if (rt.postSpeechDrawTimer) {
      clearTimeout(rt.postSpeechDrawTimer);
      rt.postSpeechDrawTimer = null;
    }
    rt.pendingAutoDrawAfterSpeech = false;
    rt.autoDrawDeadline = null;
    rt.state.autoDrawActive = false;
  }

  private clearCelebrationResumeTimer(rt: TombalakRoomRuntime): void {
    if (rt.celebrationResumeTimer) {
      clearTimeout(rt.celebrationResumeTimer);
      rt.celebrationResumeTimer = null;
    }
    rt.celebrationResumeDeadline = null;
  }

  private clearHostSpeechHold(rt: TombalakRoomRuntime, flushPending: boolean): void {
    rt.hostSpeechActive = false;
    rt.hostSpeechSocketId = null;
    if (rt.hostSpeechSafetyTimer) {
      clearTimeout(rt.hostSpeechSafetyTimer);
      rt.hostSpeechSafetyTimer = null;
    }
    if (flushPending && rt.pendingAutoDrawAfterSpeech) {
      rt.pendingAutoDrawAfterSpeech = false;
      if (rt.state.phase === 'playing' && rt.state.autoDrawActive && !rt.postSpeechDrawTimer) {
        rt.postSpeechDrawTimer = setTimeout(() => {
          rt.postSpeechDrawTimer = null;
          if (rt.state.phase === 'playing' && rt.state.autoDrawActive) {
            this.performDraw(rt);
          }
        }, 700);
      }
    }
  }

  private scheduleNextAutoDraw(rt: TombalakRoomRuntime): void {
    if (rt.autoDrawTimer) {
      clearTimeout(rt.autoDrawTimer);
      rt.autoDrawTimer = null;
    }
    const sec = Math.max(2, Math.min(30, Number(rt.state.settings.autoDrawIntervalSec || 6)));
    rt.autoDrawDeadline = Date.now() + sec * 1000;
    rt.state.autoDrawActive = true;
    rt.autoDrawTimer = setTimeout(() => {
      rt.autoDrawTimer = null;
      rt.autoDrawDeadline = null;
      if (rt.state.phase !== 'playing' || !rt.state.autoDrawActive) return;
      if (rt.hostSpeechActive) {
        rt.pendingAutoDrawAfterSpeech = true;
        return;
      }
      this.performDraw(rt);
    }, sec * 1000);
  }

  private scheduleCelebrationAutoResume(rt: TombalakRoomRuntime): void {
    this.clearCelebrationResumeTimer(rt);
    rt.celebrationResumeDeadline = Date.now() + CINKO_AUTO_RESUME_MS;
    rt.celebrationResumeTimer = setTimeout(() => {
      rt.celebrationResumeTimer = null;
      rt.celebrationResumeDeadline = null;
      if (rt.state.phase === 'celebrating') {
        this.resumeFromCelebration(rt);
      }
    }, CINKO_AUTO_RESUME_MS);
  }

  private resumeFromCelebration(rt: TombalakRoomRuntime): void {
    this.clearCelebrationResumeTimer(rt);
    resumeAfterCelebration(rt.state);
    if (rt.state.phase === 'playing' && rt.state.settings.autoDrawEnabled) {
      this.scheduleNextAutoDraw(rt);
    }
    this.emitState(rt);
  }

  private maybePrefetchAiRhymes(rt: TombalakRoomRuntime): void {
    const aiCfg = getAiConfigFromEnv();
    if (!rt.state.settings.aiRhymesEnabled || !aiCfg.apiKey || rt.aiPrefetching) return;
    const remaining = (rt.state.bag as number[]).slice(-8).filter((n: number) => !(rt.state.aiRhymes as Record<string, string>)[String(n)]);
    if (remaining.length < 3) return;
    rt.aiPrefetching = true;
    const round = rt.state.roundNumber;
    const names = rt.state.players.filter((p: { isBot?: boolean }) => !p.isBot).map((p: { name: string }) => p.name);
    generateAiRhymesBatch({ numbers: remaining, playerNames: names, aiConfig: aiCfg })
      .then((map: Record<string, string>) => {
        if (this.rooms.get(rt.roomCode)?.state.roundNumber === round && map && Object.keys(map).length > 0) {
          setRoundAiRhymes(rt.state, map);
        }
      })
      .catch(() => {})
      .finally(() => {
        rt.aiPrefetching = false;
      });
  }

  private reportFinishedRound(rt: TombalakRoomRuntime): void {
    const round = rt.state.roundNumber;
    if (rt.reportedRounds.has(round)) return;
    rt.reportedRounds.add(round);

    const tombalaWinnerIds = new Set<string>((rt.state.winners.tombala?.entries || []).map((e: { playerId: string }) => e.playerId));
    const c2Ids = new Set<string>((rt.state.winners.cinko2?.entries || []).map((e: { playerId: string }) => e.playerId));
    const c1Ids = new Set<string>((rt.state.winners.cinko1?.entries || []).map((e: { playerId: string }) => e.playerId));

    const rankings: GameMatchRanking[] = rt.state.players
      .filter((p: { isBot?: boolean }) => !p.isBot)
      .map((p: { id: string }) => {
        const won = tombalaWinnerIds.has(p.id);
        const rank = won ? 1 : c2Ids.has(p.id) ? 2 : c1Ids.has(p.id) ? 3 : 4;
        const awards: Array<{ id: string; title: string; emoji: string }> = [];
        if (won && rt.state.isTulum) awards.push({ id: 'tulum', title: 'Tulum!', emoji: '🏆' });
        else if (c2Ids.has(p.id)) awards.push({ id: 'cinko2', title: '2. Çinko', emoji: '🥈' });
        else if (c1Ids.has(p.id)) awards.push({ id: 'cinko1', title: '1. Çinko', emoji: '🥉' });
        return { playerId: p.id, rank, won, awards };
      });

    const winnerNames = (rt.state.winners.tombala?.entries || []).map((e: { playerName: string }) => e.playerName).join(', ');
    rt.onGameFinished({
      gameId: 'tombalak',
      matchId: `tm_${rt.roomCode}_r${round}_${rt.matchSeq++}_${Date.now()}`,
      summaryTitle: `Tombalak ${round}. El — ${winnerNames || 'Bitti'}`,
      completedAt: Date.now(),
      rankings,
    });
  }

  private performDraw(rt: TombalakRoomRuntime) {
    const result = drawNextNumber(rt.state);
    if (!result || !result.drawn) return null;

    this.nsp.to(rt.roomCode).emit('game:drawn', {
      ...result,
      number: result.drawn.number,
      word: result.drawn.word,
      rhyme: result.drawn.rhyme,
      rhymeIsAi: result.drawn.rhymeIsAi,
    });

    const aiCfg = getAiConfigFromEnv();
    if (rt.state.settings.aiCommentaryEnabled && aiCfg.apiKey && result.commentaryContext) {
      const commentaryText = typeof result.commentary === 'string' ? result.commentary : result.commentary?.text || '';
      generateAiCommentary({
        context: result.commentaryContext,
        fallbackText: commentaryText,
        aiConfig: aiCfg,
      })
        .then((gen: { text: string; isAi?: boolean }) => {
          if (gen?.text) {
            this.nsp.to(rt.roomCode).emit('game:commentary', { text: gen.text, isAi: Boolean(gen.isAi) });
          }
        })
        .catch(() => {});
    }

    if (rt.state.phase === 'celebrating') {
      this.stopAutoDrawTimer(rt);
      this.scheduleCelebrationAutoResume(rt);
    } else if (rt.state.phase === 'finished') {
      this.stopAutoDrawTimer(rt);
      this.clearCelebrationResumeTimer(rt);
      this.reportFinishedRound(rt);
    } else if (rt.state.phase === 'playing' && rt.state.autoDrawActive) {
      this.scheduleNextAutoDraw(rt);
    }

    this.emitState(rt);
    this.maybePrefetchAiRhymes(rt);
    return result;
  }

  private isHost(socket: Socket, roomCode: string): boolean {
    const auth = (socket.handshake.auth || {}) as { playerId?: string; pin?: string };
    return this.ctx.hostAuth.isAuthorizedHost(roomCode, {
      isTv: Boolean(socket.data.isTv),
      playerId: socket.data.playerId || auth.playerId,
      pin: socket.data.pin || auth.pin,
    });
  }

  private handleConnection(socket: Socket): void {
    const auth = (socket.handshake.auth || {}) as {
      roomCode?: string;
      role?: string;
      mode?: string;
      playerId?: string;
      pin?: string;
    };
    const code = String(auth.roomCode || '').trim().toUpperCase();
    const rt = this.rooms.get(code);
    if (!rt) {
      socket.disconnect();
      return;
    }

    if (auth.playerId) socket.data.playerId = auth.playerId;
    if (auth.pin) socket.data.pin = auth.pin;
    if ((auth.role === 'tv' || auth.mode === 'tv') && this.ctx.hostAuth.isAuthorizedHost(code, { pin: auth.pin })) {
      socket.data.isTv = true;
    }
    socket.join(code);

    const reply = (cb: unknown, payload: unknown) => {
      if (typeof cb === 'function') (cb as (p: unknown) => void)(payload);
    };

    socket.emit('game:state', {
      ...buildPublicState(rt.state),
      autoDrawDeadline: rt.autoDrawDeadline,
      celebrationResumeDeadline: rt.celebrationResumeDeadline,
      photoCount: 0,
    });

    // Player events
    socket.on('player:join', ({ playerId, name, avatar } = {}, cb) => {
      try {
        const player = upsertPlayer(rt.state, playerId || socket.data.playerId, name, avatar);
        socket.data.playerId = player.id;
        setPlayerConnected(rt.state, player.id, true);
        this.emitState(rt);
        reply(cb, { ok: true, player });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('player:addCard', (payload = {}, cb) => {
      try {
        const pid = socket.data.playerId || payload.playerId;
        const result = addCard(rt.state, pid, payload, false);
        this.emitState(rt);
        reply(cb, { ok: true, card: result.card, duplicateWarning: result.duplicateWarning });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('player:updateCard', (payload = {}, cb) => {
      try {
        const pid = socket.data.playerId || payload.playerId;
        const result = updateCard(rt.state, payload.cardId, payload, pid, false);
        this.emitState(rt);
        reply(cb, { ok: true, card: result.card, duplicateWarning: result.duplicateWarning });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('player:deleteCard', ({ cardId, playerId } = {}, cb) => {
      try {
        const pid = socket.data.playerId || playerId;
        removeCard(rt.state, cardId, pid, false);
        this.emitState(rt);
        reply(cb, { ok: true });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('player:nextRoundChoice', ({ playerId, choice } = {}, cb) => {
      try {
        const pid = socket.data.playerId || playerId;
        const player = setPlayerNextRoundChoice(rt.state, pid, choice);
        this.emitState(rt);
        reply(cb, { ok: true, nextRoundStatus: player.nextRoundStatus });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('player:reaction', ({ type } = {}, cb) => {
      if (!VALID_REACTIONS.has(type)) return reply(cb, { ok: false, error: 'Geçersiz tepki.' });
      const now = Date.now();
      if (now - (rt.lastReactionBySocket.get(socket.id) || 0) < 1200) {
        return reply(cb, { ok: false, error: 'Lütfen biraz bekleyin.' });
      }
      rt.lastReactionBySocket.set(socket.id, now);
      const player = rt.state.players.find((p: { id: string }) => p.id === socket.data.playerId);
      const playerName = player?.name || 'Misafir';
      bumpPartyStat(rt.state, playerName, 'reactionsSent', 1);
      if (type === 'snow') bumpPartyStat(rt.state, playerName, 'snowballsThrown', 1);
      const meta = REACTION_TYPES.find((r) => r.id === type);
      this.nsp.to(code).emit('game:reaction', {
        id: `rx_${now}_${crypto.randomBytes(2).toString('hex')}`,
        type,
        emoji: meta?.emoji || '🎉',
        label: meta?.label || '',
        playerName,
        timestamp: now,
      });
      reply(cb, { ok: true });
    });

    socket.on('player:callNumber', ({ playerId, number } = {}, cb) => {
      try {
        const totem = callTotemNumber(rt.state, socket.data.playerId || playerId, number);
        this.nsp.to(code).emit('game:totem', totem);
        this.emitState(rt);
        reply(cb, { ok: true, totem });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('player:predictWinner', ({ playerId, targetKey } = {}, cb) => {
      try {
        const prediction = setOraclePrediction(rt.state, socket.data.playerId || playerId, targetKey);
        this.emitState(rt);
        reply(cb, { ok: true, prediction });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('player:roast', async ({ playerId, targetKey, targetId } = {}, cb) => {
      try {
        if (rt.state.settings.aiRoastEnabled === false) {
          return reply(cb, { ok: false, error: 'Laf atma özelliği şu an kapalı.' });
        }
        const now = Date.now();
        const prev = rt.lastRoastBySocket.get(socket.id) || 0;
        if (now - prev < 10000) {
          return reply(cb, { ok: false, error: `Yeni laf atmak için ${Math.ceil((10000 - (now - prev)) / 1000)} sn bekleyin.` });
        }
        const rCtx = buildRoastContext(rt.state, socket.data.playerId || playerId, targetId || targetKey);
        rt.lastRoastBySocket.set(socket.id, now);
        const gen = await generateAiRoast({ ...rCtx, aiConfig: getAiConfigFromEnv() });
        bumpPartyStat(rt.state, rCtx.senderName, 'reactionsSent', 1);
        const roast = {
          id: `rs_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          senderName: rCtx.senderName,
          targetName: rCtx.targetName,
          text: gen.text,
          isAi: Boolean(gen.isAi),
          timestamp: Date.now(),
        };
        this.nsp.to(code).emit('game:roast', roast);
        reply(cb, { ok: true, roast });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    // Host events (guarded by TV / Host PIN / Remote Host auth!)
    const requireHost = (cb: unknown): boolean => {
      if (!this.isHost(socket, code)) {
        reply(cb, { ok: false, error: 'Yetkisiz işlem (Host gerekli).' });
        return false;
      }
      return true;
    };

    socket.on('host:updateSettings', (partial = {}, cb) => {
      if (!requireHost(cb)) return;
      try {
        updateSettings(rt.state, partial);
        if (rt.state.phase === 'playing' && rt.state.autoDrawActive) this.scheduleNextAutoDraw(rt);
        this.emitState(rt);
        reply(cb, { ok: true, settings: rt.state.settings });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('host:speechState', ({ speaking } = {}) => {
      if (!this.isHost(socket, code)) return;
      if (speaking) {
        rt.hostSpeechActive = true;
        rt.hostSpeechSocketId = socket.id;
        if (rt.postSpeechDrawTimer) {
          clearTimeout(rt.postSpeechDrawTimer);
          rt.postSpeechDrawTimer = null;
          rt.pendingAutoDrawAfterSpeech = true;
        }
        if (rt.hostSpeechSafetyTimer) clearTimeout(rt.hostSpeechSafetyTimer);
        rt.hostSpeechSafetyTimer = setTimeout(() => {
          rt.hostSpeechSafetyTimer = null;
          this.clearHostSpeechHold(rt, true);
        }, MAX_SPEECH_HOLD_MS);
      } else if (!rt.hostSpeechSocketId || rt.hostSpeechSocketId === socket.id) {
        this.clearHostSpeechHold(rt, true);
      }
    });

    socket.on('host:startRound', (_payload, cb) => {
      if (!requireHost(cb)) return;
      try {
        this.clearCelebrationResumeTimer(rt);
        this.clearHostSpeechHold(rt, false);
        startRound(rt.state);
        if (rt.state.autoDrawActive) this.scheduleNextAutoDraw(rt);
        this.nsp.to(code).emit('game:started', { roundNumber: rt.state.roundNumber });
        this.emitState(rt);
        this.maybePrefetchAiRhymes(rt);
        reply(cb, { ok: true });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('host:draw', (_payload, cb) => {
      if (!requireHost(cb)) return;
      if (rt.state.phase !== 'playing') return reply(cb, { ok: false, error: 'Sayı çekilecek aşamada değil.' });
      const res = this.performDraw(rt);
      reply(cb, { ok: true, ...res });
    });

    socket.on('host:toggleAutoDraw', ({ enabled } = {}, cb) => {
      if (!requireHost(cb)) return;
      const next = typeof enabled === 'boolean' ? enabled : !rt.state.autoDrawActive;
      rt.state.settings.autoDrawEnabled = next;
      if (rt.state.phase === 'playing' && next) this.scheduleNextAutoDraw(rt);
      else this.stopAutoDrawTimer(rt);
      this.emitState(rt);
      reply(cb, { ok: true, autoDrawActive: rt.state.autoDrawActive });
    });

    socket.on('host:resume', (_payload, cb) => {
      if (!requireHost(cb)) return;
      this.resumeFromCelebration(rt);
      reply(cb, { ok: true });
    });

    socket.on('host:newRound', ({ mode } = {}, cb) => {
      if (!requireHost(cb)) return;
      this.stopAutoDrawTimer(rt);
      this.clearCelebrationResumeTimer(rt);
      this.clearHostSpeechHold(rt, false);
      newRound(rt.state, mode === 'clear-cards' ? 'clear-cards' : 'keep-cards');
      this.emitState(rt);
      reply(cb, { ok: true });
    });

    socket.on('host:startNextRoundDirect', (_payload, cb) => {
      if (!requireHost(cb)) return;
      try {
        this.stopAutoDrawTimer(rt);
        this.clearCelebrationResumeTimer(rt);
        this.clearHostSpeechHold(rt, false);
        startNextRoundDirect(rt.state);
        if (rt.state.autoDrawActive) this.scheduleNextAutoDraw(rt);
        this.nsp.to(code).emit('game:started', { roundNumber: rt.state.roundNumber });
        this.emitState(rt);
        this.maybePrefetchAiRhymes(rt);
        reply(cb, { ok: true });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('host:editCard', (payload = {}, cb) => {
      if (!requireHost(cb)) return;
      try {
        const res = updateCard(rt.state, payload.cardId, payload, null, true);
        this.emitState(rt);
        reply(cb, { ok: true, card: res.card });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('host:deleteCard', ({ cardId } = {}, cb) => {
      if (!requireHost(cb)) return;
      try {
        removeCard(rt.state, cardId, null, true);
        this.emitState(rt);
        reply(cb, { ok: true });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('host:addBots', ({ count } = {}, cb) => {
      if (!requireHost(cb)) return;
      try {
        const added = addBots(rt.state, { count: Number(count || 4) });
        this.emitState(rt);
        reply(cb, { ok: true, added });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('host:clearBots', (_payload, cb) => {
      if (!requireHost(cb)) return;
      clearBots(rt.state);
      this.emitState(rt);
      reply(cb, { ok: true });
    });

    socket.on('host:deleteLedgerRound', ({ roundId } = {}, cb) => {
      if (!requireHost(cb)) return;
      try {
        deleteLedgerRound(rt.state, roundId);
        this.emitState(rt);
        reply(cb, { ok: true });
      } catch (err) {
        reply(cb, { ok: false, error: (err as Error).message });
      }
    });

    socket.on('host:resetLedger', (_payload, cb) => {
      if (!requireHost(cb)) return;
      resetNightLedger(rt.state);
      this.emitState(rt);
      reply(cb, { ok: true });
    });

    socket.on('disconnect', () => {
      if (rt.hostSpeechSocketId === socket.id) this.clearHostSpeechHold(rt, false);
      if (socket.data.playerId) {
        setPlayerConnected(rt.state, socket.data.playerId, false);
        this.emitState(rt);
      }
    });
  }
}

export const tombalaPlugin = new TombalakPlugin();
