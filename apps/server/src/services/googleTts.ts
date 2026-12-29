export type GoogleVoiceId =
  | 'fenrir'
  | 'puck'
  | 'zephyr'
  | 'aoede'
  | 'wavenet_male'
  | 'wavenet_female';

export interface GoogleSynthResult {
  buffer: Buffer;
  contentType: 'audio/mpeg';
  provider: 'google-chirp3' | 'google-wavenet' | 'google';
  speedApplied: boolean;
}

const FREE_GOOGLE_TTS_URL = 'https://translate.google.com/translate_tts';
const CLOUD_GOOGLE_TTS_URL = 'https://texttospeech.googleapis.com/v1/text:synthesize';
const GOOGLE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const CLOUD_VOICE_MAP: Record<
  GoogleVoiceId,
  { name: string; tier: 'google-chirp3' | 'google-wavenet'; fallbackName?: string }
> = {
  fenrir: { name: 'tr-TR-Chirp3-HD-Fenrir', tier: 'google-chirp3', fallbackName: 'tr-TR-Wavenet-B' },
  puck: { name: 'tr-TR-Chirp3-HD-Puck', tier: 'google-chirp3', fallbackName: 'tr-TR-Wavenet-E' },
  zephyr: { name: 'tr-TR-Chirp3-HD-Zephyr', tier: 'google-chirp3', fallbackName: 'tr-TR-Wavenet-D' },
  aoede: { name: 'tr-TR-Chirp3-HD-Aoede', tier: 'google-chirp3', fallbackName: 'tr-TR-Wavenet-C' },
  wavenet_male: { name: 'tr-TR-Wavenet-B', tier: 'google-wavenet' },
  wavenet_female: { name: 'tr-TR-Wavenet-D', tier: 'google-wavenet' },
};

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function isGoogleCloudTtsConfigured(): boolean {
  return Boolean((process.env.GOOGLE_TTS_API_KEY || '').trim());
}

/**
 * Splits Turkish text cleanly into chunks <= maxLen chars so Google Translate TTS
 * synthesizes long wishes/announcements without truncation.
 */
