import type { Request, Response } from 'express';
import type { Namespace, Socket } from 'socket.io';
import type {
  GameInitOptions,
  GamePluginContext,
  HubPlayer,
  ServerGamePlugin,
} from '@fun-time/shared';
import { KP_C2S, KP_S2C, type ChallengeActionPayload, type KnowledgeSettings, type PowerPlayId, type SelfiePropId } from '../shared/types.ts';
import { generateAiQuestionPack, sanitizeCustomQuestions } from './aiPackGenerator.ts';
import { KnowledgeGameEngine } from './gameEngine.ts';

interface RoomRuntime {
  roomCode: string;
  engine: KnowledgeGameEngine;
  phaseTimer: NodeJS.Timeout | null;
  quickTimer: NodeJS.Timeout | null;
  botTimer: NodeJS.Timeout | null;
  ttsSafetyTimer: NodeJS.Timeout | null;
  speakingTvSocketIds: Set<string>;
  pendingAdvance: boolean;
}

const TTS_SAFETY_TIMEOUT_MS = 24_000;
const TTS_BREATH_DELAY_MS = 450;
const QUICK_ADVANCE_DELAY_MS = 750;

class KnowledgePowerPlugin implements ServerGamePlugin {
  id = 'knowledge-power' as const;
  namespace = '/game/knowledge-power';

  private ctx!: GamePluginContext;
  private nsp!: Namespace;
  private rooms = new Map<string, RoomRuntime>();

