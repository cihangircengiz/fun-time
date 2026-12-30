import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  generatePhotoComedy,
  normalizePhotoStyle,
  resetPhotoComedyForTests,
} from '../apps/server/src/services/photoComedy.ts';
import { addRoomPhoto, cleanupRoomPhotos } from '../apps/server/src/services/photoStore.ts';

const TEST_ROOM = 'PHCMTEST';
const originalKey = process.env.NVIDIA_API_KEY;
const originalCfAccount = process.env.CLOUDFLARE_ACCOUNT_ID;
const originalCfToken = process.env.CLOUDFLARE_API_TOKEN;
const originalTextProvider = process.env.AI_TEXT_PROVIDER;

async function makeTinyJpeg(): Promise<Buffer> {
  return sharp({
    create: {
      width: 64,
      height: 64,
      channels: 3,
      background: { r: 220, g: 120, b: 60 },
    },
  })
    .jpeg()
    .toBuffer();
}

beforeEach(() => {
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.AI_TEXT_PROVIDER;
  resetPhotoComedyForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalKey === undefined) delete process.env.NVIDIA_API_KEY;
  else process.env.NVIDIA_API_KEY = originalKey;
  if (originalCfAccount === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
  else process.env.CLOUDFLARE_ACCOUNT_ID = originalCfAccount;
  if (originalCfToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
  else process.env.CLOUDFLARE_API_TOKEN = originalCfToken;
  if (originalTextProvider === undefined) delete process.env.AI_TEXT_PROVIDER;
  else process.env.AI_TEXT_PROVIDER = originalTextProvider;
  resetPhotoComedyForTests();
  cleanupRoomPhotos(TEST_ROOM);
});

describe('photoComedy & photoStore metadata', () => {
  it('normalizes unknown styles safely to classic', () => {
    expect(normalizePhotoStyle('magazine')).toBe('magazine');
    expect(normalizePhotoStyle('ROAST')).toBe('roast');
    expect(normalizePhotoStyle('hacked-style')).toBe('classic');
    expect(normalizePhotoStyle('')).toBe('classic');
  });

  it('produces clean Turkish fallback copy for all 5 comedy styles when NVIDIA_API_KEY is unset', async () => {
    delete process.env.NVIDIA_API_KEY;
    const buf = await makeTinyJpeg();

    for (const style of ['magazine', 'wanted', 'meme', 'movie', 'roast'] as const) {
      const result = await generatePhotoComedy({ buffer: buf, style, playerName: 'Ece' });
      expect(result.style).toBe(style);
      expect(result.usedAi).toBe(false);
      expect(result.topText.length).toBeGreaterThan(0);
      expect(result.bottomText.length).toBeGreaterThan(0);
      expect(result.badgeText.length).toBeGreaterThan(0);
      expect(result.voiceLine.length).toBeGreaterThan(0);
    }

    const classic = await generatePhotoComedy({ buffer: buf, style: 'classic', playerName: 'Ece' });
    expect(classic.style).toBe('classic');
    expect(classic.topText).toBe('');
  });

  it('persists optional comedy style, headline, and voiceLine on uploaded PartyPhoto', async () => {
    const buf = await makeTinyJpeg();
    const photo = await addRoomPhoto({
      roomCode: TEST_ROOM,
      buffer: buf,
      uploaderId: 'u1',
      uploaderName: 'Mert',
      caption: 'Yılbaşı pozu',
      style: 'wanted',
      aiHeadline: 'ARANİYOR — Aşırı iddialı bakış',
      aiVoiceLine: 'Mert aranıyor!',
    });

    expect(photo.style).toBe('wanted');
    expect(photo.aiHeadline).toBe('ARANİYOR — Aşırı iddialı bakış');
    expect(photo.aiVoiceLine).toBe('Mert aranıyor!');
  });

  it('uses Cloudflare Llama 4 Scout as primary Vision comedy model', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok';
    process.env.NVIDIA_API_KEY = 'nv-tok';
    const buf = await makeTinyJpeg();

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://api.cloudflare.com/client/v4/accounts/cf-acc/ai/v1/chat/completions');
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe('@cf/meta/llama-4-scout-17b-16e-instruct');
      expect('chat_template_kwargs' in body).toBe(false);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  badgeText: 'FLAŞ MAGAZİN',
                  topText: 'EFSANE POZ',
                  bottomText: 'Ece objektifleri yaktı!',
                  voiceLine: 'Ece magazin gündemini salladı!',
                }),
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await generatePhotoComedy({ buffer: buf, style: 'magazine', playerName: 'Ece' });
    expect(res.usedAi).toBe(true);
    expect(res.topText).toBe('EFSANE POZ');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to NVIDIA Vision when Cloudflare returns 429 daily Neuron quota exhausted', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok';
    process.env.NVIDIA_API_KEY = 'nv-tok';
    const buf = await makeTinyJpeg();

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
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    badgeText: 'AI ROAST',
                    topText: 'YAKALANDIN',
                    bottomText: 'Mert tam parti modunda!',
                    voiceLine: 'Mert yakalandı!',
                  }),
                },
              },
            ],
          }),
        };
      }),
    );

    const res = await generatePhotoComedy({ buffer: buf, style: 'roast', playerName: 'Mert' });
    expect(res.usedAi).toBe(true);
    expect(res.bottomText).toBe('Mert tam parti modunda!');
    expect(calledUrls).toHaveLength(2);
    expect(calledUrls[0]).toContain('api.cloudflare.com');
    expect(calledUrls[1]).toContain('integrate.api.nvidia.com');
  });
});
