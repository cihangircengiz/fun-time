import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_AVATAR,
  HUB_C2S,
  HUB_S2C,
  type HubAck,
  type HubRoomSnapshot,
} from '@fun-time/shared';
import { HubRoomManager } from '../apps/server/src/hub/roomManager.ts';
import { RateLimiter } from '../apps/server/src/services/rateLimit.ts';

function emitAck<T = unknown>(
  sock: ClientSocket,
  event: string,
  payload: unknown = {},
): Promise<HubAck<T>> {
  return new Promise((resolve) => {
    sock.emit(event, payload, (res: HubAck<T>) => resolve(res));
  });
}

function waitForState(
  sock: ClientSocket,
  predicate: (snap: HubRoomSnapshot) => boolean,
  timeoutMs = 3000,
): Promise<HubRoomSnapshot> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      sock.off(HUB_S2C.STATE, handler);
      reject(new Error('Timed out waiting for expected hub:state snapshot'));
    }, timeoutMs);
    const handler = (snap: HubRoomSnapshot) => {
      if (predicate(snap)) {
        clearTimeout(timer);
        sock.off(HUB_S2C.STATE, handler);
        resolve(snap);
      }
    };
    sock.on(HUB_S2C.STATE, handler);
  });
}

describe('Hub remote host grant & revoke sync', () => {
  let httpServer: http.Server | null = null;
  let io: Server | null = null;
  let rateLimiter: RateLimiter | null = null;
  let clients: ClientSocket[] = [];

  async function setupServer() {
    httpServer = http.createServer();
    io = new Server(httpServer);
    rateLimiter = new RateLimiter();
    const hub = new HubRoomManager(io, rateLimiter);
    io.on('connection', (socket) => hub.attachSocketHandlers(socket));

    await new Promise<void>((resolve) => {
      httpServer!.listen(0, '127.0.0.1', () => resolve());
    });
    const { port } = httpServer.address() as AddressInfo;
    const url = `http://127.0.0.1:${port}`;

    const connectClient = () =>
      new Promise<ClientSocket>((resolve, reject) => {
        const s = ioc(url, { transports: ['websocket'], reconnection: false });
        clients.push(s);
        s.once('connect', () => resolve(s));
        s.once('connect_error', reject);
      });

    return { connectClient };
  }

  afterEach(async () => {
    for (const c of clients) {
      c.disconnect();
    }
    clients = [];
    rateLimiter?.dispose();
    rateLimiter = null;
    if (io) {
      await new Promise<void>((resolve) => io!.close(() => resolve()));
      io = null;
    }
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
      httpServer = null;
    }
  });

  it('grants, revokes, blocks commands, and keeps revoked state on rejoin', async () => {
    const { connectClient } = await setupServer();
    const tv = await connectClient();
    const player = await connectClient();

    const created = await emitAck<{ roomCode: string; hostPin: string }>(tv, HUB_C2S.CREATE_ROOM);
    expect(created.ok).toBe(true);
    const { roomCode, hostPin } = created.data!;

    const joined = await emitAck<{
      roomCode: string;
      playerId: string;
      isRemoteHost?: boolean;
      hostPin?: string;
    }>(player, HUB_C2S.JOIN_ROOM, {
      roomCode,
      playerId: 'p1',
      name: 'Ayşe',
      avatar: DEFAULT_AVATAR,
    });
    expect(joined.ok).toBe(true);
    expect(joined.data?.isRemoteHost).toBe(false);
    expect(joined.data?.hostPin).toBeUndefined();

    const deniedBeforeGrant = await emitAck(player, HUB_C2S.TOGGLE_NEW_YEAR, { enabled: false });
    expect(deniedBeforeGrant.ok).toBe(false);

    // Grant remote host from TV
    const grantedStatePromise = waitForState(
      player,
      (snap) =>
        snap.players.find((p) => p.playerId === 'p1')?.isRemoteHost === true &&
        snap.hostPin === hostPin,
    );
    const grantRes = await emitAck(tv, HUB_C2S.GRANT_REMOTE, { playerId: 'p1' });
    expect(grantRes.ok).toBe(true);
    const grantedSnap = await grantedStatePromise;
    expect(grantedSnap.hostPin).toBe(hostPin);

    const allowedWhileGranted = await emitAck(player, HUB_C2S.TOGGLE_NEW_YEAR, { enabled: false });
    expect(allowedWhileGranted.ok).toBe(true);

    // Revoke remote host from TV
    const revokedStatePromise = waitForState(
      player,
      (snap) =>
        snap.players.find((p) => p.playerId === 'p1')?.isRemoteHost === false &&
        snap.hostPin === undefined,
    );
    const revokeRes = await emitAck(tv, HUB_C2S.REVOKE_REMOTE, { playerId: 'p1' });
    expect(revokeRes.ok).toBe(true);
    const revokedSnap = await revokedStatePromise;
    expect(revokedSnap.hostPin).toBeUndefined();

    const deniedAfterRevoke = await emitAck(player, HUB_C2S.TOGGLE_NEW_YEAR, { enabled: true });
    expect(deniedAfterRevoke.ok).toBe(false);

    // Rejoin on the same socket must stay non-host without hostPin
    const rejoined = await emitAck<{
      roomCode: string;
      playerId: string;
      isRemoteHost?: boolean;
      hostPin?: string;
    }>(player, HUB_C2S.JOIN_ROOM, {
      roomCode,
      playerId: 'p1',
      name: 'Ayşe',
      avatar: DEFAULT_AVATAR,
    });
    expect(rejoined.ok).toBe(true);
    expect(rejoined.data?.isRemoteHost).toBe(false);
    expect(rejoined.data?.hostPin).toBeUndefined();

    const deniedAfterRejoin = await emitAck(player, HUB_C2S.TOGGLE_NEW_YEAR, { enabled: true });
    expect(deniedAfterRejoin.ok).toBe(false);
  });

  it('strips remote host access after AUTH_HOST_PIN when TV revokes permission', async () => {
    const { connectClient } = await setupServer();
    const tv = await connectClient();
    const player = await connectClient();

    const created = await emitAck<{ roomCode: string; hostPin: string }>(tv, HUB_C2S.CREATE_ROOM);
    expect(created.ok).toBe(true);
    const { roomCode, hostPin } = created.data!;

    const joined = await emitAck(player, HUB_C2S.JOIN_ROOM, {
      roomCode,
      playerId: 'p2',
      name: 'Mehmet',
      avatar: DEFAULT_AVATAR,
    });
    expect(joined.ok).toBe(true);

    const authStatePromise = waitForState(
      player,
      (snap) =>
        snap.players.find((p) => p.playerId === 'p2')?.isRemoteHost === true &&
        snap.hostPin === hostPin,
    );
    const authRes = await emitAck<{ hostPin: string }>(player, HUB_C2S.AUTH_HOST_PIN, { pin: hostPin });
    expect(authRes.ok).toBe(true);
    expect(authRes.data?.hostPin).toBe(hostPin);
    await authStatePromise;

    const allowedAfterPin = await emitAck(player, HUB_C2S.TOGGLE_NEW_YEAR, { enabled: false });
    expect(allowedAfterPin.ok).toBe(true);

    const revokedStatePromise = waitForState(
      player,
      (snap) =>
        snap.players.find((p) => p.playerId === 'p2')?.isRemoteHost === false &&
        snap.hostPin === undefined,
    );
    const revokeRes = await emitAck(tv, HUB_C2S.REVOKE_REMOTE, { playerId: 'p2' });
    expect(revokeRes.ok).toBe(true);
    const revokedSnap = await revokedStatePromise;
    expect(revokedSnap.hostPin).toBeUndefined();

    const deniedAfterRevoke = await emitAck(player, HUB_C2S.TOGGLE_NEW_YEAR, { enabled: true });
    expect(deniedAfterRevoke.ok).toBe(false);
  });
});
