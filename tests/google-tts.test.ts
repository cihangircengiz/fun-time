import dotenv from 'dotenv';
import { describe, expect, it } from 'vitest';
import { splitTextIntoChunks, synthesizeWithGoogle } from '../apps/server/src/services/googleTts.ts';

dotenv.config();

function isValidMp3Buffer(buf: Buffer): boolean {
  if (buf.length < 500) return false;
  if (buf.subarray(0, 3).toString('ascii') === 'ID3') return true;
  return buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
}

describe('Google Cloud Chirp 3 HD & Türkçe TTS', () => {
  it('splits Turkish text cleanly within maxLen boundaries', () => {
    expect(splitTextIntoChunks('Merhaba dünya!', 180)).toEqual(['Merhaba dünya!']);

    const longWish =
      'Mutlu yıllar 2027! Ayşe, Mehmet, Zeynep ve Can, yeni yıl herkese sağlık, huzur, bereket, bitmeyen kahkahalar ve unutulmaz anılar getirsin. Hayallerinizin gerçek olduğu şahane bir yıl olsun! İyi seneler!';
    const chunks = splitTextIntoChunks(longWish, 120);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(120);
      expect(c.length).toBeGreaterThan(0);
    }
    expect(chunks.join(' ')).toContain('Mutlu yıllar 2027!');
    expect(chunks.join(' ')).toContain('İyi seneler!');

    const overlongWord = 'a'.repeat(250);
    const wordChunks = splitTextIntoChunks(overlongWord, 100);
    expect(wordChunks.map((w) => w.length)).toEqual([100, 100, 50]);
  });

  it(
    'synthesizes a lively Turkish phrase as valid MP3 with Fenrir (Chirp 3 HD when key configured)',
    async () => {
      const res = await synthesizeWithGoogle('Merhaba! Fun-Time parti gecesi başlıyor! Herkes hazır mı?', {
        voice: 'fenrir',
        speed: 1.05,
      });
      expect(['google-chirp3', 'google-wavenet', 'google']).toContain(res.provider);
      expect(res.contentType).toBe('audio/mpeg');
      expect(res.buffer.length).toBeGreaterThan(8000);
      expect(isValidMp3Buffer(res.buffer)).toBe(true);
      console.log(`[google-tts-test] fenrir: provider=${res.provider}, size=${(res.buffer.length / 1024).toFixed(1)}KB`);
    },
    20_000,
  );

  it(
    'synthesizes a long New Year wish (>200 chars) as valid MP3',
    async () => {
      const wish =
        'Mutlu yıllar 2027! Ayşe, Mehmet ve Can, yeni yıl herkese sağlık, huzur, bereket, bitmeyen kahkahalar ve unutulmaz anılar getirsin. Hayallerinizin gerçek olduğu şahane bir yıl olsun! İyi seneler!';
      const res = await synthesizeWithGoogle(wish, { voice: 'zephyr', speed: 1.05 });
      expect(['google-chirp3', 'google-wavenet', 'google']).toContain(res.provider);
      expect(res.contentType).toBe('audio/mpeg');
      expect(res.buffer.length).toBeGreaterThan(20_000);
      expect(isValidMp3Buffer(res.buffer)).toBe(true);
      console.log(`[google-tts-test] zephyr longWish: provider=${res.provider}, size=${(res.buffer.length / 1024).toFixed(1)}KB`);
    },
    25_000,
  );
});
