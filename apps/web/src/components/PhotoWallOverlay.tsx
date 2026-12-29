import { X } from 'lucide-react';
import type { PartyPhoto } from '@fun-time/shared';

interface PhotoWallOverlayProps {
  photos: PartyPhoto[];
  onDismiss: (id: string) => void;
}

export function PhotoWallOverlay({ photos, onDismiss }: PhotoWallOverlayProps) {
  if (photos.length === 0) return null;
  return (
    <div className="pointer-events-none fixed bottom-16 right-4 z-[95] flex flex-col items-end gap-3">
      {photos.slice(0, 2).map((p, idx) => (
        <div
          key={p.id}
          className="ft-polaroid pointer-events-auto relative w-52 rounded-md bg-[#fffdf7] p-2 pb-6 text-slate-900 shadow-2xl"
          style={{ ['--pol-rot' as string]: idx % 2 === 0 ? '-3deg' : '3deg' }}
        >
          <button
            type="button"
            onClick={() => onDismiss(p.id)}
            className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-white shadow"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          <img src={p.url} alt={p.caption || 'Parti anısı'} className="h-36 w-full rounded-sm object-cover" />
          <div className="mt-1.5 text-center text-xs font-extrabold">{p.uploaderName}</div>
          {p.caption && <div className="line-clamp-1 text-center text-[11px] text-slate-600">{p.caption}</div>}
        </div>
      ))}
    </div>
  );
}
