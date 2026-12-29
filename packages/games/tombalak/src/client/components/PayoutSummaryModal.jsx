import React, { useState } from 'react';
import { ArrowRight, Award, Bot, Play, RefreshCw, Trash2, Trophy, Wallet, X } from 'lucide-react';
import { CARD_COLORS, formatMoney } from '../../shared/constants.js';
import NightLedgerView from './NightLedgerView.jsx';

function getStatusBadge(status) {
  if (status === 'keep') return { text: '✓ Aynı Kartla Hazır', cls: 'ready' };
  if (status === 'ready') return { text: '✓ Yeni Kartla Hazır', cls: 'ready' };
  if (status === 'changing') return { text: '🔄 Kart Değiştiriyor...', cls: 'changing' };
  return { text: '⏳ Seçim Bekleniyor', cls: 'pending' };
}

export default function PayoutSummaryModal({
  summary,
  players = [],
  nextRoundStats = null,
  roundNumber = 1,
  botCount = 0,
  nightLedger,
  oracle = null,
  onOpenAwards = null,
  onDeleteLedgerRound = null,
  onResetLedger = null,
  onAddBots = null,
  onClearBots = null,
  onStartNextRoundDirect,
  onNewRound,
  onClose,
}) {
  const [activeTab, setActiveTab] = useState('round');
  const staleBackend = nightLedger === undefined;
  const showNightTab = Boolean(nightLedger);

  if (!summary) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" style={{ width: 'min(860px, 100%)' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            {activeTab === 'night' && showNightTab ? (
              <Wallet size={24} color="#ffe59e" />
            ) : (
              <Trophy size={24} color="#ffe59e" />
            )}
            <h2 className="modal-title">
              {activeTab === 'night' && showNightTab
                ? 'Gece Kasası & Hesaplaşma'
                : `${roundNumber}. El — Kasa ve Ödül Dağıtımı`}
            </h2>
          </div>
          {onClose && (
            <button type="button" className="icon-btn" onClick={onClose}>
              <X size={18} />
            </button>
          )}
        </div>

        {showNightTab && (
          <div className="kasa-tabs">
            <button
              type="button"
              className={`kasa-tab ${activeTab === 'round' ? 'active' : ''}`}
              onClick={() => setActiveTab('round')}
            >
              <Trophy size={15} /> Bu El Özeti
            </button>
            <button
              type="button"
              className={`kasa-tab ${activeTab === 'night' ? 'active' : ''}`}
              onClick={() => setActiveTab('night')}
            >
              <Wallet size={15} /> Gece Kasası &amp; Hesaplaşma ({nightLedger.roundCount} El)
            </button>
          </div>
        )}

        {activeTab === 'night' && showNightTab ? (
          <div style={{ marginBottom: '1rem' }}>
            <NightLedgerView
              ledger={nightLedger}
              onDeleteRound={onDeleteLedgerRound}
              onResetLedger={onResetLedger}
            />
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '1rem' }}>
              <div className="glass-card" style={{ flex: 1, minWidth: 160, padding: '0.7rem 0.9rem' }}>
                <div className="field-label">Toplam Kart</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 900 }}>{summary.cardCount} adet</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                  Kart başı {formatMoney(summary.cardPrice, summary.currency)}
                </div>
              </div>
              <div className="glass-card" style={{ flex: 1, minWidth: 180, padding: '0.7rem 0.9rem', borderColor: 'var(--gold)' }}>
                <div className="field-label">Toplam Kasa</div>
                <div className="pot-total" style={{ fontSize: '1.55rem' }}>{formatMoney(summary.pot, summary.currency)}</div>
                {summary.isTulum && <div style={{ fontSize: '0.76rem', color: '#ffe59e', fontWeight: 700 }}>🔥 Bu elde TULUM yapıldı!</div>}
              </div>
            </div>

            <h3 style={{ margin: '0.6rem 0 0.45rem', fontSize: '0.96rem', color: 'var(--gold)' }}>Kademe Kazananları</h3>
            <div className="payout-table" style={{ marginBottom: '1rem' }}>
              {summary.tiers.map((tier) => (
                <div key={tier.tier} className="payout-row">
                  <div>
                    <div style={{ fontWeight: 800 }}>
                      {tier.label} <span style={{ color: 'var(--muted)', fontSize: '0.82rem' }}>(%{tier.pct})</span>
                    </div>
                    {tier.claimed ? (
                      <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: '0.18rem' }}>
                        {tier.entries.map((e) => {
                          const theme = CARD_COLORS[e.color] || CARD_COLORS.red;
                          return `${e.playerName} (${theme.label})`;
                        }).join(', ')}
                        {' · Sayı: '}
                        {tier.winningNumber}
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>Henüz kazanılmadı</div>
                    )}
                  </div>
                  <div className="payout-amount">{formatMoney(tier.poolAmount, summary.currency)}</div>
                </div>
              ))}
            </div>

            <h3 style={{ margin: '0.6rem 0 0.45rem', fontSize: '0.96rem', color: 'var(--gold)' }}>
              Bu El Ödül Kazananları ({summary.currency})
            </h3>
            {summary.payouts.length === 0 ? (
              <div style={{ color: 'var(--muted)', fontSize: '0.9rem', marginBottom: '1rem' }}>Bu elde kazanan kaydı yok.</div>
            ) : (
              <div className="payout-table" style={{ marginBottom: '1rem' }}>
                {summary.payouts.map((p) => (
                  <div key={p.playerId} className="payout-row" style={{ borderColor: 'var(--border-gold-strong)' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>{p.playerName}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                        {p.wins.map((w) => `${w.label}: ${formatMoney(w.amount, summary.currency)}`).join(' + ')}
                      </div>
                    </div>
                    <div className="payout-amount" style={{ fontSize: '1.3rem' }}>
                      {formatMoney(p.totalWon, summary.currency)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {staleBackend && (
              <div className="status-banner warn" style={{ marginBottom: '1rem', textAlign: 'center' }}>
                Sunucu eski sürümde çalışıyor — Gece Kasası verisi backend&apos;den gelmiyor. Lütfen sunucu terminalinde{' '}
                <strong>Ctrl+C</strong> yapıp <strong>npm start</strong> ile yeniden başlatın.
              </div>
            )}

            {showNightTab && nightLedger.roundCount > 0 && (
              <div className="glass-card" style={{ marginBottom: '1rem', padding: '0.85rem 0.95rem', borderColor: 'var(--border-gold-strong)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.6rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 800, fontSize: '0.96rem', color: 'var(--gold)' }}>
                    <Wallet size={17} color="#ffe59e" />
                    <span>Kim Kime Ne Verecek? ({nightLedger.roundCount} El Toplamı)</span>
                  </div>
                  <button
                    type="button"
                    className="btn-glass"
                    style={{ fontSize: '0.78rem', padding: '0.32rem 0.65rem' }}
                    onClick={() => setActiveTab('night')}
                  >
                    Detaylar &amp; Geçmiş <ArrowRight size={14} />
                  </button>
                </div>

                {nightLedger.transfers.length === 0 ? (
                  <div className="status-banner success" style={{ textAlign: 'center' }}>
                    ✓ Herkesin hesabı denk — ödenecek tutar yok.
                  </div>
                ) : (
                  <div className="kasa-transfer-list">
                    {nightLedger.transfers.map((t) => (
                      <div key={t.id} className="kasa-transfer-row" style={{ padding: '0.6rem 0.85rem' }}>
                        <div className="kasa-transfer-parties" style={{ fontSize: '1rem' }}>
                          <span className="kasa-party from">{t.fromName}</span>
                          <ArrowRight size={17} className="kasa-arrow" />
                          <span className="kasa-party to">{t.toName}</span>
                        </div>
                        <div className="kasa-transfer-amount" style={{ fontSize: '1.15rem' }}>
                          {formatMoney(t.amount, nightLedger.currency || summary.currency)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Live Next Round Player Readiness */}
        {oracle?.lastWinners?.length > 0 && (
          <div className="status-banner oracle-banner" style={{ marginBottom: '0.9rem', textAlign: 'center' }}>
            🔮 <strong>Kâhin Bildi!</strong>{' '}
            {oracle.lastWinners.map((w) => w.playerName).join(', ')} bu elin Tombala kazananını önceden tahmin etti!
          </div>
        )}

        {players.length > 0 && (
          <div className="glass-card" style={{ marginBottom: '1.1rem', padding: '0.8rem 0.95rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.55rem', flexWrap: 'wrap', gap: '0.45rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '0.92rem', color: 'var(--gold)' }}>
                  Sonraki El — Oyuncu Hazırlık Durumu
                </h3>
                {nextRoundStats && (
                  <span style={{ fontSize: '0.78rem', fontFamily: 'var(--font-mono)', color: '#a7f3d0', fontWeight: 700 }}>
                    {nextRoundStats.ready}/{nextRoundStats.total} hazır
                  </span>
                )}
              </div>
              {onAddBots && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-glass"
                    style={{ padding: '0.28rem 0.56rem', fontSize: '0.74rem' }}
                    onClick={() => onAddBots(1)}
                  >
                    <Bot size={13} /> +1 Bot
                  </button>
                  <button
                    type="button"
                    className="btn-glass"
                    style={{ padding: '0.28rem 0.56rem', fontSize: '0.74rem' }}
                    onClick={() => onAddBots(5)}
                  >
                    <Bot size={13} /> +5 Bot
                  </button>
                  {botCount > 0 && onClearBots && (
                    <button
                      type="button"
                      className="btn-danger"
                      style={{ padding: '0.28rem 0.56rem', fontSize: '0.74rem' }}
                      onClick={onClearBots}
                    >
                      <Trash2 size={13} /> Botları Temizle ({botCount})
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="readiness-list">
              {players.map((p) => {
                const badge = getStatusBadge(p.nextRoundStatus);
                return (
                  <div key={p.id} className="readiness-chip">
                    <span className="readiness-name">{p.isBot ? '🤖 ' : ''}{p.name} ({p.cardCount})</span>
                    <span className={`readiness-badge ${badge.cls}`}>{badge.text}</span>
                  </div>
                );
              })}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--muted)', marginTop: '0.45rem' }}>
              Oyuncular telefonlarından &ldquo;Aynı Kartımla Devam Et&rdquo; veya &ldquo;Kartımı Değiştir&rdquo; seçebilir.
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {onOpenAwards && (
            <button
              type="button"
              className="btn-glass active"
              onClick={onOpenAwards}
            >
              <Award size={16} /> Yılbaşı Ödülleri
            </button>
          )}
          <button
            type="button"
            className="btn-glass"
            onClick={() => onNewRound('clear-cards')}
          >
            <Trash2 size={16} /> Tüm Kartları Sıfırla
          </button>
          <button
            type="button"
            className="btn-glass"
            onClick={() => onNewRound('keep-cards')}
          >
            <RefreshCw size={16} /> Lobiye Dön (Kartları Koru)
          </button>
          {onStartNextRoundDirect && (
            <button
              type="button"
              className="btn-gold"
              onClick={onStartNextRoundDirect}
            >
              <Play size={16} /> Hemen Yeni Eli Başlat
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
