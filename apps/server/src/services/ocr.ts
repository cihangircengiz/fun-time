import fs from 'node:fs';
import sharp from 'sharp';
import { createWorker, type Worker } from 'tesseract.js';
import { getTessdataDir } from '../config/paths.ts';
import { getAiConfig } from './ai.ts';

type CardColorId = 'red' | 'green' | 'yellow' | 'blue' | 'purple' | 'orange';
const SAFE_COLORS: CardColorId[] = ['red', 'green', 'yellow', 'blue', 'purple', 'orange'];
const VISION_COOLDOWN_MS = 60 * 60 * 1000;

let workerPromise: Promise<Worker> | null = null;
let visionDisabledUntil = 0;

function emptyGrid(): Array<Array<number | null>> {
  return [Array(9).fill(null), Array(9).fill(null), Array(9).fill(null)];
}

function isReasonableForColumn(num: number, col: number): boolean {
  if (!Number.isInteger(num) || num < 1 || num > 90) return false;
  const min = col === 0 ? 1 : col * 10;
  const max = col === 8 ? 90 : (col + 1) * 10;
  return num >= min && num <= max;
}

function validateGrid(rows: Array<Array<number | null>>) {
  const errors: string[] = [];
  const numbers: number[] = [];
  const seen = new Set<number>();
  const rowCounts = [0, 0, 0];

  for (let r = 0; r < 3; r++) {
    const row = rows[r] || [];
    for (let c = 0; c < 9; c++) {
      const val = row[c];
      if (val === null || val === undefined) continue;
      if (!Number.isInteger(val) || val < 1 || val > 90) {
        errors.push(`Geçersiz sayı: ${val}`);
        continue;
      }
      rowCounts[r] += 1;
      numbers.push(val);
      if (seen.has(val)) errors.push(`Tekrar eden sayı: ${val}`);
      seen.add(val);
    }
    if (rowCounts[r] !== 5) errors.push(`${r + 1}. satırda ${rowCounts[r]} sayı var.`);
  }

  return {
    valid: errors.length === 0 && numbers.length === 15,
    errors,
    warnings: [] as string[],
    numbers,
    rowCounts,
    fingerprint: numbers.slice().sort((a, b) => a - b).join('-'),
  };
}

async function getOcrWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const tessDir = getTessdataDir();
      const hasLocal = fs.existsSync(`${tessDir}/eng.traineddata`);
      const worker = await createWorker(
        'eng',
        1,
        hasLocal
          ? {
              langPath: tessDir,
              cachePath: tessDir,
              gzip: false,
            }
          : {},
      );
      await worker.setParameters({
        tessedit_char_whitelist: '0123456789 ',
        tessedit_pageseg_mode: '6' as unknown as import('tesseract.js').PSM,
      });
      return worker;
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

export function shutdownOcrWorker(): void {
  if (workerPromise) {
    workerPromise.then((w) => w.terminate().catch(() => {})).catch(() => {});
    workerPromise = null;
  }
}

function rgbToHsv(r: number, g: number, b: number) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

function hueToCardColor(hue: number): CardColorId {
  if (hue < 18 || hue >= 338) return 'red';
  if (hue < 42) return 'orange';
  if (hue < 72) return 'yellow';
  if (hue < 170) return 'green';
  if (hue < 258) return 'blue';
  return 'purple';
}

