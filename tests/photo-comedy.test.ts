import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { generatePhotoComedy, normalizePhotoStyle } from '../apps/server/src/services/photoComedy.ts';
import { addRoomPhoto, cleanupRoomPhotos } from '../apps/server/src/services/photoStore.ts';

const TEST_ROOM = 'PHCMTEST';
const originalKey = process.env.NVIDIA_API_KEY;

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

afterEach(() => {
  if (originalKey === undefined) delete process.env.NVIDIA_API_KEY;
  else process.env.NVIDIA_API_KEY = originalKey;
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
});
