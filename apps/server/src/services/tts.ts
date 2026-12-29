import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { isGeminiTtsConfigured, synthesizeWithGemini } from './geminiTts.ts';
import { isGoogleCloudTtsConfigured, synthesizeWithGoogle, type GoogleVoiceId } from './googleTts.ts';

export type TtsProvider = 'google' | 'edge' | 'gemini';
export type TtsResponseProvider = 'google-chirp3' | 'google-wavenet' | 'google' | 'gemini' | 'edge';
export type TtsVoiceId = GoogleVoiceId;

export interface TtsSynthOptions {
  voice?: string;
  speed?: number;
  provider?: TtsProvider;
}

export interface TtsAudioResult {
  buffer: Buffer;
  contentType: 'audio/wav' | 'audio/mpeg';
  provider: TtsResponseProvider;
  voice: TtsVoiceId;
  speedApplied: boolean;
  cacheHit?: boolean;
}

interface ResolvedVoice {
  voiceId: TtsVoiceId;
  gender: 'male' | 'female';
  edgeVoice: string;
  speed: number;
  edgeRate: string;
  edgePitch: string;
}

interface DiskCacheMeta {
  contentType: 'audio/wav' | 'audio/mpeg';
  provider: TtsResponseProvider;
  voice: TtsVoiceId;
  speedApplied: boolean;
}

const MAX_RAM_ENTRIES = 500;
const MAX_DISK_ENTRIES = 400;
const MAX_TEXT_LENGTH = 380;
const DISK_CACHE_DIR = path.join(os.tmpdir(), 'fun-time-tts-cache');

const ramCache = new Map<string, TtsAudioResult>();
const inflight = new Map<string, Promise<TtsAudioResult>>();

export function getPreferredTtsProvider(): TtsProvider {
  const raw = (process.env.TTS_PROVIDER || '').trim().toLowerCase();
  if (raw === 'edge') return 'edge';
  if (raw === 'gemini') return 'gemini';
  if (raw === 'google') return 'google';
  if (isGoogleCloudTtsConfigured()) return 'google';
  if (isGeminiTtsConfigured()) return 'gemini';
  return 'google';
}