async function detectDominantCardColor(imageBuffer: Buffer): Promise<CardColorId> {
  try {
    const { data, info } = await sharp(imageBuffer)
      .rotate()
      .resize(160, 160, { fit: 'inside' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const bins: Record<CardColorId, number> = { red: 0, orange: 0, yellow: 0, green: 0, blue: 0, purple: 0 };
    let total = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      const { h, s, v } = rgbToHsv(data[i], data[i + 1], data[i + 2]);
      if (s < 0.28 || v < 0.16 || (v > 0.96 && s < 0.35)) continue;
      bins[hueToCardColor(h)] += s * (0.5 + 0.5 * v);
      total += 1;
    }
    if (total < 20) return 'red';
    let best: CardColorId = 'red';
    let bestScore = -1;
    for (const k of SAFE_COLORS) {
      if (bins[k] > bestScore) {
        bestScore = bins[k];
        best = k;
      }
    }
    return best;
  } catch {
    return 'red';
  }
}

interface Token {
  num: number;
  cx: number;
  cy: number;
  confidence: number;
}

function reconstructGrid(tokens: Token[], width: number, height: number): Array<Array<number | null>> {
  const grid = emptyGrid();
  const valid = tokens.filter((d) => Number.isInteger(d.num) && d.num >= 1 && d.num <= 90).sort((a, b) => b.confidence - a.confidence);
  if (valid.length === 0) return grid;

  const uniqueByNum = new Map<number, Token>();
  for (const det of valid) {
    const prev = uniqueByNum.get(det.num);
    if (!prev || det.confidence > prev.confidence) uniqueByNum.set(det.num, det);
  }
  const items = Array.from(uniqueByNum.values());

  const ys = items.map((d) => d.cy);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanY = Math.max(height * 0.25, maxY - minY);
  const rowCenters = [minY, minY + spanY / 2, minY + spanY];

  const rowBuckets: Token[][] = [[], [], []];
  for (const item of items) {
    let bestRow = 0;
    let bestDist = Infinity;
    for (let r = 0; r < 3; r++) {
      const dist = Math.abs(item.cy - rowCenters[r]);
      if (dist < bestDist) {
        bestDist = dist;
        bestRow = r;
      }
    }
    rowBuckets[bestRow].push(item);
  }

  const xs = items.map((d) => d.cx);
  const minX = Math.min(width * 0.06, ...xs);
  const maxX = Math.max(width * 0.94, ...xs);
  const cellW = Math.max(1, (maxX - minX) / 8);

  const placed = new Set<number>();
  for (let r = 0; r < 3; r++) {
    const bucket = rowBuckets[r].sort((a, b) => a.cx - b.cx);
    for (const item of bucket) {
      if (placed.has(item.num)) continue;
      let col = Math.max(0, Math.min(8, Math.round((item.cx - minX) / cellW)));
      const idealCol = item.num >= 90 ? 8 : Math.min(8, Math.max(0, Math.floor(item.num / 10)));
      if (!isReasonableForColumn(item.num, col)) {
        if (grid[r][idealCol] === null) col = idealCol;
        else if (item.num % 10 === 0 && item.num >= 10 && item.num <= 80 && grid[r][idealCol - 1] === null) {
          col = idealCol - 1;
        }
      }
      if (grid[r][col] !== null) {
        let fallbackCol = -1;
        let minDist = Infinity;
        for (let c = 0; c < 9; c++) {
          if (grid[r][c] !== null) continue;
          const dist = Math.abs(c - col) - (isReasonableForColumn(item.num, c) ? 1.5 : 0);
          if (dist < minDist) {
            minDist = dist;
            fallbackCol = c;
          }
        }
        if (fallbackCol !== -1) col = fallbackCol;
        else continue;
      }
      grid[r][col] = item.num;
      placed.add(item.num);
    }
  }
  return grid;
}

function sanitizeRows(rawRows: unknown): Array<Array<number | null>> {
  const grid = emptyGrid();
  if (!Array.isArray(rawRows)) return grid;
  for (let r = 0; r < 3; r++) {
    const src = rawRows[r];
    if (!Array.isArray(src)) continue;
    for (let c = 0; c < 9; c++) {
      const val = src[c];
      if (val === null || val === undefined || val === '' || val === 0 || val === '0') {
        grid[r][c] = null;
      } else {
        const n = Number(String(val).trim());
        grid[r][c] = Number.isInteger(n) && n >= 1 && n <= 90 ? n : null;
      }
    }
  }
  return grid;
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf('{');
    if (start === -1) return null;
    let depth = 0;
    for (let i = start; i < cleaned.length; i++) {
      if (cleaned[i] === '{') depth += 1;
      else if (cleaned[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(cleaned.slice(start, i + 1)) as Record<string, unknown>;
          } catch {
            return null;
          }
        }
      }
    }
    return null;
  }
}

