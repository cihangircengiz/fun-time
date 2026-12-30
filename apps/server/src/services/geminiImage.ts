import sharp from 'sharp';
import type { AiTransformStyleId, GeminiImageStatus } from '@fun-time/shared';

export const VALID_AI_TRANSFORM_STYLES = new Set<AiTransformStyleId>([
  'caricature',
  'pixar',
  'superhero',
  'renaissance',
  'disco80s',
]);

export class GeminiImageUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiImageUnavailableError';
  }
}

export class GeminiImageLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiImageLimitError';
  }
}

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const CLOUDFLARE_API_BASE = 'https://api.cloudflare.com/client/v4/accounts';
const DEFAULT_CF_IMAGE_MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const REQUEST_TIMEOUT_MS = 28_000;
const RPM_WINDOW_MS = 60_000;
const DEFAULT_COOLDOWN_MS = 60_000;
const DAILY_EXHAUSTED_MSG = 'Günlük ücretsiz AI çizim limiti doldu; yarın otomatik yenilenecek.';
const CF_DAILY_EXHAUSTED_MSG = 'Günlük ücretsiz Cloudflare AI Neuron kotası (10.000/gün) doldu; yarın otomatik yenilenecek.';
const ZERO_QUOTA_MSG = 'Google AI Studio ücretsiz katmanda görsel üretim kotası kapalı (limit: 0 — faturalandırma gerekli).';

let currentUtcDay = new Date().toISOString().slice(0, 10);
let dailyUsed = 0;
let dailyExhausted = false;
let authDisabled = false;
let disabledReason: string | undefined;
let cooldownUntilMs = 0;
let callTimestamps: number[] = [];

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function getTodayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function syncUtcDay(): void {
  const today = getTodayUtc();
  if (today !== currentUtcDay) {
    currentUtcDay = today;
    dailyUsed = 0;
    dailyExhausted = false;
    if (!authDisabled) disabledReason = undefined;
  }
}

function pruneRpm(now: number): void {
  const cutoff = now - RPM_WINDOW_MS;
  callTimestamps = callTimestamps.filter((ts) => ts > cutoff);
}

