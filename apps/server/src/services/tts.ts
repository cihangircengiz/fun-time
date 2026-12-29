import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export interface TtsPreset {
  id: string;
  voice: string;
  rate: string;
  pitch: string;
}

const TTS_PRESETS: Record<string, TtsPreset> = {
  ahmet: { id: 'ahmet', voice: 'tr-TR-AhmetNeural', rate: '+4%', pitch: '+0Hz' },
  emel: { id: 'emel', voice: 'tr-TR-EmelNeural', rate: '+4%', pitch: '+0Hz' },
  dramatic_ahmet: { id: 'dramatic_ahmet', voice: 'tr-TR-AhmetNeural', rate: '-6%', pitch: '-6Hz' },
  warm_emel: { id: 'warm_emel', voice: 'tr-TR-EmelNeural', rate: '-2%', pitch: '+1Hz' },
  energetic_ahmet: { id: 'energetic_ahmet', voice: 'tr-TR-AhmetNeural', rate: '+6%', pitch: '+2Hz' },
  energetic_emel: { id: 'energetic_emel', voice: 'tr-TR-EmelNeural', rate: '+6%', pitch: '+2Hz' },
};

const MAX_CACHE_ENTRIES = 200;
const MAX_TEXT_LENGTH = 380;

const cache = new Map<string, Buffer>();
const inflight = new Map<string, Promise<Buffer>>();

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

function setCached(key: string, buf: Buffer): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, buf);
}

export async function synthesizeTurkishSpeech(rawText: string, voiceOrPreset?: string): Promise<Buffer> {
  const clean = sanitizeSpeechText(rawText);
  if (!clean) {
    throw new Error('Boş metin seslendirilemez.');
  }

  const preset = resolvePreset(voiceOrPreset);
  const cacheKey = `${preset.id}|${clean}`;

  const hit = cache.get(cacheKey);
  if (hit) {
    setCached(cacheKey, hit);
    return hit;
  }

  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  const job = (async () => {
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
      setCached(cacheKey, audioBuf);
      return audioBuf;
    } finally {
      tts.close();
    }
  })();

  inflight.set(cacheKey, job);
  try {
    return await job;
  } finally {
    inflight.delete(cacheKey);
  }
}
