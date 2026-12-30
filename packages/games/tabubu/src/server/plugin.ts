import type { Request, Response } from 'express';
import type { Namespace, Socket } from 'socket.io';
import {
  avatarToEmoji,
  type GameInitOptions,
  type GameMatchRanking,
  type GameMatchResult,
  type GamePluginContext,
  type HubPlayer,
  type ServerGamePlugin,
} from '@fun-time/shared';
import { REACTION_EMOJIS, SIGNAL_META } from '../shared/boardLayout.ts';
import {
  C2S,
  S2C,
  type CardOutcome,
  type ClientViewMode,
  type GameSettings,
  type LiveReactionPayload,
  type PawnType,
  type ReactionKind,
  type SabotageType,
  type SignalType,
  type TeamId,
} from '../shared/types.ts';
import { CardStore } from './cards.ts';
import { GameEngine, type ViewerContext } from './gameEngine.ts';
import { fetchHeadbandPortrait } from './headbandDeck.ts';

interface TabubuRoomSession {
  roomCode: string;
  cardStore: CardStore;
  engine: GameEngine;
  reactionCooldowns: Map<string, number>;
  matchSeq: number;
  reportedWinTurn: number;
}

interface SocketMeta extends ViewerContext {
  roomCode: string;
  pin?: string;
}

class TabubuPlugin implements ServerGamePlugin {
  id = 'tabubu' as const;
  namespace = '/game/tabubu';

  private ctx!: GamePluginContext;
  private nsp!: Namespace;
  private rooms = new Map<string, TabubuRoomSession>();
  private socketMetaMap = new Map<string, SocketMeta>();

