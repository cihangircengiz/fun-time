import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { synthesizeWithGoogle, type GoogleVoiceId } from './googleTts.ts';

export type TtsProvider = 'google' | 'edge';
export type TtsResponseProvider = 'google' | 'google-cloud' | 'edge';
export type TtsVoiceId = GoogleVoiceId;

export interface TtsSynthOptions {
  voice?: string;
  speed?: number;
  provider?: TtsProvider;
}

export interface TtsAudioResult {
  buffer: Buffer;
  contentType: 'audio/mpeg';
  provider: TtsResponseProvider;
  voice: TtsVoiceId;
  speedApplied: boolean;
}

interface ResolvedVoice {
  voiceId: TtsVoiceId;
  edgeVoice: string;
  speed: number;
  edgeRate: string;
  edgePitch: string;
}

const MAX_CACHE_ENTRIES = 200;
const MAX_TEXT_LENGTH = 380;

const cache = new Map<string, TtsAudioResult>();
const inflight = new Map<string, Promise<TtsAudioResult>>();

export function getPreferredTtsProvider(): TtsProvider {
  const raw = (process.env.TTS_PROVIDER || 'google').trim().toLowerCase();
  return raw === 'edge' ? 'edge' : 'google';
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
  const isMale =
    key === 'male' || key === 'cem' || key === 'ahmet' || key === 'dramatic_ahmet' || key === 'energetic_ahmet';
  const voiceId: TtsVoiceId = isMale ? 'male' : 'female';
  const edgeVoice = isMale ? 'tr-TR-AhmetNeural' : 'tr-TR-EmelNeural';

  let defaultSpeed = 1.0;
  let edgePitch = '+0Hz';
  if (key === 'dramatic_ahmet') {
    defaultSpeed = 0.94;
    edgePitch = '-6Hz';
  } else if (key === 'warm_emel') {
    defaultSpeed = 0.98;
    edgePitch = '+1Hz';
  } else if (key.startsWith('energetic_')) {
    defaultSpeed = 1.06;
    edgePitch = '+2Hz';
  }

  const speed = Number.isFinite(speedOverride) ? clamp(Number(speedOverride), 0.75, 1.35) : defaultSpeed;
  const pct = Math.round((speed - 1) * 100);
  const edgeRate = `${pct >= 0 ? '+' : ''}${pct}%`;

  return { voiceId, edgeVoice, speed, edgeRate, edgePitch };
}

function setCached(key: string, result: TtsAudioResult): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, result);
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
    opts.provider === 'edge' || opts.provider === 'google' ? opts.provider : getPreferredTtsProvider();
  const cacheKey = `${preferred}|${resolved.voiceId}|${resolved.speed.toFixed(2)}|${clean}`;

  const hit = cache.get(cacheKey);
  if (hit) {
    setCached(cacheKey, hit);
    return hit;
  }

  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  const job = (async (): Promise<TtsAudioResult> => {
    if (preferred === 'google') {
      try {
        const res = await synthesizeWithGoogle(clean, {
          voice: resolved.voiceId,
          speed: resolved.speed,
        });
        const result: TtsAudioResult = {
          buffer: res.buffer,
          contentType: 'audio/mpeg',
          provider: res.provider,
          voice: resolved.voiceId,
          speedApplied: res.speedApplied,
        };
        setCached(cacheKey, result);
        return result;
      } catch (err) {
        console.warn(
          '[tts] Google TTS başarısız oldu, msedge-tts yedeğine geçiliyor:',
          err instanceof Error ? err.message : String(err),
        );
      }
    }

    const fallback = await synthesizeWithEdge(clean, resolved);
    setCached(cacheKey, fallback);
    return fallback;
  })();

  inflight.set(cacheKey, job);
  try {
    return await job;
  } finally {
    inflight.delete(cacheKey);
  }
}

export function shutdownTts(): void {
  // No local subprocesses to terminate for cloud/network TTS providers.
}