export function sanitizeSpeechText(text: string): string {
  return String(text || '')
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ')
    .replace(/[*_`~#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXT_LENGTH);
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function resolveVoiceAndStyle(voiceOrPreset?: string, speedOverride?: number): ResolvedVoice {
  const key = String(voiceOrPreset || '').trim().toLowerCase();
  let voiceId: TtsVoiceId = 'fenrir';
  if (
    key === 'fenrir' ||
    key === 'puck' ||
    key === 'zephyr' ||
    key === 'aoede' ||
    key === 'wavenet_male' ||
    key === 'wavenet_female'
  ) {
    voiceId = key;
  } else if (key === 'female' || key.includes('emel') || key === 'antalia') {
    voiceId = 'zephyr';
  }

  const gender: 'male' | 'female' =
    voiceId === 'zephyr' || voiceId === 'aoede' || voiceId === 'wavenet_female' ? 'female' : 'male';
  const edgeVoice = gender === 'female' ? 'tr-TR-EmelNeural' : 'tr-TR-AhmetNeural';

  let defaultSpeed = 1.05;
  let edgePitch = '+3Hz';
  if (key === 'dramatic_ahmet') {
    defaultSpeed = 0.94;
    edgePitch = '-4Hz';
  } else if (key === 'warm_emel') {
    defaultSpeed = 0.98;
    edgePitch = '+2Hz';
  } else if (key.startsWith('energetic_')) {
    defaultSpeed = 1.08;
    edgePitch = '+4Hz';
  }

  const speed = Number.isFinite(speedOverride) ? clamp(Number(speedOverride), 0.75, 1.35) : defaultSpeed;
  const edgePct = Math.round((speed - 1) * 100) + 5;
  const edgeRate = `${edgePct >= 0 ? '+' : ''}${edgePct}%`;

  return { voiceId, gender, edgeVoice, speed, edgeRate, edgePitch };
}

function setRamCached(key: string, result: TtsAudioResult): void {
  if (ramCache.has(key)) {
    ramCache.delete(key);
  } else if (ramCache.size >= MAX_RAM_ENTRIES) {
    const oldest = ramCache.keys().next().value;
    if (oldest !== undefined) ramCache.delete(oldest);
  }
  ramCache.set(key, { ...result, cacheHit: false });
}

function hashCacheKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 24);
}

function readDiskCache(key: string): TtsAudioResult | null {
  try {
    const hash = hashCacheKey(key);
    const metaPath = path.join(DISK_CACHE_DIR, `${hash}.json`);
    const audioPath = path.join(DISK_CACHE_DIR, `${hash}.audio`);
    if (!fs.existsSync(metaPath) || !fs.existsSync(audioPath)) return null;
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as DiskCacheMeta;
    const buffer = fs.readFileSync(audioPath);
    if (buffer.length < 500) return null;
    return {
      buffer,
      contentType: meta.contentType,
      provider: meta.provider,
      voice: meta.voice,
      speedApplied: Boolean(meta.speedApplied),
      cacheHit: true,
    };
  } catch {
    return null;
  }
}

function pruneDiskCacheIfNeeded(): void {
  try {
    if (!fs.existsSync(DISK_CACHE_DIR)) return;
    const metas = fs
      .readdirSync(DISK_CACHE_DIR)
      .filter((f) => f.endsWith('.json'))
      .map((f) => {
        const full = path.join(DISK_CACHE_DIR, f);
        return { full, mtimeMs: fs.statSync(full).mtimeMs };
      });
    if (metas.length <= MAX_DISK_ENTRIES) return;
    metas.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const toRemove = metas.slice(0, metas.length - MAX_DISK_ENTRIES);
    for (const item of toRemove) {
      try {
        fs.unlinkSync(item.full);
        fs.unlinkSync(item.full.replace(/\.json$/, '.audio'));
      } catch {
        // ignore cleanup error
      }
    }
  } catch {
    // ignore
  }
}

function writeDiskCache(key: string, result: TtsAudioResult): void {
  try {
    fs.mkdirSync(DISK_CACHE_DIR, { recursive: true });
    const hash = hashCacheKey(key);
    const metaPath = path.join(DISK_CACHE_DIR, `${hash}.json`);
    const audioPath = path.join(DISK_CACHE_DIR, `${hash}.audio`);
    const meta: DiskCacheMeta = {
      contentType: result.contentType,
      provider: result.provider,
      voice: result.voice,
      speedApplied: result.speedApplied,
    };
    fs.writeFileSync(`${audioPath}.tmp`, result.buffer);
    fs.renameSync(`${audioPath}.tmp`, audioPath);
    fs.writeFileSync(`${metaPath}.tmp`, JSON.stringify(meta), 'utf8');
    fs.renameSync(`${metaPath}.tmp`, metaPath);
    pruneDiskCacheIfNeeded();
  } catch {
    // disk cache is best-effort
  }
}

function isPrimaryMatch(preferred: TtsProvider, actual: TtsResponseProvider): boolean {
  if (preferred === actual) return true;
  if (preferred === 'google') {
    return actual === 'google-chirp3' || actual === 'google-wavenet' || actual === 'google';
  }
  return false;
}

async function synthesizeWithEdge(clean: string, resolved: ResolvedVoice): Promise<TtsAudioResult> {
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 10_000,
    synthesisTimeoutMs: 12_000,
  });
  try {
    await tts.setMetadata(resolved.edgeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(clean, {
      rate: resolved.edgeRate,
      pitch: resolved.edgePitch,
    });

    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const audioBuf = Buffer.concat(chunks);
    if (audioBuf.length === 0) {
      throw new Error('Boş ses çıktısı alındı.');
    }
    return {
      buffer: audioBuf,
      contentType: 'audio/mpeg',
      provider: 'edge',
      voice: resolved.voiceId,
      speedApplied: true,
    };
  } finally {
    tts.close();
  }
}

export async function synthesizeTurkishSpeech(
  rawText: string,
  voiceOrOptions?: string | TtsSynthOptions,
): Promise<TtsAudioResult> {
  const clean = sanitizeSpeechText(rawText);
  if (!clean) {
    throw new Error('Boş metin seslendirilemez.');
  }

  const opts: TtsSynthOptions =
    typeof voiceOrOptions === 'string' ? { voice: voiceOrOptions } : voiceOrOptions || {};

  const resolved = resolveVoiceAndStyle(opts.voice, opts.speed);
  const preferred: TtsProvider =
    opts.provider === 'edge' || opts.provider === 'google' || opts.provider === 'gemini'
      ? opts.provider
      : getPreferredTtsProvider();
  const primaryKey = `${preferred}|${resolved.voiceId}|${resolved.speed.toFixed(2)}|${clean}`;

  const ramHit = ramCache.get(primaryKey);
  if (ramHit) {
    setRamCached(primaryKey, ramHit);
    return { ...ramHit, cacheHit: true };
  }

  const diskHit = readDiskCache(primaryKey);
  if (diskHit) {
    setRamCached(primaryKey, diskHit);
    return diskHit;
  }

  const existing = inflight.get(primaryKey);
  if (existing) return existing;

  const job = (async (): Promise<TtsAudioResult> => {
    const attemptOrder: TtsProvider[] =
      preferred === 'google'
        ? ['google', 'edge']
        : preferred === 'gemini'
          ? ['gemini', 'google', 'edge']
          : ['edge', 'google'];

    let lastErr: unknown = null;
    for (const candidate of attemptOrder) {
      try {
        let res: TtsAudioResult;
        if (candidate === 'gemini') {
          const g = await synthesizeWithGemini(clean, {
            voice: resolved.gender,
            speed: resolved.speed,
          });
          res = {
            buffer: g.buffer,
            contentType: g.contentType,
            provider: 'gemini',
            voice: resolved.voiceId,
            speedApplied: g.speedApplied,
            cacheHit: false,
          };
        } else if (candidate === 'google') {
          const g = await synthesizeWithGoogle(clean, {
            voice: resolved.voiceId,
            speed: resolved.speed,
          });
          res = {
            buffer: g.buffer,
            contentType: g.contentType,
            provider: g.provider,
            voice: resolved.voiceId,
            speedApplied: g.speedApplied,
            cacheHit: false,
          };
        } else {
          res = { ...(await synthesizeWithEdge(clean, resolved)), cacheHit: false };
        }

        if (isPrimaryMatch(preferred, res.provider)) {
          setRamCached(primaryKey, res);
          writeDiskCache(primaryKey, res);
        } else {
          const fbKey = `${res.provider}|${resolved.voiceId}|${resolved.speed.toFixed(2)}|${clean}`;
          setRamCached(fbKey, res);
        }
        return res;
      } catch (err) {
        lastErr = err;
        console.warn(
          `[tts] ${candidate} başarısız oldu, sıradaki motora geçiliyor:`,
          err instanceof Error ? err.message : String(err),
        );
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('Ses sentezleme başarısız oldu.');
  })();

  inflight.set(primaryKey, job);
  try {
    return await job;
  } finally {
    inflight.delete(primaryKey);
  }
}

export function shutdownTts(): void {
  // No local subprocesses to terminate for cloud/network TTS providers.
}
