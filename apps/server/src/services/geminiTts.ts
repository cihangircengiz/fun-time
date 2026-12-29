export type GeminiVoiceGender = 'male' | 'female';

export interface GeminiSynthResult {
  buffer: Buffer;
  contentType: 'audio/wav' | 'audio/mpeg';
  provider: 'gemini';
  speedApplied: boolean;
}

export interface GeminiTtsStatus {
  configured: boolean;
  model: string;
  coolingDown: boolean;
  cooldownRemainingSec: number;
  rpmUsed: number;
  rpmLimit: number;
}

export class GeminiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiUnavailableError';
  }
}

export class GeminiRateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiRateLimitError';
  }
}

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const REQUEST_TIMEOUT_MS = 16_000;
const RPM_WINDOW_MS = 60_000;

let callTimestamps: number[] = [];
let cooldownUntilMs = 0;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

export function isGeminiTtsConfigured(): boolean {
  return getGeminiApiKey().length > 0;
}

export function getGeminiTtsModel(): string {
  return (process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts').trim();
}

export function getGeminiMaxRpm(): number {
  const raw = Number(process.env.GEMINI_TTS_MAX_RPM);
  if (!Number.isFinite(raw) || raw <= 0) return 8;
  return clamp(Math.floor(raw), 1, 60);
}

export function getGeminiVoiceName(gender: GeminiVoiceGender): string {
  if (gender === 'female') {
    return (process.env.GEMINI_TTS_FEMALE_VOICE || 'Zephyr').trim();
  }
  return (process.env.GEMINI_TTS_MALE_VOICE || 'Fenrir').trim();
}

function pruneTimestamps(now: number): void {
  const cutoff = now - RPM_WINDOW_MS;
  callTimestamps = callTimestamps.filter((ts) => ts > cutoff);
}

export function getGeminiTtsStatus(): GeminiTtsStatus {
  const now = Date.now();
  pruneTimestamps(now);
  const cooldownRemainingMs = Math.max(0, cooldownUntilMs - now);
  return {
    configured: isGeminiTtsConfigured(),
    model: getGeminiTtsModel(),
    coolingDown: cooldownRemainingMs > 0,
    cooldownRemainingSec: Math.ceil(cooldownRemainingMs / 1000),
    rpmUsed: callTimestamps.length,
    rpmLimit: getGeminiMaxRpm(),
  };
}

export function resetGeminiTtsLimiterForTests(): void {
  callTimestamps = [];
  cooldownUntilMs = 0;
}

export function buildEnergeticHostPrompt(cleanText: string, speed = 1.0): string {
  const parts = [
    'Aşağıdaki metni çok enerjik, heyecanlı, coşkulu ve canlı bir Türk televizyon yarışma sunucusu gibi, akıcı ve doğal vurgularla seslendir. Yalnızca tırnak içindeki metni oku, başına veya sonuna başka hiçbir söz ekleme:',
  ];
  if (speed >= 1.08) {
    parts.push('Tempolu ve hızlı oku.');
  } else if (speed <= 0.93) {
    parts.push('Biraz daha ağır ve dramatik vurgulu oku.');
  }
  const safeText = String(cleanText || '').replace(/"/g, "'").trim();
  return `${parts.join(' ')}\n"${safeText}"`;
}

export function pcm16ToWavBuffer(pcm: Buffer, sampleRate = 24000): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const aligned = pcm.length % 2 === 0 ? pcm : pcm.subarray(0, pcm.length - 1);
  const dataSize = aligned.length;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);

  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, aligned]);
}

interface GeminiInlinePart {
  inlineData?: {
    mimeType?: string;
    data?: string;
  };
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiInlinePart[];
    };
  }>;
  error?: {
    message?: string;
    status?: string;
  };
}

export async function synthesizeWithGemini(
  rawText: string,
  options: { voice?: GeminiVoiceGender; speed?: number } = {},
): Promise<GeminiSynthResult> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new GeminiUnavailableError('GEMINI_API_KEY tanımlı değil.');
  }

  const clean = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    throw new Error('Boş metin seslendirilemez.');
  }

  const now = Date.now();
  if (now < cooldownUntilMs) {
    const leftSec = Math.ceil((cooldownUntilMs - now) / 1000);
    throw new GeminiRateLimitError(`Gemini TTS limit korumasında (${leftSec}sn kaldı).`);
  }

  pruneTimestamps(now);
  const rpmLimit = getGeminiMaxRpm();
  if (callTimestamps.length >= rpmLimit) {
    throw new GeminiRateLimitError(`Gemini TTS dakikalık bütçe dolu (${callTimestamps.length}/${rpmLimit}).`);
  }

  callTimestamps.push(now);

  const voiceGender: GeminiVoiceGender = options.voice === 'female' ? 'female' : 'male';
  const voiceName = getGeminiVoiceName(voiceGender);
  const speed = Number.isFinite(options.speed) ? clamp(Number(options.speed), 0.75, 1.35) : 1.0;
  const prompt = buildEnergeticHostPrompt(clean, speed);
  const model = getGeminiTtsModel();

  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName,
            },
          },
        },
      },
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 429) {
      const retryHeader = Number(res.headers.get('retry-after') || 0);
      const isDaily = /day|daily|perday/i.test(errText);
      const cooldownMs = isDaily
        ? 30 * 60_000
        : Math.max(65_000, Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader * 1000 : 0);
      cooldownUntilMs = Date.now() + cooldownMs;
      throw new GeminiRateLimitError(
        `Gemini TTS HTTP 429 (${isDaily ? 'günlük limit, 30dk soğuma' : `${Math.round(cooldownMs / 1000)}sn soğuma`})`,
      );
    }
    if (res.status === 401 || res.status === 403) {
      cooldownUntilMs = Date.now() + 60_000;
      throw new GeminiUnavailableError(`Gemini TTS yetkilendirme hatası (HTTP ${res.status}).`);
    }
    throw new Error(`Gemini TTS HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  const data = (await res.json()) as GeminiGenerateResponse;
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const audioPart = parts.find((p) => p?.inlineData?.data);
  if (!audioPart?.inlineData?.data) {
    throw new Error('Gemini TTS yanıtında ses verisi bulunamadı.');
  }

  const rawBuf = Buffer.from(audioPart.inlineData.data, 'base64');
  const mime = String(audioPart.inlineData.mimeType || 'audio/L16;codec=pcm;rate=24000').toLowerCase();

  let buffer: Buffer;
  let contentType: 'audio/wav' | 'audio/mpeg';
  if (mime.includes('mpeg') || mime.includes('mp3')) {
    buffer = rawBuf;
    contentType = 'audio/mpeg';
  } else if (mime.includes('wav')) {
    buffer = rawBuf;
    contentType = 'audio/wav';
  } else {
    const rateMatch = mime.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? clamp(Number(rateMatch[1]), 8000, 48000) : 24000;
    buffer = pcm16ToWavBuffer(rawBuf, sampleRate);
    contentType = 'audio/wav';
  }

  if (buffer.length <= 1600) {
    throw new Error(`Gemini TTS çok kısa/boş ses üretti (${buffer.length} bayt).`);
  }

  return {
    buffer,
    contentType,
    provider: 'gemini',
    speedApplied: false,
  };
}