async function runCellSegmentedOcr(normalizedBuffer: Buffer, width: number, height: number, worker: Worker) {
  const grid = emptyGrid();
  const padX = Math.round(width * 0.015);
  const padY = Math.round(height * 0.04);
  const usableW = Math.max(90, width - padX * 2);
  const usableH = Math.max(60, height - padY * 2);
  const cellW = usableW / 9;
  const cellH = usableH / 3;

  await worker.setParameters({
    tessedit_char_whitelist: '0123456789',
    tessedit_pageseg_mode: '7' as unknown as import('tesseract.js').PSM,
  });

  const used = new Set<number>();
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 9; c++) {
      const left = Math.max(0, Math.round(padX + c * cellW + cellW * 0.12));
      const top = Math.max(0, Math.round(padY + r * cellH + cellH * 0.12));
      const cw = Math.max(12, Math.min(width - left, Math.round(cellW * 0.76)));
      const ch = Math.max(12, Math.min(height - top, Math.round(cellH * 0.76)));

      const rawCell = await sharp(normalizedBuffer).extract({ left, top, width: cw, height: ch }).removeAlpha().toBuffer();
      const stats = await sharp(rawCell).stats();
      const mr = stats.channels[0]?.mean ?? 0;
      const mg = stats.channels[1]?.mean ?? 0;
      const mb = stats.channels[2]?.mean ?? 0;
      const luma = 0.299 * mr + 0.587 * mg + 0.114 * mb;
      const spread = Math.max(Math.abs(mr - mg), Math.abs(mg - mb), Math.abs(mr - mb));
      if (luma < 170 && spread > 32) continue;

      const cellBuf = await sharp(rawCell)
        .resize({ height: 96, fit: 'contain', background: { r: 255, g: 255, b: 255 } })
        .grayscale()
        .normalize()
        .threshold(150)
        .extend({ top: 14, bottom: 14, left: 14, right: 14, background: { r: 255, g: 255, b: 255 } })
        .toColorspace('srgb')
        .png()
        .toBuffer();

      const res = await worker.recognize(cellBuf);
      const raw = String(res?.data?.text || '').replace(/\D+/g, '').trim();
      const num = raw ? Number(raw) : NaN;
      if (Number.isInteger(num) && num >= 1 && num <= 90 && !used.has(num)) {
        grid[r][c] = num;
        used.add(num);
      }
    }
  }

  await worker.setParameters({
    tessedit_char_whitelist: '0123456789 ',
    tessedit_pageseg_mode: '6' as unknown as import('tesseract.js').PSM,
  });

  return grid;
}

