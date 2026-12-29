import React from 'react';

export default function PhotoWallOverlay({ photos = [], onDismiss = null }) {
  if (!photos || photos.length === 0) return null;

  return (
    <div className="polaroid-stack" aria-live="polite">
      {photos.slice(-2).map((photo, idx) => (
        <div
          key={photo.id}
          className={`polaroid-card ${idx % 2 === 0 ? 'tilt-left' : 'tilt-right'}`}
          onClick={() => onDismiss?.(photo.id)}
          title="Kapatmak için tıkla"
        >
          <div className="polaroid-frame">
            <img src={photo.url} alt={photo.caption || photo.playerName} />
          </div>
          <div className="polaroid-meta">
            <span className="polaroid-author">📸 {photo.playerName}</span>
            {photo.caption && <span className="polaroid-caption">{photo.caption}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
