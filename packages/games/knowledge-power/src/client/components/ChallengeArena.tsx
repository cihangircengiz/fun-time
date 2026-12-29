import { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, RotateCw } from 'lucide-react';
import type { ChallengeActionPayload, ChallengeActionResult, PublicChallengePayload } from '../../shared/types.ts';
import { knowledgeSound } from '../lib/soundEngine.ts';

interface ChallengeArenaProps {
  challenge: PublicChallengePayload;
  matchedPairIds: string[];
  itemCursor: number;
  done: boolean;
  score: number;
  onAction: (payload: ChallengeActionPayload) => Promise<ChallengeActionResult>;
}

const SLICE_COLORS = ['#e11d48', '#2563eb', '#d97706', '#059669', '#7c3aed', '#0891b2'];

function ScratchCard({
  card,
  index,
  total,
  score,
  busy,
  onGuess,
}: {
  card: { id: string; hiddenEmoji: string; hiddenClue: string; options: [string, string, string, string] };
  index: number;
  total: number;
  score: number;
  busy: boolean;
  onGuess: (optionIndex: number, scratchPct: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [scratchPct, setScratchPct] = useState(0);
  const scratchedPointsRef = useRef(new Set<string>());

  useEffect(() => {
    setScratchPct(0);
    scratchedPointsRef.current.clear();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.globalCompositeOperation = 'source-over';
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#94a3b8');
    grad.addColorStop(0.35, '#e2e8f0');
    grad.addColorStop(0.65, '#64748b');
    grad.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🪙 PARMAĞINLA KAZI! 🪙', canvas.width / 2, canvas.height / 2);
  }, [card.id]);

  const scratchAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, Math.PI * 2);
    ctx.fill();

    // Fast coarse grid estimate (10x6 = 60 cells)
    const gx = Math.max(0, Math.min(9, Math.floor((x / canvas.width) * 10)));
    const gy = Math.max(0, Math.min(5, Math.floor((y / canvas.height) * 6)));
    scratchedPointsRef.current.add(`${gx}:${gy}`);
    const pct = Math.min(100, Math.round((scratchedPointsRef.current.size / 36) * 100));
    setScratchPct(pct);
  };

  const earlyBonus = Math.round((100 - scratchPct) * 2.4);

  return (
    <div className="space-y-3">
      <div className="text-center">
        <div className="text-xs font-bold text-slate-300">
          Kart {Math.min(total, index + 1)} / {total} · {score} Puan
        </div>
        <div className="mt-1 inline-flex items-center gap-2 rounded-full bg-amber-400/20 px-3 py-0.5 text-[11px] font-black text-amber-200">
          Kazıma: %{scratchPct} · Erken Bonus: +{earlyBonus}p
        </div>
      </div>

      <div className="kp-gold-rim relative mx-auto h-40 w-full max-w-xs overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 to-slate-900 shadow-2xl">
        <div className="flex h-full flex-col items-center justify-center p-4 text-center">
          <div className="text-5xl">{card.hiddenEmoji}</div>
          <div className="mt-2 text-sm font-black text-amber-100">{card.hiddenClue}</div>
        </div>
        <canvas
          ref={canvasRef}
          width={320}
          height={160}
          onPointerDown={(e) => {
            drawingRef.current = true;
            knowledgeSound.play('slimeWipe');
            scratchAt(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!drawingRef.current) return;
            scratchAt(e.clientX, e.clientY);
          }}
          onPointerUp={() => {
            drawingRef.current = false;
          }}
          onPointerCancel={() => {
            drawingRef.current = false;
          }}
          onPointerLeave={() => {
            drawingRef.current = false;
          }}
          style={{ touchAction: 'none' }}
          className="absolute inset-0 h-full w-full cursor-crosshair"
        />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {card.options.map((opt, idx) => (
          <button
            key={idx}
            type="button"
            disabled={busy}
            onClick={() => onGuess(idx, scratchPct)}
            className="rounded-2xl border-2 border-indigo-400/55 bg-slate-900/85 px-3 py-3 text-sm font-black text-white shadow-lg transition active:scale-95 hover:border-amber-300"
          >
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ChallengeArena({
  challenge,
  matchedPairIds,
  itemCursor,
  done,
  score,
  onAction,
}: ChallengeArenaProps) {
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [flash, setFlash] = useState<'ok' | 'bad' | null>(null);
  const [dragX, setDragX] = useState(0);
  const dragStartRef = useRef<number | null>(null);
  const [wheelAngle, setWheelAngle] = useState(0);
  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [revealedTimeline, setRevealedTimeline] = useState<Array<{ id: string; text: string; year: number }> | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setOrderedIds([]);
    setRevealedTimeline(null);
  }, [challenge.id]);

  const triggerFlash = (kind: 'ok' | 'bad') => {
    setFlash(kind);
    knowledgeSound.play(kind === 'ok' ? 'challengeMatch' : 'wrong');
    if (kind === 'bad') navigator.vibrate?.(60);
    window.setTimeout(() => setFlash(null), 360);
  };

  if (done) {
    return (
      <div className="kp-glass kp-gold-rim kp-animate-pop rounded-3xl p-7 text-center space-y-3">
        <div className="text-5xl">🏆</div>
        <div className="text-2xl font-black text-amber-200">Meydan Okuma Tamamlandı!</div>
        <div className="text-lg font-extrabold text-emerald-300">+{score} puan topladın</div>
        {revealedTimeline && (
          <div className="space-y-1.5 text-left">
            {revealedTimeline.map((ev, i) => (
              <div key={ev.id} className="flex items-center justify-between rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white">
                <span>{i + 1}. {ev.text}</span>
                <span className="font-mono text-amber-300">{ev.year}</span>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs font-bold text-slate-300">Diğer oyuncular bekleniyor...</p>
      </div>
    );
  }

  // ---- 1) LINKING ----
  if (challenge.kind === 'linking') {
    const handlePair = async (rightId: string) => {
      if (!selectedLeft || busy) return;
      setBusy(true);
      const res = await onAction({ kind: 'linking', leftId: selectedLeft, rightId });
      setBusy(false);
      setSelectedLeft(null);
      triggerFlash(res.correct ? 'ok' : 'bad');
    };

    return (
      <div className={`space-y-3 ${flash === 'bad' ? 'kp-animate-shake' : ''}`}>
        <div className="text-center">
          <div className="text-lg font-black text-amber-200">🔗 {challenge.title}</div>
          <div className="text-xs font-semibold text-slate-300">{challenge.subtitle}</div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-2">
            {challenge.leftItems.map((it) => {
              const matched = matchedPairIds.includes(it.id);
              const active = selectedLeft === it.id;
              return (
                <button
                  key={it.id}
                  type="button"
                  disabled={matched}
                  onClick={() => setSelectedLeft(it.id)}
                  className={`w-full rounded-2xl border-2 px-3 py-3 text-xs font-black transition ${
                    matched
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 opacity-60'
                      : active
                        ? 'border-amber-300 bg-amber-400 text-slate-950 scale-[1.03]'
                        : 'border-white/15 bg-slate-900/75 text-white'
                  }`}
                >
                  {matched && <Check className="mr-1 inline h-3.5 w-3.5" />}
                  {it.text}
                </button>
              );
            })}
          </div>
          <div className="space-y-2">
            {challenge.rightItems.map((it) => {
              const matched = matchedPairIds.includes(it.id);
              return (
                <button
                  key={it.id}
                  type="button"
                  disabled={matched || !selectedLeft}
                  onClick={() => void handlePair(it.id)}
                  className={`w-full rounded-2xl border-2 px-3 py-3 text-xs font-black transition ${
                    matched
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 opacity-60'
                      : selectedLeft
                        ? 'border-sky-300/70 bg-sky-500/25 text-white hover:bg-sky-400/35'
                        : 'border-white/10 bg-slate-900/55 text-slate-300'
                  }`}
                >
                  {matched && <Check className="mr-1 inline h-3.5 w-3.5" />}
                  {it.text}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ---- 2) SORTING ----
  if (challenge.kind === 'sorting') {
    const currentItem = challenge.items[itemCursor];
    const choose = async (bucket: 'left' | 'right') => {
      if (!currentItem || busy) return;
      setBusy(true);
      const res = await onAction({ kind: 'sorting', itemId: currentItem.id, bucket });
      setBusy(false);
      setDragX(0);
      triggerFlash(res.correct ? 'ok' : 'bad');
    };

    return (
      <div className="space-y-4">
        <div className="text-center">
          <div className="text-lg font-black text-amber-200">⚡ {challenge.title}</div>
          <div className="text-xs font-bold text-slate-300">
            Kart {Math.min(challenge.totalCount, itemCursor + 1)} / {challenge.totalCount} · {score} Puan
          </div>
        </div>

        <div
          onPointerDown={(e) => {
            dragStartRef.current = e.clientX;
          }}
          onPointerMove={(e) => {
            if (dragStartRef.current !== null) setDragX(e.clientX - dragStartRef.current);
          }}
          onPointerUp={() => {
            if (Math.abs(dragX) > 60) void choose(dragX < 0 ? 'left' : 'right');
            else setDragX(0);
            dragStartRef.current = null;
          }}
          onPointerCancel={() => {
            setDragX(0);
            dragStartRef.current = null;
          }}
          style={{
            touchAction: 'none',
            transform: `translateX(${dragX}px) rotate(${dragX * 0.06}deg)`,
          }}
          className={`kp-gold-rim mx-auto flex h-36 w-full max-w-xs cursor-grab items-center justify-center rounded-3xl bg-gradient-to-br from-indigo-900 to-slate-900 p-5 text-center shadow-2xl transition-transform ${
            flash === 'ok' ? 'ring-4 ring-emerald-400' : flash === 'bad' ? 'ring-4 ring-rose-500 kp-animate-shake' : ''
          }`}
        >
          <div className="text-2xl font-black text-white">{currentItem?.text || 'Bitti!'}</div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void choose('left')}
            className="rounded-2xl border-2 border-sky-300/70 bg-sky-600/35 py-4 text-center font-black text-white shadow-lg active:scale-95"
          >
            <div className="text-2xl">{challenge.leftBucket.emoji}</div>
            <div className="mt-1 text-sm">← {challenge.leftBucket.label}</div>
          </button>
          <button
            type="button"
            onClick={() => void choose('right')}
            className="rounded-2xl border-2 border-amber-300/70 bg-amber-500/35 py-4 text-center font-black text-white shadow-lg active:scale-95"
          >
            <div className="text-2xl">{challenge.rightBucket.emoji}</div>
            <div className="mt-1 text-sm">{challenge.rightBucket.label} →</div>
          </button>
        </div>
      </div>
    );
  }

  // ---- 3) TIMELINE (Chronological Tap-to-Order!) ----
  if (challenge.kind === 'timeline') {
    const toggleEvent = (id: string) => {
      if (busy) return;
      knowledgeSound.play('tick');
      setOrderedIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
      );
    };

    const submitTimeline = async () => {
      if (busy || orderedIds.length !== challenge.events.length) return;
      setBusy(true);
      const res = await onAction({ kind: 'timeline', orderedIds });
      setBusy(false);
      if (res.revealedOrder) setRevealedTimeline(res.revealedOrder);
      triggerFlash(res.correct ? 'ok' : 'bad');
    };

    return (
      <div className={`space-y-3 ${flash === 'bad' ? 'kp-animate-shake' : ''}`}>
        <div className="text-center">
          <div className="text-lg font-black text-amber-200">📅 {challenge.title}</div>
          <div className="text-xs font-semibold text-slate-300">
            En eskiden (1) en yeniye ({challenge.events.length}) sırayla dokun!
          </div>
        </div>

        <div className="space-y-2">
          {challenge.events.map((ev) => {
            const rankIdx = orderedIds.indexOf(ev.id);
            const selected = rankIdx !== -1;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => toggleEvent(ev.id)}
                className={`flex w-full items-center gap-3 rounded-2xl border-2 px-4 py-3.5 text-left transition active:scale-[0.98] ${
                  selected
                    ? 'border-amber-300 bg-amber-400/25 text-white'
                    : 'border-white/15 bg-slate-900/80 text-slate-100'
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm font-black ${
                    selected ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {selected ? rankIdx + 1 : '?'}
                </span>
                <span className="text-sm font-black">{ev.text}</span>
              </button>
            );
          })}
        </div>

        <div className="flex gap-2">
          {orderedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setOrderedIds([])}
              className="rounded-2xl bg-white/10 px-4 py-3 text-xs font-black text-slate-200"
            >
              Sıfırla
            </button>
          )}
          <button
            type="button"
            disabled={busy || orderedIds.length !== challenge.events.length}
            onClick={() => void submitTimeline()}
            className="flex-1 rounded-2xl bg-amber-400 py-3 text-sm font-black text-slate-950 disabled:opacity-40"
          >
            📅 Sıralamayı Kilitle!
          </button>
        </div>
      </div>
    );
  }

  // ---- 4) SCRATCH-TO-GUESS ----
  if (challenge.kind === 'scratch') {
    const card = challenge.cards[itemCursor];
    if (!card) return null;
    const handleGuess = async (optionIndex: number, scratchPct: number) => {
      if (busy) return;
      setBusy(true);
      const res = await onAction({ kind: 'scratch', cardId: card.id, optionIndex, scratchPct });
      setBusy(false);
      triggerFlash(res.correct ? 'ok' : 'bad');
    };

    return (
      <div className={`space-y-3 ${flash === 'bad' ? 'kp-animate-shake' : ''}`}>
        <div className="text-center">
          <div className="text-lg font-black text-amber-200">🪙 {challenge.title}</div>
          <div className="text-xs font-semibold text-slate-300">{challenge.subtitle}</div>
        </div>
        <ScratchCard
          card={card}
          index={itemCursor}
          total={challenge.totalCount}
          score={score}
          busy={busy}
          onGuess={(idx, pct) => void handleGuess(idx, pct)}
        />
      </div>
    );
  }

  // ---- 5) WHEEL (Spin to Win — Decades!) ----
  const prompt = challenge.prompts[itemCursor];
  const sliceCount = 6;
  const sliceDeg = 360 / sliceCount;
  const activeSliceIndex = ((Math.round(-wheelAngle / sliceDeg) % sliceCount) + sliceCount) % sliceCount;

  const lockSlice = async () => {
    if (!prompt || busy) return;
    setBusy(true);
    const res = await onAction({ kind: 'wheel', promptId: prompt.id, sliceIndex: activeSliceIndex });
    setBusy(false);
    triggerFlash(res.correct ? 'ok' : 'bad');
  };

  return (
    <div className="space-y-3 text-center">
      <div>
        <div className="text-lg font-black text-amber-200">🎡 {challenge.title}</div>
        <div className="mt-1 rounded-2xl border border-amber-300/40 bg-slate-900/80 px-3 py-2 text-sm font-black text-white">
          {prompt?.clue}
        </div>
        <div className="mt-1 text-[11px] font-bold text-slate-300">
          {Math.min(challenge.totalCount, itemCursor + 1)}/{challenge.totalCount} · Seçili:{' '}
          <span className="text-amber-300">{prompt?.slices[activeSliceIndex]}</span>
        </div>
      </div>

      <div className="relative mx-auto h-60 w-60">
        <div className="pointer-events-none absolute -top-2 left-1/2 z-20 -translate-x-1/2 text-2xl text-amber-300 drop-shadow">
          ▼
        </div>
        <div
          className="h-full w-full transition-transform duration-200 ease-out"
          style={{ transform: `rotate(${wheelAngle}deg)` }}
        >
          <svg viewBox="0 0 200 200" className="h-full w-full drop-shadow-2xl">
            {prompt?.slices.map((label, i) => {
              const startRad = ((i * sliceDeg - 90 - sliceDeg / 2) * Math.PI) / 180;
              const endRad = (((i + 1) * sliceDeg - 90 - sliceDeg / 2) * Math.PI) / 180;
              const x1 = 100 + 92 * Math.cos(startRad);
              const y1 = 100 + 92 * Math.sin(startRad);
              const x2 = 100 + 92 * Math.cos(endRad);
              const y2 = 100 + 92 * Math.sin(endRad);
              const midRad = ((i * sliceDeg - 90) * Math.PI) / 180;
              const tx = 100 + 60 * Math.cos(midRad);
              const ty = 100 + 60 * Math.sin(midRad);
              return (
                <g key={i}>
                  <path
                    d={`M100,100 L${x1},${y1} A92,92 0 0,1 ${x2},${y2} Z`}
                    fill={SLICE_COLORS[i % SLICE_COLORS.length]}
                    stroke="#fef08a"
                    strokeWidth={i === activeSliceIndex ? 3 : 1.5}
                  />
                  <text
                    x={tx}
                    y={ty}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#ffffff"
                    fontSize="11"
                    fontWeight="900"
                    transform={`rotate(${i * sliceDeg}, ${tx}, ${ty})`}
                  >
                    {label.slice(0, 10)}
                  </text>
                </g>
              );
            })}
            <circle cx="100" cy="100" r="24" fill="#0f172a" stroke="#fbbf24" strokeWidth="3" />
          </svg>
        </div>
        <button
          type="button"
          onClick={() => void lockSlice()}
          className="kp-pulse-gold absolute left-1/2 top-1/2 z-20 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-amber-400 text-xs font-black text-slate-950 active:scale-90"
        >
          KİLİTLE
        </button>
      </div>

      <div className="flex justify-center gap-4">
        <button
          type="button"
          onClick={() => {
            knowledgeSound.play('tick');
            setWheelAngle((a) => a + sliceDeg);
          }}
          className="flex items-center gap-1.5 rounded-2xl bg-white/15 px-5 py-3 text-sm font-black text-white active:scale-95"
        >
          <RotateCcw className="h-4 w-4" /> Sola
        </button>
        <button
          type="button"
          onClick={() => {
            knowledgeSound.play('tick');
            setWheelAngle((a) => a - sliceDeg);
          }}
          className="flex items-center gap-1.5 rounded-2xl bg-white/15 px-5 py-3 text-sm font-black text-white active:scale-95"
        >
          Sağa <RotateCw className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
