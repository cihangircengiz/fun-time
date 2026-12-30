import type http from 'node:http';
import net, { type AddressInfo } from 'node:net';

export interface ListenAvailablePortOptions {
  host?: string;
  maxAttempts?: number;
  strict?: boolean;
}

export interface ListenAvailablePortResult {
  port: number;
  fallbackFrom: number | null;
}

function isPortBusyError(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return code === 'EADDRINUSE' || code === 'EACCES';
}

function createPortBusyError(port: number): NodeJS.ErrnoException {
  const err = new Error(`Port ${port} zaten kullanımda.`) as NodeJS.ErrnoException;
  err.code = 'EADDRINUSE';
  return err;
}

function canBindHost(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const tester = net.createServer();
    tester.unref();

    const finish = (available: boolean) => {
      if (settled) return;
      settled = true;
      resolve(available);
    };

    tester.once('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL') {
        finish(true);
        return;
      }
      finish(false);
    });

    tester.once('listening', () => {
      tester.close(() => finish(true));
    });

    tester.listen(port, host);
  });
}

function tryServerListen(server: http.Server, port: number, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      const addr = server.address() as AddressInfo | null;
      resolve(addr && typeof addr === 'object' ? addr.port : port);
    };

    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

export async function listenOnAvailablePort(
  server: http.Server,
  preferredPort: number,
  options: ListenAvailablePortOptions = {},
): Promise<ListenAvailablePortResult> {
  const host = options.host ?? '0.0.0.0';
  const maxAttempts = options.maxAttempts ?? 50;
  const strict = options.strict ?? false;

  if (preferredPort === 0) {
    const actual = await tryServerListen(server, 0, host);
    return { port: actual, fallbackFrom: null };
  }

  for (let offset = 0; offset < maxAttempts; offset += 1) {
    const candidate = preferredPort + offset;
    if (candidate > 65535) break;

    const ipv4Free = await canBindHost(candidate, '127.0.0.1');
    const ipv6Free = ipv4Free ? await canBindHost(candidate, '::1') : false;
    if (!ipv4Free || !ipv6Free) {
      if (strict) {
        throw createPortBusyError(candidate);
      }
      continue;
    }

    try {
      const actual = await tryServerListen(server, candidate, host);
      return {
        port: actual,
        fallbackFrom: actual !== preferredPort ? preferredPort : null,
      };
    } catch (err) {
      if (isPortBusyError(err) && !strict) {
        continue;
      }
      throw err;
    }
  }

  if (strict) {
    throw createPortBusyError(preferredPort);
  }

  const actual = await tryServerListen(server, 0, host);
  return {
    port: actual,
    fallbackFrom: preferredPort,
  };
}
