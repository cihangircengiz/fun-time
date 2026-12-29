import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { shutdownOkurTts, synthesizeWithOkur } from './okurTts.ts';

export type TtsProvider = 'okur' | 'edge';

export interface TtsPreset {
  id: string;
  voice: string;
  rate: string;
  pitch: string;
  okur: {
    speed: number;
    pause: number;
    temperature: number;
    seed: number;
  };
}

export interface TtsAudioResult {
  buffer: Buffer;
  contentType: 'audio/wav' | 'audio/mpeg';
  provider: TtsProvider;
}

const TTS_PRESETS: Record<string, TtsPreset> = {
  ahmet: {
    id: 'ahmet',
    voice: 'tr-TR-AhmetNeural',
    rate: '+4%',
    pitch: '+0Hz',
    okur: { speed: 1.02, pause: 1.0, temperature: 0.95, seed: 42 },
  },
  emel: {
    id: 'emel',
    voice: 'tr-TR-EmelNeural',
    rate: '+4%',
    pitch: '+0Hz',
    okur: { speed: 1.0, pause: 1.0, temperature: 0.95, seed: 108 },
  },
  dramatic_ahmet: {
    id: 'dramatic_ahmet',
    voice: 'tr-TR-AhmetNeural',
    rate: '-6%',
    pitch: '-6Hz',
    okur: { speed: 0.92, pause: 1.25, temperature: 1.0, seed: 77 },
  },
  warm_emel: {
    id: 'warm_emel',
    voice: 'tr-TR-EmelNeural',
    rate: '-2%',
    pitch: '+1Hz',
    okur: { speed: 0.96, pause: 1.08, temperature: 0.92, seed: 21 },
  },
  energetic_ahmet: {
    id: 'energetic_ahmet',
    voice: 'tr-TR-AhmetNeural',
    rate: '+6%',
    pitch: '+2Hz',
    okur: { speed: 1.08, pause: 0.9, temperature: 1.02, seed: 13 },
  },
  energetic_emel: {
    id: 'energetic_emel',
    voice: 'tr-TR-EmelNeural',
    rate: '+6%',
    pitch: '+2Hz',
    okur: { speed: 1.08, pause: 0.9, temperature: 1.02, seed: 99 },
  },
};

const MAX_CACHE_ENTRIES = 200;
const MAX_TEXT_LENGTH = 380;

const cache = new Map<string, TtsAudioResult>();
const inflight = new Map<string, Promise<TtsAudioResult>>();

export function getPreferredTtsProvider(): TtsProvider {
  const raw = (process.env.TTS_PROVIDER || 'okur').trim().toLowerCase();
  return raw === 'edge' ? 'edge' : 'okur';
}

export function sanitizeSpeechText(text: string): string {
  return String(text || '')
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ')
    .replace(/[*_`~#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXT_LENGTH);
}

function resolvePreset(voiceOrPreset?: string): TtsPreset {
  const key = String(voiceOrPreset || '').trim().toLowerCase();
  if (key && Object.prototype.hasOwnProperty.call(TTS_PRESETS, key)) {
    return TTS_PRESETS[key];
  }
  if (key.includes('emel')) return TTS_PRESETS.emel;
  return TTS_PRESETS.ahmet;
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

async function synthesizeWithEdge(clean: string, preset: TtsPreset): Promise<TtsAudioResult> {
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 10_000,
    synthesisTimeoutMs: 12_000,
  });
  try {
    await tts.setMetadata(preset.voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(clean, {
      rate: preset.rate,
      pitch: preset.pitch,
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
    };
  } finally {
    tts.close();
  }
}

export async function synthesizeTurkishSpeech(rawText: string, voiceOrPreset?: string): Promise<TtsAudioResult> {
  const clean = sanitizeSpeechText(rawText);
  if (!clean) {
    throw new Error('Boş metin seslendirilemez.');
  }

  const preset = resolvePreset(voiceOrPreset);
  const preferred = getPreferredTtsProvider();
  const cacheKey = `${preferred}|${preset.id}|${clean}`;

  const hit = cache.get(cacheKey);
  if (hit) {
    setCached(cacheKey, hit);
    return hit;
  }

  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  const job = (async (): Promise<TtsAudioResult> => {
    if (preferred === 'okur') {
      try {
        const res = await synthesizeWithOkur(clean, preset.okur);
        const result: TtsAudioResult = {
          buffer: res.buffer,
          contentType: 'audio/wav',
          provider: 'okur',
        };
        setCached(cacheKey, result);
        return result;
      } catch (err) {
        console.warn('[tts] Okur-TTS başarısız oldu, msedge-tts yedeğine geçiliyor:', err instanceof Error ? err.message : String(err));
      }
    }

    const fallback = await synthesizeWithEdge(clean, preset);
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
  shutdownOkurTts();
}
