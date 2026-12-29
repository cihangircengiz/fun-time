import React, { useEffect, useState } from 'react';
import { Pause, Play, Radio, Search, Volume2, X } from 'lucide-react';
import { RADIO_PRESETS } from '../../shared/constants.js';
import { radioManager } from '../audio/radioManager.js';

const TABS = [
  { id: 'tr', label: 'Türkçe & Pop' },
  { id: 'holiday', label: 'Yılbaşı & Lounge' },
  { id: 'search', label: 'Canlı Radyo Ara' },
  { id: 'custom', label: 'Özel URL' },
];

export default function RadioModal({ onClose }) {
  const [radio, setRadio] = useState(() => radioManager.getState());
  const [tab, setTab] = useState('tr');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCountry, setSearchCountry] = useState('TR');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState([]);
  const [searchError, setSearchError] = useState('');
  const [customName, setCustomName] = useState('');
  const [customUrl, setCustomUrl] = useState('');

  useEffect(() => radioManager.subscribe(setRadio), []);

  async function runSearch(e) {
    e?.preventDefault();
    setSearching(true);
    setSearchError('');
    try {
      const params = new URLSearchParams({ q: searchQuery.trim(), country: searchCountry });
      const res = await fetch(`/api/radio/search?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Arama başarısız.');
      setResults(data.stations || []);
      if ((data.stations || []).length === 0) {
        setSearchError('Uygun canlı yayın bulunamadı. Farklı bir kelime deneyin.');
      }
    } catch (err) {
      setSearchError(err.message);
    } finally {
      setSearching(false);
    }
  }

  function handleCustomPlay(e) {
    e.preventDefault();
    const url = customUrl.trim();
    if (!url) return;
    radioManager.play({
      id: `custom_${Date.now()}`,
      name: customName.trim() || 'Özel Radyo',
      url,
    });
  }

  const trPresets = RADIO_PRESETS.filter((p) => p.category === 'Türkçe & Pop');
  const holidayPresets = RADIO_PRESETS.filter(
    (p) => p.category === 'Yılbaşı & Lounge' || p.category === 'Çevrimdışı'
  );

  const renderStationCard = (st) => {
    const isActive = radio.station?.url === st.url;
    const isPlayingThis = isActive && radio.playing;
    return (
      <button
        key={st.id}
        type="button"
        className={`radio-station-row ${isActive ? 'active' : ''}`}
        onClick={() => {
          if (isPlayingThis) radioManager.pause();
          else radioManager.play(st);
        }}
      >
        <div className="radio-station-meta">
          <div className="radio-station-name">{st.name}</div>
          <div className="radio-station-sub">
            {st.category || [st.country, st.codec, st.bitrate ? `${st.bitrate}k` : '', st.tags].filter(Boolean).join(' · ')}
          </div>
        </div>
        <span className="radio-station-icon">
          {isPlayingThis ? <Pause size={16} /> : <Play size={16} />}
        </span>
      </button>
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Radio size={22} color="#ffe59e" />
            <h2 className="modal-title">Arka Plan Radyosu</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* Now Playing + Volume */}
        <div className="glass-card" style={{ marginBottom: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.7rem', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--gold)', fontWeight: 700, textTransform: 'uppercase' }}>
                {radio.playing ? (radio.buffering ? 'Bağlanıyor...' : radio.ducked ? 'Çalıyor (Okuyucu İçin Kısıldı)' : 'Canlı Çalıyor') : 'Durduruldu'}
              </div>
              <div style={{ fontWeight: 800, fontSize: '1.08rem' }}>
                {radio.station?.name || 'Radyo seçilmedi'}
              </div>
            </div>

            <button
              type="button"
              className={radio.playing ? 'btn-glass active' : 'btn-gold'}
              onClick={() => radioManager.toggle()}
            >
              {radio.playing ? <><Pause size={16} /> Durdur</> : <><Play size={16} /> Çal</>}
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <Volume2 size={17} color="#f4c66a" />
            <input
              type="range"
              min="0"
              max="0.75"
              step="0.01"
              value={radio.volume}
              onChange={(e) => radioManager.setVolume(Number(e.target.value))}
              style={{ flex: 1, accentColor: '#f4c66a' }}
            />
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.84rem', width: 42, textAlign: 'right' }}>
              %{Math.round((radio.volume / 0.75) * 100)}
            </span>
          </div>

          <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
            Radyo sesi varsayılan olarak okuyucudan kısıktır ve sayı okunurken otomatik olarak daha da kısılır.
          </div>

          {radio.error && <div className="status-banner warn">{radio.error}</div>}
        </div>

        {/* Category Tabs */}
        <div className="radio-tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`btn-glass ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'tr' && (
          <div className="radio-station-list">
            {trPresets.map(renderStationCard)}
          </div>
        )}

        {tab === 'holiday' && (
          <div className="radio-station-list">
            {holidayPresets.map(renderStationCard)}
          </div>
        )}

        {tab === 'search' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <form onSubmit={runSearch} style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <input
                type="text"
                className="field-input"
                style={{ flex: 1, minWidth: 180 }}
                placeholder="Örn: Power, Joy, Jazz, 90lar..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <select
                className="field-input"
                style={{ width: 110 }}
                value={searchCountry}
                onChange={(e) => setSearchCountry(e.target.value)}
              >
                <option value="TR">Türkiye</option>
                <option value="ALL">Dünya</option>
              </select>
              <button type="submit" className="btn-gold" disabled={searching}>
                <Search size={16} /> {searching ? 'Aranıyor...' : 'Ara'}
              </button>
            </form>

            {searchError && <div className="status-banner warn">{searchError}</div>}

            <div className="radio-station-list">
              {results.map(renderStationCard)}
            </div>
          </div>
        )}

        {tab === 'custom' && (
          <form onSubmit={handleCustomPlay} style={{ display: 'grid', gap: '0.6rem' }}>
            <div>
              <label className="field-label">Radyo Adı</label>
              <input
                type="text"
                className="field-input"
                placeholder="Örn: Favori Yılbaşı Radyom"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label">Doğrudan MP3 / AAC Yayın URL (HLS .m3u8 hariç)</label>
              <input
                type="url"
                className="field-input"
                placeholder="https://.../stream.mp3"
                required
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
              />
            </div>
            <button type="submit" className="btn-gold" style={{ justifySelf: 'start' }}>
              <Play size={16} /> Yayını Başlat
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
