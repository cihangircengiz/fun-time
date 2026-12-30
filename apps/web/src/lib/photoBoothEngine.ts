import type { PhotoFilterId, PhotoStyleId } from '@fun-time/shared';

export interface PhotoFilterMeta {
  id: PhotoFilterId;
  label: string;
  emoji: string;
  cssPreview: string;
}

export interface PhotoStyleMeta {
  id: PhotoStyleId;
  label: string;
  emoji: string;
  accent: string;
  shortDesc: string;
}

export const PHOTO_FILTERS: PhotoFilterMeta[] = [
  { id: 'none', label: 'Normal', emoji: '✨', cssPreview: 'none' },
  { id: 'fisheye', label: 'Balık Gözü', emoji: '🤪', cssPreview: 'contrast(1.12) saturate(1.18)' },
  { id: 'vhs', label: 'VHS 90s', emoji: '📼', cssPreview: 'contrast(1.08) saturate(1.22) sepia(0.24)' },
  { id: 'comic', label: 'Çizgi Roman', emoji: '💥', cssPreview: 'contrast(1.45) saturate(1.65)' },
  { id: 'thermal', label: 'Termal', emoji: '🌡️', cssPreview: 'hue-rotate(190deg) saturate(2.5) contrast(1.3)' },
  { id: 'noir', label: 'Noir', emoji: '🕵️', cssPreview: 'grayscale(1) contrast(1.42)' },
];

export const PHOTO_STYLES: PhotoStyleMeta[] = [
  { id: 'classic', label: 'Klasik', emoji: '📸', accent: '#cbd5e1', shortDesc: 'Temiz Polaroid' },
  { id: 'magazine', label: 'Magazin', emoji: '🗞️', accent: '#ef4444', shortDesc: 'Bomba manşet!' },
  { id: 'wanted', label: 'Wanted', emoji: '🤠', accent: '#d97706', shortDesc: 'Aranıyor posteri' },
  { id: 'meme', label: 'Meme', emoji: '💬', accent: '#eab308', shortDesc: 'Üst/alt espri' },
  { id: 'movie', label: 'Film Afişi', emoji: '🎬', accent: '#a855f7', shortDesc: 'Gişe rekoru!' },
  { id: 'roast', label: 'AI Roast', emoji: '🔥', accent: '#f97316', shortDesc: 'Tatlı takılma' },
];

