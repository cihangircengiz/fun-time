import type { CSSProperties } from 'react';
import type { PartyPhoto } from '@fun-time/shared';
import { getPhotoStyleMeta } from '../lib/photoBoothEngine.ts';

export interface MemoryWallBackdropProps {
  photos: PartyPhoto[];
  newestPhotoId?: string | null;
}

export const MAX_WALL_PHOTOS = 28;

interface MemorySlot {
  left: number;
  top: number;
  rot: number;
  scale: number;
  opacity: number;
  edge: boolean;
}

const PIN_COLORS = ['#fbbf24', '#fb7185', '#38bdf8', '#34d399', '#c084fc'];

const MEMORY_SLOTS: MemorySlot[] = [
  // Slots 0-9: prime high-visibility TV zones (bottom-right gallery band + left/right margins)
  { left: 41, top: 76, rot: -5.5, scale: 1.02, opacity: 0.88, edge: true },
  { left: 53.5, top: 78, rot: 4, scale: 0.98, opacity: 0.86, edge: true },
  { left: 66, top: 75.5, rot: -3.5, scale: 1.04, opacity: 0.88, edge: true },
  { left: 78.5, top: 78, rot: 6, scale: 1.0, opacity: 0.86, edge: true },
  { left: 1.2, top: 16, rot: -6.5, scale: 1.0, opacity: 0.86, edge: true },
  { left: 88.5, top: 15, rot: 5.5, scale: 1.0, opacity: 0.86, edge: true },
  { left: 0.8, top: 44, rot: 5, scale: 0.96, opacity: 0.84, edge: true },
  { left: 89.2, top: 43, rot: -5, scale: 0.98, opacity: 0.84, edge: true },
  { left: 1.6, top: 71, rot: -4, scale: 1.02, opacity: 0.84, edge: true },
  { left: 87.5, top: 69, rot: 4.5, scale: 0.98, opacity: 0.82, edge: true },

  // Slots 10-19: upper/lower corners, seams, and mid-edge framing
  { left: 12, top: 4, rot: -4, scale: 0.94, opacity: 0.74, edge: false },
  { left: 27, top: 3.5, rot: 5, scale: 0.92, opacity: 0.72, edge: false },
  { left: 62, top: 3.5, rot: -5.5, scale: 0.94, opacity: 0.72, edge: false },
  { left: 77, top: 4.5, rot: 4, scale: 0.92, opacity: 0.74, edge: false },
  { left: 34, top: 67, rot: 6, scale: 0.95, opacity: 0.76, edge: false },
  { left: 49, top: 68, rot: -3, scale: 0.92, opacity: 0.72, edge: false },
  { left: 6, top: 29, rot: 7, scale: 0.9, opacity: 0.68, edge: false },
  { left: 90, top: 29, rot: -7, scale: 0.9, opacity: 0.7, edge: false },
  { left: 33.5, top: 31, rot: -4.5, scale: 0.92, opacity: 0.7, edge: false },
  { left: 84, top: 55, rot: 6.5, scale: 0.96, opacity: 0.74, edge: false },

  // Slots 20-27: deeper scattered background layer peeking behind frosted cards
  { left: 18, top: 26, rot: 4.5, scale: 0.9, opacity: 0.62, edge: false },
  { left: 45, top: 22, rot: -6, scale: 0.92, opacity: 0.6, edge: false },
  { left: 68, top: 24, rot: 5.5, scale: 0.88, opacity: 0.6, edge: false },
  { left: 22, top: 52, rot: -5, scale: 0.94, opacity: 0.64, edge: false },
  { left: 43, top: 47, rot: 3.5, scale: 0.88, opacity: 0.58, edge: false },
  { left: 61, top: 46, rot: -4, scale: 0.9, opacity: 0.58, edge: false },
  { left: 74, top: 52, rot: 7, scale: 0.86, opacity: 0.62, edge: false },
  { left: 15, top: 76, rot: 3, scale: 0.92, opacity: 0.65, edge: false },
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function MemoryWallBackdrop({ photos, newestPhotoId }: MemoryWallBackdropProps) {
  if (photos.length === 0) return null;

  // Sort chronologically ASC so oldest sit behind and newest pin on top
  const visible = [...photos]
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-MAX_WALL_PHOTOS);

  return (
    <div
      data-testid="memory-wall-backdrop"
      className="pointer-events-none fixed inset-0 z-[2] overflow-hidden"
      aria-hidden="true"
    >
      {visible.map((p, idx) => {
        const h = hashString(p.id);
        const slotIndex = idx % MEMORY_SLOTS.length;
        const wrapLayer = Math.floor(idx / MEMORY_SLOTS.length);
        const slot = MEMORY_SLOTS[slotIndex];

        const jitterX = wrapLayer > 0 ? ((h % 11) - 5) * 0.45 : ((h % 7) - 3) * 0.18;
        const jitterY = wrapLayer > 0 ? (((h >>> 4) % 9) - 4) * 0.45 : (((h >>> 4) % 5) - 2) * 0.16;
        const rot = slot.rot + (((h >>> 8) % 7) - 3) * 0.35;
        const swayDur = 7.5 + ((h >>> 12) % 41) / 10;
        const swayDelay = -(((h >>> 16) % 80) / 10);
        const pinColor = PIN_COLORS[h % PIN_COLORS.length];

        const isNewest = Boolean(newestPhotoId && p.id === newestPhotoId);
        const styleMeta = p.style && p.style !== 'classic' ? getPhotoStyleMeta(p.style) : null;
        const subtitle = p.aiHeadline || p.caption;

        const cardStyle = {
          left: `${Math.max(0.2, Math.min(91, slot.left + jitterX))}%`,
          top: `${Math.max(1, Math.min(82, slot.top + jitterY))}%`,
          zIndex: isNewest ? visible.length + 5 : idx + 1,
          ['--mem-rot' as string]: `${rot.toFixed(2)}deg`,
          ['--mem-scale' as string]: String(isNewest ? Math.max(slot.scale, 1.06) : slot.scale),
          ['--mem-opacity' as string]: String(isNewest ? 0.96 : slot.opacity),
        } as CSSProperties;

        const swayStyle = {
          ['--mem-sway-dur' as string]: `${swayDur.toFixed(1)}s`,
          ['--mem-sway-delay' as string]: `${swayDelay.toFixed(1)}s`,
        } as CSSProperties;

        return (
          <div
            key={p.id}
            className="ft-memory-card absolute"
            style={cardStyle}
          >
            <div
              className={`ft-memory-sway relative w-36 rounded-md bg-[#fffdf7] p-1.5 pb-3 text-slate-900 sm:w-44 xl:w-48 ${
                isNewest
                  ? 'shadow-[0_0_32px_rgba(251,191,36,0.55)] ring-2 ring-amber-300/90'
                  : 'shadow-[0_14px_34px_rgba(0,0,0,0.52)]'
              }`}
              style={swayStyle}
            >
              <span
                className="absolute -top-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full shadow-md"
                style={{ backgroundColor: pinColor }}
              />
              {styleMeta && (
                <span
                  className="absolute left-2.5 top-2.5 rounded-full px-1.5 py-0.5 text-[10px] leading-none text-white shadow"
                  style={{ backgroundColor: styleMeta.accent }}
                >
                  {styleMeta.emoji}
                </span>
              )}
              <img
                src={p.url}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-28 w-full rounded-[3px] object-cover sm:h-32 xl:h-36"
              />
              <div className="mt-1 truncate text-center text-[10px] font-black text-slate-900">
                {p.uploaderName}
              </div>
              {subtitle && (
                <div className="line-clamp-1 text-center text-[9px] font-bold text-slate-600">
                  {subtitle}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
