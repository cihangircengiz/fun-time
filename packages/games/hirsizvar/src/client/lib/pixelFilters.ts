import type { AiTransformStyleId, PhotoFilterId } from '@fun-time/shared';

export interface PhotoFilterMeta {
  id: PhotoFilterId;
  label: string;
  emoji: string;
  cssPreview: string;
}

export const PHOTO_FILTERS: PhotoFilterMeta[] = [
  { id: 'none', label: 'Normal', emoji: '✨', cssPreview: 'none' },
  { id: 'fisheye', label: 'Balık Gözü', emoji: '🤪', cssPreview: 'contrast(1.12) saturate(1.18)' },
  { id: 'vhs', label: 'VHS 90s', emoji: '📼', cssPreview: 'contrast(1.08) saturate(1.22) sepia(0.24)' },
  { id: 'comic', label: 'Çizgi Roman', emoji: '💥', cssPreview: 'contrast(1.45) saturate(1.65)' },
  { id: 'thermal', label: 'Termal', emoji: '🌡️', cssPreview: 'hue-rotate(190deg) saturate(2.5) contrast(1.3)' },
  { id: 'noir', label: 'Noir', emoji: '🕵️', cssPreview: 'grayscale(1) contrast(1.42)' },
];

export const AI_TRANSFORM_STYLES: Array<{ id: AiTransformStyleId; label: string; emoji: string }> = [
  { id: 'caricature', label: 'Karikatür', emoji: '🎨' },
  { id: 'pixar', label: '3D Çizgi', emoji: '🧸' },
  { id: 'superhero', label: 'Kahraman', emoji: '🦸' },
  { id: 'renaissance', label: 'Rönesans', emoji: '👑' },
  { id: 'disco80s', label: "80'ler", emoji: '🪩' },
];

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function thermalColor(luma: number): [number, number, number] {
  const t = luma / 255;
  if (t < 0.25) {
    const k = t / 0.25;
    return [clampByte(20 + k * 90), clampByte(10 + k * 15), clampByte(70 + k * 120)];
  }
  if (t < 0.52) {
    const k = (t - 0.25) / 0.27;
    return [clampByte(110 + k * 125), clampByte(25 + k * 35), clampByte(190 - k * 85)];
  }
  if (t < 0.78) {
    const k = (t - 0.52) / 0.26;
    return [clampByte(235 + k * 20), clampByte(60 + k * 155), clampByte(105 - k * 85)];
  }
  const k = (t - 0.78) / 0.22;
  return [255, clampByte(215 + k * 40), clampByte(20 + k * 235)];
}

const fisheyeMapCache = new Map<string, Int32Array>();

function getFisheyeMap(width: number, height: number): Int32Array {
  const key = `${width}x${height}`;
  const cached = fisheyeMapCache.get(key);
  if (cached) return cached;

  const map = new Int32Array(width * height);
  const cx = width * 0.5;
  const cy = height * 0.46;
  const maxR = Math.hypot(width, height) * 0.48;

  for (let y = 0; y < height; y += 1) {
    const dy = y - cy;
    const rowOffset = y * width;
    for (let x = 0; x < width; x += 1) {
      const dx = x - cx;
      const r = Math.hypot(dx, dy);
      let sx = x;
      let sy = y;
      if (r > 0 && r < maxR) {
        const nr = r / maxR;
        const mapped = Math.pow(nr, 2.25) * maxR;
        const scale = mapped / r;
        sx = Math.round(cx + dx * scale);
        sy = Math.round(cy + dy * scale);
      }
      const csx = sx < 0 ? 0 : sx >= width ? width - 1 : sx;
      const csy = sy < 0 ? 0 : sy >= height ? height - 1 : sy;
      map[rowOffset + x] = (csy * width + csx) * 4;
    }
  }

  if (fisheyeMapCache.size >= 4) {
    const oldestKey = fisheyeMapCache.keys().next().value;
    if (oldestKey) fisheyeMapCache.delete(oldestKey);
  }
  fisheyeMapCache.set(key, map);
  return map;
}

