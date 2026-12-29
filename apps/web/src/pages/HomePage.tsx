import { useState } from 'react';
import { Monitor, Smartphone, Sparkles, ArrowRight } from 'lucide-react';
import { GAME_CATALOG } from '@fun-time/shared';
import { HubStage3D } from '../components/HubStage3D.tsx';
import { loadTvSession } from '../platform/hubSocket.ts';

interface HomePageProps {
  onOpenTv: () => void;
  onJoinPhone: (code: string) => void;
}

export function HomePage({ onOpenTv, onJoinPhone }: HomePageProps) {
  const [code, setCode] = useState('');
  const [hoveredAccent, setHoveredAccent] = useState('#f59e0b');
  const savedTv = loadTvSession();

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    onJoinPhone(clean);
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden">
      {/* Live Full-Viewport Three.js 3D Party Arena */}
      <HubStage3D mode="home" newYearMode accentColor={hoveredAccent} />

      {/* Subtle readability gradient at top/bottom while leaving center stage transparent */}
      <div
        className="pointer-events-none fixed inset-0 z-[1]"
        style={{
          background:
            'linear-gradient(180deg, rgba(7,11,26,0.45) 0%, rgba(7,11,26,0.06) 36%, rgba(7,11,26,0.52) 72%, rgba(7,11,26,0.82) 100%)',
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-between px-4 py-4 sm:px-6 sm:py-5">
        {/* Compact Glowing Hero Title */}
        <header className="text-center space-y-2.5">
          <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-amber-300/45 bg-slate-950/45 px-4 py-1.5 text-[11px] font-extrabold tracking-widest text-amber-200 uppercase backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" /> 6 Oyun · Tek Lobi · 14 3D Avatar · Kesintisiz Parti
          </div>
          <h1
            className="text-5xl font-black tracking-tight text-white sm:text-6xl lg:text-7xl"
            style={{ textShadow: '0 8px 36px rgba(245, 158, 11, 0.35)' }}
          >
            Fun-<span className="bg-gradient-to-r from-amber-300 via-rose-400 to-cyan-300 bg-clip-text text-transparent">Time</span>
          </h1>
          <p className="mx-auto max-w-2xl text-xs font-semibold text-slate-200/90 sm:text-sm">
            QR ile bir kez katıl, 3D avatarını yarat; Hırsız Var, Sıcak Patates, Buzzer, Tabubu, Tombalak ve Bilgi Güçtür arasında kopmadan geç!
          </p>
        </header>

        {/* Unobstructed Scenic Viewport Window for Live 3D Showcase Avatars */}
        <div className="h-[155px] sm:h-[195px] md:h-[215px]" aria-hidden="true" />

        {/* Elevated Glassmorphic Action Row + Interactive 5-Game Showcase */}
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <button
              type="button"
              onClick={onOpenTv}
              onMouseEnter={() => setHoveredAccent('#f59e0b')}
              className="ft-glass group flex items-center justify-between gap-4 rounded-[1.75rem] border border-amber-300/40 p-5 text-left transition hover:-translate-y-0.5 hover:border-amber-300/80 sm:p-6"
              style={{
                backgroundImage:
                  'linear-gradient(135deg, rgba(245,158,11,0.16) 0%, rgba(244,63,94,0.10) 100%)',
              }}
            >
              <div className="flex items-start gap-4">
                <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-rose-500 text-slate-950 shadow-xl">
                  <Monitor className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-xl font-black text-white sm:text-2xl">
                    {savedTv ? `Odaya Dön (${savedTv.roomCode})` : 'Yeni Parti Odası Aç'}
                  </h2>
                  <p className="text-xs font-medium text-slate-200/85 sm:text-sm">
                    TV / bilgisayar ekranı için 3D parti lobisi, QR ve ortak radyo.
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 shadow-lg transition group-hover:bg-amber-300 sm:text-sm">
                Başlat <ArrowRight className="h-4 w-4" />
              </span>
            </button>

            <form
              onSubmit={handleJoin}
              onMouseEnter={() => setHoveredAccent('#38bdf8')}
              className="ft-glass flex flex-col justify-between gap-3 rounded-[1.75rem] border border-sky-400/35 p-5 sm:p-6"
              style={{
                backgroundImage:
                  'linear-gradient(135deg, rgba(56,189,248,0.14) 0%, rgba(99,102,241,0.12) 100%)',
              }}
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-indigo-500 text-slate-950 shadow-xl">
                  <Smartphone className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-xl font-black text-white sm:text-2xl">Odaya Katıl</h2>
                  <p className="text-xs font-medium text-slate-200/85">
                    TV’deki 4 haneli kodu gir veya QR okut.
                  </p>
                </div>
              </div>

              <div className="flex gap-2.5">
                <input
                  type="text"
                  maxLength={6}
                  placeholder="ODA KODU"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  className="min-w-0 flex-1 rounded-2xl border border-white/25 bg-slate-950/65 px-3 py-2.5 text-center font-mono text-lg font-black tracking-widest text-amber-300 outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-2xl bg-sky-400 px-6 py-2.5 text-sm font-black text-slate-950 shadow-lg transition hover:bg-sky-300"
                >
                  Katıl
                </button>
              </div>
            </form>
          </div>

          {/* Interactive 6-Game Bottom Showcase Strip (hover shifts live 3D arena spotlight!) */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {GAME_CATALOG.map((g) => (
              <div
                key={g.id}
                onMouseEnter={() => setHoveredAccent(g.accentFrom)}
                onMouseLeave={() => setHoveredAccent('#f59e0b')}
                className="ft-glass-soft group flex cursor-default flex-col items-center rounded-2xl px-3 py-3 text-center transition hover:-translate-y-0.5 hover:border-white/35"
                style={{
                  backgroundImage: `linear-gradient(145deg, ${g.accentFrom}30, ${g.accentTo}18)`,
                }}
              >
                <span className="text-2xl transition group-hover:scale-110">{g.emoji}</span>
                <div className="mt-1 text-xs font-black text-white sm:text-sm">{g.title}</div>
                <div className="text-[10px] font-bold text-slate-300/85">{g.recommendedPlayers}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