export function getCloudflareAccountId(): string {
  return (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
}

export function getCloudflareApiToken(): string {
  return (process.env.CLOUDFLARE_API_TOKEN || '').trim();
}

export function getCloudflareImageModel(): string {
  const raw = (process.env.CLOUDFLARE_IMAGE_MODEL || DEFAULT_CF_IMAGE_MODEL).trim();
  if (!raw || raw.includes('..') || !/^[a-zA-Z0-9@._/-]+$/.test(raw)) {
    return DEFAULT_CF_IMAGE_MODEL;
  }
  return raw;
}

export function getGeminiImageApiKey(): string {
  return (process.env.GEMINI_IMAGE_API_KEY || process.env.GEMINI_API_KEY || '').trim();
}

export function getGeminiImageModel(): string {
  return (process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image').trim();
}

export function getActiveImageProvider(): 'cloudflare' | 'gemini' | 'none' {
  const forced = (process.env.AI_IMAGE_PROVIDER || '').trim().toLowerCase();
  const hasCf = getCloudflareAccountId().length > 0 && getCloudflareApiToken().length > 0;
  const hasGemini = getGeminiImageApiKey().length > 0;
  if (forced === 'cloudflare') return hasCf ? 'cloudflare' : 'none';
  if (forced === 'gemini') return hasGemini ? 'gemini' : 'none';
  return hasCf ? 'cloudflare' : hasGemini ? 'gemini' : 'none';
}

export function getGeminiImageMaxDaily(): number {
  const raw = Number(process.env.GEMINI_IMAGE_MAX_DAILY);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return clamp(Math.floor(raw), 1, 5000);
}

export function getGeminiImageMaxRpm(): number {
  const raw = Number(process.env.GEMINI_IMAGE_MAX_RPM);
  if (!Number.isFinite(raw) || raw <= 0) return 10;
  return clamp(Math.floor(raw), 1, 60);
}

export function normalizeAiTransformStyle(raw: unknown): AiTransformStyleId | null {
  const s = String(raw || '').trim().toLowerCase() as AiTransformStyleId;
  return VALID_AI_TRANSFORM_STYLES.has(s) ? s : null;
}

export function getGeminiImageStatus(): GeminiImageStatus {
  syncUtcDay();
  const now = Date.now();
  pruneRpm(now);
  const provider = getActiveImageProvider();
  const configured = provider !== 'none';
  const model = provider === 'cloudflare' ? getCloudflareImageModel() : getGeminiImageModel();
  const rpmLimit = getGeminiImageMaxRpm();
  const rpmUsed = callTimestamps.length;
  const rpmRemaining = Math.max(0, rpmLimit - rpmUsed);
  const rpmWaitMs =
    rpmUsed >= rpmLimit && callTimestamps.length > 0
      ? Math.max(1000, callTimestamps[0] + RPM_WINDOW_MS - now)
      : 0;
  const cooldownRemainingMs = Math.max(Math.max(0, cooldownUntilMs - now), rpmWaitMs);
  const coolingDown = cooldownRemainingMs > 0;
  const dailyLimit = getGeminiImageMaxDaily();
  const exhausted = dailyExhausted || (dailyLimit > 0 && dailyUsed >= dailyLimit);
  const dailyRemaining = dailyLimit > 0 ? (exhausted ? 0 : Math.max(0, dailyLimit - dailyUsed)) : null;
  const available = configured && !authDisabled && !exhausted && !coolingDown;

  let reason: string | undefined;
  if (!configured) {
    reason = 'CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN (veya GEMINI_IMAGE_API_KEY) tanımlı değil.';
  } else if (authDisabled) {
    reason = disabledReason || 'AI çizim API anahtarı geçersiz veya yetkisiz.';
  } else if (exhausted) {
    reason = disabledReason || DAILY_EXHAUSTED_MSG;
  } else if (coolingDown) {
    reason = `Kısa hız limiti koruması (${Math.ceil(cooldownRemainingMs / 1000)} sn kaldı).`;
  }

  return {
    configured,
    available,
    provider,
    model,
    rpmUsed,
    rpmLimit,
    rpmRemaining,
    dailyUsed,
    dailyLimit,
    dailyRemaining,
    dailyExhausted: exhausted,
    coolingDown,
    cooldownRemainingSec: Math.ceil(cooldownRemainingMs / 1000),
    ...(reason ? { reason } : {}),
  };
}

export function resetGeminiImageLimiterForTests(): void {
  currentUtcDay = getTodayUtc();
  dailyUsed = 0;
  dailyExhausted = false;
  authDisabled = false;
  disabledReason = undefined;
  cooldownUntilMs = 0;
  callTimestamps = [];
}

const STYLE_PROMPTS: Record<AiTransformStyleId, { prompt: string; voiceTemplate: (name: string) => string }> = {
  caricature: {
    prompt:
      'Transform this photo into a hilarious, colorful hand-drawn editorial caricature illustration. Keep the person(s) clearly recognizable, playfully exaggerate facial expression and head slightly in a friendly party-appropriate way, crisp ink outlines, vibrant warm studio lighting. Do NOT add any text, watermark, or logo.',
    voiceTemplate: (name) => `Vay canına! ${name} efsane bir karikatüre dönüştü!`,
  },
  pixar: {
    prompt:
      'Transform this photo into a charming 3D animated movie character portrait with expressive oversized eyes, soft cinematic volumetric lighting, rich stylized textures, and a joyful festive party background. Keep the person(s) clearly recognizable. Do NOT add any text, watermark, or logo.',
    voiceTemplate: (name) => `${name} animasyon filminden fırlamış gibi görünüyor!`,
  },
  superhero: {
    prompt:
      'Transform this photo into an epic comic-book superhero movie portrait! Give the person(s) a vibrant heroic costume and flowing cape, dramatic glowing city skyline at night with sparkles, heroic lighting, fun friendly vibe. Keep the face(s) clearly recognizable. Do NOT add any text, watermark, or logo.',
    voiceTemplate: (name) => `Şehrin yeni süper kahramanı sahnede: ${name}!`,
  },
  renaissance: {
    prompt:
      'Transform this photo into a grand hilarious 17th-century Renaissance royal oil painting portrait! Dress the person(s) in ornate velvet royal attire, ruffled collar, subtle golden crown details, rich chiaroscuro brushstroke texture, regal palace background. Keep the face(s) clearly recognizable. Do NOT add any text, watermark, or logo.',
    voiceTemplate: (name) => `Saraydan canlı yayın! Majesteleri ${name} portresi hazır!`,
  },
  disco80s: {
    prompt:
      'Transform this photo into a dazzling 1980s retro disco party portrait! Add sparkling mirrorball light flares, neon magenta and cyan synthwave rim lighting, fun retro sunglasses or glossy 80s fashion accents, vibrant analog film glow. Keep the person(s) clearly recognizable. Do NOT add any text, watermark, or logo.',
    voiceTemplate: (name) => `Seksenler disko yıldızı ${name} piste çıktı!`,
  },
};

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
}

interface CloudflareImageResponse {
  success?: boolean;
  result?: {
    image?: string;
  };
  image?: string;
  errors?: Array<{ message?: string }>;
}

async function runCloudflareImageTransform(params: {
  buffer: Buffer;
  prompt: string;
}): Promise<Buffer> {
  const accountId = getCloudflareAccountId();
  const token = getCloudflareApiToken();
  const model = getCloudflareImageModel();
  const endpoint = `${CLOUDFLARE_API_BASE}/${encodeURIComponent(accountId)}/ai/run/${model}`;

  // FLUX.2 [klein] 4B accepts input_image_0 up to 512x512 and runs fixed 4-step inference
  const resized = await sharp(params.buffer)
    .rotate()
    .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer({ resolveWithObject: true });

  const w = resized.info.width || 512;
  const h = resized.info.height || 512;
  const outW = w > h * 1.15 ? 1024 : h > w * 1.15 ? 768 : 1024;
  const outH = w > h * 1.15 ? 768 : h > w * 1.15 ? 1024 : 1024;

  const form = new FormData();
  form.append('prompt', params.prompt);
  form.append('input_image_0', new Blob([new Uint8Array(resized.data)], { type: 'image/png' }), 'input.png');
  form.append('width', String(outW));
  form.append('height', String(outH));

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: form,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const isNeuronOrDaily =
      /neuron|daily|per\s*day|free\s*(tier|plan|allocation)|limit.*day|quota/i.test(errText);
    const isPureRpm =
      /per\s*minute|too\s*many\s*requests|rate\s*limit/i.test(errText) &&
      !/neuron|daily|free\s*(tier|plan|allocation)/i.test(errText);

    if (res.status === 429 || ((res.status === 400 || res.status === 403) && isNeuronOrDaily)) {
      if (isNeuronOrDaily && !isPureRpm) {
        dailyExhausted = true;
        disabledReason = CF_DAILY_EXHAUSTED_MSG;
        throw new GeminiImageLimitError(CF_DAILY_EXHAUSTED_MSG);
      }
      const retryHeader = Number(res.headers.get('retry-after') || 0);
      const cooldownMs = Math.max(
        DEFAULT_COOLDOWN_MS,
        Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader * 1000 : 0,
      );
      cooldownUntilMs = Date.now() + cooldownMs;
      throw new GeminiImageLimitError(`AI çizim geçici olarak soğumada (${Math.ceil(cooldownMs / 1000)} sn).`);
    }
    if (res.status === 401 || res.status === 403) {
      authDisabled = true;
      disabledReason = 'Cloudflare Workers AI Token veya Account ID geçersiz/yetkisiz.';
      throw new GeminiImageUnavailableError(disabledReason);
    }
    throw new Error(`Cloudflare Workers AI HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.startsWith('image/')) {
    return Buffer.from(await res.arrayBuffer());
  }

  const data = (await res.json()) as CloudflareImageResponse;
  const b64 = data?.result?.image || data?.image;
  if (!b64) {
    throw new Error('Cloudflare Workers AI görsel yanıtı boş döndü.');
  }
  return Buffer.from(b64, 'base64');
}

export async function transformPhotoWithGemini(params: {
  buffer: Buffer;
  style: AiTransformStyleId;
  playerName: string;
}): Promise<{ imageDataUrl: string; style: AiTransformStyleId; voiceLine: string }> {
  syncUtcDay();
  const provider = getActiveImageProvider();
  if (provider === 'none') {
    throw new GeminiImageUnavailableError('Cloudflare Workers AI veya Gemini Image anahtarı tanımlı değil.');
  }
  if (authDisabled) {
    throw new GeminiImageUnavailableError(disabledReason || 'AI çizim API anahtarı yetkisiz.');
  }

  const dailyLimit = getGeminiImageMaxDaily();
  if (dailyExhausted || (dailyLimit > 0 && dailyUsed >= dailyLimit)) {
    dailyExhausted = true;
    disabledReason = DAILY_EXHAUSTED_MSG;
    throw new GeminiImageLimitError(DAILY_EXHAUSTED_MSG);
  }

  const now = Date.now();
  if (now < cooldownUntilMs) {
    const leftSec = Math.ceil((cooldownUntilMs - now) / 1000);
    throw new GeminiImageLimitError(`AI çizim kısa hız koruması aktif (${leftSec} sn sonra tekrar deneyin).`);
  }

  pruneRpm(now);
  const rpmLimit = getGeminiImageMaxRpm();
  if (callTimestamps.length >= rpmLimit) {
    const waitSec = Math.max(1, Math.ceil((callTimestamps[0] + RPM_WINDOW_MS - now) / 1000));
    throw new GeminiImageLimitError(`Dakikalık AI çizim limiti doldu (${rpmLimit}/dk); ${waitSec} sn sonra otomatik açılacak.`);
  }

  callTimestamps.push(now);

  const meta = STYLE_PROMPTS[params.style];
  let rawOut: Buffer;

  if (provider === 'cloudflare') {
    rawOut = await runCloudflareImageTransform({ buffer: params.buffer, prompt: meta.prompt });
  } else {
    const apiKey = getGeminiImageApiKey();
    const optimizedInput = await sharp(params.buffer)
      .rotate()
      .resize(768, 768, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();

    const model = getGeminiImageModel();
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
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: 'image/jpeg',
                  data: optimizedInput.toString('base64'),
                },
              },
              {
                text: meta.prompt,
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
        },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (res.status === 429) {
        const isZeroQuota = /limit:\s*0|billing/i.test(errText);
        const isDailyQuota = /per\s*day|perday|daily|\brpd\b/i.test(errText);
        if (isZeroQuota) {
          dailyExhausted = true;
          disabledReason = ZERO_QUOTA_MSG;
          throw new GeminiImageLimitError(ZERO_QUOTA_MSG);
        }
        if (isDailyQuota) {
          dailyExhausted = true;
          disabledReason = DAILY_EXHAUSTED_MSG;
          throw new GeminiImageLimitError(DAILY_EXHAUSTED_MSG);
        }
        const retryHeader = Number(res.headers.get('retry-after') || 0);
        const cooldownMs = Math.max(
          DEFAULT_COOLDOWN_MS,
          Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader * 1000 : 0,
        );
        cooldownUntilMs = Date.now() + cooldownMs;
        throw new GeminiImageLimitError(`AI çizim geçici olarak soğumada (${Math.ceil(cooldownMs / 1000)} sn).`);
      }
      if (res.status === 401 || res.status === 403) {
        authDisabled = true;
        disabledReason = 'Gemini Image API anahtarı geçersiz veya görsel üretim yetkisi kapalı.';
        throw new GeminiImageUnavailableError(disabledReason);
      }
      throw new Error(`Gemini Image HTTP ${res.status}: ${errText.slice(0, 180)}`);
    }

    const data = (await res.json()) as GeminiGenerateResponse;
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const imgPart =
      parts.find((p) => p?.inlineData?.data && String(p.inlineData.mimeType || '').toLowerCase().startsWith('image/')) ||
      parts.find((p) => p?.inlineData?.data);

    if (!imgPart?.inlineData?.data) {
      throw new Error('Gemini görsel yanıtı boş döndü.');
    }

    rawOut = Buffer.from(imgPart.inlineData.data, 'base64');
  }
  const finalJpeg = await sharp(rawOut)
    .rotate()
    .resize(1080, 1080, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 86 })
    .toBuffer();

  dailyUsed += 1;
  if (dailyLimit > 0 && dailyUsed >= dailyLimit) {
    dailyExhausted = true;
    disabledReason = DAILY_EXHAUSTED_MSG;
  }

  const cleanName = String(params.playerName || 'Misafir').trim().slice(0, 24) || 'Misafir';
  return {
    imageDataUrl: `data:image/jpeg;base64,${finalJpeg.toString('base64')}`,
    style: params.style,
    voiceLine: meta.voiceTemplate(cleanName),
  };
}
