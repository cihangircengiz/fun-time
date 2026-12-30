import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { getRepoRoot } from './paths.ts';

let loaded = false;

export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  const root = getRepoRoot();
  const candidates = [path.join(root, '.env'), path.join(process.cwd(), '.env')];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      dotenv.config({ path: file, override: false });
      break;
    }
  }
}

export function getPort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1] !== undefined) {
    const rawFlag = process.argv[portFlagIdx + 1].trim();
    if (rawFlag !== '') {
      const parsed = Number(rawFlag);
      if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535) return parsed;
    }
  }
  const rawEnv = (process.env.PORT ?? '').trim();
  if (rawEnv !== '') {
    const envPort = Number(rawEnv);
    if (Number.isInteger(envPort) && envPort >= 0 && envPort <= 65535) return envPort;
  }
  return 3000;
}

export function isStrictPortEnabled(): boolean {
  const raw = (process.env.STRICT_PORT || '').trim().toLowerCase();
  return raw === '1' || raw === 'true';
}

export function getRoomTtlMs(): number {
  const hours = Number(process.env.ROOM_TTL_HOURS || 6);
  const clamped = Number.isFinite(hours) && hours > 0 ? Math.min(hours, 72) : 6;
  return clamped * 60 * 60 * 1000;
}

export function getTrustProxySetting(): boolean | number {
  const raw = (process.env.TRUST_PROXY || '').trim().toLowerCase();
  if (raw === 'false' || raw === '0' || raw === 'no' || raw === 'off') return false;
  if (raw === 'true' || raw === 'yes' || raw === 'on') return 1;
  if (raw) {
    const num = Number(raw);
    if (Number.isInteger(num) && num >= 1) return Math.min(num, 5);
  }
  return Boolean((process.env.PUBLIC_URL || '').trim()) ? 1 : false;
}

export function isTrustProxyEnabled(): boolean {
  return getTrustProxySetting() !== false;
}

export function getMaxActiveRooms(): number {
  const raw = Number(process.env.MAX_ACTIVE_ROOMS || 200);
  if (!Number.isFinite(raw) || raw <= 0) return 200;
  return Math.max(10, Math.min(2000, Math.floor(raw)));
}

export function getAllowedCorsOrigins(): Set<string> {
  const origins = new Set<string>();
  const candidates = [
    process.env.PUBLIC_URL || '',
    ...(process.env.CORS_ORIGIN || '').split(','),
  ];
  for (const item of candidates) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origins
    }
  }
  return origins;
}
