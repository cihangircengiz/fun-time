import { RefreshCw, Sparkles } from 'lucide-react';
import type { PlayerPublic, VillageNewspaper } from '../../shared/types';
import { AvatarBadge } from './AvatarBadge';

interface VillageNewspaperCardProps {
  newspaper: VillageNewspaper | null;
  loading: boolean;
  players: PlayerPublic[];
  onRegenerate?: () => void;
}

export function VillageNewspaperCard({
  newspaper,
  loading,
  players,
  onRegenerate,
}: VillageNewspaperCardProps) {
  if (!loading && !newspaper) return null;

  return (
    <section className="animate-newspaper-in animate-shimmer-card overflow-hidden rounded-3xl border-2 border-amber-700/60 bg-gradient-to-b from-[#fcf5e5] via-[#f6e8cb] to-[#ecd7ae] p-5 text-stone-900 shadow-[0_24px_60px_rgba(0,0,0,0.55)] sm:p-7">
      {/* Masthead */}
      <div className="border-b-4 border-double border-stone-800 pb-3.5 text-center">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-[0.18em] text-stone-700">
          <span>Yılbaşı Arşivi • Sayı #2027</span>
          <span>{newspaper?.editionDate ?? '1 Ocak 2027 • Yılbaşı Özel Sayısı'}</span>
          {newspaper?.generatedByAi ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-800 px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide text-emerald-50">
              <Sparkles className="h-3 w-3" />
              AI Özel Baskı
            </span>
          ) : (
            <span>Hırsız Köylü Matbaası</span>
          )}
        </div>

        <h3
          className="mt-2 text-4xl font-black tracking-wider text-stone-900 sm:text-5xl lg:text-6xl"
          style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
        >
          KÖY GAZETESİ
        </h3>
        <div className="mt-1 text-xs font-semibold uppercase tracking-[0.25em] text-amber-900/85">
          Yılbaşı Gecesi Parti Hatırası • Ekran Görüntüsü Al &amp; Paylaş!
        </div>
      </div>

      {loading && !newspaper ? (
        <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <div className="text-5xl animate-bounce">🖨️</div>
          <div className="text-lg font-extrabold text-stone-800 sm:text-xl">
            1 Ocak 2027 Köy Gazetesi Basılıyor...
          </div>
          <p className="max-w-md text-sm text-stone-600 sm:text-base">
            Yapay zekâ editörümüz tüm gece yaşananları, vasiyetleri ve takılmaları manşete taşıyor!
          </p>
        </div>
      ) : newspaper ? (
        <div className="mt-5 space-y-5">
          {/* Headline */}
          <div className="text-center">
            <h4
              className="text-2xl font-black leading-tight text-stone-950 sm:text-4xl lg:text-5xl"
              style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
            >
              {newspaper.headline}
            </h4>
            <p className="mx-auto mt-2 max-w-4xl text-base font-medium italic text-stone-700 sm:text-xl lg:text-2xl">
              {newspaper.subheadline}
            </p>
          </div>

          {/* Story box */}
          <div className="rounded-2xl border border-stone-800/20 bg-white/60 p-5 text-base leading-relaxed text-stone-800 shadow-inner sm:text-xl lg:text-2xl">
            {newspaper.story}
          </div>

          {/* Player Roasts */}
          {newspaper.playerRoasts.length > 0 && (
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-stone-800/25 pb-1.5">
                <span className="text-sm font-black uppercase tracking-widest text-stone-800">
                  Köyden Portreler &amp; Yılbaşı Takılmaları
                </span>
                {onRegenerate && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onRegenerate}
                    className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-3.5 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-stone-800 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                    {loading ? 'Basılıyor...' : 'Yeni Manşet Bas'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {newspaper.playerRoasts.map((roast) => {
                  const player = players.find(
                    (p) => p.name.toLocaleLowerCase('tr-TR') === roast.playerName.toLocaleLowerCase('tr-TR'),
                  );
                  return (
                    <div
                      key={roast.playerName}
                      className="flex items-start gap-3 rounded-xl border border-stone-800/15 bg-white/65 p-3.5"
                    >
                      {player && (
                        <AvatarBadge
                          avatar={player.avatar}
                          size={48}
                          dead={!player.alive}
                          mayor={player.mayorRevealed}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-extrabold text-stone-900 sm:text-lg">
                            {roast.playerName}
                          </span>
                          <span className="rounded bg-amber-900/15 px-2 py-0.5 text-xs font-bold text-amber-950">
                            {roast.tag}
                          </span>
                        </div>
                        <p className="mt-1 text-sm leading-snug text-stone-700 sm:text-base">
                          {roast.line}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
