import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { listenOnAvailablePort } from '../apps/server/src/services/port.ts';

const activeServers: Array<http.Server | net.Server> = [];

function track<T extends http.Server | net.Server>(srv: T): T {
  activeServers.push(srv);
  return srv;
}

function listenRaw(server: net.Server, port: number, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      const addr = server.address() as AddressInfo;
      resolve(addr.port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

function closeServer(server: http.Server | net.Server): Promise<void> {
  return new Promise((resolve) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close(() => resolve());
  });
}

afterEach(async () => {
  await Promise.all(activeServers.splice(0).map(closeServer));
});

async function canReservePort(port: number, host: string): Promise<boolean> {
  const probe = net.createServer();
  try {
    await listenRaw(probe, port, host);
    await closeServer(probe);
    return true;
  } catch {
    return false;
  }
}

async function findFreeConsecutiveBase(count: number): Promise<number> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const probe = net.createServer();
    const base = await listenRaw(probe, 0, '0.0.0.0');
    await closeServer(probe);
    if (base + count > 65535) continue;

    let allFree = true;
    for (let i = 0; i < count; i += 1) {
      const candidate = base + i;
      const freeV4 = await canReservePort(candidate, '127.0.0.1');
      const freeAny = freeV4 && (await canReservePort(candidate, '0.0.0.0'));
      if (!freeAny) {
        allFree = false;
        break;
      }
    }
    if (allFree) return base;
  }
  throw new Error('Could not find free consecutive ports for test');
}

describe('listenOnAvailablePort', () => {
  it('falls back to the next free port when preferred port is busy on 0.0.0.0', async () => {
    const base = await findFreeConsecutiveBase(2);
    const blocker = track(net.createServer());
    await listenRaw(blocker, base, '0.0.0.0');

    const srv = track(http.createServer());
    const result = await listenOnAvailablePort(srv, base, { host: '0.0.0.0' });

    expect(result.port).toBe(base + 1);
    expect(result.fallbackFrom).toBe(base);
  });

  it('skips consecutive busy ports across 127.0.0.1 and 0.0.0.0', async () => {
    const base = await findFreeConsecutiveBase(3);
    const blocker1 = track(net.createServer());
    const blocker2 = track(net.createServer());
    await listenRaw(blocker1, base, '127.0.0.1');
    await listenRaw(blocker2, base + 1, '0.0.0.0');

    const srv = track(http.createServer());
    const result = await listenOnAvailablePort(srv, base, { host: '0.0.0.0' });

    expect(result.port).toBe(base + 2);
    expect(result.fallbackFrom).toBe(base);
  });

  it('throws EADDRINUSE when strict mode is enabled and preferred port is busy', async () => {
    const base = await findFreeConsecutiveBase(1);
    const blocker = track(net.createServer());
    await listenRaw(blocker, base, '0.0.0.0');

    const srv = track(http.createServer());
    await expect(listenOnAvailablePort(srv, base, { host: '0.0.0.0', strict: true })).rejects.toMatchObject({
      code: 'EADDRINUSE',
    });
  });

  it('binds an ephemeral port with null fallbackFrom when preferredPort is 0', async () => {
    const srv = track(http.createServer());
    const result = await listenOnAvailablePort(srv, 0, { host: '0.0.0.0' });

    expect(result.port).toBeGreaterThan(0);
    expect(result.fallbackFrom).toBeNull();
  });
});