export function applyPixelFilter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  filter: PhotoFilterId,
): void {
  if (filter === 'none') return;
  const imgData = ctx.getImageData(0, 0, width, height);
  const src = new Uint8ClampedArray(imgData.data);
  const dst = imgData.data;

  if (filter === 'fisheye') {
    const map = getFisheyeMap(width, height);
    const total = width * height;
    for (let p = 0; p < total; p += 1) {
      const si = map[p];
      const di = p * 4;
      dst[di] = src[si];
      dst[di + 1] = src[si + 1];
      dst[di + 2] = src[si + 2];
      dst[di + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    const cx = width * 0.5;
    const cy = height * 0.46;
    const vig = ctx.createRadialGradient(
      cx,
      cy,
      Math.min(width, height) * 0.34,
      cx,
      cy,
      Math.hypot(width, height) * 0.52,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.75, 'rgba(0,0,0,0.12)');
    vig.addColorStop(1, 'rgba(0,0,0,0.72)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (filter === 'vhs') {
    const shift = Math.max(2, Math.round(width * 0.008));
    for (let y = 0; y < height; y += 1) {
      const isScanline = y % 3 === 0;
      const jitter = Math.sin(y * 0.27) > 0.96 ? shift : 0;
      for (let x = 0; x < width; x += 1) {
        const rx = Math.max(0, Math.min(width - 1, x - shift + jitter));
        const bx = Math.max(0, Math.min(width - 1, x + shift + jitter));
        const gx = Math.max(0, Math.min(width - 1, x + jitter));
        const ri = (y * width + rx) * 4;
        const gi = (y * width + gx) * 4;
        const bi = (y * width + bx) * 4;
        const di = (y * width + x) * 4;
        const scanMul = isScanline ? 0.84 : 1;
        const noise = (Math.random() - 0.5) * 18;
        dst[di] = clampByte((src[ri] * 1.08 + 12) * scanMul + noise);
        dst[di + 1] = clampByte((src[gi + 1] * 0.96 + 4) * scanMul + noise);
        dst[di + 2] = clampByte((src[bi + 2] * 1.12 + 8) * scanMul + noise);
        dst[di + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    const fontSize = Math.max(14, Math.round(width * 0.042));
    ctx.save();
    ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillText('PLAY ▶  1998', width - fontSize * 0.65 + 2, height - fontSize * 0.55 + 2);
    ctx.fillStyle = '#fde047';
    ctx.fillText('PLAY ▶  1998', width - fontSize * 0.65, height - fontSize * 0.55);
    ctx.restore();
    return;
  }

  if (filter === 'comic') {
    const levels = 5;
    const step = 255 / (levels - 1);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const luma = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
        const rx = Math.min(width - 1, x + 1);
        const by = Math.min(height - 1, y + 1);
        const ri = (y * width + rx) * 4;
        const bi = (by * width + x) * 4;
        const lumaR = 0.299 * src[ri] + 0.587 * src[ri + 1] + 0.114 * src[ri + 2];
        const lumaB = 0.299 * src[bi] + 0.587 * src[bi + 1] + 0.114 * src[bi + 2];
        const edge = Math.abs(luma - lumaR) + Math.abs(luma - lumaB);

        if (edge > 42) {
          dst[i] = 18;
          dst[i + 1] = 16;
          dst[i + 2] = 28;
        } else {
          dst[i] = clampByte(Math.round(src[i] / step) * step * 1.06);
          dst[i + 1] = clampByte(Math.round(src[i + 1] / step) * step * 1.04);
          dst[i + 2] = clampByte(Math.round(src[i + 2] / step) * step * 1.08);
        }
        dst[i + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  if (filter === 'thermal') {
    for (let i = 0; i < dst.length; i += 4) {
      const luma = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
      const [r, g, b] = thermalColor(luma);
      dst[i] = r;
      dst[i + 1] = g;
      dst[i + 2] = b;
      dst[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  if (filter === 'noir') {
    for (let i = 0; i < dst.length; i += 4) {
      const rawLuma = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
      const contrasted = clampByte((rawLuma - 128) * 1.38 + 128);
      dst[i] = contrasted;
      dst[i + 1] = contrasted;
      dst[i + 2] = contrasted;
      dst[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    const vig = ctx.createRadialGradient(width / 2, height / 2, width * 0.22, width / 2, height / 2, width * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }
}

export function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Görsel okunamadı.'));
    };
    img.src = url;
  });
}

export function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.85): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Görsel oluşturulamadı.'));
      },
      'image/jpeg',
      quality,
    );
  });
}

export function canvasToBoundedJpegDataUrl(
  canvas: HTMLCanvasElement,
  maxChars = 90_000,
  initialQuality = 0.8,
): string {
  const attempts = [initialQuality, 0.7, 0.58];
  let out = '';
  for (const q of attempts) {
    out = canvas.toDataURL('image/jpeg', q);
    if (out.length <= maxChars) return out;
  }
  return out;
}
