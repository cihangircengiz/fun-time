import type { Namespace, Socket } from 'socket.io';
import type {
  GameInitOptions,
  GamePluginContext,
  HubPlayer,
  ServerGamePlugin,
} from '@fun-time/shared';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/types.ts';
import { GameManager } from './gameManager.ts';

class HotPotatoPlugin implements ServerGamePlugin {
  id = 'hot-potato' as const;
  namespace = '/game/hot-potato';

  private ctx!: GamePluginContext;
  private nsp!: Namespace<ClientToServerEvents, ServerToClientEvents>;
  private manager!: GameManager;

  register(ctx: GamePluginContext): void {
    this.ctx = ctx;
    this.nsp = ctx.io.of(this.namespace) as Namespace<ClientToServerEvents, ServerToClientEvents>;
    this.manager = new GameManager(this.nsp, 'hot-potato');
    this.nsp.on('connection', (socket) => this.handleConnection(socket));
  }

  initRoom(roomCode: string, players: HubPlayer[], opts: GameInitOptions): void {
    this.manager.initHubRoom(roomCode, players, opts.onGameFinished, 'hot-potato');
  }

  destroyRoom(roomCode: string): void {
    this.manager.destroyRoom(roomCode);
  }

  private isAuthorized(socket: Socket, roomCode: string): boolean {
    const auth = (socket.handshake.auth || {}) as { playerId?: string; pin?: string };
    return this.ctx.hostAuth.isAuthorizedHost(roomCode, {
      isTv: Boolean(socket.data.isTv),
      playerId: socket.data.playerId || auth.playerId,
      pin: socket.data.pin || auth.pin,
    });
  }

  private handleConnection(socket: Socket<ClientToServerEvents, ServerToClientEvents>): void {
    const auth = (socket.handshake.auth || {}) as { roomCode?: string; mode?: string; playerId?: string; pin?: string };
    if (auth.pin) socket.data.pin = auth.pin;
    if (auth.playerId) socket.data.playerId = auth.playerId;
    if (auth.mode === 'tv' && auth.roomCode && this.ctx.hostAuth.isAuthorizedHost(auth.roomCode, { pin: auth.pin })) {
      socket.data.isTv = true;
    }

    socket.on('attach_host', (payload, ack) => {
      const pin = String((payload as { pin?: string })?.pin || socket.data.pin || auth.pin || '').trim();
      if (!this.ctx.hostAuth.isAuthorizedHost(payload.roomCode, { pin })) {
        return ack?.({ ok: false, error: 'Yetkisiz TV bağlantısı.' });
      }
      const state = this.manager.attachHost(socket.id, payload.roomCode);
      if (!state) return ack?.({ ok: false, error: 'Oda bulunamadı.' });
      socket.data.isTv = true;
      socket.data.pin = pin;
      socket.join(state.roomCode);
      ack?.({ ok: true, data: { state } });
    });

    socket.on('reconnect_player', (payload, ack) => {
      const res = this.manager.reconnectPlayer(socket.id, payload.roomCode, payload.playerId);
      if (!res.ok) return ack?.({ ok: false, error: res.error });
      socket.data.playerId = res.playerId;
      socket.join(res.roomCode);
      ack?.({ ok: true, data: { playerId: res.playerId, roomCode: res.roomCode, state: res.state } });
    });

    socket.on('join_room', (payload, ack) => {
      const res = this.manager.joinRoom(socket.id, payload.roomCode, payload.name, payload.avatar);
      if (!res.ok) return ack?.({ ok: false, error: res.error });
      socket.data.playerId = res.playerId;
      socket.join(res.roomCode);
      ack?.({ ok: true, data: { playerId: res.playerId, roomCode: res.roomCode, state: res.state } });
    });

    socket.on('update_settings', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.updateSettings(payload.roomCode, payload);
      ack?.(res);
    });

    socket.on('kick_player', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.kickPlayer(payload.roomCode, payload.targetPlayerId);
      ack?.(res);
    });

    socket.on('start_game', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.startGame(payload.roomCode);
      ack?.(res);
    });

    socket.on('pass_potato', (payload, ack) => {
      if (!socket.data.isTv && (!socket.data.playerId || payload.playerId !== socket.data.playerId)) {
        return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      }
      const res = this.manager.passPotato(payload);
      ack?.(res.ok ? { ok: true, data: { turnSeq: res.turnSeq! } } : { ok: false, error: res.error });
    });

    socket.on('undo_pass', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.undoPass(payload.roomCode);
      ack?.(res);
    });

    socket.on('next_round', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.nextRound(payload.roomCode);
      ack?.(res);
    });

    socket.on('play_again', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.playAgain(payload.roomCode);
      ack?.(res);
    });

    socket.on('return_to_lobby', (payload, ack) => {
      if (!this.isAuthorized(socket, payload.roomCode)) return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      const res = this.manager.returnToLobby(payload.roomCode);
      ack?.(res);
    });

    socket.on('send_reaction', (payload, ack) => {
      if (!socket.data.isTv && (!socket.data.playerId || payload.playerId !== socket.data.playerId)) {
        return ack?.({ ok: false, error: 'Yetkisiz işlem.' });
      }
      const res = this.manager.sendReaction(payload.roomCode, payload.playerId, payload.emoji);
      ack?.(res);
    });

    socket.on('disconnect', () => {
      this.manager.handleDisconnect(socket.id);
    });
  }
}

export const hotPotatoPlugin = new HotPotatoPlugin();
