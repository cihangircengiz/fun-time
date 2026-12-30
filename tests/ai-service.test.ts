import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aiService,
  getAiConfig,
  resetAiServiceForTests,
} from '../apps/server/src/services/ai.ts';

const SAVED_KEYS = [
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_TEXT_MODEL',
  'CLOUDFLARE_FALLBACK_TEXT_MODEL',
  'CLOUDFLARE_VISION_MODEL',
  'AI_TEXT_PROVIDER',
  'NVIDIA_API_KEY',
  'NVIDIA_MODEL',
] as const;

const savedValues: Record<string, string | undefined> = {};
for (const k of SAVED_KEYS) savedValues[k] = process.env[k];

beforeEach(() => {
  for (const k of SAVED_KEYS) delete process.env[k];
  resetAiServiceForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of SAVED_KEYS) {
    if (savedValues[k] === undefined) delete process.env[k];
    else process.env[k] = savedValues[k];
  }
  resetAiServiceForTests();
});

describe('UnifiedAiService (Cloudflare Workers AI primary + NVIDIA fallback)', () => {
  it('auto-selects Cloudflare @cf/qwen/qwen3.8-27b with enable_thinking: false', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok';
    process.env.NVIDIA_API_KEY = 'nv-tok';

    expect(getAiConfig().provider).toBe('cloudflare');
    expect(aiService.getStatus()).toMatchObject({
      configured: true,
      provider: 'cloudflare',
      model: '@cf/qwen/qwen3.8-27b',
      visionModel: '@cf/meta/llama-4-scout-17b-16e-instruct',
      fallbackConfigured: true,
    });

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://api.cloudflare.com/client/v4/accounts/cf-acc/ai/v1/chat/completions');
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer cf-tok');
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe('@cf/qwen/qwen3.8-27b');
      expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: 'Harika Türkçe espri!' } }] }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const out = await aiService.chatText({ systemPrompt: 'sys', userPrompt: 'usr' });
    expect(out).toBe('Harika Türkçe espri!');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to @cf/meta/llama-3.3-70b-instruct-fp8-fast without chat_template_kwargs', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok';

    const seenModels: Array<{ model: string; hasThinkingKwarg: boolean }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body));
        seenModels.push({ model: body.model, hasThinkingKwarg: 'chat_template_kwargs' in body });
        if (body.model === '@cf/qwen/qwen3.8-27b') {
          return { ok: false, status: 500, text: async () => 'temporary error' };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: 'Llama yedek cevap' } }] }),
        };
      }),
    );

    const out = await aiService.chatText({ systemPrompt: 'sys', userPrompt: 'usr' });
    expect(out).toBe('Llama yedek cevap');
    expect(seenModels).toEqual([
      { model: '@cf/qwen/qwen3.8-27b', hasThinkingKwarg: true },
      { model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', hasThinkingKwarg: false },
    ]);
  });

  it('falls back directly to NVIDIA when Cloudflare returns 429 daily Neuron quota exhausted', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok';
    process.env.NVIDIA_API_KEY = 'nv-tok';

    const calledUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        calledUrls.push(url);
        if (url.includes('api.cloudflare.com')) {
          return {
            ok: false,
            status: 429,
            text: async () => 'Daily free allocation of 10,000 neurons exhausted',
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: 'NVIDIA yedek cevap' } }] }),
        };
      }),
    );

    const out = await aiService.chatText({ systemPrompt: 'sys', userPrompt: 'usr' });
    expect(out).toBe('NVIDIA yedek cevap');
    expect(calledUrls).toHaveLength(2);
    expect(calledUrls[0]).toContain('api.cloudflare.com');
    expect(calledUrls[1]).toContain('integrate.api.nvidia.com');
  });

  it('uses NVIDIA directly when Cloudflare is absent or AI_TEXT_PROVIDER=nvidia', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok';
    process.env.NVIDIA_API_KEY = 'nv-tok';
    process.env.AI_TEXT_PROVIDER = 'nvidia';

    expect(getAiConfig().provider).toBe('nvidia');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'Doğrudan NVIDIA' } }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const out = await aiService.chatText({ systemPrompt: 'sys', userPrompt: 'usr' });
    expect(out).toBe('Doğrudan NVIDIA');
    expect(fetchMock.mock.calls[0][0]).toContain('integrate.api.nvidia.com');
  });
});