  register(ctx: GamePluginContext): void {
    this.ctx = ctx;
    this.nsp = ctx.io.of(this.namespace);
    this.nsp.on('connection', (socket) => this.handleConnection(socket));

    const getAuth = (req: Request, code: string) => {
      if (ctx.isLocalRequest(req)) return true;
      const ip = ctx.getClientIp(req);
      if (!ctx.rateLimit.check('pin_auth', `${ip}:${code}`, 20, 5 * 60 * 1000)) {
        return false;
      }
      const pin = String(req.headers['x-moderator-pin'] || req.headers['x-host-pin'] || req.query.pin || '').trim();
      return ctx.hostAuth.isAuthorizedHost(code, { pin });
    };

    ctx.app.get('/api/rooms/:code/tabubu/cards/custom', (req: Request, res: Response) => {
      const code = String(req.params.code || '').toUpperCase();
      const session = this.rooms.get(code);
      if (!session) {
        res.status(404).json({ error: 'Oda bulunamadı.' });
        return;
      }
      res.json({
        cards: session.cardStore.getCustomCards(),
        baseCount: session.cardStore.getBaseCount(),
        hardFunnyCount: session.cardStore.getHardFunnyCount(),
      });
    });

    ctx.app.get('/api/rooms/:code/tabubu/cards/custom/export', (req: Request, res: Response) => {
      const code = String(req.params.code || '').toUpperCase();
      const session = this.rooms.get(code);
      if (!session) {
        res.status(404).json({ error: 'Oda bulunamadı.' });
        return;
      }
      const list = session.cardStore.getCustomCards().map((c) => ({ word: c.word, forbidden: c.forbidden }));
      const safeCode = code.replace(/[^A-Z0-9_-]/g, '') || 'room';
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="fun-time-tabubu-kartlar-${safeCode}.json"`);
      res.send(JSON.stringify(list, null, 2));
    });

    ctx.app.post('/api/rooms/:code/tabubu/cards/custom', (req: Request, res: Response) => {
      const code = String(req.params.code || '').toUpperCase();
      const session = this.rooms.get(code);
      if (!session) {
        res.status(404).json({ error: 'Oda bulunamadı.' });
        return;
      }
      if (!getAuth(req, code)) {
        res.status(403).json({ error: 'Yetkisiz işlem.' });
        return;
      }
      const result = session.cardStore.addCustomCard({
        word: req.body?.word,
        forbidden: req.body?.forbidden,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      session.engine.onCardsChanged();
      this.nsp.to(code).emit(S2C.CARDS_UPDATED);
      res.status(201).json({ card: result.card });
    });

    ctx.app.post('/api/rooms/:code/tabubu/cards/custom/import', (req: Request, res: Response) => {
      const code = String(req.params.code || '').toUpperCase();
      const session = this.rooms.get(code);
      if (!session) {
        res.status(404).json({ error: 'Oda bulunamadı.' });
        return;
      }
      if (!getAuth(req, code)) {
        res.status(403).json({ error: 'Yetkisiz işlem.' });
        return;
      }
      const result = session.cardStore.importCustomCards(req.body?.cards ?? req.body);
      if (result.error) {
        res.status(400).json({ error: result.error });
        return;
      }
      session.engine.onCardsChanged();
      this.nsp.to(code).emit(S2C.CARDS_UPDATED);
      res.json(result);
    });

    ctx.app.delete('/api/rooms/:code/tabubu/cards/custom/:id', (req: Request, res: Response) => {
      const code = String(req.params.code || '').toUpperCase();
      const session = this.rooms.get(code);
      if (!session) {
        res.status(404).json({ error: 'Oda bulunamadı.' });
        return;
      }
      if (!getAuth(req, code)) {
        res.status(403).json({ error: 'Yetkisiz işlem.' });
        return;
      }
      const deleted = session.cardStore.deleteCustomCard(String(req.params.id || ''));
      if (!deleted) {
        res.status(404).json({ error: 'Özel kart bulunamadı.' });
        return;
      }
      session.engine.onCardsChanged();
      this.nsp.to(code).emit(S2C.CARDS_UPDATED);
      res.json({ ok: true });
    });

    ctx.app.get('/api/tabubu/headband-image/:id', async (req: Request, res: Response) => {
      const id = String(req.params.id || '').trim();
      const result = await fetchHeadbandPortrait(id);
      if (!result) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Portrait-Cache', result.cached ? 'HIT' : 'MISS');
      res.send(result.buffer);
    });
  }

  initRoom(roomCode: string, players: HubPlayer[], opts: GameInitOptions): void {
    const code = roomCode.toUpperCase();
    this.destroyRoom(code);

    const cardStore = new CardStore();
    const session: TabubuRoomSession = {
      roomCode: code,
      cardStore,
      engine: null as unknown as GameEngine,
      reactionCooldowns: new Map(),
      matchSeq: 1,
      reportedWinTurn: -1,
    };

    const broadcast = () => {
      const sids = this.nsp.adapter.rooms.get(code);
      if (!sids) return;
      for (const sid of sids) {
        const s = this.nsp.sockets.get(sid);
        const meta = this.socketMetaMap.get(sid);
        if (!s || !meta) continue;
        s.emit(S2C.STATE, session.engine.getClientState(meta));
      }
    };

    const engine = new GameEngine(cardStore, '', broadcast, {
      moderatorPin: opts.hostPin,
      onVictory: (summary) => {
        if (session.reportedWinTurn === summary.turnCounter) return;
        session.reportedWinTurn = summary.turnCounter;

        const awardsByPlayerName = new Map<string, Array<{ id: string; title: string; emoji: string }>>();
        for (const aw of summary.awards) {
          const list = awardsByPlayerName.get(aw.winnerName) || [];
          list.push({ id: aw.id, title: aw.title, emoji: aw.icon });
          awardsByPlayerName.set(aw.winnerName, list);
        }

        const rankings: GameMatchRanking[] = summary.players.map((p) => {
          const won = p.teamId === summary.winnerTeamId;
          return {
            playerId: p.id,
            rank: won ? 1 : 2,
            won,
            awards: awardsByPlayerName.get(p.name) || [],
          };
        });

        opts.onGameFinished({
          gameId: 'tabubu',
          matchId: `tb_${code}_${session.matchSeq++}_${Date.now()}`,
          summaryTitle: `Tabubu — ${summary.winnerTeamName} Kazandı`,
          completedAt: Date.now(),
          rankings,
        });
      },
    });

    // Seed Hub players balanced across Team A & Team B
    players.forEach((hp, idx) => {
      engine.joinPlayer({
        playerId: hp.playerId,
        name: hp.name,
        avatar: avatarToEmoji(hp.avatar),
        avatarConfig: hp.avatar,
        teamId: idx % 2 === 0 ? 'teamA' : 'teamB',
      });
    });

    session.engine = engine;
    this.rooms.set(code, session);
  }

  destroyRoom(roomCode: string): void {
    const code = roomCode.toUpperCase();
    const session = this.rooms.get(code);
    if (session) {
      session.engine.shutdown();
      this.rooms.delete(code);
    }
  }

  private handleConnection(socket: Socket): void {
    const auth = (socket.handshake.auth || {}) as {
      roomCode?: string;
      mode?: ClientViewMode;
      playerId?: string;
      pin?: string;
    };
    const code = String(auth.roomCode || '').trim().toUpperCase();
    const session = this.rooms.get(code);
    if (!session) {
      socket.emit(S2C.ERROR, { message: 'Tabubu odası bulunamadı.' });
      socket.disconnect();
      return;
    }

    const mode: ClientViewMode = auth.mode === 'display' || auth.mode === 'moderator' ? auth.mode : 'player';
    const playerId = typeof auth.playerId === 'string' && auth.playerId.trim() ? auth.playerId.trim() : null;
    const pin = typeof auth.pin === 'string' ? auth.pin.trim() : undefined;
    const isAuth = this.ctx.hostAuth.isAuthorizedHost(code, { playerId, pin, isTv: false });

    const meta: SocketMeta = {
      roomCode: code,
      mode,
      playerId,
      pin,
      isModeratorAuthenticated: isAuth,
      isLocalhost: mode === 'display' && isAuth,
    };
    this.socketMetaMap.set(socket.id, meta);
    socket.join(code);

    if (mode === 'player' && playerId) {
      session.engine.markConnected(playerId);
    }

    const sendMetaState = () => socket.emit(S2C.STATE, session.engine.getClientState(meta));
    sendMetaState();

    const ackWrap = (fn: (() => { ok: boolean; error?: string }) | undefined, cb?: (res: { ok: boolean; error?: string }) => void) => {
      try {
        const result = fn ? fn() : { ok: false, error: 'Bilinmeyen işlem.' };
        if (typeof cb === 'function') cb(result);
        if (!result.ok && result.error) socket.emit(S2C.ERROR, { message: result.error });
      } catch (err) {
        console.error('[tabubu]', err);
        if (typeof cb === 'function') cb({ ok: false, error: 'Sunucu hatası.' });
      }
    };

    socket.on(C2S.REQUEST_SYNC, () => sendMetaState());

    socket.on(C2S.MODERATOR_AUTH, (payload: { pin?: string } | undefined, cb) => {
      const ip = socket.handshake.address || 'unknown';
      if (!this.ctx.rateLimit.check('pin_auth', `${ip}:${code}`, 10, 5 * 60 * 1000)) {
        cb?.({ ok: false, error: 'Çok fazla hatalı PIN denemesi. Lütfen biraz bekleyin.' });
        return;
      }
      const tryPin = typeof payload?.pin === 'string' ? payload.pin.trim() : '';
      if (this.ctx.hostAuth.isAuthorizedHost(code, { playerId: meta.playerId, pin: tryPin, isTv: meta.isLocalhost })) {
        meta.isModeratorAuthenticated = true;
        meta.pin = tryPin;
        sendMetaState();
        cb?.({ ok: true });
      } else {
        cb?.({ ok: false, error: 'Hatalı yönetici PIN kodu.' });
      }
    });

    socket.on(C2S.JOIN, (payload: { playerId?: string; name?: string; avatar?: string; teamId?: TeamId }, cb) => {
      const pid = (payload?.playerId || meta.playerId || '').trim();
      if (pid) meta.playerId = pid;
      const res = session.engine.joinPlayer({
        playerId: pid || undefined,
        name: payload?.name,
        avatar: payload?.avatar,
        teamId: payload?.teamId,
      });
      if (res.ok && res.player) {
        meta.playerId = res.player.id;
        meta.isModeratorAuthenticated =
          meta.isModeratorAuthenticated ||
          this.ctx.hostAuth.isAuthorizedHost(code, { playerId: meta.playerId, pin: meta.pin });
      }
      cb?.({ ok: res.ok, error: res.error, player: res.player });
      sendMetaState();
    });

    socket.on(C2S.LEAVE, (payload: { playerId?: string } | undefined, cb) =>
      ackWrap(() => session.engine.leavePlayer(meta, payload?.playerId), cb),
    );
    socket.on(C2S.SWITCH_TEAM, (payload: { playerId?: string; teamId: TeamId }, cb) =>
      ackWrap(() => session.engine.switchTeam(meta, payload?.teamId, payload?.playerId), cb),
    );
    socket.on(C2S.UPDATE_PROFILE, (payload: { name?: string; avatar?: string }, cb) =>
      ackWrap(() => session.engine.updateProfile(meta, payload?.name, payload?.avatar), cb),
    );
    socket.on(C2S.UPDATE_TEAM_CONFIG, (payload: { teamId: TeamId; name?: string; pawn?: PawnType }, cb) =>
      ackWrap(() => session.engine.updateTeamConfig(meta, payload?.teamId, { name: payload?.name, pawn: payload?.pawn }), cb),
    );
    socket.on(C2S.RANDOMIZE_TEAMS, (cb) => ackWrap(() => session.engine.randomizeTeams(meta), cb));
    socket.on(C2S.UPDATE_SETTINGS, (payload: Partial<GameSettings>, cb) =>
      ackWrap(() => session.engine.updateSettings(meta, payload || {}), cb),
    );
    socket.on(C2S.START_GAME, (cb) => ackWrap(() => session.engine.startGame(meta), cb));
    socket.on(C2S.START_TURN, (cb) => ackWrap(() => session.engine.startTurn(meta), cb));
    socket.on(C2S.SCORE_ACTION, (payload: { outcome: CardOutcome }, cb) =>
      ackWrap(() => session.engine.scoreAction(meta, payload?.outcome), cb),
    );
    socket.on(C2S.PAUSE_TURN, (cb) => ackWrap(() => session.engine.pauseTurn(meta), cb));
    socket.on(C2S.RESUME_TURN, (cb) => ackWrap(() => session.engine.resumeTurn(meta), cb));
    socket.on(C2S.END_TURN_NOW, (cb) => ackWrap(() => session.engine.endTurnNow(meta), cb));
    socket.on(C2S.UNDO_LAST, (cb) => ackWrap(() => session.engine.undoLastAction(meta), cb));
    socket.on(C2S.EDIT_SUMMARY_CARD, (payload: { recordId: string; outcome: CardOutcome }, cb) =>
      ackWrap(() => session.engine.editTurnSummaryCard(meta, payload?.recordId, payload?.outcome), cb),
    );
    socket.on(C2S.NEXT_TURN, (cb) => ackWrap(() => session.engine.nextTurn(meta), cb));
    socket.on(C2S.SET_NARRATOR, (payload: { playerId: string }, cb) =>
      ackWrap(() => session.engine.setNarrator(meta, payload?.playerId), cb),
    );
    socket.on(C2S.SET_TURN_MODERATOR, (payload: { playerId: string }, cb) =>
      ackWrap(() => session.engine.setTurnModerator(meta, payload?.playerId), cb),
    );
    socket.on(C2S.CLAIM_TURN_MODERATOR, (cb) => ackWrap(() => session.engine.claimTurnModerator(meta), cb));
    socket.on(C2S.UNDO_VICTORY, (cb) => ackWrap(() => session.engine.undoVictory(meta), cb));
    socket.on(C2S.REMATCH, (cb) => {
      session.reportedWinTurn = -1;
      ackWrap(() => session.engine.rematch(meta), cb);
    });
    socket.on(C2S.RETURN_TO_LOBBY, (cb) => ackWrap(() => session.engine.returnToLobby(meta), cb));
    socket.on(C2S.RESET_GAME, (payload: { clearPlayers?: boolean } | undefined, cb) => {
      session.reportedWinTurn = -1;
      ackWrap(() => session.engine.resetGame(meta, { clearPlayers: Boolean(payload?.clearPlayers) }), cb);
    });
    socket.on(C2S.TRIGGER_SABOTAGE, (payload: { type: SabotageType }, cb) =>
      ackWrap(() => session.engine.triggerSabotage(meta, payload?.type), cb),
    );
    socket.on(C2S.USE_SHIELD, (cb) => ackWrap(() => session.engine.triggerShield(meta), cb));
    socket.on(C2S.SEND_REACTION, (payload: { kind: ReactionKind; emoji?: string; signal?: SignalType }, cb) => {
      const clientState = session.engine.getClientState(meta);
      const sender = clientState.players.find((p) => p.id === meta.playerId);
      if (!sender && meta.mode === 'player') {
        cb?.({ ok: false, error: 'Tepki için önce oyuna katılın.' });
        return;
      }
      const now = Date.now();
      const cooldownKey = meta.playerId || socket.id;
      const last = session.reactionCooldowns.get(cooldownKey) || 0;
      const minGap = payload?.kind === 'bell' ? 850 : 750;
      if (now - last < minGap) {
        cb?.({ ok: false, error: 'Çok hızlı!' });
        return;
      }
      session.reactionCooldowns.set(cooldownKey, now);
      const kind: ReactionKind = payload?.kind || 'emoji';
      let emoji = '🎉';
      let label: string | undefined;
      if (kind === 'snowball') { emoji = '❄️'; label = 'Kartopu!'; }
      else if (kind === 'bell') { emoji = '🔔'; label = 'Çıngırak!'; }
      else if (kind === 'signal' && payload?.signal && SIGNAL_META[payload.signal]) {
        emoji = SIGNAL_META[payload.signal].emoji;
        label = SIGNAL_META[payload.signal].label;
      } else if (payload?.emoji && (REACTION_EMOJIS as readonly string[]).includes(payload.emoji)) {
        emoji = payload.emoji;
      }
      const rx: LiveReactionPayload = {
        id: `rx-${now}-${Math.random().toString(36).slice(2, 6)}`,
        kind,
        emoji,
        label,
        signal: payload?.signal,
        senderPlayerId: sender?.id || 'tv',
        senderName: sender?.name || 'Misafir',
        senderAvatar: sender?.avatar || '🎅',
        senderTeamId: sender?.teamId ?? 'teamA',
        timestamp: now,
      };
      this.nsp.to(code).emit(S2C.REACTION, rx);
      cb?.({ ok: true });
    });

    socket.on('disconnect', () => {
      if (meta.mode === 'player' && meta.playerId) {
        session.engine.markDisconnected(meta.playerId);
      }
      this.socketMetaMap.delete(socket.id);
    });
  }
}

export const tabubuPlugin = new TabubuPlugin();
