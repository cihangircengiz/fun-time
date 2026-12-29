import React, { useEffect, useState } from 'react';
import { CheckCircle2, Sparkles, Volume2, Wifi, X } from 'lucide-react';
import { VOICE_PROFILES } from '../../shared/constants.js';
import { soundManager } from '../audio/soundManager.js';

export default function HostSettingsModal({
  settings,
  network,
  embeddedInHub = false,
  onUpdateSettings,
  onSelectIp,
  onTriggerMidnightTest,
  onClose,
}) {
  const [aiStatus, setAiStatus] = useState({ aiConfigured: false, loaded: false });

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => {
        setAiStatus({ aiConfigured: Boolean(d?.aiConfigured), loaded: true });
      })
      .catch(() => {
        setAiStatus({ aiConfigured: false, loaded: true });
      });
  }, []);

  const activeVoice = settings.voiceProfile || 'ahmet';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{embeddedInHub ? 'Tombalak Ayarları & AI' : 'Ayarlar, Seslendirici & AI'}</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* Voice Announcer Profile Selector (Standalone only; unified in Hub VoiceSettingsModal) */}
        {!embeddedInHub && (
        <div className="glass-card" style={{ marginBottom: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.4rem' }}>
            <h3 style={{ margin: 0, fontSize: '0.96rem', color: 'var(--gold)' }}>Seslendirici (Okuyucu) Sesi</h3>
            <button
              type="button"
              className="btn-glass"
              style={{ padding: '0.4rem 0.72rem', fontSize: '0.8rem' }}
              onClick={() => soundManager.previewVoice(activeVoice)}
            >
              <Volume2 size={15} /> Örnek Dinle (42)
            </button>
          </div>
          <div style={{ display: 'grid', gap: '0.48rem' }}>
            {VOICE_PROFILES.map((vp) => {
              const selected = activeVoice === vp.id;
              return (
                <button
                  key={vp.id}
                  type="button"
                  className={`btn-glass ${selected ? 'active' : ''}`}
                  style={{ justifyContent: 'space-between', width: '100%', textAlign: 'left', padding: '0.65rem 0.85rem' }}
                  onClick={() => {
                    onUpdateSettings({ voiceProfile: vp.id });
                    soundManager.setPreferences({ voiceProfile: vp.id });
                    soundManager.previewVoice(vp.id);
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>{vp.label}</div>
                    <div style={{ fontSize: '0.75rem', opacity: 0.78 }}>{vp.desc}</div>
                  </div>
                  {selected && <CheckCircle2 size={18} color="#ffe59e" />}
                </button>
              );
            })}
          </div>
        </div>
        )}

        {/* Audio & Draw Settings */}
        <div className="glass-card" style={{ marginBottom: '0.9rem' }}>
          <h3 style={{ margin: '0 0 0.7rem', fontSize: '0.96rem', color: 'var(--gold)' }}>Oyun ve Ses Ayarları</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.8rem' }}>
            {!embeddedInHub && (
              <button
                type="button"
                className={`btn-glass ${settings.voiceEnabled ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ voiceEnabled: !settings.voiceEnabled })}
              >
                Türkçe Sesli Okuma: {settings.voiceEnabled ? 'Açık' : 'Kapalı'}
              </button>
            )}
            <button
              type="button"
              className={`btn-glass ${settings.rhymesEnabled ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ rhymesEnabled: !settings.rhymesEnabled })}
            >
              Tekerlemeler: {settings.rhymesEnabled ? 'Açık' : 'Kapalı'}
            </button>
            <button
              type="button"
              className={`btn-glass ${settings.soundEnabled ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
            >
              Ses Efektleri: {settings.soundEnabled ? 'Açık' : 'Kapalı'}
            </button>
          </div>

          <label className="field-label">
            Otomatik Çekim Aralığı: <strong style={{ color: 'var(--gold-bright)' }}>{settings.autoDrawIntervalSec} saniye</strong>
          </label>
          <input
            type="range"
            min="1"
            max="15"
            step="1"
            value={settings.autoDrawIntervalSec}
            onChange={(e) => onUpdateSettings({ autoDrawIntervalSec: Number(e.target.value) })}
            style={{ width: '100%', accentColor: '#f4c66a' }}
          />
        </div>

        {/* Party & Fun Features */}
        <div className="glass-card" style={{ marginBottom: '0.9rem' }}>
          <h3 style={{ margin: '0 0 0.65rem', fontSize: '0.96rem', color: 'var(--gold)' }}>
            Parti &amp; Eğlence Özellikleri
          </h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.48rem' }}>
            <button
              type="button"
              className={`btn-glass ${settings.tensionModeEnabled !== false ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ tensionModeEnabled: settings.tensionModeEnabled === false })}
            >
              🔥 Final Gerilimi: {settings.tensionModeEnabled !== false ? 'Açık' : 'Kapalı'}
            </button>
            <button
              type="button"
              className={`btn-glass ${settings.surpriseNumberEnabled !== false ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ surpriseNumberEnabled: settings.surpriseNumberEnabled === false })}
            >
              🎲 Sürpriz Sayı: {settings.surpriseNumberEnabled !== false ? 'Açık' : 'Kapalı'}
            </button>
            <button
              type="button"
              className={`btn-glass ${settings.commentaryEnabled !== false ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ commentaryEnabled: settings.commentaryEnabled === false })}
            >
              🗣️ Canlı Spiker: {settings.commentaryEnabled !== false ? 'Açık' : 'Kapalı'}
            </button>
            <button
              type="button"
              className={`btn-glass ${settings.photoWallEnabled !== false ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ photoWallEnabled: settings.photoWallEnabled === false })}
            >
              📸 Anı Duvarı: {settings.photoWallEnabled !== false ? 'Açık' : 'Kapalı'}
            </button>
          </div>
        </div>

        {/* AI Entertainment Modes */}
        <div className="glass-card" style={{ marginBottom: '0.9rem' }}>
          <h3 style={{ margin: '0 0 0.35rem', fontSize: '0.96rem', color: 'var(--gold)' }}>
            🤖 Yapay Zekâ Eğlence Modları
          </h3>
          <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginBottom: '0.6rem' }}>
            Arka planda zaman aşımı korumalı çalışır; bağlantı yavaşsa yerel cümlelere anında geçer, oyun akışı hiç bozulmaz.
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.48rem' }}>
            <button
              type="button"
              className={`btn-glass ${settings.aiRhymesEnabled !== false ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ aiRhymesEnabled: settings.aiRhymesEnabled === false })}
            >
              🎲 AI Tekerlemeler: {settings.aiRhymesEnabled !== false ? 'Açık' : 'Kapalı'}
            </button>
            <button
              type="button"
              className={`btn-glass ${settings.aiCommentaryEnabled !== false ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ aiCommentaryEnabled: settings.aiCommentaryEnabled === false })}
            >
              🎙️ AI Canlı Spiker: {settings.aiCommentaryEnabled !== false ? 'Açık' : 'Kapalı'}
            </button>
            <button
              type="button"
              className={`btn-glass ${settings.aiRoastEnabled !== false ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ aiRoastEnabled: settings.aiRoastEnabled === false })}
            >
              💬 AI Laf Atma: {settings.aiRoastEnabled !== false ? 'Açık' : 'Kapalı'}
            </button>
          </div>
        </div>

        {/* LAN Adapter Selection */}
        <div className="glass-card" style={{ marginBottom: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.6rem' }}>
            <Wifi size={17} color="#f4c66a" />
            <h3 style={{ margin: 0, fontSize: '0.96rem', color: 'var(--gold)' }}>Yerel Ağ Arayüzü (QR Bağlantısı)</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {(network?.candidates || []).map((c) => {
              const active = c.ip === network?.activeIp;
              return (
                <button
                  key={c.ip}
                  type="button"
                  className={`btn-glass ${active ? 'active' : ''}`}
                  style={{ justifyContent: 'space-between', width: '100%' }}
                  onClick={() => onSelectIp(c.ip)}
                >
                  <span>
                    {c.name} {c.isVirtual ? '(Sanal/VPN)' : ''}
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.84rem' }}>{c.ip}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* NVIDIA NIM AI Config (read-only status from root .env) */}
        <div className="glass-card" style={{ marginBottom: '0.9rem' }}>
          <h3 style={{ margin: '0 0 0.35rem', fontSize: '0.96rem', color: 'var(--gold)' }}>
            NVIDIA NIM &amp; Kart Okuma Durumu
          </h3>
          <div style={{ fontSize: '0.82rem', color: 'var(--muted)', lineHeight: 1.55 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.35rem' }}>
              <CheckCircle2 size={15} color={aiStatus.aiConfigured ? '#86efac' : '#fde68a'} />
              {!aiStatus.loaded ? (
                <span>Kontrol ediliyor...</span>
              ) : aiStatus.aiConfigured ? (
                <span style={{ color: '#86efac', fontWeight: 700 }}>
                  NVIDIA NIM Aktif (.env üzerinden yapılandırıldı)
                </span>
              ) : (
                <span style={{ color: '#fde68a', fontWeight: 700 }}>
                  AI Anahtarı Yok (Yerel Sharp + Tesseract OCR aktif)
                </span>
              )}
            </div>
            Birincil motor: <strong>Sharp + Tesseract (yerel OCR)</strong>
            {aiStatus.aiConfigured ? ' + NVIDIA NIM metin onarımı / Vision' : ''}. Eğik ve loş fotoğraflarda da çalışır.
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: '0.5rem', opacity: 0.85 }}>
            API anahtarı, model ve base URL değişiklikleri güvenlik nedeniyle sunucudaki <code>.env</code> dosyasından yönetilir.
          </div>
        </div>

        {/* Midnight Show Test */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
          <button
            type="button"
            className="btn-glass"
            onClick={() => {
              onTriggerMidnightTest();
              onClose();
            }}
          >
            <Sparkles size={16} color="#ffe59e" /> 00:00 Gece Yarısı Şovunu Test Et
          </button>
          <button type="button" className="btn-gold" onClick={onClose}>
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
