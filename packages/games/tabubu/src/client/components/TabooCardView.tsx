import { useEffect, useRef, useState } from 'react';
import { Ban, Sparkles } from 'lucide-react';
import { SABOTAGE_META, SPECIAL_TILE_META } from '../../shared/boardLayout';
import type { ActiveSabotage, SpecialTileType, TabooCard } from '../../shared/types';
import { toUpperTR } from '../utils/haptics';

interface TabooCardViewProps {
  card: TabooCard;
  activeSpecial?: SpecialTileType | null;
  activeSabotage?: ActiveSabotage | null;
  pointsPerCorrect?: number;
  isNarrator?: boolean;
  compact?: boolean;
  readOnly?: boolean;
}

const STORM_FLAKES = Array.from({ length: 18 }, (_, i) => ({
  left: `${(i * 19 + 7) % 100}%`,
  delay: `${(i * 0.14) % 1.4}s`,
  size: `${14 + (i % 4) * 6}px`,
}));

function FrostScratchOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Paint dense crystalline frost sheet
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, 'rgba(186, 230, 253, 0.96)');
    grad.addColorStop(0.5, 'rgba(224, 242, 254, 0.97)');
    grad.addColorStop(1, 'rgba(125, 211, 252, 0.96)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle crystalline ice shards
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 28; i++) {
      const cx = Math.random() * w;
      const cy = Math.random() * h;
      const len = 14 + Math.random() * 26;
      ctx.beginPath();
      ctx.moveTo(cx - len, cy);
      ctx.lineTo(cx + len, cy);
      ctx.moveTo(cx, cy - len);
      ctx.lineTo(cx, cy + len);
      ctx.stroke();
    }

    // Center prompt
    ctx.fillStyle = '#0c4a6e';
    ctx.font = '900 24px Outfit, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🧊 BUZLANDI!', w / 2, h / 2 - 18);
    ctx.font = '800 16px Nunito, Arial, sans-serif';
    ctx.fillText('Parmağınla kazıyarak oku!', w / 2, h / 2 + 16);
  }, []);

  const scratch = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 42, 0, Math.PI * 2);
    ctx.fill();
  };

  return (
    <canvas
      ref={canvasRef}
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => {
        drawingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        scratch(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (!drawingRef.current) return;
        scratch(e.clientX, e.clientY);
      }}
      onPointerUp={() => {
        drawingRef.current = false;
      }}
      onPointerCancel={() => {
        drawingRef.current = false;
      }}
      className="absolute inset-0 z-30 h-full w-full cursor-crosshair rounded-[26px]"
    />
  );
}

function FlashlightBlackoutOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(false);

  const paintDark = (spot?: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(4, 9, 22, 0.985)';
    ctx.fillRect(0, 0, w, h);

    if (!spot) {
      ctx.fillStyle = 'rgba(199, 210, 254, 0.95)';
      ctx.font = '900 22px Outfit, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔦 KARARTMA!', w / 2, h / 2 - 18);
      ctx.font = '800 15px Nunito, Arial, sans-serif';
      ctx.fillStyle = 'rgba(224, 231, 255, 0.85)';
      ctx.fillText('Parmağını basılı tut, fenerle oku!', w / 2, h / 2 + 16);
      return;
    }

    // Punch a feathered circular spotlight shifted slightly above the finger!
    const r = 68;
    ctx.globalCompositeOperation = 'destination-out';
    const hole = ctx.createRadialGradient(spot.x, spot.y, r * 0.42, spot.x, spot.y, r);
    hole.addColorStop(0, 'rgba(0,0,0,1)');
    hole.addColorStop(0.75, 'rgba(0,0,0,0.88)');
    hole.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hole;
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, r, 0, Math.PI * 2);
    ctx.fill();

    // Warm subtle flashlight beam rim
    ctx.globalCompositeOperation = 'source-over';
    const rim = ctx.createRadialGradient(spot.x, spot.y, r * 0.65, spot.x, spot.y, r * 1.15);
    rim.addColorStop(0, 'rgba(254, 240, 138, 0.16)');
    rim.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, r * 1.15, 0, Math.PI * 2);
    ctx.fill();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(240, Math.round(rect.width));
    canvas.height = Math.max(240, Math.round(rect.height));
    paintDark();
  }, []);

  const toCanvasCoords = (clientX: number, clientY: number, isTouch: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height - (isTouch ? 24 : 0);
    return { x, y };
  };

  return (
    <canvas
      ref={canvasRef}
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => {
        activeRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        paintDark(toCanvasCoords(e.clientX, e.clientY, e.pointerType === 'touch'));
      }}
      onPointerMove={(e) => {
        if (!activeRef.current) return;
        paintDark(toCanvasCoords(e.clientX, e.clientY, e.pointerType === 'touch'));
      }}
      onPointerUp={() => {
        activeRef.current = false;
        paintDark();
      }}
      onPointerCancel={() => {
        activeRef.current = false;
        paintDark();
      }}
      className="absolute inset-0 z-30 h-full w-full cursor-pointer rounded-[26px]"
    />
  );
}

