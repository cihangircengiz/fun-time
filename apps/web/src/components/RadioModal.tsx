import { useState } from 'react';
import { Pause, Play, Radio, Search, Volume2, X } from 'lucide-react';
import { RADIO_PRESETS, type RadioStation } from '@fun-time/shared';
import type { RadioState } from '../platform/radioManager.ts';

interface RadioModalProps {
  open: boolean;
  radio: RadioState;
  onClose: () => void;
  onSelectStation: (station: RadioStation) => void;
  onTogglePlay: () => void;
  onChangeVolume: (vol: number) => void;
}

export function RadioModal({
  open,
  radio,
  onClose,
  onSelectStation,
  onTogglePlay,
  onChangeVolume,
}: RadioModalProps) {
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState<'ALL' | 'TR'>('TR');
  const [results, setResults] = useState<RadioStation[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  if (!open) return null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearching(true);
    setSearchError('');
    try {
      const res = await fetch(`/api/radio/search?q=${encodeURIComponent(query.trim())}&country=${country}`);
      const data = (await res.json()) as { stations?: RadioStation[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Arama başarısız.');
      setResults(data.stations || []);
    } catch (err) {
      setSearchError((err as Error).message || 'Radyo aranamadı.');
    } finally {
      setSearching(false);
    }
  };

  const groups = ['Türkçe & Pop', 'Yılbaşı & Lounge', 'Çevrimdışı'];

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Parti Radyosu"
    >
      <div className="ft-glass flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-white">Parti Radyosu</h2>
              <p className="text-xs font-semibold text-slate-300">
                Oyun değişse de kesilmez · Anons/Buzzer sırasında otomatik kısılır
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            data-tv-close
            title="Kapat"
            className="rounded-xl bg-white/10 p-2.5 text-slate-200 hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-b border-white/10 bg-slate-900/50 px-5 py-3">
          <button
            type="button"
            onClick={onTogglePlay}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-lg hover:bg-amber-300"
          >
            {radio.playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 translate-x-[1px]" />}
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-extrabold text-white">{radio.station.name}</div>
            <div className="text-xs font-semibold text-amber-200/80">
              {radio.mutedByMedia
                ? 'Medya oynatıldığı için geçici sessizde'
                : radio.ducked
                  ? 'Anons sırasında ses kısıldı'
                  : radio.buffering
                    ? 'Bağlanıyor...'
                    : radio.playing
                      ? 'Canlı Çalıyor'
                      : 'Duraklatıldı'}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-slate-300" />
            <input
              type="range"
              min={0}
              max={0.75}
              step={0.01}
              value={radio.volume}
              onChange={(e) => onChangeVolume(Number(e.target.value))}
              className="w-24 accent-amber-400"
            />
          </div>
        </div>

        {radio.error && (
          <div className="mx-5 mt-3 rounded-xl border border-rose-400/40 bg-rose-950/70 px-3 py-2 text-xs font-bold text-rose-200">
            {radio.error}
          </div>
        )}

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {groups.map((cat) => (
            <div key={cat} className="space-y-2">
              <h3 className="text-xs font-extrabold tracking-wider text-amber-300/90 uppercase">{cat}</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {RADIO_PRESETS.filter((s) => s.category === cat).map((st) => {
                  const active = radio.station.url === st.url;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => onSelectStation(st)}
                      data-tv-autofocus={active ? 'true' : undefined}
                      className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left transition ${
                        active
                          ? 'border-amber-300 bg-amber-400/20 text-white'
                          : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <span className="truncate text-sm font-bold">{st.name}</span>
                      {active && radio.playing && (
                        <span className="ml-2 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950">
                          ÇALIYOR
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="space-y-3 border-t border-white/10 pt-4">
            <h3 className="text-xs font-extrabold tracking-wider text-sky-300 uppercase">
              Canlı Radyo Ara <span lang="en" className="normal-case">(Radio Browser)</span>
            </h3>
            <form onSubmit={handleSearch} className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="İstasyon adı (ör. Joy, Rock, Jazz, Christmas...)"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="min-w-[180px] flex-1 rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-sm font-semibold text-white outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => setCountry(country === 'TR' ? 'ALL' : 'TR')}
                aria-label="Arama ülke filtresi"
                title="Ülke filtresini değiştir"
                className="rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-sm font-bold text-white hover:bg-white/10"
              >
                {country === 'TR' ? 'TR' : 'Dünya'}
              </button>
              <button
                type="submit"
                disabled={searching}
                className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-sm font-extrabold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                <Search className="h-4 w-4" /> {searching ? 'Aranıyor...' : 'Ara'}
              </button>
            </form>
            {searchError && <div className="text-xs font-bold text-rose-300">{searchError}</div>}
            {results.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {results.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onSelectStation(st)}
                    className="flex flex-col items-start rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-left hover:bg-white/10"
                  >
                    <span className="line-clamp-1 text-sm font-bold text-white">{st.name}</span>
                    <span className="text-[11px] font-semibold text-slate-400">
                      {st.country || 'GLB'} · {st.category}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