export function getPhotoStyleMeta(style?: PhotoStyleId): PhotoStyleMeta {
  return PHOTO_STYLES.find((s) => s.id === style) ?? PHOTO_STYLES[0];
}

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

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 2): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines - 1) {
        current = word;
        break;
      }
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) lines.length = maxLines;
  const lastIdx = lines.length - 1;
  while (lastIdx >= 0 && lines[lastIdx].length > 3 && ctx.measureText(lines[lastIdx]).width > maxWidth) {
    lines[lastIdx] = `${lines[lastIdx].slice(0, -2)}…`;
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export interface RenderComedyOptions {
  filter: PhotoFilterId;
  style: PhotoStyleId;
  topText?: string;
  bottomText?: string;
  badgeText?: string;
  playerName?: string;
  maxDim?: number;
}

export function renderComedyPhoto(source: HTMLImageElement, opts: RenderComedyOptions): HTMLCanvasElement {
  const maxDim = opts.maxDim ?? 1080;
  const sw = source.naturalWidth || source.width || 640;
  const sh = source.naturalHeight || source.height || 640;
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const width = Math.max(1, Math.round(sw * scale));
  const height = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(source, 0, 0, width, height);
  applyPixelFilter(ctx, width, height, opts.filter);

  const style = opts.style;
  if (style === 'classic') return canvas;

  const topText = (opts.topText || '').trim();
  const bottomText = (opts.bottomText || '').trim();
  const badgeText = (opts.badgeText || '').trim();
  const pad = Math.round(width * 0.045);

  if (style === 'magazine') {
    const headerH = Math.round(height * 0.17);
    const barGrad = ctx.createLinearGradient(0, 0, width, 0);
    barGrad.addColorStop(0, '#991b1b');
    barGrad.addColorStop(0.5, '#ef4444');
    barGrad.addColorStop(1, '#b91c1c');
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, 0, width, headerH);

    ctx.fillStyle = '#fde047';
    ctx.font = `900 ${Math.round(width * 0.095)}px "Outfit", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText || 'FLAŞ MAGAZİN', width / 2, headerH * 0.52);

    // Bottom gradient + headline
    const botGrad = ctx.createLinearGradient(0, height * 0.58, 0, height);
    botGrad.addColorStop(0, 'rgba(0,0,0,0)');
    botGrad.addColorStop(0.45, 'rgba(15,23,42,0.72)');
    botGrad.addColorStop(1, 'rgba(15,23,42,0.95)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, height * 0.58, width, height * 0.42);

    if (topText) {
      const pillFont = Math.round(width * 0.04);
      ctx.font = `900 ${pillFont}px "Outfit", system-ui, sans-serif`;
      const pillW = Math.min(width - pad * 2, ctx.measureText(topText).width + pad);
      const pillH = Math.round(pillFont * 1.65);
      const pillY = height * 0.68;
      drawRoundedRect(ctx, pad, pillY, pillW, pillH, 10);
      ctx.fillStyle = '#facc15';
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(topText.slice(0, 32), pad + pillFont * 0.55, pillY + pillH / 2);
    }

    if (bottomText) {
      const lineFont = Math.round(width * 0.052);
      ctx.font = `900 ${lineFont}px "Outfit", system-ui, sans-serif`;
      const lines = wrapTextLines(ctx, bottomText, width - pad * 2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      let y = height - pad - lines.length * lineFont * 1.22;
      for (const line of lines) {
        ctx.fillText(line, pad, y);
        y += lineFont * 1.22;
      }
    }

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = Math.max(4, Math.round(width * 0.012));
    ctx.strokeRect(0, 0, width, height);
    return canvas;
  }

  if (style === 'wanted') {
    // Warm sepia tint wash
    ctx.fillStyle = 'rgba(180, 128, 56, 0.28)';
    ctx.fillRect(0, 0, width, height);

    const frame = Math.round(width * 0.05);
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = frame * 1.2;
    ctx.strokeRect(0, 0, width, height);
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = Math.max(3, Math.round(width * 0.008));
    ctx.strokeRect(frame * 0.65, frame * 0.65, width - frame * 1.3, height - frame * 1.3);

    // Top banner
    const topBand = Math.round(height * 0.16);
    ctx.fillStyle = 'rgba(69, 26, 3, 0.88)';
    ctx.fillRect(frame * 0.65, frame * 0.65, width - frame * 1.3, topBand);
    ctx.fillStyle = '#fef3c7';
    ctx.font = `900 ${Math.round(width * 0.105)}px "Playfair Display", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(topText || 'ARANİYOR', width / 2, frame * 0.65 + topBand * 0.54);

    // Bottom wanted plaque
    const botBand = Math.round(height * 0.24);
    ctx.fillStyle = 'rgba(254, 243, 199, 0.94)';
    ctx.fillRect(frame * 0.65, height - frame * 0.65 - botBand, width - frame * 1.3, botBand);

    const badgeFont = Math.round(width * 0.045);
    ctx.fillStyle = '#991b1b';
    ctx.font = `900 ${badgeFont}px "Outfit", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(badgeText || 'ÖDÜL: 1.000.000 ÇEKİRDEK', width / 2, height - frame * 0.65 - botBand + pad * 0.55);

    const descFont = Math.round(width * 0.044);
    ctx.fillStyle = '#451a03';
    ctx.font = `800 ${descFont}px "Outfit", system-ui, sans-serif`;
    const lines = wrapTextLines(ctx, bottomText || `${opts.playerName || 'Misafir'} — Aşırı komik poz`, width - frame * 2.4, 2);
    let y = height - frame * 0.65 - botBand + pad * 0.55 + badgeFont * 1.45;
    for (const line of lines) {
      ctx.fillText(line, width / 2, y);
      y += descFont * 1.24;
    }
    return canvas;
  }

  if (style === 'meme') {
    const drawImpact = (text: string, isTop: boolean) => {
      if (!text) return;
      const upper = text.toLocaleUpperCase('tr-TR');
      const fontSize = Math.round(width * 0.068);
      ctx.font = `900 ${fontSize}px Impact, "Outfit", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = isTop ? 'top' : 'bottom';
      ctx.lineWidth = Math.max(5, Math.round(fontSize * 0.16));
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#000000';
      ctx.fillStyle = '#ffffff';
      const lines = wrapTextLines(ctx, upper, width - pad * 1.6, 2);
      if (isTop) {
        let y = pad * 0.9;
        for (const line of lines) {
          ctx.strokeText(line, width / 2, y);
          ctx.fillText(line, width / 2, y);
          y += fontSize * 1.12;
        }
      } else {
        let y = height - pad * 0.9;
        for (let i = lines.length - 1; i >= 0; i -= 1) {
          ctx.strokeText(lines[i], width / 2, y);
          ctx.fillText(lines[i], width / 2, y);
          y -= fontSize * 1.12;
        }
      }
    };
    drawImpact(topText, true);
    drawImpact(bottomText, false);
    return canvas;
  }

  if (style === 'movie') {
    const grad = ctx.createLinearGradient(0, height * 0.48, 0, height);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.45, 'rgba(10,6,24,0.72)');
    grad.addColorStop(1, 'rgba(5,3,15,0.96)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, height * 0.48, width, height * 0.52);

    // Top golden laurel badge
    const badgeFont = Math.round(width * 0.036);
    ctx.font = `800 ${badgeFont}px "Outfit", system-ui, sans-serif`;
    const bw = Math.min(width - pad * 2, ctx.measureText(`🏆 ${badgeText || 'YAKINDA SİNEMALARDA'} 🏆`).width + pad);
    const bh = Math.round(badgeFont * 1.7);
    drawRoundedRect(ctx, (width - bw) / 2, pad * 0.85, bw, bh, 999);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`🏆 ${badgeText || 'YAKINDA SİNEMALARDA'} 🏆`, width / 2, pad * 0.85 + bh / 2);

    const titleFont = Math.round(width * 0.088);
    ctx.font = `900 ${titleFont}px "Playfair Display", Georgia, serif`;
    const titleLines = wrapTextLines(ctx, (topText || 'SON PARTİ BÜKÜCÜ').toLocaleUpperCase('tr-TR'), width - pad * 2, 2);
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(250,204,21,0.5)';
    ctx.shadowBlur = 16;

    const sloganFont = Math.round(width * 0.042);
    let ty = height - pad * 2.1 - sloganFont * 1.5;
    for (let i = titleLines.length - 1; i >= 0; i -= 1) {
      ctx.fillText(titleLines[i], width / 2, ty);
      ty -= titleFont * 1.05;
    }
    ctx.shadowBlur = 0;

    if (bottomText) {
      ctx.font = `700 ${sloganFont}px "Outfit", system-ui, sans-serif`;
      ctx.fillStyle = '#e2e8f0';
      const subLines = wrapTextLines(ctx, bottomText, width - pad * 2, 2);
      let sy = height - pad * 1.45;
      for (let i = subLines.length - 1; i >= 0; i -= 1) {
        ctx.fillText(subLines[i], width / 2, sy);
        sy -= sloganFont * 1.18;
      }
    }

    ctx.font = `600 ${Math.round(width * 0.025)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = 'rgba(226,232,240,0.68)';
    ctx.fillText(`FUN-TIME PICTURES  ·  OYNAYAN: ${(opts.playerName || 'MİSAFİR').toLocaleUpperCase('tr-TR')}`, width / 2, height - pad * 0.45);
    return canvas;
  }

  // style === 'roast'
  const borderW = Math.max(6, Math.round(width * 0.018));
  const rGrad = ctx.createLinearGradient(0, 0, width, height);
  rGrad.addColorStop(0, '#f97316');
  rGrad.addColorStop(0.5, '#ef4444');
  rGrad.addColorStop(1, '#facc15');
  ctx.strokeStyle = rGrad;
  ctx.lineWidth = borderW;
  ctx.strokeRect(borderW / 2, borderW / 2, width - borderW, height - borderW);

  // Top-left roast pill
  const bFont = Math.round(width * 0.042);
  ctx.font = `900 ${bFont}px "Outfit", system-ui, sans-serif`;
  const rLabel = `🔥 ${badgeText || 'AI ROAST'}`;
  const rw = Math.min(width - pad * 2, ctx.measureText(rLabel).width + pad * 0.9);
  const rh = Math.round(bFont * 1.75);
  drawRoundedRect(ctx, pad, pad, rw, rh, 999);
  ctx.fillStyle = 'rgba(234, 88, 12, 0.95)';
  ctx.fill();
  ctx.fillStyle = '#fff7ed';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(rLabel, pad + bFont * 0.55, pad + rh / 2);

  // Bottom speech bubble card
  const bubbleFont = Math.round(width * 0.046);
  ctx.font = `800 ${bubbleFont}px "Outfit", system-ui, sans-serif`;
  const roastLines = wrapTextLines(ctx, bottomText || topText || `${opts.playerName || 'Misafir'} kamerayı yaktı!`, width - pad * 3, 3);
  const cardH = Math.round(roastLines.length * bubbleFont * 1.28 + pad * 1.35);
  const cardY = height - pad - cardH;
  drawRoundedRect(ctx, pad, cardY, width - pad * 2, cardH, 18);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.fill();
  ctx.strokeStyle = '#fb923c';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ffedd5';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  let ry = cardY + pad * 0.65;
  for (const line of roastLines) {
    ctx.fillText(line, width / 2, ry);
    ry += bubbleFont * 1.28;
  }
  return canvas;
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
