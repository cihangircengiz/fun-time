import { afterAll, describe, expect, it } from 'vitest';
import {
  normalizeTurkishForOkur,
  shutdownOkurTts,
  synthesizeWithOkur,
} from '../apps/server/src/services/okurTts.ts';

afterAll(() => {
  shutdownOkurTts();
});

describe('Okur-TTS local Turkish ONNX engine', () => {
  it('normalizes Turkish numbers, ordinals, percentages, clock times, circumflexes and terms', () => {
    expect(normalizeTurkishForOkur('🎉 3. turda %50 şans! Saat 23:59')).toBe(
      'üçüncü turda yüzde elli şans! saat yirmi üç elli dokuz.',
    );
    expect(normalizeTurkishForOkur('Bu konuyla alakalı şirket hala kar ediyor 3D TV')).toBe(
      'bu konuyla alâkalı şirket hâlâ kar ediyor üç de teve.',
    );
    expect(normalizeTurkishForOkur('Skor 1000 ve 100')).toBe('skor bin ve yüz.');
    expect(normalizeTurkishForOkur('Sonuç 10.')).toBe('sonuç on.');
  });

  it('synthesizes real non-silent 48 kHz Turkish WAV audio offline on CPU', async () => {
    const res = await synthesizeWithOkur('Hoş geldiniz! Bilgi Güçtür yarışması 3. turda devam ediyor.', {
      speed: 1.0,
      pause: 1.0,
      temperature: 0.95,
      seed: 42,
    });

    expect(res.sampleRate).toBe(48000);
    expect(res.durationSec).toBeGreaterThan(1.0);
    expect(res.buffer.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(res.buffer.subarray(8, 12).toString('ascii')).toBe('WAVE');
    expect(res.buffer.readUInt32LE(24)).toBe(48000);

    // Measure RMS energy of PCM16 samples to ensure non-silent speech
    const sampleCount = (res.buffer.length - 44) / 2;
    let sumSq = 0;
    for (let i = 0; i < sampleCount; i++) {
      const val = res.buffer.readInt16LE(44 + i * 2) / 0x7fff;
      sumSq += val * val;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, sampleCount));
    const rtf = res.durationSec / Math.max(0.001, res.computeMs / 1000);
    console.log(
      `[OKUR-TTS BENCH] duration=${res.durationSec.toFixed(2)}s compute=${res.computeMs}ms rtf=${rtf.toFixed(1)}x rms=${rms.toFixed(4)} size=${(res.buffer.length / 1024).toFixed(1)}KB`,
    );
    expect(rms).toBeGreaterThan(0.005);
  }, 60_000);
});
