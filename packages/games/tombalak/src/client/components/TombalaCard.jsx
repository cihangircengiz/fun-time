import React from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { AvatarBadge } from '@fun-time/game-hirsizvar/client';
import { CARD_COLORS } from '../../shared/constants.js';

export default function TombalaCard({
  card,
  drawnSet = new Set(),
  currentNumber = null,
  showActions = false,
  onEdit = null,
  onDelete = null,
  hidePlayerName = false,
}) {
  const theme = CARD_COLORS[card.color] || CARD_COLORS.red;
  const progress = card.progress || {
    totalMatched: 0,
    rowMatchedCounts: [0, 0, 0],
    hotRows: [],
    oneAwayFrom: null,
    winningNumbersNeeded: [],
  };
  const wonTiers = card.wonTiers || [];
  const isHot = Boolean(progress.oneAwayFrom);
  const justMatched =
    Number.isInteger(currentNumber) &&
    (card.rows || []).some((row) => row.includes(currentNumber));

  const styleVars = {
    '--card-bg': theme.cardBg,
    '--card-bg-deep': theme.cardBgDeep,
    '--card-cell-bg': theme.cellBg,
    '--card-empty-bg': theme.emptyBg,
    '--card-border': theme.border,
    '--card-stamp-bg': theme.stampBg,
    '--card-stamp-text': theme.stampText,
  };

  const hotLabel =
    progress.oneAwayFrom === 'cinko1'
      ? '1.ÇİNKO 1 KALDI'
      : progress.oneAwayFrom === 'cinko2'
      ? '2.ÇİNKO 1 KALDI'
      : progress.oneAwayFrom === 'tombala'
      ? 'TOMBALA 1 KALDI'
      : null;

  return (
    <div className={`tombala-card ${isHot ? 'is-hot' : ''} ${justMatched ? 'just-matched' : ''}`} style={styleVars}>
      {justMatched && (
        <span key={`sheen-${currentNumber}`} className="card-match-sheen" aria-hidden="true" />
      )}
      <div className="tombala-card-header">
        <div className="tombala-card-owner">
          {!hidePlayerName && card.playerAvatar ? (
            <span className="card-avatar-wrap" title={theme.label}>
              <AvatarBadge avatar={card.playerAvatar} size={34} />
              <span className="card-avatar-color-ring" aria-hidden="true" />
            </span>
          ) : (
            <span className="card-color-dot" title={theme.label} />
          )}
          <div style={{ minWidth: 0 }}>
            <div className="tombala-card-name">
              {hidePlayerName ? card.label || theme.label : card.playerName || 'Oyuncu'}
            </div>
            <div className="tombala-card-sub">
              {hidePlayerName ? `${theme.label}` : `${card.label || 'Kart'} · ${theme.label}`}
            </div>
          </div>
        </div>

        <div className="tombala-card-badges">
          {card.isBot && !hidePlayerName && <span className="card-pill bot">🤖 BOT</span>}
          {card.isOracle && !hidePlayerName && <span className="card-pill oracle">🔮 KÂHİN</span>}
          {card.isDuplicate && <span className="card-pill dup">AYNI KART</span>}
          {wonTiers.includes('cinko1') && <span className="card-pill win">1.Ç</span>}
          {wonTiers.includes('cinko2') && <span className="card-pill win">2.Ç</span>}
          {wonTiers.includes('tombala') && <span className="card-pill win">TOMBALA</span>}
          {isHot && (
            <span className="card-pill hot">
              🔥 {hotLabel}: {progress.winningNumbersNeeded.join(', ')}
            </span>
          )}
          <span className="card-pill">{progress.totalMatched}/15</span>
          {showActions && (
            <div className="card-host-actions">
              {onEdit && (
                <button
                  type="button"
                  className="icon-btn"
                  title="Kartı düzenle"
                  onClick={() => onEdit(card)}
                >
                  <Pencil size={13} />
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  className="icon-btn"
                  title="Kartı sil"
                  onClick={() => onDelete(card)}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="tombala-grid">
        {(card.rows || []).map((row, rIdx) => {
          const rowMatched = progress.rowMatchedCounts?.[rIdx] ?? 0;
          const isRowDone = rowMatched === 5;
          const isRowHot = !isRowDone && rowMatched === 4;
          return (
            <div
              key={rIdx}
              className={`tombala-row ${isRowDone ? 'is-row-done' : isRowHot ? 'is-row-hot' : ''}`}
            >
              {row.map((num, cIdx) => {
                if (num === null || num === undefined) {
                  return <div key={cIdx} className="tombala-cell empty" />;
                }
                const matched = drawnSet.has(num);
                const isLatest = matched && num === currentNumber;
                return (
                  <div
                    key={cIdx}
                    className={`tombala-cell filled ${matched ? 'matched' : ''} ${isLatest ? 'is-latest' : ''}`}
                  >
                    <span>{num}</span>
                    {matched && <span className="tombala-cell-stamp">{num}</span>}
                    {isLatest && <span key={`ring-${currentNumber}`} className="stamp-ripple" aria-hidden="true" />}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
