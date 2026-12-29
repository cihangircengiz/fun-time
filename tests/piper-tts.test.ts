import { describe, expect, it } from 'vitest';
import {
  getPiperStatus,
  normalizeTurkishForPiper,
  pcm16ToWavBuffer,
  synthesizeWithPiper,
} from '../apps/server/src/services/piperTts.ts';

function computeWavPcm16Rms(wav: Buffer): number {
  const sampleCount = Math.floor((wav.length - 44) / 2);
  let sumSq = 0;
  for (let i = 0; i < sampleCount; i++) {
    const sample = wav.readInt16LE(44 + i * 2) / 32768;
    sumSq += sample * sample;
  }
  return Math.sqrt(sumSq / Math.max(1, sampleCount));
}

describe('Piper Turkish TTS', () => {
  it('normalizes Turkish numbers, ordinals, percentages, times, abbreviations, and emojis', () => {
    expect(normalizeTurkishForPiper('🎉 3. turda %75 başarı! Saat 23:59 TV & AI 3D 15 sn')).toBe(
      'üçüncü turda yüzde yetmiş beş başarı! Saat yirmi üç elli dokuz teve & yapay zeka üç de on beş saniye',
    );
    expect(normalizeTurkishForPiper('**42** puan ve 100 TL!')).toBe('kırk iki puan ve yüz lira!');
    expect(normalizeTurkishForPiper('1. çinko geldi!')).toBe('birinci çinko geldi!');
    expect(normalizeTurkishForPiper('4. soru başladı')).toBe('dördüncü soru başladı');
  });

  it('encodes valid mono PCM16 RIFF/WAVE headers', () => {
    const pcm = Buffer.alloc(4800);
    const wav = pcm16ToWavBuffer(pcm, 24000);
    expect(wav.length).toBe(44 + pcm.length);
    expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(wav.subarray(8, 12).toString('ascii')).toBe('WAVE');
    expect(wav.readUInt16LE(20)).toBe(1);
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.readUInt32LE(40)).toBe(pcm.length);
  });

  it(
    'synthesizes non-silent 24 kHz Turkish WAV offline with Cem (piper-tr-turkish-tts-high)',
    async () => {
      const status = getPiperStatus();
      expect(status.binaryFound).toBe(true);
      expect(status.voices.cem).toBe(true);

      const res = await synthesizeWithPiper('Merhaba! Fun-Time parti gecesi başlıyor. 3. turda bol şans!', {
        voice: 'cem',
        speed: 1.0,
      });

      expect(res.voice).toBe('cem');
      expect(res.sampleRate).toBe(24000);
      expect(res.buffer.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(res.buffer.subarray(8, 12).toString('ascii')).toBe('WAVE');
      expect(res.buffer.readUInt32LE(24)).toBe(24000);
      expect(res.durationSec).toBeGreaterThan(0.8);
      const rms = computeWavPcm16Rms(res.buffer);
      expect(rms).toBeGreaterThan(0.005);
      console.log(
        `[piper-test] cem: ${res.durationSec.toFixed(2)}s @ ${res.sampleRate}Hz, RMS=${rms.toFixed(4)}, compute=${res.computeMs}ms, size=${(res.buffer.length / 1024).toFixed(1)}KB`,
      );
    },
    30_000,
  );

  it(
    'synthesizes non-silent 22.05 kHz Turkish WAV offline with Antalia (piper-tr-antalia-medium)',
    async () => {
      const status = getPiperStatus();
      expect(status.binaryFound).toBe(true);
      expect(status.voices.antalia).toBe(true);

      const res = await synthesizeWithPiper('İyi eğlenceler! Herkes hazır mı? Başlıyoruz!', {
        voice: 'antalia',
        speed: 1.05,
      });

      expect(res.voice).toBe('antalia');
      expect(res.sampleRate).toBe(22050);
      expect(res.buffer.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(res.buffer.subarray(8, 12).toString('ascii')).toBe('WAVE');
      expect(res.buffer.readUInt32LE(24)).toBe(22050);
      expect(res.durationSec).toBeGreaterThan(0.6);
      const rms = computeWavPcm16Rms(res.buffer);
      expect(rms).toBeGreaterThan(0.005);
      console.log(
        `[piper-test] antalia: ${res.durationSec.toFixed(2)}s @ ${res.sampleRate}Hz, RMS=${rms.toFixed(4)}, compute=${res.computeMs}ms, size=${(res.buffer.length / 1024).toFixed(1)}KB`,
      );
    },
    30_000,
  );
});