export function splitTextIntoChunks(text: string, maxLen = 180): string[] {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks: string[] = [];

  const pushOversized = (segment: string) => {
    const trimmed = segment.trim();
    if (!trimmed) return;
    if (trimmed.length <= maxLen) {
      chunks.push(trimmed);
      return;
    }
    const words = trimmed.split(' ');
    let cur = '';
    for (const w of words) {
      if (w.length > maxLen) {
        if (cur) {
          chunks.push(cur);
          cur = '';
        }
        for (let i = 0; i < w.length; i += maxLen) {
          chunks.push(w.slice(i, i + maxLen));
        }
        continue;
      }
      const next = cur ? `${cur} ${w}` : w;
      if (next.length <= maxLen) {
        cur = next;
      } else {
        chunks.push(cur);
        cur = w;
      }
    }
    if (cur) chunks.push(cur);
  };

  const sentences = clean.match(/[^.!?]+[.!?]*/g) || [clean];
  let buffer = '';
  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    const candidate = buffer ? `${buffer} ${trimmed}` : trimmed;
    if (candidate.length <= maxLen) {
      buffer = candidate;
    } else {
      if (buffer) {
        chunks.push(buffer);
        buffer = '';
      }
      if (trimmed.length <= maxLen) {
        buffer = trimmed;
      } else {
        const clauses = trimmed.match(/[^,;:]+[,;:]*/g) || [trimmed];
        let cBuf = '';
        for (const cl of clauses) {
          const ct = cl.trim();
          if (!ct) continue;
          const cc = cBuf ? `${cBuf} ${ct}` : ct;
          if (cc.length <= maxLen) {
            cBuf = cc;
          } else {
            if (cBuf) {
              chunks.push(cBuf);
              cBuf = '';
            }
            pushOversized(ct);
          }
        }
        if (cBuf) buffer = cBuf;
      }
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks;
}

async function callCloudSynthesize(
  clean: string,
  voiceName: string,
  tier: 'google-chirp3' | 'google-wavenet',
  speed: number,
  apiKey: string,
): Promise<GoogleSynthResult> {
  const speakingRate = Number(clamp(speed, 0.75, 1.35).toFixed(2));
  const res = await fetch(CLOUD_GOOGLE_TTS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
    },
    body: JSON.stringify({
      input: { text: clean },
      voice: {
        languageCode: 'tr-TR',
        name: voiceName,
      },
      audioConfig: {
        audioEncoding: 'MP3',
        speakingRate,
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google Cloud TTS (${voiceName}) HTTP ${res.status}: ${errText.slice(0, 140)}`);
  }
  const data = (await res.json()) as { audioContent?: string };
  if (!data?.audioContent) {
    throw new Error('Google Cloud TTS boş audioContent döndürdü.');
  }
  const buffer = Buffer.from(data.audioContent, 'base64');
  if (buffer.length < 500) {
    throw new Error('Google Cloud TTS çok kısa ses döndürdü.');
  }
  return {
    buffer,
    contentType: 'audio/mpeg',
    provider: tier,
    speedApplied: true,
  };
}

async function synthesizeWithGoogleTranslate(clean: string): Promise<GoogleSynthResult> {
  const parts = splitTextIntoChunks(clean, 180);
  if (parts.length === 0) {
    throw new Error('Boş metin seslendirilemez.');
  }

  const buffers: Buffer[] = [];
  for (const part of parts) {
    const params = new URLSearchParams({
      ie: 'UTF-8',
      tl: 'tr',
      client: 'tw-ob',
      q: part,
    });
    const res = await fetch(`${FREE_GOOGLE_TTS_URL}?${params.toString()}`, {
      headers: {
        'User-Agent': GOOGLE_UA,
        Referer: 'https://translate.google.com/',
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      throw new Error(`Google Translate TTS HTTP ${res.status}`);
    }
    const chunkBuf = Buffer.from(await res.arrayBuffer());
    if (chunkBuf.length < 200) {
      throw new Error('Google Translate TTS çok kısa ses döndürdü.');
    }
    buffers.push(chunkBuf);
  }

  const buffer = Buffer.concat(buffers);
  if (buffer.length < 500) {
    throw new Error('Google Translate TTS boş ses döndürdü.');
  }

  return {
    buffer,
    contentType: 'audio/mpeg',
    provider: 'google',
    speedApplied: false,
  };
}

export async function synthesizeWithGoogle(
  rawText: string,
  options: { voice?: GoogleVoiceId; speed?: number } = {},
): Promise<GoogleSynthResult> {
  const clean = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    throw new Error('Boş metin seslendirilemez.');
  }
  const voiceId: GoogleVoiceId =
    options.voice && Object.prototype.hasOwnProperty.call(CLOUD_VOICE_MAP, options.voice)
      ? options.voice
      : 'fenrir';
  const spec = CLOUD_VOICE_MAP[voiceId];
  const speed = Number.isFinite(options.speed) ? clamp(Number(options.speed), 0.75, 1.35) : 1.05;

  const apiKey = (process.env.GOOGLE_TTS_API_KEY || '').trim();
  if (apiKey) {
    try {
      return await callCloudSynthesize(clean, spec.name, spec.tier, speed, apiKey);
    } catch (err) {
      console.warn(
        `[tts] ${spec.name} başarısız oldu:`,
        err instanceof Error ? err.message : String(err),
      );
      if (spec.fallbackName) {
        try {
          return await callCloudSynthesize(clean, spec.fallbackName, 'google-wavenet', speed, apiKey);
        } catch (fbErr) {
          console.warn(
            `[tts] ${spec.fallbackName} yedeği de başarısız oldu, ücretsiz Google TTS deneniyor:`,
            fbErr instanceof Error ? fbErr.message : String(fbErr),
          );
        }
      }
    }
  }

  return synthesizeWithGoogleTranslate(clean);
}
