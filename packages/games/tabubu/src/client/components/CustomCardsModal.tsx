import { useEffect, useState } from 'react';
import { Download, Plus, Trash2, Upload, X } from 'lucide-react';
import type { TabooCard } from '../../shared/types';
import { toUpperTR } from '../utils/haptics';

interface CustomCardsModalProps {
  open: boolean;
  onClose: () => void;
  roomCode?: string;
  moderatorPin?: string | null;
  onChanged?: () => void;
}

export function CustomCardsModal({
  open,
  onClose,
  roomCode,
  moderatorPin,
  onChanged,
}: CustomCardsModalProps) {
  const apiBase = roomCode ? `/api/rooms/${encodeURIComponent(roomCode)}/tabubu/cards/custom` : '/api/cards/custom';
  const [cards, setCards] = useState<TabooCard[]>([]);
  const [baseCount, setBaseCount] = useState(0);
  const [hardFunnyCount, setHardFunnyCount] = useState(0);
  const [word, setWord] = useState('');
  const [forbidden, setForbidden] = useState(['', '', '', '', '']);
  const [jsonText, setJsonText] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders: HeadersInit = moderatorPin
    ? { 'Content-Type': 'application/json', 'x-moderator-pin': moderatorPin }
    : { 'Content-Type': 'application/json' };

  const loadCards = async () => {
    try {
      const res = await fetch(apiBase);
      if (res.ok) {
        const data = await res.json();
        setCards(data.cards || []);
        setBaseCount(data.baseCount || 0);
        setHardFunnyCount(data.hardFunnyCount || 0);
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (open) {
      void loadCards();
      setStatus(null);
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    try {
      const res = await fetch(apiBase, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ word, forbidden }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Kart eklenemedi.');
        return;
      }
      setWord('');
      setForbidden(['', '', '', '', '']);
      setStatus(`"${data.card.word}" kartı desteye eklendi!`);
      await loadCards();
      onChanged?.();
    } catch {
      setError('Sunucuya ulaşılamadı.');
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      const res = await fetch(`${apiBase}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (res.ok) {
        await loadCards();
        onChanged?.();
      }
    } catch {
      setError('Kart silinemedi.');
    }
  };

  const handleImport = async () => {
    setError(null);
    setStatus(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      setError('Geçersiz JSON formatı.');
      return;
    }
    try {
      const res = await fetch(`${apiBase}/import`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ cards: parsed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'İçe aktarım başarısız.');
        return;
      }
      setStatus(`${data.added} kart eklendi, ${data.skipped} kart atlandı.`);
      setJsonText('');
      setShowImport(false);
      await loadCards();
      onChanged?.();
    } catch {
      setError('Sunucuya ulaşılamadı.');
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(cards, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ozel-tabu-kartlari.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="animate-pop-in glass-panel flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="font-display text-xl font-black text-white">Özel Kartlar & Deste</h2>
            <p className="text-xs font-semibold text-slate-300">
              {baseCount} klasik + {hardFunnyCount} zor &amp; komik + {cards.length} özel ={' '}
              {baseCount + hardFunnyCount + cards.length} toplam
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/10 p-2 text-slate-200 hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="scrollable-area flex-1 space-y-4 p-5">
          <form onSubmit={handleAdd} className="space-y-3 rounded-2xl border border-white/10 bg-slate-900/55 p-4">
            <h3 className="font-display text-sm font-extrabold tracking-wide text-amber-200 uppercase">
              Yeni Arkadaş Grubu Kartı Ekle
            </h3>
            <input
              type="text"
              placeholder="Ana kelime (ör. Yılbaşı Çekilişi)"
              value={word}
              onChange={(e) => setWord(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-amber-300"
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {forbidden.map((f, idx) => (
                <input
                  key={idx}
                  type="text"
                  placeholder={`${idx + 1}. yasaklı kelime`}
                  value={f}
                  onChange={(e) => {
                    const copy = [...forbidden];
                    copy[idx] = e.target.value;
                    setForbidden(copy);
                  }}
                  className="rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-white outline-none focus:border-rose-400"
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowImport((v) => !v)}
                  className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-slate-100 hover:bg-white/20"
                >
                  <Upload className="h-3.5 w-3.5" />
                  JSON İçe Aktar
                </button>
                {cards.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExport}
                    className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-slate-100 hover:bg-white/20"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Dışa Aktar
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-300"
              >
                <Plus className="h-4 w-4" />
                Kart Ekle
              </button>
            </div>
          </form>

          {showImport && (
            <div className="space-y-2 rounded-2xl border border-amber-300/30 bg-slate-900/65 p-4">
              <p className="text-xs text-slate-300">
                Biçim: <code>{`[{"word":"Kahve","forbidden":["Fincan","Sıcak","Kafein","Telve","Türk"]}]`}</code>
              </p>
              <textarea
                rows={4}
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                placeholder='[{"word": "...", "forbidden": ["...", "...", "...", "...", "..."]}]'
                className="w-full rounded-xl border border-white/15 bg-slate-950/70 p-2.5 text-xs text-white outline-none focus:border-amber-300"
              />
              <button
                type="button"
                onClick={handleImport}
                className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                JSON Kartlarını Yükle
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/20 px-3.5 py-2 text-xs font-bold text-rose-100">
              {error}
            </div>
          )}
          {status && (
            <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-100">
              {status}
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-xs font-extrabold tracking-wider text-slate-400 uppercase">
              Eklenen Özel Kartlar ({cards.length})
            </h3>
            {cards.length === 0 ? (
              <p className="rounded-xl bg-slate-900/40 py-5 text-center text-xs text-slate-400">
                Henüz özel kart eklenmedi. Yukarıdan arkadaş grubunuza özel esprili kartlar ekleyebilirsiniz!
              </p>
            ) : (
              cards.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-900/60 px-3.5 py-2"
                >
                  <div className="min-w-0">
                    <p className="font-display text-sm font-black text-amber-100">
                      {toUpperTR(c.word)}
                    </p>
                    <p className="truncate text-[11px] text-slate-400">
                      {c.forbidden.join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(c.id)}
                    className="rounded-lg p-1.5 text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
