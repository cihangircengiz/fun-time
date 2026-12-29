export interface CinematicBanner {
  id: number;
  emoji: string;
  title: string;
  subtitle?: string;
  tone: 'night' | 'dawn' | 'danger' | 'saved' | 'mayor' | 'jester' | 'gold' | 'info' | 'oracle';
}

interface PhaseBannerOverlayProps {
  banner: CinematicBanner | null;
}

const TONE_CLASSES: Record<CinematicBanner['tone'], string> = {
  night: 'border-sky-400/55 from-indigo-950/92 via-slate-950/92 to-indigo-950/92 text-sky-100',
  dawn: 'border-amber-300/65 from-rose-950/92 via-amber-950/88 to-orange-950/92 text-amber-100',
  danger: 'border-red-400/70 from-red-950/95 via-rose-950/92 to-red-950/95 text-red-100',
  saved: 'border-emerald-400/70 from-emerald-950/92 via-teal-950/92 to-emerald-950/92 text-emerald-100',
  mayor: 'border-amber-300/80 from-amber-950/92 via-yellow-950/92 to-amber-950/92 text-amber-100',
  jester: 'border-purple-400/80 from-purple-950/92 via-fuchsia-950/92 to-purple-950/92 text-purple-100',
  gold: 'border-amber-300/70 from-slate-950/92 via-amber-950/88 to-slate-950/92 text-amber-100',
  oracle: 'border-violet-300/75 from-violet-950/92 via-indigo-950/92 to-fuchsia-950/92 text-violet-100',
  info: 'border-white/30 from-slate-950/92 via-indigo-950/88 to-slate-950/92 text-slate-100',
};

const EDGE_FLASH_COLORS: Record<CinematicBanner['tone'], string> = {
  night: 'rgba(56, 189, 248, 0.35)',
  dawn: 'rgba(251, 191, 36, 0.35)',
  danger: 'rgba(239, 68, 68, 0.55)',
  saved: 'rgba(16, 185, 129, 0.45)',
  mayor: 'rgba(245, 158, 11, 0.5)',
  jester: 'rgba(168, 85, 247, 0.52)',
  gold: 'rgba(253, 224, 71, 0.45)',
  oracle: 'rgba(167, 139, 250, 0.45)',
  info: 'rgba(148, 163, 184, 0.25)',
};

export function PhaseBannerOverlay({ banner }: PhaseBannerOverlayProps) {
  if (!banner) return null;

  const flashColor = EDGE_FLASH_COLORS[banner.tone];

  return (
    <div key={banner.id} className="pointer-events-none fixed inset-0 z-40">
      {/* Brief dramatic screen-edge glow flash */}
      <div
        className="absolute inset-0 animate-edge-flash"
        style={{
          boxShadow: `inset 0 0 110px 30px ${flashColor}`,
        }}
      />

      {/* Wide theatrical shimmer banner */}
      <div className="fixed inset-x-0 top-24 flex justify-center px-4">
        <div
          className={`animate-shimmer-card flex max-w-3xl items-center gap-4 rounded-3xl border bg-gradient-to-r px-8 py-5 shadow-[0_24px_65px_rgba(0,0,0,0.72)] backdrop-blur-md animate-banner-pop ${TONE_CLASSES[banner.tone]}`}
        >
          <span className="inline-block text-4xl drop-shadow animate-emblem-bounce sm:text-5xl">
            {banner.emoji}
          </span>
          <div>
            <div className="text-xl font-black tracking-tight sm:text-3xl">{banner.title}</div>
            {banner.subtitle && (
              <div className="text-sm font-semibold opacity-90 sm:text-lg">{banner.subtitle}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
