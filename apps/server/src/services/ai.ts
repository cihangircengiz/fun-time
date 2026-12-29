import type { GameAiService } from '@fun-time/shared';

const DEFAULT_BASE_URL = 'https://integrate.api.nvidia.com/v1';
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const FALLBACK_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
const CIRCUIT_BREAKER_COOLDOWN_MS = 10 * 60 * 1000;

export interface AiConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  visionModel: string;
}

export function getAiConfig(): AiConfig {
  const apiKey = (process.env.NVIDIA_API_KEY || '').trim();
  const baseUrl = (process.env.NVIDIA_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  const model = (process.env.NVIDIA_MODEL || DEFAULT_MODEL).trim();
  const visionModel = (process.env.NVIDIA_VISION_MODEL || model).trim();
  return { apiKey, baseUrl, model, visionModel };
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
  private disabledUntil = 0;
  private consecutiveFailures = 0;

  isConfigured(): boolean {
    return Boolean(getAiConfig().apiKey);
  }

  private async callCompletion(
    model: string,
    messages: Array<{ role: string; content: string | Array<Record<string, unknown>> }>,
    temperature: number,
    maxTokens: number,
    timeoutMs: number,
  ): Promise<string | null> {
    const cfg = getAiConfig();
    if (!cfg.apiKey) return null;
    if (Date.now() < this.disabledUntil) return null;

    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      this.consecutiveFailures += 1;
      if (this.consecutiveFailures >= 3) {
        this.disabledUntil = Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS;
        console.warn('[ai] NVIDIA NIM circuit breaker açıldı (10 dk soğuma).');
      }
      const errText = await res.text().catch(() => '');
      throw new Error(`NVIDIA HTTP ${res.status}: ${errText.slice(0, 140)}`);
    }

    this.consecutiveFailures = 0;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    return typeof content === 'string' && content.trim() ? content.trim() : null;
  }

  async chatText(params: {
    systemPrompt: string;
    userPrompt: string;
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
  }): Promise<string | null> {
    const cfg = getAiConfig();
    if (!cfg.apiKey || Date.now() < this.disabledUntil) return null;

    const messages = [
      { role: 'system', content: params.systemPrompt },
      { role: 'user', content: params.userPrompt },
    ];
    const temperature = params.temperature ?? 0.7;
    const maxTokens = params.maxTokens ?? 1024;
    const timeoutMs = params.timeoutMs ?? 12000;

    try {
      return await this.callCompletion(cfg.model, messages, temperature, maxTokens, timeoutMs);
    } catch (err) {
      if (cfg.model !== FALLBACK_MODEL) {
        try {
          return await this.callCompletion(FALLBACK_MODEL, messages, temperature, maxTokens, Math.min(timeoutMs, 9000));
        } catch (fallbackErr) {
          console.warn('[ai] Fallback model de başarısız:', (fallbackErr as Error).message);
          return null;
        }
      }
      console.warn('[ai] Model çağrısı başarısız:', (err as Error).message);
      return null;
    }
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
