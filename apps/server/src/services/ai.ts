import type { GameAiService } from '@fun-time/shared';

const DEFAULT_BASE_URL = 'https://integrate.api.nvidia.com/v1';
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const FALLBACK_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';

const DEFAULT_CF_TEXT_MODEL = '@cf/qwen/qwen3.8-27b';
const DEFAULT_CF_FALLBACK_TEXT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const DEFAULT_CF_VISION_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';

const CIRCUIT_BREAKER_COOLDOWN_MS = 10 * 60 * 1000;
const CF_QUOTA_COOLDOWN_MS = 60 * 60 * 1000;

export type AiTextProvider = 'cloudflare' | 'nvidia' | 'none';

export interface AiConfig {
  provider: AiTextProvider;
  forcedProvider: 'cloudflare' | 'nvidia' | '';
  apiKey: string;
  baseUrl: string;
  model: string;
  visionModel: string;
  cfAccountId: string;
  cfApiToken: string;
  cfBaseUrl: string;
  cfTextModel: string;
  cfFallbackTextModel: string;
  cfVisionModel: string;
}

export interface AiServiceStatus {
  configured: boolean;
  provider: AiTextProvider;
  model: string | null;
  visionModel: string | null;
  fallbackConfigured: boolean;
}

function getTodayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function safeModelName(raw: string | undefined, fallback: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.includes('..') || !/^[a-zA-Z0-9@._/-]+$/.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

export function shouldDisableThinking(model: string): boolean {
  return /qwen3|nemotron|glm/i.test(model);
}

export function isCloudflareQuotaError(status: number, bodyText: string): boolean {
  const quotaHit = /neuron|daily|per\s*day|free\s*(tier|plan|allocation)|quota/i.test(bodyText);
  return status === 429 || ((status === 400 || status === 403) && quotaHit);
}

export function getAiConfig(): AiConfig {
  const apiKey = (process.env.NVIDIA_API_KEY || '').trim();
  const baseUrl = (process.env.NVIDIA_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  const model = (process.env.NVIDIA_MODEL || DEFAULT_MODEL).trim();
  const visionModel = (process.env.NVIDIA_VISION_MODEL || model).trim();

  const cfAccountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const cfApiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const cfBaseUrl = cfAccountId
    ? `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAccountId)}/ai/v1`
    : '';
  const cfTextModel = safeModelName(process.env.CLOUDFLARE_TEXT_MODEL, DEFAULT_CF_TEXT_MODEL);
  const cfFallbackTextModel = safeModelName(
    process.env.CLOUDFLARE_FALLBACK_TEXT_MODEL,
    DEFAULT_CF_FALLBACK_TEXT_MODEL,
  );
  const cfVisionModel = safeModelName(process.env.CLOUDFLARE_VISION_MODEL, DEFAULT_CF_VISION_MODEL);

  const rawForced = (process.env.AI_TEXT_PROVIDER || '').trim().toLowerCase();
  const forcedProvider: 'cloudflare' | 'nvidia' | '' =
    rawForced === 'cloudflare' || rawForced === 'nvidia' ? rawForced : '';

  const hasCf = cfAccountId.length > 0 && cfApiToken.length > 0;
  const hasNv = apiKey.length > 0;

  let provider: AiTextProvider = 'none';
  if (forcedProvider === 'cloudflare') provider = hasCf ? 'cloudflare' : 'none';
  else if (forcedProvider === 'nvidia') provider = hasNv ? 'nvidia' : 'none';
  else provider = hasCf ? 'cloudflare' : hasNv ? 'nvidia' : 'none';

  return {
    provider,
    forcedProvider,
    apiKey,
    baseUrl,
    model,
    visionModel,
    cfAccountId,
    cfApiToken,
    cfBaseUrl,
    cfTextModel,
    cfFallbackTextModel,
    cfVisionModel,
  };
}

function extractJsonFromContent<T>(text: string): T | null {
  if (!text) return null;
  const cleaned = text
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const startObj = cleaned.indexOf('{');
    const startArr = cleaned.indexOf('[');
    let start = -1;
    let openCh = '{';
    let closeCh = '}';
    if (startObj !== -1 && (startArr === -1 || startObj < startArr)) {
      start = startObj;
      openCh = '{';
      closeCh = '}';
    } else if (startArr !== -1) {
      start = startArr;
      openCh = '[';
      closeCh = ']';
    }
    if (start === -1) return null;
    let depth = 0;
    for (let i = start; i < cleaned.length; i++) {
      if (cleaned[i] === openCh) depth += 1;
      else if (cleaned[i] === closeCh) {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(cleaned.slice(start, i + 1)) as T;
          } catch {
            return null;
          }
        }
      }
    }
    return null;
  }
}

