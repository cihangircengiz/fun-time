import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { Socket } from 'socket.io';

interface BucketEntry {
  hits: number[];
}

export class RateLimiter {
  private buckets = new Map<string, BucketEntry>();
  private cleanupTimer: NodeJS.Timeout;

  constructor() {
    this.cleanupTimer = setInterval(() => this.sweep(), 5 * 60 * 1000);
    if (typeof this.cleanupTimer.unref === 'function') this.cleanupTimer.unref();
  }

  check(bucket: string, key: string, max: number, windowMs: number): boolean {
    const fullKey = `${bucket}:${key}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    let entry = this.buckets.get(fullKey);
    if (!entry) {
      entry = { hits: [] };
      this.buckets.set(fullKey, entry);
    }
    while (entry.hits.length > 0 && entry.hits[0] <= cutoff) {
      entry.hits.shift();
    }
    if (entry.hits.length >= max) {
      return false;
    }
    entry.hits.push(now);
    return true;
  }

  middleware(bucket: string, max: number, windowMs: number, errorMessage = 'Çok fazla istek gönderdiniz, lütfen biraz bekleyin.') {
    return (req: Request, res: Response, next: NextFunction): void => {
      const ip = getClientIp(req);
      if (!this.check(bucket, ip, max, windowMs)) {
        res.status(429).json({ error: errorMessage });
        return;
      }
      next();
    };
  }

  private sweep(): void {
    const cutoff = Date.now() - 2 * 60 * 60 * 1000;
    for (const [k, entry] of this.buckets.entries()) {
      entry.hits = entry.hits.filter((t) => t > cutoff);
      if (entry.hits.length === 0) this.buckets.delete(k);
    }
  }

  dispose(): void {
    clearInterval(this.cleanupTimer);
  }
}

export function safePinEquals(input: string | null | undefined, expected: string | null | undefined): boolean {
  const a = String(input || '').trim();
  const b = String(expected || '').trim();
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getClientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function getSocketClientIp(socket: Socket, trustProxy: boolean | number): string {
  if (trustProxy) {
    const cfIp = socket.handshake.headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
    const fwd = socket.handshake.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      const parts = fwd.split(',').map((p) => p.trim()).filter(Boolean);
      if (parts.length > 0) {
        const hops = typeof trustProxy === 'number' ? trustProxy : 1;
        return parts[Math.max(0, parts.length - hops)];
      }
    }
  }
  return socket.handshake.address || 'unknown';
}

export function isLocalRequest(req: Request): boolean {
  if ((process.env.PUBLIC_URL || '').trim()) return false;
  const proxyHeaders = [
    'x-forwarded-for',
    'x-forwarded-host',
    'x-real-ip',
    'cf-connecting-ip',
    'forwarded',
  ];
  for (const header of proxyHeaders) {
    if (req.headers[header]) return false;
  }
  const ip = req.socket?.remoteAddress || '';
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}
