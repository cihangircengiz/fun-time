import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getPiperDir } from '../config/paths.ts';

export type PiperVoiceId = 'cem' | 'antalia';

export interface PiperVoiceSpec {
  id: PiperVoiceId;
  label: string;
  modelFile: string;
  configFile: string;
  modelUrl: string;
  configUrl: string;
  defaultSampleRate: number;
  license: string;
}

export const PIPER_VOICES: Record<PiperVoiceId, PiperVoiceSpec> = {
  cem: {
    id: 'cem',
    label: 'Cem (Erkek · High 24 kHz)',
    modelFile: 'tr_TR-cem-high.onnx',
    configFile: 'tr_TR-cem-high.onnx.json',
    modelUrl: 'https://huggingface.co/dcx514ai/piper-tr-turkish-tts-high/resolve/main/last.onnx',
    configUrl: 'https://huggingface.co/dcx514ai/piper-tr-turkish-tts-high/resolve/main/last.onnx.json',
    defaultSampleRate: 24000,
    license: 'MIT',
  },
  antalia: {
    id: 'antalia',
    label: 'Antalia (Kadın · Medium 22 kHz)',
    modelFile: 'tr_TR-antalia-medium.onnx',
    configFile: 'tr_TR-antalia-medium.onnx.json',
    modelUrl: 'https://huggingface.co/ozgurguler/piper-tr-antalia-medium/resolve/main/tr_TR-antalia-medium.onnx',
    configUrl: 'https://huggingface.co/ozgurguler/piper-tr-antalia-medium/resolve/main/tr_TR-antalia-medium.onnx.json',
    defaultSampleRate: 22050,
    license: 'CC-BY-4.0',
  },
};

export interface PiperStatus {
  installed: boolean;
  binaryFound: boolean;
  voices: Record<PiperVoiceId, boolean>;
}

export interface PiperSynthOptions {
  voice?: PiperVoiceId;
  speed?: number;
}

export interface PiperSynthResult {
  buffer: Buffer;
  sampleRate: number;
  durationSec: number;
  computeMs: number;
  voice: PiperVoiceId;
}

// ---- Turkish Text Normalization ----
const ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];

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

function intToTurkish(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '';
  const num = Math.floor(n);
  if (num === 0) return 'sıfır';
  if (num >= 1_000_000) {
    return String(num)
      .split('')
      .map((d) => ONES[Number(d)] || 'sıfır')
      .join(' ');
  }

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

export function normalizeTurkishForPiper(raw: string): string {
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
  s = s.replace(/\b(\d{1,3})\.(?=\s+\p{L})/gu, (_m, num: string) => toTurkishOrdinal(Number(num)));

  // Remaining integers -> Turkish words
  s = s.replace(/\b\d{1,6}\b/g, (num) => intToTurkish(Number(num)));

  return s.replace(/\s+/g, ' ').replace(/\s+([.,!?;:])/g, '$1').trim();
}

// ---- Binary & Model Discovery ----
export function getPiperBinaryPath(baseDir = getPiperDir()): string | null {
  const envBin = (process.env.PIPER_BIN || '').trim();
  if (envBin && fs.existsSync(envBin)) return envBin;

  const exeName = process.platform === 'win32' ? 'piper.exe' : 'piper';
  const candidates = [
    path.join(baseDir, 'bin', 'piper', exeName),
    path.join(baseDir, 'bin', exeName),
    path.join(baseDir, exeName),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function getEspeakDataDir(baseDir = getPiperDir(), binPath?: string | null): string | null {
  const candidates = [
    binPath ? path.join(path.dirname(binPath), 'espeak-ng-data') : '',
    path.join(baseDir, 'bin', 'piper', 'espeak-ng-data'),
    path.join(baseDir, 'bin', 'espeak-ng-data'),
  ].filter(Boolean);
  for (const d of candidates) {
    if (fs.existsSync(d)) return d;
  }
  return null;
}

function getVoicePaths(voiceId: PiperVoiceId, baseDir = getPiperDir()): { modelPath: string; configPath: string } {
  const spec = PIPER_VOICES[voiceId];
  const modelsDir = path.join(baseDir, 'models');
  return {
    modelPath: path.join(modelsDir, spec.modelFile),
    configPath: path.join(modelsDir, spec.configFile),
  };
}

function hasVoiceFiles(voiceId: PiperVoiceId, baseDir = getPiperDir()): boolean {
  const { modelPath, configPath } = getVoicePaths(voiceId, baseDir);
  return fs.existsSync(modelPath) && fs.existsSync(configPath);
}

const sampleRateCache = new Map<string, number>();
const compatConfigCache = new Map<string, string>();

function resolveCompatibleConfigPath(configPath: string): string {
  const cached = compatConfigCache.get(configPath);
  if (cached && fs.existsSync(cached)) return cached;

  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      phoneme_id_map?: Record<string, number[]>;
    };
    const map = parsed?.phoneme_id_map;
    if (map && typeof map === 'object') {
      const entries = Object.entries(map);
      const filtered = entries.filter(([k]) => Array.from(k).length === 1);
      if (filtered.length < entries.length) {
        const compatPath = `${configPath}.compat.json`;
        parsed.phoneme_id_map = Object.fromEntries(filtered);
        fs.writeFileSync(compatPath, `${JSON.stringify(parsed)}\n`, 'utf8');
        compatConfigCache.set(configPath, compatPath);
        return compatPath;
      }
    }
  } catch {
    // fall back to original path
  }
  compatConfigCache.set(configPath, configPath);
  return configPath;
}

function readModelSampleRate(configPath: string, fallbackRate: number): number {
  const cached = sampleRateCache.get(configPath);
  if (cached) return cached;
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { audio?: { sample_rate?: number } };
    const sr = Number(parsed?.audio?.sample_rate);
    if (Number.isFinite(sr) && sr >= 8000 && sr <= 48000) {
      sampleRateCache.set(configPath, sr);
      return sr;
    }
  } catch {
    // use fallback
  }
  return fallbackRate;
}

