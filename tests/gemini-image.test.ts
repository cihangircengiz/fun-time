import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GeminiImageLimitError,
  GeminiImageUnavailableError,
  getGeminiImageStatus,
  resetGeminiImageLimiterForTests,
  transformPhotoWithGemini,
} from '../apps/server/src/services/geminiImage.ts';

const origImageKey = process.env.GEMINI_IMAGE_API_KEY;
const origGeminiKey = process.env.GEMINI_API_KEY;
const origMaxDaily = process.env.GEMINI_IMAGE_MAX_DAILY;
const origMaxRpm = process.env.GEMINI_IMAGE_MAX_RPM;
const origCfAccountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const origCfToken = process.env.CLOUDFLARE_API_TOKEN;
const origCfModel = process.env.CLOUDFLARE_IMAGE_MODEL;
const origAiProvider = process.env.AI_IMAGE_PROVIDER;

async function makeTinyJpeg(): Promise<Buffer> {
  return sharp({
    create: { width: 32, height: 32, channels: 3, background: { r: 200, g: 140, b: 80 } },
  })
    .jpeg()
    .toBuffer();
}

beforeEach(() => {
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.CLOUDFLARE_IMAGE_MODEL;
  delete process.env.AI_IMAGE_PROVIDER;
  resetGeminiImageLimiterForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (origImageKey === undefined) delete process.env.GEMINI_IMAGE_API_KEY;
  else process.env.GEMINI_IMAGE_API_KEY = origImageKey;
  if (origGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = origGeminiKey;
  if (origMaxDaily === undefined) delete process.env.GEMINI_IMAGE_MAX_DAILY;
  else process.env.GEMINI_IMAGE_MAX_DAILY = origMaxDaily;
  if (origMaxRpm === undefined) delete process.env.GEMINI_IMAGE_MAX_RPM;
  else process.env.GEMINI_IMAGE_MAX_RPM = origMaxRpm;
  if (origCfAccountId === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
  else process.env.CLOUDFLARE_ACCOUNT_ID = origCfAccountId;
  if (origCfToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
  else process.env.CLOUDFLARE_API_TOKEN = origCfToken;
  if (origCfModel === undefined) delete process.env.CLOUDFLARE_IMAGE_MODEL;
  else process.env.CLOUDFLARE_IMAGE_MODEL = origCfModel;
  if (origAiProvider === undefined) delete process.env.AI_IMAGE_PROVIDER;
  else process.env.AI_IMAGE_PROVIDER = origAiProvider;
  resetGeminiImageLimiterForTests();
});

describe('geminiImage per-minute rate guard & optional quota fallback', () => {
  it('reports unavailable when no AI image key is configured', async () => {
    delete process.env.GEMINI_IMAGE_API_KEY;
    delete process.env.GEMINI_API_KEY;
    resetGeminiImageLimiterForTests();

    const st = getGeminiImageStatus();
    expect(st.configured).toBe(false);
    expect(st.available).toBe(false);
    expect(st.provider).toBe('none');

    const buf = await makeTinyJpeg();
    await expect(
      transformPhotoWithGemini({ buffer: buf, style: 'caricature', playerName: 'Ali' }),
    ).rejects.toBeInstanceOf(GeminiImageUnavailableError);
  });

  it('defaults to per-minute rate limiting with no artificial daily cap', async () => {
    process.env.GEMINI_IMAGE_API_KEY = 'AQ.test-image-key';
    delete process.env.GEMINI_IMAGE_MAX_DAILY;
    process.env.GEMINI_IMAGE_MAX_RPM = '2';
    resetGeminiImageLimiterForTests();

    const initial = getGeminiImageStatus();
    expect(initial.dailyLimit).toBe(0);
    expect(initial.dailyRemaining).toBeNull();
    expect(initial.rpmLimit).toBe(2);
    expect(initial.rpmRemaining).toBe(2);

    const sampleOut = await makeTinyJpeg();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: 'image/jpeg', data: sampleOut.toString('base64') } }],
              },
            },
          ],
        }),
      })),
    );

    const r1 = await transformPhotoWithGemini({ buffer: sampleOut, style: 'pixar', playerName: 'Zeynep' });
    expect(r1.imageDataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(getGeminiImageStatus()).toMatchObject({ rpmUsed: 1, rpmRemaining: 1, available: true });

    await transformPhotoWithGemini({ buffer: sampleOut, style: 'superhero', playerName: 'Zeynep' });
    const afterTwo = getGeminiImageStatus();
    expect(afterTwo.rpmUsed).toBe(2);
    expect(afterTwo.rpmRemaining).toBe(0);
    expect(afterTwo.dailyExhausted).toBe(false);
    expect(afterTwo.coolingDown).toBe(true);
    expect(afterTwo.cooldownRemainingSec).toBeGreaterThan(0);
    expect(afterTwo.available).toBe(false);

    await expect(
      transformPhotoWithGemini({ buffer: sampleOut, style: 'renaissance', playerName: 'Zeynep' }),
    ).rejects.toBeInstanceOf(GeminiImageLimitError);
  });

  it('auto-disables when optional GEMINI_IMAGE_MAX_DAILY budget cap is reached', async () => {
    process.env.GEMINI_IMAGE_API_KEY = 'AQ.test-image-key';
    process.env.GEMINI_IMAGE_MAX_DAILY = '2';
    process.env.GEMINI_IMAGE_MAX_RPM = '10';
    resetGeminiImageLimiterForTests();

    const sampleOut = await makeTinyJpeg();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: 'image/jpeg', data: sampleOut.toString('base64') } }],
              },
            },
          ],
        }),
      })),
    );

    await transformPhotoWithGemini({ buffer: sampleOut, style: 'pixar', playerName: 'Zeynep' });
    expect(getGeminiImageStatus()).toMatchObject({ dailyUsed: 1, dailyRemaining: 1, available: true });

    await transformPhotoWithGemini({ buffer: sampleOut, style: 'superhero', playerName: 'Zeynep' });
    const afterTwo = getGeminiImageStatus();
    expect(afterTwo.dailyUsed).toBe(2);
    expect(afterTwo.dailyRemaining).toBe(0);
    expect(afterTwo.dailyExhausted).toBe(true);
    expect(afterTwo.available).toBe(false);

    await expect(
      transformPhotoWithGemini({ buffer: sampleOut, style: 'renaissance', playerName: 'Zeynep' }),
    ).rejects.toBeInstanceOf(GeminiImageLimitError);
  });

  it('disables for the day immediately on HTTP 429 daily or limit: 0 quota exhaustion', async () => {
    process.env.GEMINI_IMAGE_API_KEY = 'AQ.test-image-key';
    process.env.GEMINI_IMAGE_MAX_DAILY = '0';
    resetGeminiImageLimiterForTests();

    const buf = await makeTinyJpeg();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        headers: new Headers(),
        text: async () => 'RESOURCE_EXHAUSTED: Free tier quota exceeded per day, limit: 0',
      }),
    );

    await expect(
      transformPhotoWithGemini({ buffer: buf, style: 'disco80s', playerName: 'Can' }),
    ).rejects.toBeInstanceOf(GeminiImageLimitError);

    const st = getGeminiImageStatus();
    expect(st.dailyExhausted).toBe(true);
    expect(st.available).toBe(false);
  });

  it('enters temporary cooldown (not daily disable) on per-minute HTTP 429 RESOURCE_EXHAUSTED', async () => {
    process.env.GEMINI_IMAGE_API_KEY = 'AQ.test-image-key';
    process.env.GEMINI_IMAGE_MAX_DAILY = '0';
    resetGeminiImageLimiterForTests();

    const buf = await makeTinyJpeg();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        headers: new Headers(),
        text: async () => 'RESOURCE_EXHAUSTED: Requests per minute exceeded',
      }),
    );

    await expect(
      transformPhotoWithGemini({ buffer: buf, style: 'caricature', playerName: 'Can' }),
    ).rejects.toBeInstanceOf(GeminiImageLimitError);

    const st = getGeminiImageStatus();
    expect(st.dailyExhausted).toBe(false);
    expect(st.coolingDown).toBe(true);
    expect(st.cooldownRemainingSec).toBeGreaterThan(0);
    expect(st.available).toBe(false);
  });

  it('disables immediately on Google multi-metric Free Tier limit: 0 429 response', async () => {
    process.env.GEMINI_IMAGE_API_KEY = 'AQ.test-image-key';
    process.env.GEMINI_IMAGE_MAX_DAILY = '0';
    resetGeminiImageLimiterForTests();

    const buf = await makeTinyJpeg();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        headers: new Headers(),
        text: async () =>
          'You exceeded your current quota, please check your plan and billing details.\n' +
          '* Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, description: Generate content requests per minute limit exceeded on Free Tier.\n' +
          '* Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, description: Generate content requests per day limit exceeded on Free Tier.',
      }),
    );

    await expect(
      transformPhotoWithGemini({ buffer: buf, style: 'pixar', playerName: 'Deniz' }),
    ).rejects.toBeInstanceOf(GeminiImageLimitError);

    const st = getGeminiImageStatus();
    expect(st.dailyExhausted).toBe(true);
    expect(st.coolingDown).toBe(false);
    expect(st.available).toBe(false);
    expect(st.reason).toMatch(/limit:\s*0/i);
  });

  it('disables feature on HTTP 403 authorization error', async () => {
    process.env.GEMINI_IMAGE_API_KEY = 'AQ.bad-key';
    resetGeminiImageLimiterForTests();

    const buf = await makeTinyJpeg();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        headers: new Headers(),
        text: async () => 'Permission denied',
      }),
    );

    await expect(
      transformPhotoWithGemini({ buffer: buf, style: 'renaissance', playerName: 'Ece' }),
    ).rejects.toBeInstanceOf(GeminiImageUnavailableError);

    expect(getGeminiImageStatus().available).toBe(false);
  });

  it('auto-selects Cloudflare Workers AI FLUX.2 over Gemini and sends multipart FormData', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc-123';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok-secret';
    process.env.GEMINI_IMAGE_API_KEY = 'AQ.fallback-gemini';
    delete process.env.GEMINI_IMAGE_MAX_DAILY;
    process.env.GEMINI_IMAGE_MAX_RPM = '10';
    resetGeminiImageLimiterForTests();

    const st = getGeminiImageStatus();
    expect(st.provider).toBe('cloudflare');
    expect(st.model).toBe('@cf/black-forest-labs/flux-2-klein-4b');
    expect(st.available).toBe(true);

    const sampleOut = await makeTinyJpeg();
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      expect(url).toBe(
        'https://api.cloudflare.com/client/v4/accounts/cf-acc-123/ai/run/@cf/black-forest-labs/flux-2-klein-4b',
      );
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer cf-tok-secret');
      expect(init?.body).toBeInstanceOf(FormData);
      const form = init?.body as FormData;
      expect(typeof form.get('prompt')).toBe('string');
      expect(form.get('input_image_0')).toBeInstanceOf(Blob);
      expect(form.get('width')).toBe('1024');
      expect(form.get('height')).toBe('1024');
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ success: true, result: { image: sampleOut.toString('base64') } }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const out = await transformPhotoWithGemini({ buffer: sampleOut, style: 'caricature', playerName: 'Ece' });
    expect(out.imageDataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('supports raw image/png binary response from Cloudflare Workers AI', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc-123';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok-secret';
    resetGeminiImageLimiterForTests();

    const samplePng = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 80, g: 160, b: 220 } },
    })
      .png()
      .toBuffer();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'image/png' }),
        arrayBuffer: async () =>
          samplePng.buffer.slice(samplePng.byteOffset, samplePng.byteOffset + samplePng.byteLength),
      }),
    );

    const out = await transformPhotoWithGemini({ buffer: samplePng, style: 'pixar', playerName: 'Mert' });
    expect(out.imageDataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
  });

  it('disables for the day when Cloudflare returns 429 daily Neuron quota exhausted', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc-123';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok-secret';
    resetGeminiImageLimiterForTests();

    const buf = await makeTinyJpeg();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        headers: new Headers(),
        text: async () => 'You have used up your daily free allocation of 10,000 neurons.',
      }),
    );

    await expect(
      transformPhotoWithGemini({ buffer: buf, style: 'disco80s', playerName: 'Can' }),
    ).rejects.toBeInstanceOf(GeminiImageLimitError);

    const st = getGeminiImageStatus();
    expect(st.dailyExhausted).toBe(true);
    expect(st.available).toBe(false);
    expect(st.reason).toMatch(/Neuron/i);
  });

  it('disables feature on HTTP 401 invalid Cloudflare token', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc-123';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-bad-token';
    resetGeminiImageLimiterForTests();

    const buf = await makeTinyJpeg();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        headers: new Headers(),
        text: async () => 'Authentication error',
      }),
    );

    await expect(
      transformPhotoWithGemini({ buffer: buf, style: 'superhero', playerName: 'Can' }),
    ).rejects.toBeInstanceOf(GeminiImageUnavailableError);

    expect(getGeminiImageStatus().available).toBe(false);
  });
});
