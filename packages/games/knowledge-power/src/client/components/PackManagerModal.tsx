import { useState } from 'react';
import { Download, Sparkles, Upload, X } from 'lucide-react';

interface PackManagerModalProps {
  open: boolean;
  roomCode: string;
  hostPin?: string;
  customCount: number;
  aiConfigured: boolean;
  onClose: () => void;
  onNotice: (msg: string) => void;
}

export function PackManagerModal({
  open,
  roomCode,
  hostPin,
  customCount,
  aiConfigured,
  onClose,
  onNotice,
}: PackManagerModalProps) {
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState(8);
  const [busy, setBusy] = useState(false);
  const [importText, setImportText] = useState('');

  if (!open) return null;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (hostPin) headers['x-host-pin'] = hostPin;

  const handleGenerate = async () => {
    if (!topic.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/knowledge-power/ai/generate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ topic: topic.trim(), count }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; count?: number; usedAi?: boolean };
      if (!res.ok || !data.ok) {
        onNotice(data.error || 'Soru üretilemedi.');
      } else {
        onNotice(
          data.usedAi
            ? `✨ AI ile ${data.count} soru üretildi ve aktif edildi!`
            : `📚 ${data.count} hazır soru eşleştirildi ve aktif edildi!`,
        );
        setTopic('');
      }
    } catch {
      onNotice('Bağlantı hatası.');
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(importText);
    } catch {
      onNotice('Geçersiz JSON formatı.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/knowledge-power/pack/import`, {
        method: 'POST',
        headers,
        body: JSON.stringify(parsed),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; count?: number };
      if (!res.ok || !data.ok) onNotice(data.error || 'İçe aktarılamadı.');
      else {
        onNotice(`📥 ${data.count} özel soru yüklendi!`);
        setImportText('');
      }
    } catch {
      onNotice('İçe aktarma hatası.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
      <div className="kp-glass kp-gold-rim w-full max-w-lg space-y-4 rounded-3xl p-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xl font-black text-amber-200">✨ Özel & AI Soru Paketi</h3>
            <p className="text-xs font-semibold text-slate-300">
              Aktif özel soru: {customCount} · AI Durumu: {aiConfigured ? 'Açık (NVIDIA)' : 'Yerleşik Banka Yedek'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl bg-white/10 p-2 text-slate-200 hover:bg-white/20">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2 rounded-2xl border border-indigo-400/30 bg-indigo-950/50 p-4">
          <div className="text-xs font-black uppercase tracking-wider text-indigo-200">Konudan Soru Üret</div>
          <div className="flex gap-2">
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Örn: 90'lar Türk Pop, Harry Potter, Uzay..."
              className="flex-1 rounded-xl border border-white/15 bg-slate-900/90 px-3 py-2 text-sm text-white outline-none focus:border-amber-300"
            />
            <select
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="rounded-xl border border-white/15 bg-slate-900/90 px-2.5 py-2 text-sm font-bold text-white"
            >
              <option value={6}>6</option>
              <option value={8}>8</option>
              <option value={12}>12</option>
            </select>
          </div>
          <button
            type="button"
            disabled={busy || !topic.trim()}
            onClick={() => void handleGenerate()}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2.5 text-sm font-black text-slate-950 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" /> {busy ? 'Üretiliyor...' : 'Soru Paketi Oluştur'}
          </button>
        </div>

        <div className="space-y-2 rounded-2xl border border-white/10 bg-slate-950/45 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-slate-300">JSON İçe / Dışa Aktar</span>
            <a
              href={`/api/rooms/${encodeURIComponent(roomCode)}/knowledge-power/pack/export`}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-amber-200 hover:bg-white/20"
            >
              <Download className="h-3.5 w-3.5" /> İndir
            </a>
          </div>
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={4}
            placeholder='{"questions":[{"prompt":"...","options":["A","B","C","D"],"correctIndex":0,"funFact":"..."}]}'
            className="w-full rounded-xl border border-white/15 bg-slate-900/90 p-2.5 font-mono text-xs text-slate-100 outline-none focus:border-amber-300"
          />
          <button
            type="button"
            disabled={busy || !importText.trim()}
            onClick={() => void handleImport()}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500/85 py-2 text-xs font-black text-slate-950 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" /> JSON Yükle
          </button>
        </div>
      </div>
    </div>
  );
}