export function getPiperStatus(baseDir = getPiperDir()): PiperStatus {
  const binaryFound = Boolean(getPiperBinaryPath(baseDir));
  const voices: Record<PiperVoiceId, boolean> = {
    cem: hasVoiceFiles('cem', baseDir),
    antalia: hasVoiceFiles('antalia', baseDir),
  };
  return {
    installed: binaryFound && (voices.cem || voices.antalia),
    binaryFound,
    voices,
  };
}

// ---- PCM16 -> RIFF/WAVE Encoder ----
export function pcm16ToWavBuffer(pcm: Buffer, sampleRate: number): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const alignedPcm = pcm.length % 2 === 0 ? pcm : pcm.subarray(0, pcm.length - 1);
  const dataSize = alignedPcm.length;

  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // Audio format = PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, alignedPcm]);
}

// ---- Concurrency Queue (max 2 concurrent Piper processes) ----
const MAX_CONCURRENT = 2;
const SYNTH_TIMEOUT_MS = 15_000;
let activeCount = 0;
const waitQueue: Array<() => void> = [];
const activeChildren = new Set<ChildProcess>();

function acquireSlot(): Promise<void> {
  if (activeCount < MAX_CONCURRENT) {
    activeCount += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(() => {
      activeCount += 1;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeCount = Math.max(0, activeCount - 1);
  const next = waitQueue.shift();
  if (next) next();
}

export function shutdownPiperTts(): void {
  for (const child of activeChildren) {
    try {
      child.kill();
    } catch {
      // ignore
    }
  }
  activeChildren.clear();
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export async function synthesizeWithPiper(
  rawText: string,
  options: PiperSynthOptions = {},
): Promise<PiperSynthResult> {
  const normalized = normalizeTurkishForPiper(rawText);
  if (!normalized) {
    throw new Error('Boş metin seslendirilemez.');
  }

  const baseDir = getPiperDir();
  const binPath = getPiperBinaryPath(baseDir);
  if (!binPath) {
    throw new Error(`Piper çalıştırılabilir dosyası bulunamadı (${baseDir}). "npm run tts:download-piper" çalıştırın.`);
  }

  const requestedVoice: PiperVoiceId = options.voice === 'antalia' ? 'antalia' : 'cem';
  let resolvedVoice: PiperVoiceId = requestedVoice;
  if (!hasVoiceFiles(resolvedVoice, baseDir)) {
    const alt: PiperVoiceId = resolvedVoice === 'cem' ? 'antalia' : 'cem';
    if (hasVoiceFiles(alt, baseDir)) {
      resolvedVoice = alt;
    } else {
      throw new Error(`Piper Türkçe model dosyaları bulunamadı (${baseDir}/models). "npm run tts:download-piper" çalıştırın.`);
    }
  }

  const spec = PIPER_VOICES[resolvedVoice];
  const { modelPath, configPath } = getVoicePaths(resolvedVoice, baseDir);
  const espeakDir = getEspeakDataDir(baseDir, binPath);
  const sampleRate = readModelSampleRate(configPath, spec.defaultSampleRate);
  const compatConfigPath = resolveCompatibleConfigPath(configPath);

  const speed = Number.isFinite(options.speed) ? clamp(Number(options.speed), 0.75, 1.35) : 1.0;
  const lengthScale = Number(clamp(1 / speed, 0.65, 1.4).toFixed(3));

  const args = [
    '--model',
    modelPath,
    '--config',
    compatConfigPath,
    '--output_raw',
    '--length_scale',
    String(lengthScale),
  ];
  if (espeakDir) {
    args.push('--espeak_data', espeakDir);
  }

  await acquireSlot();
  const startedAt = Date.now();
  try {
    const pcm = await new Promise<Buffer>((resolve, reject) => {
      const stdoutChunks: Buffer[] = [];
      let stderrText = '';
      let settled = false;

      const child = spawn(binPath, args, {
        cwd: path.dirname(binPath),
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      activeChildren.add(child);

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          child.kill();
        } catch {
          // ignore
        }
        reject(new Error(`Piper sentezleme zaman aşımına uğradı (${SYNTH_TIMEOUT_MS}ms).`));
      }, SYNTH_TIMEOUT_MS);

      child.stdout.on('data', (chunk: Buffer) => {
        stdoutChunks.push(chunk);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderrText += chunk.toString('utf8');
        if (stderrText.length > 2000) stderrText = stderrText.slice(-2000);
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        activeChildren.delete(child);
        if (settled) return;
        settled = true;
        reject(err);
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        activeChildren.delete(child);
        if (settled) return;
        settled = true;
        if (code !== 0) {
          reject(new Error(`Piper hata kodu ${code}: ${stderrText.trim() || 'bilinmeyen hata'}`));
          return;
        }
        const out = Buffer.concat(stdoutChunks);
        if (out.length < 1600) {
          reject(new Error(`Piper çok kısa/boş ses üretti (${out.length} bayt). ${stderrText.trim()}`));
          return;
        }
        resolve(out);
      });

      child.stdin.on('error', () => {
        // Handled by close/error event
      });
      child.stdin.end(Buffer.from(`${normalized}\n`, 'utf8'));
    });

    const buffer = pcm16ToWavBuffer(pcm, sampleRate);
    const durationSec = (pcm.length / 2) / sampleRate;
    const computeMs = Date.now() - startedAt;

    return {
      buffer,
      sampleRate,
      durationSec,
      computeMs,
      voice: resolvedVoice,
    };
  } finally {
    releaseSlot();
  }
}
