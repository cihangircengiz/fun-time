import fs from 'node:fs';
import path from 'node:path';
import * as ort from 'onnxruntime-node';
import { getOkurModelDir } from '../config/paths.ts';

const HF_ONNX_BASE = 'https://huggingface.co/ahakan/okur-tts/resolve/main/onnx';
const PAUSE_SYMBOLS = new Set([' ', ',', '.', ';', ':', '!', '?', '"', '(', ')']);
const MAX_CHUNK_CHARS = 360;

interface OkurConfig {
  voice: string;
  sample_rate: number;
  hop: number;
  latent_dim: number;
  times: number[];
  symbols: string[];
  files: {
    text: string;
    sample: string;
    decoder: string;
  };
  bytes: Record<string, number>;
}

interface OkurEngine {
  config: OkurConfig;
  symbolIds: Map<string, number>;
  allowedChars: Set<string>;
  sessions: {
    text: ort.InferenceSession;
    sample: ort.InferenceSession;
    decoder: ort.InferenceSession;
  };
}

export interface OkurSynthOptions {
  speed?: number;
  pause?: number;
  temperature?: number;
  seed?: number;
}

export interface OkurSynthResult {
  buffer: Buffer;
  sampleRate: number;
  durationSec: number;
  computeMs: number;
}

// ---- Turkish Text Normalization ----
const ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];