  register(ctx: GamePluginContext): void {
    this.ctx = ctx;
    this.nsp = ctx.io.of(this.namespace);
    this.nsp.on('connection', (socket) => this.handleConnection(socket));

    const checkRestHost = (req: Request, code: string): boolean => {
      if (ctx.isLocalRequest(req)) return true;
      const ip = ctx.getClientIp(req);
      if (!ctx.rateLimit.check('pin_auth', `${ip}:${code}`, 20, 5 * 60 * 1000)) return false;
      const pin = String(req.headers['x-host-pin'] || req.headers['x-moderator-pin'] || '').trim();
      return ctx.hostAuth.isAuthorizedHost(code, { pin });
    };

    ctx.app.post('/api/rooms/:code/knowledge-power/ai/generate', async (req: Request, res: Response) => {
      const code = String(req.params.code || '').toUpperCase();
      const rt = this.rooms.get(code);
      if (!rt) {
        res.status(404).json({ ok: false, error: 'Oda bulunamadı.' });
        return;
      }
      if (!checkRestHost(req, code)) {
        res.status(403).json({ ok: false, error: 'Yetkisiz işlem.' });
        return;
      }
      const ip = ctx.getClientIp(req);
      if (!ctx.rateLimit.check('knowledge_ai', ip, 25, 60 * 60 * 1000)) {
        res.status(429).json({ ok: false, error: 'AI soru üretme limiti aşıldı, biraz bekleyin.' });
        return;
      }
      const topic = String(req.body?.topic || '').trim().slice(0, 90);
      const count = Number(req.body?.count || 8);
      if (!topic) {
        res.status(400).json({ ok: false, error: 'Konu başlığı gerekli.' });
        return;
      }
      try {
        const result = await generateAiQuestionPack(ctx.ai, topic, count);
        rt.engine.setCustomQuestions(result.questions);
        this.broadcast(rt);
        res.json({ ok: true, count: result.questions.length, usedAi: result.usedAi, questions: result.questions });
      } catch (err) {
        console.warn('[knowledge-power] AI pack error:', err instanceof Error ? err.message : String(err));
        res.status(500).json({ ok: false, error: 'Soru paketi oluşturulamadı.' });
      }
    });

    ctx.app.post('/api/rooms/:code/knowledge-power/pack/import', (req: Request, res: Response) => {
      const code = String(req.params.code || '').toUpperCase();
      const rt = this.rooms.get(code);
      if (!rt) {
        res.status(404).json({ ok: false, error: 'Oda bulunamadı.' });
        return;
      }
      if (!checkRestHost(req, code)) {
        res.status(403).json({ ok: false, error: 'Yetkisiz işlem.' });
        return;
      }
      const sanitized = sanitizeCustomQuestions(req.body);
      if (sanitized.length < 4) {
        res.status(400).json({ ok: false, error: 'En az 4 geçerli soru içeren JSON gerekli.' });
        return;
      }
      rt.engine.setCustomQuestions(sanitized);
      this.broadcast(rt);
      res.json({ ok: true, count: sanitized.length });
    });

    ctx.app.get('/api/rooms/:code/knowledge-power/pack/export', (req: Request, res: Response) => {
      const code = String(req.params.code || '').toUpperCase();
      const rt = this.rooms.get(code);
      if (!rt) {
        res.status(404).json({ ok: false, error: 'Oda bulunamadı.' });
        return;
      }
      const safeCode = code.replace(/[^A-Z0-9_-]/g, '') || 'room';
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="fun-time-bilgi-guctur-${safeCode}.json"`);
      res.send(JSON.stringify({ questions: rt.engine.customQuestions }, null, 2));
    });
  }

  initRoom(roomCode: string, players: HubPlayer[], opts: GameInitOptions): void {
    const code = roomCode.toUpperCase();
    this.destroyRoom(code);
    const engine = new KnowledgeGameEngine(code, {
      onMatchFinished: opts.onGameFinished,
      aiConfigured: this.ctx.ai.isConfigured(),
    });
    engine.seedHubPlayers(players);
    const rt: RoomRuntime = {
      roomCode: code,
      engine,
      phaseTimer: null,
      quickTimer: null,
      botTimer: null,
      ttsSafetyTimer: null,
      speakingTvSocketIds: new Set(),
      pendingAdvance: false,
    };
    this.rooms.set(code, rt);
    this.broadcast(rt);
  }

  destroyRoom(roomCode: string): void {
    const code = roomCode.toUpperCase();
    const rt = this.rooms.get(code);
    if (!rt) return;
    this.clearTimers(rt);
    this.rooms.delete(code);
  }

  private clearTimers(rt: RoomRuntime): void {
    if (rt.phaseTimer) {
      clearTimeout(rt.phaseTimer);
      rt.phaseTimer = null;
    }
    if (rt.quickTimer) {
      clearTimeout(rt.quickTimer);
      rt.quickTimer = null;
    }
    if (rt.botTimer) {
      clearTimeout(rt.botTimer);
      rt.botTimer = null;
    }
    if (rt.ttsSafetyTimer) {
      clearTimeout(rt.ttsSafetyTimer);
      rt.ttsSafetyTimer = null;
    }
  }

  private resetTtsGate(rt: RoomRuntime): void {
    rt.speakingTvSocketIds.clear();
    rt.pendingAdvance = false;
    if (rt.ttsSafetyTimer) {
      clearTimeout(rt.ttsSafetyTimer);
      rt.ttsSafetyTimer = null;
    }
  }

  private armTtsSafetyTimer(rt: RoomRuntime): void {
    if (rt.ttsSafetyTimer) return;
    const expectedPhase = rt.engine.phase;
    const expectedStartedAt = rt.engine.phaseStartedAt;
    rt.ttsSafetyTimer = setTimeout(() => {
      rt.ttsSafetyTimer = null;
      if (!this.rooms.has(rt.roomCode)) return;
      if (rt.engine.phase !== expectedPhase || rt.engine.phaseStartedAt !== expectedStartedAt) return;
      rt.speakingTvSocketIds.clear();
      if (rt.pendingAdvance) {
        this.requestPhaseAdvance(rt, true);
      }
    }, TTS_SAFETY_TIMEOUT_MS);
  }

  private requestPhaseAdvance(rt: RoomRuntime, force = false): void {
    if (!this.rooms.has(rt.roomCode)) return;
    if (!force && rt.speakingTvSocketIds.size > 0) {
      rt.pendingAdvance = true;
      this.armTtsSafetyTimer(rt);
      return;
    }
    this.clearTimers(rt);
    this.resetTtsGate(rt);
    rt.engine.advancePhase();
    this.afterPhaseTransition(rt);
  }

  private scheduleForPhase(rt: RoomRuntime): void {
    this.clearTimers(rt);
    const endsAt = rt.engine.phaseEndsAt;
    if (endsAt !== null) {
      const delay = Math.max(250, endsAt - Date.now());
      rt.phaseTimer = setTimeout(() => {
        this.requestPhaseAdvance(rt, false);
      }, delay);
    }

    const botPhases = new Set(['door_vote', 'power_play_pick', 'pyramid_power_play', 'question', 'pyramid_question', 'challenge_play']);
    if (botPhases.has(rt.engine.phase)) {
      const botDelay = rt.engine.phase === 'challenge_play' ? 4500 : 1800;
      rt.botTimer = setTimeout(() => {
        if (!this.rooms.has(rt.roomCode)) return;
        rt.engine.runBotsForCurrentPhase();
        this.broadcast(rt);
        this.maybeQuickAdvance(rt);
      }, botDelay);
    }
  }

  private maybeQuickAdvance(rt: RoomRuntime): void {
    if (rt.quickTimer) return;
    const ready =
      (rt.engine.phase === 'door_vote' && rt.engine.areAllDoorsVoted()) ||
      ((rt.engine.phase === 'power_play_pick' || rt.engine.phase === 'pyramid_power_play') && rt.engine.areAllPowerPlaysChosen()) ||
      ((rt.engine.phase === 'question' || rt.engine.phase === 'pyramid_question') && rt.engine.areAllAnswersSubmitted()) ||
      (rt.engine.phase === 'challenge_play' && rt.engine.areAllChallengesDone());

    if (!ready) return;
    rt.quickTimer = setTimeout(() => {
      rt.quickTimer = null;
      this.requestPhaseAdvance(rt, false);
    }, QUICK_ADVANCE_DELAY_MS);
  }

  private afterPhaseTransition(rt: RoomRuntime): void {
    this.resetTtsGate(rt);
    if (
      rt.engine.powerPlayNotices.length > 0 &&
      (rt.engine.phase === 'power_play_reveal' || rt.engine.phase === 'pyramid_power_play_reveal')
    ) {
      this.nsp.to(rt.roomCode).emit(KP_S2C.POWER_PLAY_ANIM, rt.engine.powerPlayNotices);
    }
    this.broadcast(rt);
    this.scheduleForPhase(rt);
  }

  private broadcast(rt: RoomRuntime): void {
    const sids = this.nsp.adapter.rooms.get(rt.roomCode);
    if (!sids) return;
    for (const sid of sids) {
      const s = this.nsp.sockets.get(sid);
      if (!s) continue;
      const viewerId = s.data.isTv ? null : (s.data.playerId as string | undefined) || null;
      s.emit(KP_S2C.STATE, rt.engine.buildSnapshot(viewerId));
    }
  }

  private isHost(socket: Socket, code: string): boolean {
    const auth = (socket.handshake.auth || {}) as { playerId?: string; pin?: string };
    return this.ctx.hostAuth.isAuthorizedHost(code, {
      isTv: Boolean(socket.data.isTv),
      playerId: socket.data.playerId || auth.playerId,
      pin: socket.data.pin || auth.pin,
    });
  }

  private handleConnection(socket: Socket): void {
    const auth = (socket.handshake.auth || {}) as {
      roomCode?: string;
      mode?: string;
      playerId?: string;
      pin?: string;
    };
    const code = String(auth.roomCode || '').trim().toUpperCase();
    const rt = this.rooms.get(code);
    if (!rt) {
      socket.emit(KP_S2C.ERROR, { message: 'Bilgi Güçtür odası bulunamadı.' });
      socket.disconnect();
      return;
    }

    if (auth.pin) socket.data.pin = String(auth.pin).trim();
    if (auth.playerId) socket.data.playerId = String(auth.playerId).trim();
    if (auth.mode === 'tv' && this.ctx.hostAuth.isAuthorizedHost(code, { pin: auth.pin })) {
      socket.data.isTv = true;
    }
    socket.join(code);

    if (!socket.data.isTv && socket.data.playerId) {
      rt.engine.setPlayerConnected(socket.data.playerId, true);
    }

    const sendMine = () => {
      const viewerId = socket.data.isTv ? null : (socket.data.playerId as string | undefined) || null;
      socket.emit(KP_S2C.STATE, rt.engine.buildSnapshot(viewerId));
    };
    sendMine();

    const reply = (cb: unknown, res: unknown) => {
      if (typeof cb === 'function') (cb as (r: unknown) => void)(res);
    };

    const requireHost = (cb: unknown): boolean => {
      if (!this.isHost(socket, code)) {
        reply(cb, { ok: false, error: 'Yetkisiz işlem (Host PIN gerekli).' });
        return false;
      }
      return true;
    };

    socket.on(KP_C2S.REQUEST_SYNC, () => sendMine());

    socket.on(KP_C2S.UPDATE_SETTINGS, (partial: Partial<KnowledgeSettings> = {}, cb) => {
      if (!requireHost(cb)) return;
      const updated = rt.engine.updateSettings(partial);
      this.broadcast(rt);
      reply(cb, { ok: true, data: { settings: updated } });
    });

    socket.on(KP_C2S.ADD_BOTS, (payload: { count?: number } = {}, cb) => {
      if (!requireHost(cb)) return;
      const res = rt.engine.addBots(Number(payload.count || 3));
      this.broadcast(rt);
      reply(cb, res);
    });

    socket.on(KP_C2S.CLEAR_BOTS, (_p, cb) => {
      if (!requireHost(cb)) return;
      rt.engine.clearBots();
      this.broadcast(rt);
      reply(cb, { ok: true });
    });

    socket.on(KP_C2S.START_GAME, (_p, cb) => {
      if (!requireHost(cb)) return;
      this.clearTimers(rt);
      this.resetTtsGate(rt);
      const res = rt.engine.startMatch();
      if (!res.ok) return reply(cb, res);
      this.afterPhaseTransition(rt);
      reply(cb, { ok: true });
    });

    socket.on(KP_C2S.SKIP_PHASE, (_p, cb) => {
      if (!requireHost(cb)) return;
      this.requestPhaseAdvance(rt, true);
      reply(cb, { ok: true });
    });

    socket.on(KP_C2S.REMATCH, (_p, cb) => {
      if (!requireHost(cb)) return;
      this.clearTimers(rt);
      this.resetTtsGate(rt);
      const res = rt.engine.startMatch();
      if (!res.ok) return reply(cb, res);
      this.afterPhaseTransition(rt);
      reply(cb, { ok: true });
    });

    socket.on(KP_C2S.RETURN_LOBBY, (_p, cb) => {
      if (!requireHost(cb)) return;
      this.clearTimers(rt);
      this.resetTtsGate(rt);
      rt.engine.returnToLobby();
      this.broadcast(rt);
      reply(cb, { ok: true });
    });

    socket.on(KP_C2S.TTS_STATUS, (payload: { speaking?: boolean; phase?: string; phaseStartedAt?: number } = {}) => {
      if (!socket.data.isTv) return;
      if (payload.phase !== rt.engine.phase || payload.phaseStartedAt !== rt.engine.phaseStartedAt) {
        return;
      }
      if (payload.speaking === true) {
        rt.speakingTvSocketIds.add(socket.id);
        this.armTtsSafetyTimer(rt);
        return;
      }
      if (payload.speaking === false) {
        rt.speakingTvSocketIds.delete(socket.id);
        if (rt.speakingTvSocketIds.size === 0) {
          if (rt.ttsSafetyTimer) {
            clearTimeout(rt.ttsSafetyTimer);
            rt.ttsSafetyTimer = null;
          }
          if (rt.pendingAdvance) {
            rt.pendingAdvance = false;
            const expectedPhase = rt.engine.phase;
            const expectedStartedAt = rt.engine.phaseStartedAt;
            if (rt.quickTimer) {
              clearTimeout(rt.quickTimer);
              rt.quickTimer = null;
            }
            rt.quickTimer = setTimeout(() => {
              rt.quickTimer = null;
              if (!this.rooms.has(rt.roomCode)) return;
              if (rt.engine.phase !== expectedPhase || rt.engine.phaseStartedAt !== expectedStartedAt) return;
              this.requestPhaseAdvance(rt, true);
            }, TTS_BREATH_DELAY_MS);
          }
        }
      }
    });

    socket.on(KP_C2S.SET_SELFIE, (payload: { dataUrl?: string | null; prop?: SelfiePropId } = {}, cb) => {
      const pid = socket.data.playerId as string | undefined;
      if (!pid) return reply(cb, { ok: false, error: 'Oyuncu kimliği eksik.' });
      const res = rt.engine.setPlayerSelfie(pid, payload.dataUrl, payload.prop);
      if (res.ok) this.broadcast(rt);
      reply(cb, res);
    });

    socket.on(KP_C2S.VOTE_DOOR, (payload: { doorId?: string } = {}, cb) => {
      const pid = socket.data.playerId as string | undefined;
      if (!pid) return reply(cb, { ok: false, error: 'Oyuncu kimliği eksik.' });
      const res = rt.engine.castDoorVote(pid, String(payload.doorId || ''));
      if (res.ok) {
        this.broadcast(rt);
        this.maybeQuickAdvance(rt);
      }
      reply(cb, res);
    });

    socket.on(KP_C2S.CAST_POWER_PLAY, (payload: { powerPlay?: PowerPlayId; targetPlayerId?: string } = {}, cb) => {
      const pid = socket.data.playerId as string | undefined;
      if (!pid) return reply(cb, { ok: false, error: 'Oyuncu kimliği eksik.' });
      const res = rt.engine.castPowerPlay(
        pid,
        String(payload.powerPlay || '') as PowerPlayId,
        String(payload.targetPlayerId || ''),
      );
      if (res.ok) {
        this.broadcast(rt);
        this.maybeQuickAdvance(rt);
      }
      reply(cb, res);
    });

    socket.on(KP_C2S.SABOTAGE_CLEARED, (_p, cb) => {
      const pid = socket.data.playerId as string | undefined;
      if (!pid) return reply(cb, { ok: false });
      rt.engine.markSabotageCleared(pid);
      this.broadcast(rt);
      reply(cb, { ok: true });
    });

    socket.on(KP_C2S.SABOTAGE_PROGRESS, (payload: { pct?: number } = {}, cb) => {
      const pid = socket.data.playerId as string | undefined;
      if (!pid) return reply(cb, { ok: false });
      rt.engine.updateSabotageProgress(pid, Number(payload.pct || 0));
      this.broadcast(rt);
      reply(cb, { ok: true });
    });

    socket.on(KP_C2S.ACTIVATE_REFLECT, (_p, cb) => {
      const pid = socket.data.playerId as string | undefined;
      if (!pid) return reply(cb, { ok: false, error: 'Oyuncu kimliği eksik.' });
      const res = rt.engine.activateReflectShield(pid);
      if (res.ok) this.broadcast(rt);
      reply(cb, res);
    });

    socket.on(KP_C2S.SET_WAGER, (payload: { pct?: number } = {}, cb) => {
      const pid = socket.data.playerId as string | undefined;
      if (!pid) return reply(cb, { ok: false, error: 'Oyuncu kimliği eksik.' });
      const res = rt.engine.setWager(pid, Number(payload.pct || 0));
      if (res.ok) this.broadcast(rt);
      reply(cb, res);
    });

    socket.on(KP_C2S.SUGGEST_TOPIC, (payload: { topic?: string } = {}, cb) => {
      const pid = socket.data.playerId as string | undefined;
      if (!pid) return reply(cb, { ok: false, error: 'Oyuncu kimliği eksik.' });
      if (!this.ctx.rateLimit.check('kp_topic', `${code}:${pid}`, 5, 5 * 60 * 1000)) {
        return reply(cb, { ok: false, error: 'Çok sık konu önerdiniz, biraz bekleyin.' });
      }
      const res = rt.engine.suggestTopic(pid, String(payload.topic || ''));
      if (res.ok) this.broadcast(rt);
      reply(cb, res);
    });

    socket.on(KP_C2S.BUILD_AI_DOOR, async (payload: { suggestionId?: string; topic?: string } = {}, cb) => {
      if (!requireHost(cb)) return;
      const ip = String(socket.handshake.address || 'local');
      if (!this.ctx.rateLimit.check('knowledge_ai', ip, 25, 60 * 60 * 1000)) {
        return reply(cb, { ok: false, error: 'AI soru üretme limiti aşıldı, biraz bekleyin.' });
      }
      const existing = payload.suggestionId
        ? rt.engine.topicSuggestions.find((s) => s.id === payload.suggestionId)
        : undefined;
      const topic = String(existing?.topic || payload.topic || '').trim().slice(0, 40);
      if (topic.length < 2) {
        return reply(cb, { ok: false, error: 'Konu başlığı gerekli.' });
      }
      const sug = rt.engine.markTopicGenerating(
        existing?.id || String(payload.suggestionId || ''),
        topic,
        existing?.playerName || 'Sunucu',
      );
      this.broadcast(rt);
      try {
        const result = await generateAiQuestionPack(this.ctx.ai, topic, 4);
        const doorId = rt.engine.registerAiCustomDoor(sug.id, topic, sug.playerName, result.questions);
        if (!this.rooms.has(code)) return;
        this.broadcast(rt);
        reply(cb, { ok: true, data: { doorId, count: result.questions.length, usedAi: result.usedAi } });
      } catch (err) {
        sug.status = 'pending';
        this.broadcast(rt);
        reply(cb, { ok: false, error: err instanceof Error ? err.message : 'AI kapı üretilemedi.' });
      }
    });

    socket.on(KP_C2S.SUBMIT_ANSWER, (payload: { optionIndex?: number } = {}, cb) => {
      const pid = socket.data.playerId as string | undefined;
      if (!pid) return reply(cb, { ok: false, error: 'Oyuncu kimliği eksik.' });
      const res = rt.engine.submitAnswer(pid, Number(payload.optionIndex));
      if (res.ok) {
        this.broadcast(rt);
        this.maybeQuickAdvance(rt);
      }
      reply(cb, res);
    });

    socket.on(KP_C2S.CHALLENGE_ACTION, (payload: ChallengeActionPayload, cb) => {
      const pid = socket.data.playerId as string | undefined;
      if (!pid) return reply(cb, { ok: false, error: 'Oyuncu kimliği eksik.' });
      const res = rt.engine.submitChallengeAction(pid, payload);
      if (res.ok) {
        this.broadcast(rt);
        this.maybeQuickAdvance(rt);
      }
      reply(cb, res);
    });

    socket.on('disconnect', () => {
      if (socket.data.isTv) {
        rt.speakingTvSocketIds.delete(socket.id);
        if (rt.speakingTvSocketIds.size === 0 && rt.pendingAdvance) {
          if (rt.ttsSafetyTimer) {
            clearTimeout(rt.ttsSafetyTimer);
            rt.ttsSafetyTimer = null;
          }
          this.requestPhaseAdvance(rt, true);
        }
        return;
      }
      if (socket.data.playerId) {
        rt.engine.setPlayerConnected(socket.data.playerId, false);
        this.broadcast(rt);
      }
    });
  }
}

export const knowledgePowerPlugin = new KnowledgePowerPlugin();