class UnifiedAiService implements GameAiService {
  private cfDisabledUntil = 0;
  private cfConsecutiveFailures = 0;
  private cfQuotaDay = '';
  private nvDisabledUntil = 0;
  private nvConsecutiveFailures = 0;

  resetForTests(): void {
    this.cfDisabledUntil = 0;
    this.cfConsecutiveFailures = 0;
    this.cfQuotaDay = '';
    this.nvDisabledUntil = 0;
    this.nvConsecutiveFailures = 0;
  }

  private syncCfQuotaDay(): void {
    if (this.cfQuotaDay && this.cfQuotaDay !== getTodayUtc()) {
      this.cfQuotaDay = '';
      this.cfDisabledUntil = 0;
      this.cfConsecutiveFailures = 0;
    }
  }

  private isCfAvailable(): boolean {
    this.syncCfQuotaDay();
    return Date.now() >= this.cfDisabledUntil;
  }

  private isNvAvailable(): boolean {
    return Date.now() >= this.nvDisabledUntil;
  }

  isConfigured(): boolean {
    return getAiConfig().provider !== 'none';
  }

  getStatus(): AiServiceStatus {
    const cfg = getAiConfig();
    if (cfg.provider === 'cloudflare') {
      return {
        configured: true,
        provider: 'cloudflare',
        model: cfg.cfTextModel,
        visionModel: cfg.cfVisionModel,
        fallbackConfigured: Boolean(cfg.apiKey) && cfg.forcedProvider !== 'cloudflare',
      };
    }
    if (cfg.provider === 'nvidia') {
      return {
        configured: true,
        provider: 'nvidia',
        model: cfg.model,
        visionModel: cfg.visionModel,
        fallbackConfigured: cfg.model !== FALLBACK_MODEL,
      };
    }
    return {
      configured: false,
      provider: 'none',
      model: null,
      visionModel: null,
      fallbackConfigured: false,
    };
  }

