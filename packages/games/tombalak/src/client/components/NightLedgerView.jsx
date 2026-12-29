import React from 'react';
import { ArrowRight, CheckCircle2, RotateCcw, Trash2, Wallet } from 'lucide-react';
import { formatMoney, formatSignedMoney } from '../../shared/constants.js';

function formatClock(ts) {
  if (!ts) return '';
  try {
    return new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
  } catch {
    return '';
  }
}

function summarizeWinners(winners) {
  if (!winners) return 'Kazanan kaydı yok';
  const parts = [];
  const labelMap = {
    cinko1: '1.Ç',
    cinko2: '2.Ç',
    tombala: 'Tombala',
  };
  for (const tier of ['cinko1', 'cinko2', 'tombala']) {
    const entries = winners[tier] || [];
    if (entries.length > 0) {
      const names = entries.map((e) => e.playerName).join(', ');
      parts.push(`${labelMap[tier]}: ${names}`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : 'Kazanan kaydı yok';
}

export default function NightLedgerView({ ledger, onDeleteRound = null, onResetLedger = null }) {
  const currency = ledger?.currency || 'TL';

  if (ledger === undefined) {
    return (
      <div className="kasa-empty">
        <div className="status-banner warn" style={{ maxWidth: 520, textAlign: 'center' }}>
          Sunucu eski sürümde çalışıyor — Gece Kasası verisi backend&apos;den gelmiyor. Lütfen sunucu terminalinde{' '}
          <strong>Ctrl+C</strong> yapıp <strong>npm start</strong> ile yeniden başlatın.
        </div>
      </div>
    );
  }

  if (!ledger || ledger.roundCount === 0) {
    return (
      <div className="kasa-empty">
        <Wallet size={40} color="#f4c66a" />
        <h3 style={{ margin: '0.2rem 0 0', color: 'var(--gold-bright)' }}>Gece Kasası Henüz Boş</h3>
        <p style={{ margin: 0, maxWidth: 420, fontSize: '0.9rem' }}>
          Tombala ile tamamlanan her gerçek el otomatik olarak buraya işlenir ve gece sonunda kim kime ne kadar verecek otomatik hesaplanır.
        </p>
      </div>
    );
  }

  return (
    <div className="kasa-view">
      {/* KPI Header */}
      <div className="kasa-kpi-grid">
        <div className="glass-card kasa-kpi-card">
          <div className="field-label">Tamamlanan El</div>
          <div className="kasa-kpi-value">{ledger.roundCount} El</div>
          <div className="kasa-kpi-sub">Toplam {ledger.totalCards} kart oynandı</div>
        </div>
        <div className="glass-card kasa-kpi-card highlight">
          <div className="field-label">Toplam Kasa Hacmi</div>
          <div className="pot-total kasa-kpi-value">{formatMoney(ledger.totalPot, currency)}</div>
          <div className="kasa-kpi-sub">Sanal gece defteri</div>
        </div>
        <div className="glass-card kasa-kpi-card">
          <div className="field-label">Ödeme Planı</div>
          <div className="kasa-kpi-value">{ledger.transfers.length} Transfer</div>
          <div className="kasa-kpi-sub">
            {ledger.transfers.length === 0 ? 'Tüm hesaplar denk' : 'En az ödeme ile hesaplaşma'}
          </div>
        </div>
      </div>

      {/* Transfer Plan */}
      <section className="kasa-section">
        <div className="kasa-section-head">
          <h3 className="kasa-section-title">Kim Kime Ne Verecek?</h3>
          <span className="kasa-rounding-pill">
            {ledger.roundingStep || 5} {currency} katlarına dengeli yuvarlanır
          </span>
        </div>

        {ledger.transfers.length === 0 ? (
          <div className="status-banner success kasa-settled-banner">
            <CheckCircle2 size={18} />
            <span>Herkesin hesabı denk! Kimsenin kimseye ödemesi yok.</span>
          </div>
        ) : (
          <div className="kasa-transfer-list">
            {ledger.transfers.map((t) => (
              <div key={t.id} className="kasa-transfer-row">
                <div className="kasa-transfer-parties">
                  <span className="kasa-party from">{t.fromName}</span>
                  <ArrowRight size={19} className="kasa-arrow" />
                  <span className="kasa-party to">{t.toName}</span>
                </div>
                <div className="kasa-transfer-amount">{formatMoney(t.amount, currency)}</div>
              </div>
            ))}
          </div>
        )}
        <div className="kasa-note">
          Tutarlar nakit kolaylığı için {ledger.roundingStep || 5} {currency}&apos;nin katlarına dengeli yuvarlanır
          {ledger.hasRoundingDiff ? ' (kesin tutarlar aşağıdaki bakiye tablosunda gösterilir).' : '.'}
        </div>
      </section>

      {/* Player Net Balances */}
      <section className="kasa-section">
        <h3 className="kasa-section-title">Oyuncu Net Bakiyeleri</h3>
        <div className="kasa-balance-wrap">
          <table className="kasa-balance-table">
            <thead>
              <tr>
                <th>Oyuncu</th>
                <th className="num">Harcadı</th>
                <th className="num">Kazandı</th>
                <th className="num">Net Bakiye</th>
              </tr>
            </thead>
            <tbody>
              {ledger.balances.map((b) => {
                const netCls = b.roundedNet > 0 ? 'kasa-net-pos' : b.roundedNet < 0 ? 'kasa-net-neg' : 'kasa-net-zero';
                const showExact = Math.abs(b.roundingDiff) >= 0.01;
                return (
                  <tr key={b.playerKey}>
                    <td>
                      <div className="kasa-player-name">{b.playerName}</div>
                      <div className="kasa-player-meta">
                        {b.roundsPlayed} el · {b.totalCards} kart
                      </div>
                    </td>
                    <td className="num">{formatMoney(b.totalSpent, currency)}</td>
                    <td className="num">{formatMoney(b.totalWon, currency)}</td>
                    <td className={`num ${netCls}`}>
                      <div className="kasa-net-main">{formatSignedMoney(b.roundedNet, currency)}</div>
                      {showExact && (
                        <div className="kasa-net-exact">
                          kesin: {formatSignedMoney(b.exactNet, currency)}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Round History */}
      <section className="kasa-section">
        <h3 className="kasa-section-title">El Geçmişi</h3>
        <div className="kasa-round-list">
          {ledger.rounds.map((r) => (
            <div key={r.id} className="kasa-round-row">
              <div className="kasa-round-info">
                <div className="kasa-round-top">
                  <span className="kasa-round-title">{r.roundNumber}. El</span>
                  {r.isTulum && <span className="kasa-tulum-tag">🔥 TULUM</span>}
                  {r.completedAt && <span className="kasa-round-time">{formatClock(r.completedAt)}</span>}
                </div>
                <div className="kasa-round-meta">
                  {r.cardCount} kart × {formatMoney(r.cardPrice, r.currency || currency)} ={' '}
                  <strong>{formatMoney(r.pot, r.currency || currency)}</strong>
                </div>
                <div className="kasa-round-winners">{summarizeWinners(r.winners)}</div>
              </div>
              {onDeleteRound && (
                <button
                  type="button"
                  className="icon-btn kasa-del-btn"
                  title="Bu eli kasadan sil"
                  onClick={() => {
                    if (window.confirm(`${r.roundNumber}. El kasa kaydı silinsin mi? Hesaplaşma otomatik yeniden hesaplanacaktır.`)) {
                      onDeleteRound(r.id);
                    }
                  }}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {onResetLedger && (
        <div className="kasa-footer-actions">
          <button
            type="button"
            className="btn-danger"
            onClick={() => {
              if (window.confirm('Tüm gece kasası ve el geçmişi kalıcı olarak sıfırlansın mı?')) {
                onResetLedger();
              }
            }}
          >
            <RotateCcw size={15} /> Gece Kasasını Sıfırla
          </button>
        </div>
      )}
    </div>
  );
}
