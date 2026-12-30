import { useState } from 'react';
import { Camera, Send, X } from 'lucide-react';

interface PhonePhotoUploadModalProps {
  open: boolean;
  roomCode: string;
  playerId: string;
  playerName: string;
  onClose: () => void;
  onUploaded: () => void;
}

function compressPhotoForUpload(file: File, maxDim = 1600, quality = 0.84): Promise<Blob> {
  if (file.type === 'image/jpeg' && file.size <= 350 * 1024) {
    return Promise.resolve(file);
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    const cleanup = () => URL.revokeObjectURL(objectUrl);

    img.onerror = () => {
      cleanup();
      resolve(file);
    };
    img.onload = () => {
      cleanup();
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (!w || !h) {
        resolve(file);
        return;
      }
      if (w > maxDim || h > maxDim) {
        const ratio = Math.min(maxDim / w, maxDim / h);
        w = Math.max(1, Math.round(w * ratio));
        h = Math.max(1, Math.round(h * ratio));
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
          } else {
            resolve(blob);
          }
        },
        'image/jpeg',
        quality,
      );
    };
    img.src = objectUrl;
  });
}

export function PhonePhotoUploadModal({
  open,
  roomCode,
  playerId,
  playerName,
  onClose,
  onUploaded,
}: PhonePhotoUploadModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>('');
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setFile(picked);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(picked));
    setError('');
  };

  const handleSubmit = async () => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const uploadBlob = await compressPhotoForUpload(file);
      const filename = uploadBlob === file ? file.name : 'photo.jpg';
      const fd = new FormData();
      fd.append('image', uploadBlob, filename);
      fd.append('playerId', playerId);
      fd.append('playerName', playerName);
      fd.append('caption', caption.trim());
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/photos`, {
        method: 'POST',
        body: fd,
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Fotoğraf yüklenemedi.');
      setFile(null);
      if (preview) URL.revokeObjectURL(preview);
      setPreview('');
      setCaption('');
      onUploaded();
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Hata oluştu.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="ft-glass w-full max-w-sm space-y-4 rounded-3xl p-5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-black text-white">
            <Camera className="h-5 w-5 text-rose-300" /> TV Anı Duvarına Fotoğraf Gönder
          </h3>
          <button type="button" onClick={onClose} className="rounded-lg bg-white/10 p-1.5 text-slate-200">
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-white/20 bg-white/5 p-5 text-center hover:bg-white/10">
          {preview ? (
            <img src={preview} alt="Önizleme" className="max-h-52 rounded-xl object-cover" />
          ) : (
            <>
              <Camera className="mb-2 h-8 w-8 text-amber-300" />
              <span className="text-sm font-bold text-white">Kamera Aç veya Fotoğraf Seç</span>
              <span className="mt-0.5 text-xs text-slate-400">Otomatik optimize edilir (en fazla 25 MB)</span>
            </>
          )}
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
        </label>

        <input
          type="text"
          maxLength={90}
          placeholder="Kısa bir not ekle (opsiyonel)..."
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-sm font-semibold text-white outline-none focus:border-amber-300"
        />

        {error && <div className="text-xs font-bold text-rose-300">{error}</div>}

        <button
          type="button"
          disabled={!file || uploading}
          onClick={handleSubmit}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-500 to-amber-500 py-3 text-sm font-black text-white shadow-lg disabled:opacity-40"
        >
          <Send className="h-4 w-4" /> {uploading ? 'Gönderiliyor...' : 'Duvara Gönder!'}
        </button>
      </div>
    </div>
  );
}
