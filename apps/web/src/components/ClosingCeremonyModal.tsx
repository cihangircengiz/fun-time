import { useEffect, useRef } from 'react';
import { Award, Volume2, X } from 'lucide-react';
import { buildHubTtsUrl, getHubVoiceSettings, type NightScoreEntry } from '@fun-time/shared';
import { AvatarBadge } from '@fun-time/game-hirsizvar/client';
import { audioBus } from '../platform/audioBus.ts';

interface ClosingCeremonyModalProps {
  open: boolean;
  leaderboard: NightScoreEntry[];
  onClose: () => void;
}

export function ClosingCeremonyModal({ open, leaderboard, onClose }: ClosingCeremonyModalProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const speakWinner = (force = false) => {
    const champ = leaderboard[0];
    if (!champ) return;
    const vs = getHubVoiceSettings();
    if (!force && !vs.enabled) return;
    const text = `Ve gecenin büyük şampiyonu! ${champ.totalPoints} puan ve ${champ.trophies} kupa ile ${champ.name}! Tebrikler!`;
    audioBus.acquire('ceremony-tts', 'duck');
    const url = buildHubTtsUrl(text, force ? { enabled: true } : undefined);
    const el = new Audio(url);
    audioRef.current = el;
    const done = () => audioBus.release('ceremony-tts');
    el.onended = done;
    el.onerror = done;
    el.play().catch(done);
  };

  useEffect(() => {
    if (!open) return;
    if (leaderboard.length > 0) speakWinner();
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      audioBus.release('ceremony-tts');
    };
  }, [open]);

  if (!open) return null;

  const top3 = leaderboard.slice(0, 3);
  const badgeMasters = [...leaderboard].sort((a, b) => b.badges.length - a.badges.length)[0];

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/88 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Kapanış Ödül Töreni"
    >
      <div className="ft-glass relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-[2rem] border border-amber-300/50 p-6 text-center shadow-[0_0_90px_rgba(251,191,36,0.3)] sm:p-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Kapat"
          data-tv-close
          className="absolute right-4 top-4 rounded-xl bg-white/10 p-2.5 text-slate-200 hover:bg-white/20"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-2 flex items-center justify-center gap-2 text-amber-300">
          <Award className="h-7 w-7" />
          <span className="text-sm font-black tracking-widest uppercase">Kapanış Ödül Töreni</span>
        </div>
        <h2 className="text-3xl font-black text-white sm:text-5xl">🏆 Gecenin Şampiyonları!</h2>

        {top3.length === 0 ? (
          <p className="py-10 text-base font-bold text-slate-300">Henüz puanlanmış oyun yok.</p>
        ) : (
          <div className="mt-8 grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
            {[top3[1], top3[0], top3[2]].map((entry, slot) => {
              if (!entry) return <div key={slot} className="hidden sm:block" />;
              const isChamp = slot === 1;
              const isSecond = slot === 0;
              return (
                <div
                  key={entry.playerId}
                  className={`flex flex-col items-center rounded-3xl border p-4 ${
                    isChamp
                      ? 'border-amber-300 bg-gradient-to-b from-amber-400/30 to-amber-600/10 py-6 shadow-[0_0_40px_rgba(251,191,36,0.3)]'
                      : isSecond
                        ? 'border-slate-300/40 bg-white/10'
                        : 'border-amber-700/40 bg-amber-900/20'
                  }`}
                >
                  <div className="mb-2 text-3xl">{isChamp ? '🥇' : isSecond ? '🥈' : '🥉'}</div>
                  <AvatarBadge avatar={entry.avatar} size={isChamp ? 72 : 56} />
                  <div className="mt-3 text-lg font-black text-white">{entry.name}</div>
                  <div className="text-2xl font-black text-amber-300">{entry.totalPoints} Puan</div>
                  <div className="mt-1 text-xs font-bold text-slate-200">
                    🏆 {entry.trophies} Kupa · 🎖️ {entry.badges.length} Rozet
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {badgeMasters && badgeMasters.badges.length > 0 && (
          <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-bold text-amber-100">
            ✨ En Çok Rozet Toplayan: <span className="text-amber-300">{badgeMasters.name}</span> ({badgeMasters.badges.length} rozet)
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {top3.length > 0 && (
            <button
              type="button"
              onClick={() => speakWinner(true)}
              className="flex items-center gap-2 rounded-2xl bg-amber-400 px-5 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-300"
            >
              <Volume2 className="h-4 w-4" /> Tekrar Anons Et
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-white/10 px-5 py-2.5 text-sm font-bold text-white hover:bg-white/20"
          >
            Lobiye Dön
          </button>
        </div>
      </div>
    </div>
  );
}
