import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { CARD_COLOR_LIST } from '../../shared/constants.js';
import { emptyCardGrid, getColumnRangeLabel, normalizeCellValue, validateCardGrid } from '../../shared/rhymes.js';

export function CardGridEditor({ rows, onChange, color, onColorChange, label, onLabelChange }) {
  const validation = useMemo(() => validateCardGrid(rows), [rows]);

  function handleCell(rIdx, cIdx, rawVal) {
    const cleaned = rawVal.replace(/\D/g, '').slice(0, 2);
    const next = rows.map((r) => r.slice());
    next[rIdx][cIdx] = cleaned === '' ? null : normalizeCellValue(cleaned);
    onChange(next);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <div>
        <label className="field-label">Kart Rengi</label>
        <div className="color-swatches">
          {CARD_COLOR_LIST.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`color-swatch ${color === c.id ? 'selected' : ''}`}
              onClick={() => onColorChange(c.id)}
            >
              <span className="dot" style={{ background: c.cardBg }} />
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {onLabelChange && (
        <div>
          <label className="field-label">Kart Etiketi (opsiyonel)</label>
          <input
            type="text"
            className="field-input"
            maxLength={24}
            placeholder="Örn: Kırmızı Kart"
            value={label}
            onChange={(e) => onLabelChange(e.target.value)}
          />
        </div>
      )}

      <div>
        <div className="editor-grid">
          <div className="editor-col-hints">
            <span>Sat</span>
            {Array.from({ length: 9 }, (_, c) => (
              <span key={c}>{getColumnRangeLabel(c)}</span>
            ))}
          </div>

          {rows.map((row, rIdx) => {
            const count = validation.rowCounts[rIdx] ?? 0;
            const statusClass = count === 5 ? 'ok' : count > 5 ? 'bad' : '';
            return (
              <div key={rIdx} className="editor-row">
                <div className={`editor-row-badge ${statusClass}`}>{count}/5</div>
                {row.map((val, cIdx) => (
                  <input
                    key={cIdx}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={2}
                    aria-label={`${rIdx + 1}. satır ${cIdx + 1}. sütun`}
                    className={`editor-cell-input ${val !== null ? 'has-value' : ''}`}
                    value={val === null ? '' : String(val)}
                    onChange={(e) => handleCell(rIdx, cIdx, e.target.value)}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {validation.errors.length > 0 && (
        <div className="status-banner error">
          {validation.errors.map((err, i) => (
            <div key={i}>• {err}</div>
          ))}
        </div>
      )}

      {validation.valid && validation.warnings.length > 0 && (
        <div className="status-banner warn">
          {validation.warnings.slice(0, 3).map((w, i) => (
            <div key={i}>• {w}</div>
          ))}
        </div>
      )}

      {validation.valid && (
        <div className="status-banner success">✓ Kart geçerli (15 benzersiz sayı, her satırda 5 sayı).</div>
      )}
    </div>
  );
}

export default function CardEditorModal({ card, onSave, onClose }) {
  const [rows, setRows] = useState(() => (card?.rows ? card.rows.map((r) => r.slice()) : emptyCardGrid()));
  const [color, setColor] = useState(card?.color || 'red');
  const [label, setLabel] = useState(card?.label || '');
  const [error, setError] = useState('');

  const validation = useMemo(() => validateCardGrid(rows), [rows]);

  function handleSubmit() {
    setError('');
    if (!validation.valid) {
      setError(validation.errors[0]);
      return;
    }
    onSave({ cardId: card?.id, rows, color, label }, (errMsg) => {
      if (errMsg) setError(errMsg);
    });
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Kartı Düzenle — {card?.playerName}</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <CardGridEditor
          rows={rows}
          onChange={setRows}
          color={color}
          onColorChange={setColor}
          label={label}
          onLabelChange={setLabel}
        />

        {error && (
          <div className="status-banner error" style={{ marginTop: '0.7rem' }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.55rem', marginTop: '1rem' }}>
          <button type="button" className="btn-glass" onClick={onClose}>İptal</button>
          <button type="button" className="btn-gold" disabled={!validation.valid} onClick={handleSubmit}>
            Kaydet
          </button>
        </div>
      </div>
    </div>
  );
}
