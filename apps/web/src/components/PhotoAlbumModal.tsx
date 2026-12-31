import { useEffect, useRef, useState } from 'react';
import { Camera, Download, Trash2, Volume2, X } from 'lucide-react';
import { buildHubTtsUrl, type PartyPhoto } from '@fun-time/shared';
import { getPhotoStyleMeta } from '../lib/photoBoothEngine.ts';

interface PhotoAlbumModalProps {
  open: boolean;
  roomCode: string;
  hostPin?: string;
  isHost: boolean;
  onClose: () => void;
}

export function PhotoAlbumModal({ open, roomCode, hostPin, isHost, onClose }: PhotoAlbumModalProps) {
  const [photos, setPhotos] = useState<PartyPhoto[]>([]);
  const [loading, setLoading] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingId(null);
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/photos`);
      if (res.ok) {
        const data = (await res.json()) as { photos?: PartyPhoto[] };
        setPhotos(data.photos || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void load();
    else stopAudio();
    return () => stopAudio();
  }, [open, roomCode]);

  if (!open) return null;

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/photos/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: hostPin ? { 'x-host-pin': hostPin } : undefined,
    });
    if (res.ok) setPhotos((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSpeakPhoto = (photo: PartyPhoto) => {
    if (!photo.aiVoiceLine) return;
    stopAudio();
    const audio = new Audio(buildHubTtsUrl(photo.aiVoiceLine, { enabled: true }));
    audioRef.current = audio;
    setPlayingId(photo.id);
    const done = () => {
      if (audioRef.current === audio) {
        audioRef.current = null;
        setPlayingId(null);
      }
    };
    audio.onended = done;
    audio.onerror = done;
    audio.play().catch(done);
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Parti Fotoğraf Albümü"
    >
      <div className="ft-glass flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300">
              <Camera className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-white">Parti Fotoğraf Albümü ({photos.length})</h2>
              <p className="text-xs font-semibold text-slate-300">
                Geçici oturum albümü — oda kapanmadan ZIP olarak indirebilirsiniz
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {photos.length > 0 && (
              <a
                href={`/api/rooms/${encodeURIComponent(roomCode)}/photos/archive`}
                className="flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                <Download className="h-4 w-4" /> Tüm Albümü İndir (ZIP)
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              data-tv-close
              className="rounded-xl bg-white/10 p-2.5 text-slate-200 hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="py-12 text-center text-sm font-bold text-slate-300">Fotoğraflar yükleniyor...</div>
          ) : photos.length === 0 ? (
            <div className="py-12 text-center text-slate-400">
              <Camera className="mx-auto mb-2 h-10 w-10 opacity-40" />
              <p className="font-bold">Henüz fotoğraf yüklenmedi.</p>
              <p className="mt-1 text-xs">Oyuncular telefonlarından kamera simgesine basıp komik anı gönderebilir!</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
              {photos.map((p) => {
                const styleMeta = p.style && p.style !== 'classic' ? getPhotoStyleMeta(p.style) : null;
                const desc = p.aiHeadline || p.caption;
                return (
                  <div key={p.id} className="group relative overflow-hidden rounded-xl bg-[#fffdf7] p-2 pb-3 text-slate-900 shadow-xl">
                    {styleMeta && (
                      <span
                        className="absolute left-2 top-2 z-10 rounded-full px-2 py-0.5 text-[10px] font-black text-white shadow"
                        style={{ backgroundColor: styleMeta.accent }}
                      >
                        {styleMeta.emoji} {styleMeta.label}
                      </span>
                    )}
                    <img src={p.url} alt={desc || 'Anı'} className="h-36 w-full rounded object-cover" />
                    <div className="mt-2 truncate text-xs font-extrabold">{p.uploaderName}</div>
                    {desc && <div className="line-clamp-2 text-[11px] text-slate-600">{desc}</div>}
                    {p.aiVoiceLine && (
                      <button
                        type="button"
                        onClick={() => handleSpeakPhoto(p)}
                        className={`mt-1.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold transition ${
                          playingId === p.id
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-900/90 text-amber-200 hover:bg-slate-800'
                        }`}
                      >
                        <Volume2 className="h-3 w-3" /> {playingId === p.id ? 'Okunuyor...' : 'Sesli Oku'}
                      </button>
                    )}
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(p.id)}
                        className="absolute right-2 top-2 rounded-lg bg-rose-600/90 p-2 text-white opacity-90 hover:bg-rose-500"
                        title="Fotoğrafı sil"
                        aria-label="Fotoğrafı sil"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
