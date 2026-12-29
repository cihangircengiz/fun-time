import React, { useEffect, useState } from 'react';
import { Camera, Trash2, X } from 'lucide-react';

function formatClock(ts) {
  if (!ts) return '';
  try {
    return new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
  } catch {
    return '';
  }
}

export default function PhotoAlbumModal({ onClose, onDeleted = null }) {
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [zoomPhoto, setZoomPhoto] = useState(null);

  useEffect(() => {
    let active = true;
    fetch('/api/photos')
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setPhotos(Array.isArray(data.photos) ? data.photos : []);
      })
      .catch(() => {
        if (!active) return;
        setError('Fotoğraflar yüklenemedi.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleDelete(photo) {
    if (!window.confirm(`${photo.playerName} tarafından paylaşılan fotoğraf silinsin mi?`)) return;
    try {
      const res = await fetch(`/api/photos/${encodeURIComponent(photo.id)}`, { method: 'DELETE' });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Fotoğraf silinemedi.');
      }
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      if (zoomPhoto?.id === photo.id) setZoomPhoto(null);
      onDeleted?.(photo.id);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" style={{ width: 'min(920px, 100%)' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Camera size={23} color="#ffe59e" />
            <h2 className="modal-title">Yılbaşı Anı Duvarı ({photos.length})</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="status-banner warn" style={{ marginBottom: '0.85rem' }}>
            {error}
          </div>
        )}

        {loading ? (
          <div className="kasa-empty">Fotoğraflar yükleniyor...</div>
        ) : photos.length === 0 ? (
          <div className="kasa-empty">
            <Camera size={40} color="#f4c66a" />
            <h3 style={{ margin: '0.25rem 0 0', color: 'var(--gold-bright)' }}>Henüz anı fotoğrafı yok</h3>
            <p style={{ margin: 0, maxWidth: 420, fontSize: '0.9rem' }}>
              Oyuncular telefonlarının üst çubuğundaki 📸 butonundan masadan fotoğraf çekip canlı TV duvarına gönderebilir!
            </p>
          </div>
        ) : (
          <div className="photo-album-grid">
            {photos.map((photo) => (
              <div key={photo.id} className="album-polaroid">
                <div className="album-polaroid-img" onClick={() => setZoomPhoto(photo)}>
                  <img src={photo.url} alt={photo.caption || photo.playerName} loading="lazy" />
                </div>
                <div className="album-polaroid-foot">
                  <div style={{ minWidth: 0 }}>
                    <div className="album-polaroid-author">
                      {photo.playerName} <span className="album-polaroid-time">{formatClock(photo.timestamp)}</span>
                    </div>
                    {photo.caption && <div className="album-polaroid-caption">{photo.caption}</div>}
                  </div>
                  <button
                    type="button"
                    className="icon-btn kasa-del-btn"
                    title="Fotoğrafı sil"
                    onClick={() => handleDelete(photo)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {zoomPhoto && (
          <div className="modal-backdrop" style={{ zIndex: 75 }} onClick={() => setZoomPhoto(null)}>
            <div className="album-zoom-card" onClick={(e) => e.stopPropagation()}>
              <img src={zoomPhoto.url} alt={zoomPhoto.caption || zoomPhoto.playerName} />
              <div className="album-zoom-meta">
                <strong>📸 {zoomPhoto.playerName}</strong>
                {zoomPhoto.caption && <span>{zoomPhoto.caption}</span>}
              </div>
              <button type="button" className="btn-glass" onClick={() => setZoomPhoto(null)}>
                <X size={15} /> Kapat
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
