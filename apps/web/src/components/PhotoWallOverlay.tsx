import { X } from 'lucide-react';
import type { PartyPhoto } from '@fun-time/shared';
import { getPhotoStyleMeta } from '../lib/photoBoothEngine.ts';

interface PhotoWallOverlayProps {
  photos: PartyPhoto[];
  onDismiss: (id: string) => void;
}

export function PhotoWallOverlay({ photos, onDismiss }: PhotoWallOverlayProps) {
  if (photos.length === 0) return null;
  return (
    <div className="pointer-events-none fixed bottom-16 right-4 z-[95] flex flex-col items-end gap-3">
      {photos.slice(0, 2).map((p, idx) => {
        const styleMeta = p.style && p.style !== 'classic' ? getPhotoStyleMeta(p.style) : null;
        const subtitle = p.aiHeadline || p.caption;
        return (
          <div
            key={p.id}
            className="ft-polaroid pointer-events-auto relative w-64 rounded-md bg-[#fffdf7] p-2.5 pb-6 text-slate-900 shadow-2xl sm:w-72"
            style={{ ['--pol-rot' as string]: idx % 2 === 0 ? '-3deg' : '3deg' }}
          >
            {styleMeta && (
              <span
                className="absolute -left-2 -top-2 z-10 rounded-full px-2.5 py-0.5 text-[10px] font-black text-white shadow-lg"
                style={{ backgroundColor: styleMeta.accent }}
              >
                {styleMeta.emoji} {styleMeta.label}
              </span>
            )}
            <button
              type="button"
              onClick={() => onDismiss(p.id)}
              className="absolute -right-2 -top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-white shadow"
              aria-label="Kapat"
            >
              <X className="h-3.5 w-3.5" />
            </button>
            <img src={p.url} alt={subtitle || 'Parti anısı'} className="h-48 w-full rounded-sm object-cover sm:h-52" />
            <div className="mt-1.5 text-center text-xs font-extrabold">{p.uploaderName}</div>
            {subtitle && <div className="line-clamp-2 text-center text-[11px] font-semibold text-slate-600">{subtitle}</div>}
          </div>
        );
      })}
    </div>
  );
}