async function callNvidiaTextRepair(compactTokens: Array<{ n: number; x: number; y: number; conf: number }>) {
  const ai = getAiConfig();
  if (!ai.apiKey || compactTokens.length < 6) return null;
  const prompt = [
    'Organize these OCR detections from a Turkish Tombala card into a 3x9 JSON grid.',
    'Rules: exactly 3 rows x 9 columns. Each row has 5 unique integers (1-90) and 4 nulls. Total 15 unique numbers.',
    'Turkish column convention: col 0 (1-10), col 1 (10-20), ..., col 8 (80-90).',
    `Detections: ${JSON.stringify(compactTokens)}`,
    'Return ONLY valid JSON: {"rows":[[...9],[...9],[...9]]}',
  ].join('\n');

  const res = await fetch(`${ai.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ai.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: ai.model,
      temperature: 0,
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const parsed = extractJsonObject(data?.choices?.[0]?.message?.content || '');
  return parsed?.rows ? sanitizeRows(parsed.rows) : null;
}

async function callNvidiaVision(jpegBase64: string): Promise<{ rows: Array<Array<number | null>>; color: CardColorId | null } | null> {
  const ai = getAiConfig();
  if (!ai.apiKey || Date.now() < visionDisabledUntil) return null;
  const prompt = [
    'Read this Turkish Tombala (bingo) physical cardboard card photo.',
    'The card has exactly 3 rows and 9 columns. Each row contains 5 numbers (integers 1 to 90) and 4 empty cells (null).',
    'Also identify the cardboard background color as one of: red, green, yellow, blue, purple, orange.',
    'Return ONLY valid JSON:',
    '{"color":"red","rows":[[null,null,null,null,null,null,null,null,null],[null,null,null,null,null,null,null,null,null],[null,null,null,null,null,null,null,null,null]]}',
  ].join('\n');

  const res = await fetch(`${ai.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ai.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: ai.visionModel,
      temperature: 0,
      max_tokens: 2048,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpegBase64}` } },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(18000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 503 || /content safety screening/i.test(errText)) {
      visionDisabledUntil = Date.now() + VISION_COOLDOWN_MS;
    }
    return null;
  }

  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const parsed = extractJsonObject(data?.choices?.[0]?.message?.content || '');
  if (!parsed?.rows) return null;
  const color = typeof parsed.color === 'string' && SAFE_COLORS.includes(parsed.color as CardColorId) ? (parsed.color as CardColorId) : null;
  return { rows: sanitizeRows(parsed.rows), color };
}

export async function scanTombalakCardImage(imageBuffer: Buffer) {
  const t0 = Date.now();
  const normalized = await sharp(imageBuffer)
    .rotate()
    .resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: false })
    .jpeg({ quality: 88 })
    .toBuffer({ resolveWithObject: true });

  const previewBuf = await sharp(normalized.data)
    .resize({ width: 640, height: 480, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 72 })
    .toBuffer();

  const previewDataUrl = `data:image/jpeg;base64,${previewBuf.toString('base64')}`;
  let detectedColor = await detectDominantCardColor(normalized.data);
  let rows = emptyGrid();
  let validation = validateGrid(rows);
  let engine = 'manual';
  let engineLabel = 'Manuel Giriş';
  let compactTokens: Array<{ n: number; x: number; y: number; conf: number }> = [];

  // 1) Pure Node Sharp + Tesseract.js (offline bundled eng.traineddata)
  try {
    const worker = await getOcrWorker();
    const enhanced = await sharp(normalized.data).grayscale().normalize().sharpen().png().toBuffer();
    const fullRes = await worker.recognize(enhanced, {}, { blocks: true });

    const tokens: Token[] = [];
    const blocks = (fullRes?.data as unknown as { blocks?: Array<{ paragraphs?: Array<{ lines?: Array<{ words?: Array<{ text?: string; bbox?: { x0: number; y0: number; x1: number; y1: number }; confidence?: number }> }> }> }> })?.blocks || [];
    for (const b of blocks) {
      for (const p of b.paragraphs || []) {
        for (const l of p.lines || []) {
          for (const w of l.words || []) {
            const text = String(w.text || '').replace(/\D+/g, ' ').trim();
            if (!text) continue;
            const bbox = w.bbox || { x0: 0, y0: 0, x1: 0, y1: 0 };
            const parts = text.split(/\s+/);
            const step = (bbox.x1 - bbox.x0) / Math.max(1, parts.length);
            parts.forEach((part, idx) => {
              const num = Number(part);
              if (Number.isInteger(num) && num >= 1 && num <= 90) {
                tokens.push({
                  num,
                  cx: bbox.x0 + step * (idx + 0.5),
                  cy: (bbox.y0 + bbox.y1) / 2,
                  confidence: Number(w.confidence || 0),
                });
              }
            });
          }
        }
      }
    }

    rows = reconstructGrid(tokens, normalized.info.width, normalized.info.height);
    validation = validateGrid(rows);
    engine = 'tesseract-ocr';
    engineLabel = 'Yerel OCR (Sharp + Tesseract)';
    compactTokens = tokens.slice(0, 24).map((t) => ({
      n: t.num,
      x: Math.round((t.cx / Math.max(1, normalized.info.width)) * 1000) / 10,
      y: Math.round((t.cy / Math.max(1, normalized.info.height)) * 1000) / 10,
      conf: Math.round((t.confidence / 100) * 100) / 100,
    }));

    if (validation.numbers.length < 15) {
      try {
        const cellRows = await runCellSegmentedOcr(normalized.data, normalized.info.width, normalized.info.height, worker);
        const cellVal = validateGrid(cellRows);
        if (cellVal.valid || cellVal.numbers.length > validation.numbers.length) {
          rows = cellRows;
          validation = cellVal;
          engine = 'tesseract-cells';
        }
      } catch {
        // Keep full result
      }
    }
  } catch (err) {
    console.warn('[ocr] Tesseract hatası:', (err as Error).message);
  }

  // 2) NVIDIA NIM Text Grid Repair
  if (!validation.valid && getAiConfig().apiKey && compactTokens.length >= 10) {
    try {
      const repaired = await callNvidiaTextRepair(compactTokens);
      if (repaired) {
        const repVal = validateGrid(repaired);
        if (repVal.valid || repVal.numbers.length > validation.numbers.length) {
          rows = repaired;
          validation = repVal;
          engine = `${engine}+nvidia-text`;
          engineLabel = 'Tesseract + NVIDIA AI';
        }
      }
    } catch {
      // ignore
    }
  }

  // 3) NVIDIA NIM Vision Fallback
  if (validation.numbers.length < 10 && getAiConfig().apiKey) {
    try {
      const vision = await callNvidiaVision(normalized.data.toString('base64'));
      if (vision) {
        const vVal = validateGrid(vision.rows);
        if (vVal.valid || vVal.numbers.length > validation.numbers.length) {
          rows = vision.rows;
          validation = vVal;
          detectedColor = vision.color || detectedColor;
          engine = 'nvidia-vision';
          engineLabel = 'NVIDIA Vision AI';
        }
      }
    } catch {
      // ignore
    }
  }

  const warnings = validation.valid
    ? []
    : validation.numbers.length === 0
      ? ['Karttaki sayılar otomatik okunamadı. Daha aydınlık ve düz çekim deneyin veya sayıları elle girin.']
      : [`${validation.numbers.length}/15 sayı otomatik okundu. Eksik veya hatalı hücrelere dokunarak tamamlayabilirsiniz.`];

  console.log(`[ocr] ${engine} nums=${validation.numbers.length}/15 valid=${validation.valid} color=${detectedColor} ${Date.now() - t0}ms`);

  return {
    rows,
    color: detectedColor,
    engine,
    engineLabel,
    warnings,
    previewDataUrl,
    validation,
  };
}
