import React, { useEffect, useMemo, useState } from 'react';
import { Award, ArrowRight, PartyPopper, Trophy } from 'lucide-react';
import { CARD_COLORS, formatMoney } from '../../shared/constants.js';

export default function CelebrationOverlay({
  celebration,
  currency = 'TL',
  resumeDeadline = null,
  onContinue,
  onShowSummary,
}) {
  const isMidnight = celebration?.type === 'midnight';
  const isFinal = celebration?.type === 'tombala' || celebration?.type === 'tulum';
  const showAutoResume = Boolean(celebration && !isFinal && !isMidnight && resumeDeadline);

  const barDurationSec = useMemo(() => {
    if (!showAutoResume) return 15;
    return Math.max(0.2, (resumeDeadline - Date.now()) / 1000);
  }, [showAutoResume, resumeDeadline]);

  const [remSec, setRemSec] = useState(null);

  useEffect(() => {
    if (!showAutoResume) {
      setRemSec(null);
      return undefined;
    }
    const tick = () => {
      setRemSec(Math.max(0, Math.ceil((resumeDeadline - Date.now()) / 1000)));
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [showAutoResume, resumeDeadline]);

  if (!celebration) return null;

  return (
    <div className="celebration-backdrop">
      <div className="celebration-rays" aria-hidden="true" />
      <div className="celebration-card">
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.35rem' }}>
          {isFinal ? (
            <Trophy size={48} color="#ffe59e" />
          ) : isMidnight ? (
            <PartyPopper size={48} color="#ffe59e" />
          ) : (
            <Award size={44} color="#ffe59e" />
          )}
        </div>

        {!isMidnight && celebration.number && (
          <div style={{ fontSize: '0.92rem', color: '#ffd98a', fontWeight: 700, letterSpacing: '0.08em' }}>
            KAZANDIRAN SAYI: <span style={{ fontSize: '1.25rem', fontFamily: 'var(--font-mono)' }}>{celebration.number}</span>
          </div>
        )}

        <h1 className="celebration-title">{celebration.title}</h1>

        {isMidnight ? (
          <p style={{ fontSize: '1.15rem', color: '#fff3d6', margin: '0.6rem 0 1.4rem' }}>
            Yeni yılınız sağlık, mutluluk, kahkaha ve bol şans getirsin! 🥂🎆
          </p>
        ) : (
          <>
            {celebration.isTulum && (
              <div className="status-banner win" style={{ marginBottom: '0.8rem' }}>
                🔥 1. Çinko, 2. Çinko ve Tombala aynı kartla! Efsane TULUM!
              </div>
            )}

            {celebration.isTie && (
              <div style={{ fontSize: '0.86rem', color: '#ffe5a3', marginBottom: '0.4rem' }}>
                Aynı sayıda birden fazla kazanan! Ödül havuzu ({formatMoney(celebration.pool, currency)}) eşit bölündü.
              </div>
            )}

            <div className="celebration-winners">
              {(celebration.entries || []).map((entry, idx) => {
                const theme = CARD_COLORS[entry.color] || CARD_COLORS.red;
                return (
                  <div
                    key={entry.cardId}
                    className="celebration-winner-row"
                    style={{ '--idx': idx }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <span
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: 999,
                          background: theme.cardBg,
                          border: '2px solid #fff5df',
                          display: 'inline-block',
                        }}
                      />
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontWeight: 800, fontSize: '1.12rem' }}>{entry.playerName}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                          {entry.cardLabel} · {theme.label} Kart
                        </div>
                      </div>
                    </div>
                    <div className="payout-amount">+{formatMoney(entry.amount, currency)}</div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {showAutoResume && remSec !== null && (
          <div className="celebration-autoresume" role="status">
            <div className="celebration-autoresume-text">
              ⏳ <strong>{remSec} sn</strong> sonra oyun otomatik devam edecek...
            </div>
            <div className="celebration-autoresume-bar" aria-hidden="true">
              <div
                key={resumeDeadline}
                className="celebration-autoresume-fill"
                style={{ animationDuration: `${barDurationSec}s` }}
              />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {isFinal ? (
            <button type="button" className="btn-gold" onClick={onShowSummary}>
              Ödül Özetini Gör <ArrowRight size={18} />
            </button>
          ) : (
            <button type="button" className="btn-gold" onClick={onContinue}>
              {isMidnight ? 'Oyuna Dön' : 'Devam Et [Space]'} <ArrowRight size={18} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