  private async callOpenAiEndpoint(params: {
    provider: 'cloudflare' | 'nvidia';
    baseUrl: string;
    token: string;
    model: string;
    messages: Array<{ role: string; content: string | Array<Record<string, unknown>> }>;
    temperature: number;
    maxTokens: number;
    timeoutMs: number;
  }): Promise<{ text: string | null; quotaExhausted?: boolean }> {
    const body: Record<string, unknown> = {
      model: params.model,
      temperature: params.temperature,
      max_tokens: params.maxTokens,
      messages: params.messages,
    };
    if (shouldDisableThinking(params.model)) {
      body.chat_template_kwargs = { enable_thinking: false };
    }

    const res = await fetch(`${params.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(params.timeoutMs),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (params.provider === 'cloudflare') {
        if (isCloudflareQuotaError(res.status, errText)) {
          this.cfQuotaDay = getTodayUtc();
          this.cfDisabledUntil = Date.now() + CF_QUOTA_COOLDOWN_MS;
          console.warn('[ai] Cloudflare Workers AI kotası doldu (1 saat soğuma / NVIDIA yedek aktif).');
          return { text: null, quotaExhausted: true };
        }
        this.cfConsecutiveFailures += 1;
        if (this.cfConsecutiveFailures >= 3) {
          this.cfDisabledUntil = Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS;
          console.warn('[ai] Cloudflare Workers AI circuit breaker açıldı (10 dk soğuma).');
        }
      } else {
        this.nvConsecutiveFailures += 1;
        if (this.nvConsecutiveFailures >= 3) {
          this.nvDisabledUntil = Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS;
          console.warn('[ai] NVIDIA NIM circuit breaker açıldı (10 dk soğuma).');
        }
      }
      throw new Error(`${params.provider.toUpperCase()} HTTP ${res.status}: ${errText.slice(0, 140)}`);
    }

    if (params.provider === 'cloudflare') this.cfConsecutiveFailures = 0;
    else this.nvConsecutiveFailures = 0;

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    return { text: typeof content === 'string' && content.trim() ? content.trim() : null };
  }

  private async tryNvidiaChain(
    cfg: AiConfig,
    messages: Array<{ role: string; content: string | Array<Record<string, unknown>> }>,
    temperature: number,
    maxTokens: number,
    timeoutMs: number,
  ): Promise<string | null> {
    if (!cfg.apiKey || !this.isNvAvailable()) return null;
    try {
      const first = await this.callOpenAiEndpoint({
        provider: 'nvidia',
        baseUrl: cfg.baseUrl,
        token: cfg.apiKey,
        model: cfg.model,
        messages,
        temperature,
        maxTokens,
        timeoutMs,
      });
      if (first.text) return first.text;
    } catch (err) {
      if (cfg.model === FALLBACK_MODEL) {
        console.warn('[ai] NVIDIA çağrısı başarısız:', (err as Error).message);
        return null;
      }
    }

    if (cfg.model !== FALLBACK_MODEL && this.isNvAvailable()) {
      try {
        const fb = await this.callOpenAiEndpoint({
          provider: 'nvidia',
          baseUrl: cfg.baseUrl,
          token: cfg.apiKey,
          model: FALLBACK_MODEL,
          messages,
          temperature,
          maxTokens,
          timeoutMs: Math.min(timeoutMs, 9000),
        });
        return fb.text;
      } catch (fallbackErr) {
        console.warn('[ai] NVIDIA yedek model de başarısız:', (fallbackErr as Error).message);
      }
    }
    return null;
  }

  async chatText(params: {
    systemPrompt: string;
    userPrompt: string;
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
  }): Promise<string | null> {
    const cfg = getAiConfig();
    if (cfg.provider === 'none') return null;

    const messages = [
      { role: 'system', content: params.systemPrompt },
      { role: 'user', content: params.userPrompt },
    ];
    const temperature = params.temperature ?? 0.7;
    const maxTokens = params.maxTokens ?? 1024;
    const timeoutMs = params.timeoutMs ?? 12000;

    if (cfg.provider === 'cloudflare') {
      if (this.isCfAvailable()) {
        let quotaExhausted = false;
        try {
          const primary = await this.callOpenAiEndpoint({
            provider: 'cloudflare',
            baseUrl: cfg.cfBaseUrl,
            token: cfg.cfApiToken,
            model: cfg.cfTextModel,
            messages,
            temperature,
            maxTokens,
            timeoutMs,
          });
          if (primary.text) return primary.text;
          quotaExhausted = Boolean(primary.quotaExhausted);
        } catch (err) {
          console.warn('[ai] Cloudflare birincil model hatası:', (err as Error).message);
        }

        if (
          !quotaExhausted &&
          this.isCfAvailable() &&
          cfg.cfFallbackTextModel !== cfg.cfTextModel
        ) {
          try {
            const fb = await this.callOpenAiEndpoint({
              provider: 'cloudflare',
              baseUrl: cfg.cfBaseUrl,
              token: cfg.cfApiToken,
              model: cfg.cfFallbackTextModel,
              messages,
              temperature,
              maxTokens,
              timeoutMs: Math.min(timeoutMs, 9000),
            });
            if (fb.text) return fb.text;
          } catch (fbErr) {
            console.warn('[ai] Cloudflare yedek model hatası:', (fbErr as Error).message);
          }
        }
      }

      if (cfg.forcedProvider !== 'cloudflare' && cfg.apiKey) {
        return this.tryNvidiaChain(cfg, messages, temperature, maxTokens, timeoutMs);
      }
      return null;
    }

    return this.tryNvidiaChain(cfg, messages, temperature, maxTokens, timeoutMs);
  }

  async chatJson<T = unknown>(params: {
    systemPrompt: string;
    userPrompt: string;
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
  }): Promise<T | null> {
    const text = await this.chatText(params);
    if (!text) return null;
    return extractJsonFromContent<T>(text);
  }
}

export const aiService = new UnifiedAiService();

export function resetAiServiceForTests(): void {
  aiService.resetForTests();
}