function intToTurkish(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '';
  const num = Math.floor(n);
  if (num === 0) return 'sıfır';
  if (num >= 1_000_000) return String(num).split('').map((d) => ONES[Number(d)] || 'sıfır').join(' ');

  const parts: string[] = [];
  const thousands = Math.floor(num / 1000);
  const rest = num % 1000;

  if (thousands > 0) {
    if (thousands === 1) parts.push('bin');
    else parts.push(`${hundredsToTurkish(thousands)} bin`);
  }
  if (rest > 0) {
    parts.push(hundredsToTurkish(rest));
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function hundredsToTurkish(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const o = n % 10;
  if (h === 1) parts.push('yüz');
  else if (h > 1) parts.push(`${ONES[h]} yüz`);
  if (t > 0) parts.push(TENS[t]);
  if (o > 0) parts.push(ONES[o]);
  return parts.join(' ');
}

function toTurkishOrdinal(n: number): string {
  const base = intToTurkish(n);
  if (!base) return '';
  const lastWord = base.split(' ').pop() || base;
  const suffixMap: Record<string, string> = {
    sıfır: 'ıncı',
    bir: 'inci',
    iki: 'nci',
    üç: 'üncü',
    dört: 'üncü',
    beş: 'inci',
    altı: 'ncı',
    yedi: 'nci',
    sekiz: 'inci',
    dokuz: 'uncu',
    on: 'uncu',
    yirmi: 'nci',
    otuz: 'uncu',
    kırk: 'ıncı',
    elli: 'nci',
    altmış: 'ıncı',
    yetmiş: 'inci',
    seksen: 'inci',
    doksan: 'ıncı',
    yüz: 'üncü',
    bin: 'inci',
  };
  const suffix = suffixMap[lastWord] || 'inci';
  if (lastWord === 'dört') {
    return `${base.slice(0, -1)}d${suffix}`;
  }
  return `${base}${suffix}`;
}

const CIRCUMFLEX_MAP: Array<[RegExp, string]> = [
  [/(?<!\p{L})hala(?!\p{L})/giu, 'hâlâ'],
  [/(?<!\p{L})hikaye(\p{L}*)/giu, 'hikâye$1'],
  [/(?<!\p{L})mekan(\p{L}*)/giu, 'mekân$1'],
  [/(?<!\p{L})dükkan(\p{L}*)/giu, 'dükkân$1'],
  [/(?<!\p{L})kağıt(\p{L}*)/giu, 'kâğıt$1'],
  [/(?<!\p{L})rüzgar(\p{L}*)/giu, 'rüzgâr$1'],
  [/(?<!\p{L})resmi(?!\p{L})/giu, 'resmî'],
  [/(?<!\p{L})tarihi(?!\p{L})/giu, 'tarihî'],
  [/(?<!\p{L})milli(?!\p{L})/giu, 'millî'],
  [/(?<!\p{L})askeri(?!\p{L})/giu, 'askerî'],
  [/(?<!\p{L})alakalı(?!\p{L})/giu, 'alâkalı'],
];

const TERM_MAP: Array<[RegExp, string]> = [
  [/\bTV\b/g, 'teve'],
  [/\bAI\b/g, 'yapay zeka'],
  [/\bQR\b/g, 'kü ar'],
  [/\bPIN\b/g, 'pin'],
  [/\b3D\b/gi, 'üç de'],
  [/(\d+)\s*sn\b/gi, '$1 saniye'],
  [/(\d+)\s*dk\b/gi, '$1 dakika'],
  [/\bTL\b/g, 'lira'],
];

export function normalizeTurkishForOkur(raw: string, allowedChars?: Set<string>): string {
  let s = String(raw || '')
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ')
    .replace(/[*_`~#>|]/g, ' ')
    .replace(/[“”„‟]/g, '"')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/…/g, '.');

  for (const [re, rep] of TERM_MAP) s = s.replace(re, rep);

  // Clock time HH:MM -> "yirmi üç elli dokuz"
  s = s.replace(/\b(\d{1,2}):(\d{2})\b/g, (_m, hh: string, mm: string) => {
    const h = Number(hh);
    const m = Number(mm);
    if (h > 23 || m > 59) return `${hh} ${mm}`;
    return m === 0 ? `${intToTurkish(h)} sıfır sıfır` : `${intToTurkish(h)} ${intToTurkish(m)}`;
  });

  // Percent %50 -> "yüzde elli"
  s = s.replace(/%\s*(\d{1,6})/g, (_m, num: string) => `yüzde ${intToTurkish(Number(num))}`);

  // Ordinal followed by a word (e.g. "3. turda", "1. çinko", "2. sıra")
  s = s.replace(/\b(\d{1,3})\.(?=\s+\p{Ll})/gu, (_m, num: string) => toTurkishOrdinal(Number(num)));

  // Remaining integers -> Turkish words
  s = s.replace(/\b\d{1,6}\b/g, (num) => intToTurkish(Number(num)));

  // Lowercase Turkish + restore common circumflexes
  s = s.toLocaleLowerCase('tr-TR');
  for (const [re, rep] of CIRCUMFLEX_MAP) s = s.replace(re, rep);

  s = s.replace(/\s+/g, ' ').replace(/\s+([.,!?;:])/g, '$1').trim();
  if (allowedChars) {
    s = Array.from(s)
      .filter((ch) => allowedChars.has(ch))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (!s) return '';
  if (!/[.!?]$/.test(s)) s += '.';
  return s;
}

// ---- Exact Okur-TTS Core Math (ported from web/src/core/) ----
function splitAfter(text: string, marks: RegExp): string[] {
  const parts: string[] = [];
  let start = 0;
  for (const m of text.matchAll(marks)) {
    const idx = m.index ?? 0;
    const end = idx + m[0].length;
    parts.push(text.slice(start, end).trim());
    start = end;
  }
  parts.push(text.slice(start).trim());
  return parts.filter((p) => p.length > 0);
}

function packPieces(pieces: string[], limit: number): string[] {
  const out: string[] = [];
  for (const piece of pieces) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + 1 + piece.length <= limit && last.length < 40) {
      out[out.length - 1] = `${last} ${piece}`;
    } else {
      out.push(piece);
    }
  }
  return out;
}

function chunkLetters(letters: string, limit = MAX_CHUNK_CHARS): string[] {
  const out: string[] = [];
  for (const sentence of packPieces(splitAfter(letters, /[.!?]+ /g), limit)) {
    if (sentence.length <= limit) {
      out.push(sentence);
      continue;
    }
    for (const clause of packPieces(splitAfter(sentence, /[;:,] /g), limit)) {
      if (clause.length <= limit) {
        out.push(clause);
        continue;
      }
      let rest = clause;
      while (rest.length > limit) {
        const cut = rest.lastIndexOf(' ', limit);
        const at = cut > 0 ? cut : limit;
        out.push(rest.slice(0, at).trim());
        rest = rest.slice(at).trim();
      }
      if (rest) out.push(rest);
    }
  }
  return out;
}

function gaussianNoise(seed: number, count: number): Float32Array {
  let state = seed >>> 0;
  const uniform = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
  const out = new Float32Array(count);
  for (let i = 0; i < count; i += 2) {
    const u1 = Math.max(1e-7, 1 - uniform());
    const u2 = uniform();
    const r = Math.sqrt(-2 * Math.log(u1));
    out[i] = r * Math.cos(2 * Math.PI * u2);
    if (i + 1 < count) out[i + 1] = r * Math.sin(2 * Math.PI * u2);
  }
  return out;
}

function buildWords(letters: string): { cw: Int32Array; wstart: Int32Array; nWords: number } {
  const chars = Array.from(letters);
  const starts: number[] = [];
  chars.forEach((ch, i) => {
    if (ch !== ' ' && (i === 0 || chars[i - 1] === ' ')) starts.push(i);
  });
  const bounds = [0, ...starts.slice(1), chars.length];
  const cw = new Int32Array(chars.length);
  const wstart = new Int32Array(chars.length);
  for (let w = 0; w + 1 < bounds.length; w++) {
    const a = bounds[w];
    const b = bounds[w + 1];
    cw.fill(w, a, b);
    wstart.fill(a, a, b);
  }
  return { cw, wstart, nWords: Math.max(1, bounds.length - 1) };
}

function roundHalfEven(x: number): number {
  const r = Math.round(x);
  return Math.abs(x - Math.trunc(x)) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

function wordFrames(dur: Float32Array, cw: Int32Array, nWords: number): Int32Array {
  const perWord = new Float64Array(nWords);
  cw.forEach((w, i) => {
    perWord[w] += dur[i];
  });
  const counts = new Int32Array(nWords);
  let total = 0;
  let previous = 0;
  for (let w = 0; w < nWords; w++) {
    total += perWord[w];
    const end = roundHalfEven(total);
    counts[w] = Math.max(0, end - previous);
    previous = end;
  }
  return counts;
}

function frameTimeline(counts: Int32Array): { fw: Int32Array; fp: Float32Array } {
  let frames = 0;
  for (let i = 0; i < counts.length; i++) frames += counts[i];
  const fw = new Int32Array(frames);
  const fp = new Float32Array(frames);
  let f = 0;
  for (let w = 0; w < counts.length; w++) {
    const count = counts[w];
    for (let i = 0; i < count; i++, f++) {
      fw[f] = w;
      fp[f] = i / count;
    }
  }
  return { fw, fp };
}

function encodeWav16(samples: Float32Array, sampleRate: number): Buffer {
  const dataLen = samples.length * 2;
  const buf = Buffer.allocUnsafe(44 + dataLen);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataLen, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataLen, 40);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 0x7fff), 44 + i * 2);
  }
  return buf;
}

// ---- Model Download & Session Singleton ----
let enginePromise: Promise<OkurEngine> | null = null;

async function downloadToFile(filename: string, modelDir: string, expectedSize?: number): Promise<string> {
  const dest = path.join(modelDir, filename);
  if (fs.existsSync(dest)) {
    const size = fs.statSync(dest).size;
    if (!expectedSize || size === expectedSize) return dest;
  }
  const url = `${HF_ONNX_BASE}/${filename}`;
  console.log(`[okur-tts] İndiriliyor: ${filename}...`);
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Okur-TTS indirme hatası (${res.status}): ${filename}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (expectedSize && buf.length !== expectedSize) {
    throw new Error(`Okur-TTS dosya boyutu uyuşmadı: ${filename}`);
  }
  const tmp = `${dest}.tmp`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, dest);
  return dest;
}

export async function ensureOkurModels(): Promise<{ modelDir: string; config: OkurConfig }> {
  const modelDir = getOkurModelDir();
  fs.mkdirSync(modelDir, { recursive: true });
  const cfgPath = await downloadToFile('config.json', modelDir);
  const config = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as OkurConfig;
  await Promise.all([
    downloadToFile(config.files.text, modelDir, config.bytes?.text),
    downloadToFile(config.files.sample, modelDir, config.bytes?.sample),
    downloadToFile(config.files.decoder, modelDir, config.bytes?.decoder),
  ]);
  return { modelDir, config };
}

async function getOkurEngine(): Promise<OkurEngine> {
  if (!enginePromise) {
    enginePromise = (async () => {
      const { modelDir, config } = await ensureOkurModels();
      const opts: ort.InferenceSession.SessionOptions = {
        executionProviders: ['cpu'],
        graphOptimizationLevel: 'all',
      };
      const [text, sample, decoder] = await Promise.all([
        ort.InferenceSession.create(path.join(modelDir, config.files.text), opts),
        ort.InferenceSession.create(path.join(modelDir, config.files.sample), opts),
        ort.InferenceSession.create(path.join(modelDir, config.files.decoder), opts),
      ]);
      const symbolIds = new Map<string, number>();
      const allowedChars = new Set<string>();
      config.symbols.forEach((sym, idx) => {
        symbolIds.set(sym, idx);
        if (sym.length === 1) allowedChars.add(sym);
      });
      console.log(`[okur-tts] Yerel 48 kHz ONNX motoru hazır (${config.voice}).`);
      return { config, symbolIds, allowedChars, sessions: { text, sample, decoder } };
    })().catch((err) => {
      enginePromise = null;
      throw err;
    });
  }
  return enginePromise;
}

async function runChunk(
  engine: OkurEngine,
  letters: string,
  speed: number,
  seed: number,
  pause: number,
  temperature: number,
): Promise<Float32Array> {
  const { config, symbolIds, sessions } = engine;
  const chars = Array.from(letters);
  const n = chars.length;
  const idArr = BigInt64Array.from(chars, (c) => BigInt(symbolIds.get(c) ?? 1));
  const idsTensor = new ort.Tensor('int64', idArr, [1, n]);

  const textOut = await sessions.text.run({ ids: idsTensor });
  const rawDur = textOut.dur.data as Float32Array;
  const dur = new Float32Array(rawDur.length);
  for (let i = 0; i < rawDur.length; i++) {
    const pMult = pause !== 1 && PAUSE_SYMBOLS.has(chars[i] ?? '') ? pause : 1;
    dur[i] = (rawDur[i] / speed) * pMult;
  }

  const w = buildWords(letters);
  const { fw, fp } = frameTimeline(wordFrames(dur, w.cw, w.nWords));
  const t = fw.length;
  if (t <= 0) return new Float32Array(0);

  const steps = config.times.length;
  const c = config.latent_dim;
  const noise = gaussianNoise(seed, steps * t * c);
  if (temperature !== 1) {
    for (let i = 0; i < noise.length; i++) noise[i] *= temperature;
  }

  const sampled = await sessions.sample.run({
    h: textOut.h,
    dur: new ort.Tensor('float32', dur, [1, n]),
    cw: new ort.Tensor('int64', BigInt64Array.from(w.cw, (x) => BigInt(x)), [1, n]),
    wstart: new ort.Tensor('int64', BigInt64Array.from(w.wstart, (x) => BigInt(x)), [1, n]),
    fw: new ort.Tensor('int64', BigInt64Array.from(fw, (x) => BigInt(x)), [1, t]),
    fp: new ort.Tensor('float32', fp, [1, t]),
    noise: new ort.Tensor('float32', noise, [steps, 1, t, c]),
  });

  const decoded = await sessions.decoder.run({ z: sampled.z });
  return Float32Array.from(decoded.audio.data as Float32Array);
}

export async function synthesizeWithOkur(rawText: string, opts: OkurSynthOptions = {}): Promise<OkurSynthResult> {
  const t0 = Date.now();
  const engine = await getOkurEngine();
  const letters = normalizeTurkishForOkur(rawText, engine.allowedChars);
  if (!letters) {
    throw new Error('Okur-TTS için geçerli metin kalmadı.');
  }

  const speed = Math.max(0.75, Math.min(1.4, opts.speed ?? 1.0));
  const pause = Math.max(0.6, Math.min(1.6, opts.pause ?? 1.0));
  const temperature = Math.max(0.5, Math.min(1.2, opts.temperature ?? 0.96));
  let seed = opts.seed ?? 42;

  const pieces = chunkLetters(letters);
  const sampleRate = engine.config.sample_rate;
  const gapSamples = Math.round(sampleRate * 0.16);
  const segments: Float32Array[] = [];
  let totalSamples = 0;

  for (let i = 0; i < pieces.length; i++) {
    const audio = await runChunk(engine, pieces[i], speed, seed++, pause, temperature);
    if (audio.length === 0) continue;
    if (segments.length > 0) totalSamples += gapSamples;
    segments.push(audio);
    totalSamples += audio.length;
  }

  if (totalSamples === 0) {
    throw new Error('Okur-TTS boş ses üretti.');
  }

  const merged = new Float32Array(totalSamples);
  let cursor = 0;
  for (let i = 0; i < segments.length; i++) {
    if (i > 0) cursor += gapSamples;
    merged.set(segments[i], cursor);
    cursor += segments[i].length;
  }

  const buffer = encodeWav16(merged, sampleRate);
  return {
    buffer,
    sampleRate,
    durationSec: totalSamples / sampleRate,
    computeMs: Date.now() - t0,
  };
}

export function shutdownOkurTts(): void {
  if (!enginePromise) return;
  const p = enginePromise;
  enginePromise = null;
  p.then(async (eng) => {
    await eng.sessions.text.release().catch(() => {});
    await eng.sessions.sample.release().catch(() => {});
    await eng.sessions.decoder.release().catch(() => {});
  }).catch(() => {});
}
