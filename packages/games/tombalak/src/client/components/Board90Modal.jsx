import React from 'react';
import { X } from 'lucide-react';

export default function Board90Modal({ drawnNumbers = [], currentNumber = null, onClose }) {
  const drawnSet = new Set(drawnNumbers);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" style={{ width: 'min(820px, 100%)' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">1–90 Sayı Panosu ({drawnNumbers.length} / 90)</h2>
          <button type="button" className="icon-btn" onClick={onClose} title="Kapat">
            <X size={18} />
          </button>
        </div>

        <div className="board90-grid">
          {Array.from({ length: 90 }, (_, i) => i + 1).map((num) => {
            const drawn = drawnSet.has(num);
            const latest = num === currentNumber;
            return (
              <div
                key={num}
                className={`board90-cell ${drawn ? 'drawn' : ''} ${latest ? 'latest' : ''}`}
              >
                {num}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