export function TabooCardView({
  card,
  activeSpecial = null,
  activeSabotage = null,
  pointsPerCorrect,
  isNarrator = false,
  compact = false,
  readOnly = false,
}: TabooCardViewProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [card.id]);

  const specialMeta = activeSpecial ? SPECIAL_TILE_META[activeSpecial] : null;
  const sabotageMeta = activeSabotage ? SABOTAGE_META[activeSabotage.type] : null;
  const applyFreeze = Boolean(isNarrator && activeSabotage?.type === 'freeze');
  const applyFlip = Boolean(isNarrator && activeSabotage?.type === 'flip');
  const applyStorm = Boolean(isNarrator && activeSabotage?.type === 'storm');
  const applyBlackout = Boolean(isNarrator && activeSabotage?.type === 'blackout');

  return (
    <div className={`relative w-full ${compact ? 'max-w-md' : 'max-w-lg'}`}>
      {/* Active Sabotage indicator banner */}
      {activeSabotage && sabotageMeta && (
        <div
          className="mb-1.5 flex items-center justify-center gap-1.5 rounded-xl border border-white/25 px-3 py-1 text-center text-xs font-black text-white shadow-lg"
          style={{ backgroundColor: `${sabotageMeta.color}cc` }}
        >
          <span>{sabotageMeta.emoji}</span>
          <span>
            {isNarrator
              ? `${activeSabotage.triggeredByAvatar} ${activeSabotage.triggeredByName} → ${sabotageMeta.shortLabel}!`
              : `Anlatıcıda ${sabotageMeta.title}! (${activeSabotage.triggeredByAvatar} ${activeSabotage.triggeredByName})`}
          </span>
        </div>
      )}

      <div
        className={`relative w-full overflow-hidden rounded-[28px] border-2 border-amber-300/75 bg-gradient-to-b from-[#fffdf8] via-[#fcf7ed] to-[#efe3cf] text-slate-900 shadow-[0_22px_50px_rgba(0,0,0,0.55),0_0_25px_rgba(251,191,36,0.2)] transition-transform duration-500 ${
          applyFlip ? 'rotate-180' : ''
        } ${applyStorm ? 'animate-card-storm' : ''}`}
      >
        <div key={card.id} className="animate-card-enter">
          {/* Top Velvet Crimson Header with metallic sheen sweep */}
          <div
            className={`card-sheen relative overflow-hidden bg-gradient-to-br from-[#881337] via-[#b91c1c] to-[#7f1d1d] px-5 text-center text-white ${
              compact ? 'py-4' : 'py-5'
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 64 64"
              className="pointer-events-none absolute -top-2 -left-2 h-16 w-16 text-amber-200/15"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
            >
              <path d="M32 6v52M6 32h52M14 14l36 36M50 14L14 50" />
              <circle cx="32" cy="32" r="8" />
            </svg>
            <svg
              aria-hidden="true"
              viewBox="0 0 64 64"
              className="pointer-events-none absolute -right-2 -bottom-2 h-16 w-16 text-amber-200/15"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
            >
              <path d="M32 6v52M6 32h52M14 14l36 36M50 14L14 50" />
              <circle cx="32" cy="32" r="8" />
            </svg>

            <div className="pointer-events-none absolute inset-2 rounded-2xl border border-amber-200/35" />

            <div className="relative z-10">
              <div className="mb-1 flex items-center justify-center gap-2 text-[10px] font-black tracking-[0.2em] text-amber-200 uppercase">
                <Sparkles className="h-3 w-3" />
                <span>{readOnly ? 'İzlenen Kart' : 'Anlatılacak Kelime'}</span>
                {card.pack === 'hard_funny' && (
                  <span className="rounded-full border border-orange-300/70 bg-gradient-to-r from-orange-500/40 to-amber-500/40 px-2 py-0.5 text-[9px] text-amber-50">
                    🌶️ ZOR &amp; KOMİK
                  </span>
                )}
                {card.isCustom && (
                  <span className="rounded-full border border-amber-200/50 bg-amber-300/25 px-2 py-0.5 text-[9px] text-amber-50">
                    ÖZEL
                  </span>
                )}
              </div>
              <h2
                className={`font-display break-words font-black tracking-wide drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)] ${
                  compact ? 'text-3xl' : 'text-4xl sm:text-5xl'
                }`}
              >
                {toUpperTR(card.word)}
              </h2>

              {specialMeta && (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-200/50 bg-black/30 px-3 py-1 text-[11px] font-extrabold text-amber-100 shadow-inner">
                  <span>{specialMeta.emoji}</span>
                  <span>
                    {activeSpecial === 'headband'
                      ? pointsPerCorrect && pointsPerCorrect > 1
                        ? 'ALIN BANDI +2'
                        : 'ALIN BANDI'
                      : specialMeta.shortLabel}
                  </span>
                </div>
              )}
            </div>
          </div>

          {activeSpecial === 'pantomime' && (
            <div className="border-b border-purple-200 bg-purple-100 px-3 py-1.5 text-center text-[11px] font-black text-purple-900">
              🎭 Konuşmak / ses çıkarmak yasak — sadece mimik!
            </div>
          )}
          {activeSpecial === 'one_word' && (
            <div className="border-b border-emerald-200 bg-emerald-100 px-3 py-1.5 text-center text-[11px] font-black text-emerald-900">
              ☝️ Her ipucunda yalnızca tek kelime!
            </div>
          )}
          {activeSpecial === 'headband' && (
            <div className="border-b border-rose-200 bg-rose-100 px-3 py-1.5 text-center text-[11px] font-black text-rose-900">
              🎩 Alın Bandı — Yasaklı kelime yok! Serbestçe anlat!
            </div>
          )}

          {/* 5 Numbered Forbidden Words (or free-form banner during Alın Bandı) */}
          {activeSpecial === 'headband' ? (
            <div className={`${compact ? 'p-4' : 'p-5 sm:p-6'} text-center`}>
              <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-rose-300 bg-rose-50/90 px-4 py-4 text-rose-900">
                {card.imageUrl && !imgError ? (
                  <img
                    key={card.id}
                    src={card.imageUrl}
                    alt={card.word}
                    onError={() => setImgError(true)}
                    className="mb-2.5 h-32 w-32 rounded-2xl border-2 border-amber-300/80 object-cover object-top shadow-lg sm:h-36 sm:w-36"
                  />
                ) : (
                  <div className="mb-2 flex h-24 w-24 items-center justify-center rounded-2xl bg-rose-200/80 text-5xl">
                    {card.emoji || '🎩'}
                  </div>
                )}
                {card.category && (
                  <span className="mb-1 rounded-full bg-rose-200/80 px-2.5 py-0.5 text-[10px] font-black text-rose-800 uppercase">
                    {card.emoji || '🎩'} {card.category}
                  </span>
                )}
                <p className="font-display text-base font-black">Serbest Anlatım!</p>
                <p className="mt-1 text-xs font-bold leading-relaxed text-rose-800/90">
                  Yasaklı kelime yok! Sadece tahmincinin Bildi / Pas kararını onayla.
                </p>
              </div>
            </div>
          ) : (
            <div className={`${compact ? 'p-3.5' : 'p-4 sm:p-5'}`}>
              <div className="mb-2.5 flex items-center justify-center gap-1.5 text-[11px] font-black tracking-[0.16em] text-rose-700 uppercase">
                <Ban className="h-3.5 w-3.5 stroke-[2.5]" />
                <span>Yasaklı Kelimeler</span>
              </div>
              <ul className={`flex flex-col ${compact ? 'gap-1.5' : 'gap-2'}`}>
                {card.forbidden.map((word, idx) => (
                  <li
                    key={`${card.id}-${idx}`}
                    style={{ animationDelay: `${idx * 22}ms` }}
                    className={`animate-word-stagger relative flex items-center justify-center overflow-hidden rounded-xl border border-rose-200/90 bg-white px-9 shadow-[0_2px_6px_rgba(15,23,42,0.06)] ${
                      compact ? 'py-2 text-lg' : 'py-2.5 text-xl sm:text-2xl'
                    }`}
                  >
                    <span className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-rose-500 to-red-700" />
                    <span className="absolute left-3.5 flex h-5 w-5 items-center justify-center rounded-full bg-rose-100 text-[10px] font-black text-rose-700">
                      {idx + 1}
                    </span>
                    <span className="font-display font-extrabold tracking-wide text-slate-900">
                      {toUpperTR(word)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Interactive Scratch-Off Frost Canvas (Narrator only!) */}
        {applyFreeze && <FrostScratchOverlay key={activeSabotage!.id} />}

        {/* Interactive Flashlight Blackout Canvas (Narrator only!) */}
        {applyBlackout && <FlashlightBlackoutOverlay key={activeSabotage!.id} />}

        {/* Swirling Snow Storm Overlay (Narrator only!) */}
        {applyStorm && (
          <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-[26px] bg-sky-200/20">
            {STORM_FLAKES.map((f, i) => (
              <span
                key={i}
                className="animate-snow-drift absolute -top-6 drop-shadow"
                style={{ left: f.left, animationDelay: f.delay, fontSize: f.size }}
              >
                ❄️
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
