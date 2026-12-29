import React, { useEffect, useRef, useState } from 'react';
import { Award, Square, Trophy, Volume2, X } from 'lucide-react';

export default function AwardsCeremonyModal({
  awards = [],
  onSpeak = null,
  onStopSpeak = null,
  onTriggerFireworks = null,
  onClose,
}) {
  const [presenting, setPresenting] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const cancelRef = useRef(false);

  const stopCeremony = () => {
    cancelRef.current = true;
    setPresenting(false);
    setActiveIdx(-1);
    onStopSpeak?.();
  };

  useEffect(() => () => {
    cancelRef.current = true;
    onStopSpeak?.();
  }, [onStopSpeak]);

  async function startCeremony() {
    if (awards.length === 0 || !onSpeak) return;
    cancelRef.current = false;
    setPresenting(true);
    onTriggerFireworks?.();

    await onSpeak('Yılbaşı ödül töreni başlıyor! Bakalım bu gecenin yıldızları kimler!');
    if (cancelRef.current) return;

    for (let i = 0; i < awards.length; i++) {
      if (cancelRef.current) break;
      setActiveIdx(i);
      const a = awards[i];
      const phrase = `${a.title} ödülü: ${a.winnerName}! ${a.statLabel}!`;
      await onSpeak(phrase);
      if (cancelRef.current) break;
      await new Promise((r) => setTimeout(r, 420));
    }

    if (!cancelRef.current) {
      setPresenting(false);
      setActiveIdx(-1);
      onTriggerFireworks?.();
    }
  }

  return (
    <div className="modal-backdrop" onClick={() => { stopCeremony(); onClose(); }}>
      <div className="modal-panel" style={{ width: 'min(900px, 100%)' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Trophy size={24} color="#ffe59e" />
            <h2 className="modal-title">Yılbaşı Ödül Töreni</h2>
          </div>
          <button type="button" className="icon-btn" onClick={() => { stopCeremony(); onClose(); }}>
            <X size={18} />
          </button>
        </div>

        {awards.length === 0 ? (
          <div className="kasa-empty">
            <Award size={42} color="#f4c66a" />
            <h3 style={{ margin: '0.2rem 0 0', color: 'var(--gold-bright)' }}>Ödüller henüz oluşmadı</h3>
            <p style={{ margin: 0, maxWidth: 420, fontSize: '0.9rem' }}>
              En az bir el oynandığında, kartopu atıldığında, totem yapıldığında veya anı fotoğrafı paylaşıldığında gecenin eğlenceli unvanları burada otomatik belirir!
            </p>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '1rem' }}>
              <div style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                Gece boyunca biriken kasa, tepki, totem, kâhin ve fotoğraf istatistiklerinden otomatik üretildi.
              </div>
              {onSpeak && (
                <button
                  type="button"
                  className={presenting ? 'btn-danger' : 'btn-gold'}
                  onClick={presenting ? stopCeremony : startCeremony}
                >
                  {presenting ? (
                    <>
                      <Square size={15} /> Sunumu Durdur
                    </>
                  ) : (
                    <>
                      <Volume2 size={16} /> 🎤 Töreni Sesli Sun
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="awards-grid">
              {awards.map((award, idx) => (
                <div
                  key={award.id}
                  className={`award-card ${activeIdx === idx ? 'spotlight' : ''}`}
                >
                  <div className="award-emoji">{award.emoji}</div>
                  <div className="award-title">{award.title}</div>
                  <div className="award-winner">{award.winnerName}</div>
                  <div className="award-stat">{award.statLabel}</div>
                  <div className="award-sub">{award.subtitle}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
