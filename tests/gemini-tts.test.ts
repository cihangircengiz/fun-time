import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GeminiRateLimitError,
  buildEnergeticHostPrompt,
  getGeminiTtsStatus,
  pcm16ToWavBuffer,
  resetGeminiTtsLimiterForTests,
  synthesizeWithGemini,
} from '../apps/server/src/services/geminiTts.ts';

describe('Gemini 2.5 Flash TTS', () => {
  const origKey = process.env.GEMINI_API_KEY;
  const origRpm = process.env.GEMINI_TTS_MAX_RPM;

  beforeEach(() => {
    resetGeminiTtsLimiterForTests();
    process.env.GEMINI_API_KEY = 'AQ.test-key-for-unit-tests';
    process.env.GEMINI_TTS_MAX_RPM = '8';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetGeminiTtsLimiterForTests();
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
    if (origRpm === undefined) delete process.env.GEMINI_TTS_MAX_RPM;
    else process.env.GEMINI_TTS_MAX_RPM = origRpm;
  });

  it('wraps PCM16 mono bytes in a valid 24 kHz RIFF/WAVE header', () => {
    const pcm = Buffer.alloc(4800, 1);
    const wav = pcm16ToWavBuffer(pcm, 24000);
    expect(wav.length).toBe(44 + pcm.length);
    expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(wav.subarray(8, 12).toString('ascii')).toBe('WAVE');
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt16LE(34)).toBe(16);
  });

  it('builds an energetic Turkish TV game-show host prompt', () => {
    const normal = buildEnergeticHostPrompt('Büyük final başlıyor!', 1.0);
    expect(normal).toContain('enerjik');
    expect(normal).toContain('yarışma sunucusu');
    expect(normal).toContain('"Büyük final başlıyor!"');

    const fast = buildEnergeticHostPrompt('Hızlı tur!', 1.2);
    expect(fast).toContain('Tempolu ve hızlı oku.');

    const dramatic = buildEnergeticHostPrompt('Ve şampiyon...', 0.9);
    expect(dramatic).toContain('dramatik');
  });

  it('sends x-goog-api-key header (not URL param) and converts PCM16 audio to WAV', async () => {
    const fakePcm = Buffer.alloc(4096, 12);
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: 'audio/L16;codec=pcm;rate=24000',
                      data: fakePcm.toString('base64'),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const res = await synthesizeWithGemini('Harika bir gece başlıyor!', { voice: 'male', speed: 1.05 });
    expect(res.provider).toBe('gemini');
    expect(res.contentType).toBe('audio/wav');
    expect(res.buffer.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(res.buffer.readUInt32LE(24)).toBe(24000);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).not.toContain('AQ.test-key');
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('AQ.test-key-for-unit-tests');
    const body = JSON.parse(String(init?.body));
    expect(body.generationConfig.responseModalities).toEqual(['AUDIO']);
    expect(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Fenrir');
  });

  it('triggers circuit breaker cooldown on HTTP 429 without hammering fetch', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Quota exceeded', { status: 429, headers: { 'Retry-After': '70' } }));

    await expect(synthesizeWithGemini('Deneme bir', { voice: 'female' })).rejects.toBeInstanceOf(
      GeminiRateLimitError,
    );
    expect(getGeminiTtsStatus().coolingDown).toBe(true);
    expect(getGeminiTtsStatus().cooldownRemainingSec).toBeGreaterThan(60);

    // Second call must fail immediately in-memory without touching fetch!
    await expect(synthesizeWithGemini('Deneme iki', { voice: 'female' })).rejects.toBeInstanceOf(
      GeminiRateLimitError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('enforces local sliding-window RPM budget before hitting API', async () => {
    process.env.GEMINI_TTS_MAX_RPM = '2';
    const makeOk = () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: 'audio/L16;codec=pcm;rate=24000',
                      data: Buffer.alloc(3200, 5).toString('base64'),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => makeOk());

    await synthesizeWithGemini('Bir');
    await synthesizeWithGemini('İki');
    expect(getGeminiTtsStatus().rpmUsed).toBe(2);

    await expect(synthesizeWithGemini('Üç')).rejects.toBeInstanceOf(GeminiRateLimitError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
