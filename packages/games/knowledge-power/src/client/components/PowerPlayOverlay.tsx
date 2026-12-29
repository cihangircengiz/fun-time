import { useEffect, useMemo, useRef, useState } from 'react';
import { POWER_PLAY_META } from '../../shared/constants.ts';
import type { BasePowerPlayId, IncomingSabotage } from '../../shared/types.ts';
import { knowledgeSound } from '../lib/soundEngine.ts';

interface PowerPlayOverlayProps {
  sabotages: IncomingSabotage[];
  onAllCleared: () => void;
  onProgress?: (pct: number) => void;
  children: (opts: { wobble: boolean; maskText: (text: string) => string }) => React.ReactNode;
}

interface BlobItem {
  id: number;
  x: number;
  y: number;
  size: number;
  opacity: number;
}

interface BugItem {
  id: number;
  x: number;
  y: number;
  alive: boolean;
}

interface BombItem {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  defused: boolean;
}

export function PowerPlayOverlay({ sabotages, onAllCleared, onProgress, children }: PowerPlayOverlayProps) {
  const [layerIdx, setLayerIdx] = useState(0);
  const [iceHits, setIceHits] = useState(0);
  const [lockHits, setLockHits] = useState(0);
  const [zipPct, setZipPct] = useState(0);
  const [bombStun, setBombStun] = useState(false);
  const [cleared, setCleared] = useState(false);
  const clearedRef = useRef(false);
  const lastReportedPctRef = useRef(0);

  const reportProgress = (layerFraction: number) => {
    if (!onProgress || sabotages.length === 0) return;
    const totalPct = Math.min(
      100,
      Math.round(((layerIdx + Math.max(0, Math.min(1, layerFraction))) / sabotages.length) * 100),
    );
    if (totalPct >= 100 || totalPct - lastReportedPctRef.current >= 12) {
      lastReportedPctRef.current = totalPct;
      onProgress(totalPct);
    }
  };

  const [blobs, setBlobs] = useState<BlobItem[]>([]);
  const [bugs, setBugs] = useState<BugItem[]>([]);
  const [inkBlots, setInkBlots] = useState<BlobItem[]>([]);
  const [bombs, setBombs] = useState<BombItem[]>([]);

  const sabotageKey = sabotages.map((s) => s.id).join('|');
  const activeSab: IncomingSabotage | null = !cleared && sabotages[layerIdx] ? sabotages[layerIdx] : null;
  const activeType: BasePowerPlayId | null = activeSab?.type ?? null;
  const isDouble = sabotages.length > 1;

  // Reset per question sabotage set
  useEffect(() => {
    setLayerIdx(0);
    setIceHits(0);
    setLockHits(0);
    setZipPct(0);
    setBombStun(false);
    clearedRef.current = sabotages.length === 0;
    setCleared(sabotages.length === 0);
    lastReportedPctRef.current = 0;

    setBlobs(
      Array.from({ length: 8 }, (_, i) => ({
        id: i,
        x: 12 + (i % 4) * 24 + Math.random() * 6,
        y: i < 4 ? 22 + Math.random() * 14 : 62 + Math.random() * 16,
        size: 86 + Math.random() * 24,
        opacity: 1,
      })),
    );
    setBugs(
      Array.from({ length: 5 }, (_, i) => ({
        id: i,
        x: 14 + i * 17,
        y: 20 + (i % 2) * 44,
        alive: true,
      })),
    );
    setInkBlots(
      Array.from({ length: 4 }, (_, i) => ({
        id: i,
        x: i % 2 === 0 ? 25 : 75,
        y: i < 2 ? 28 : 74,
        size: 98,
        opacity: 1,
      })),
    );
    setBombs(
      Array.from({ length: 3 }, (_, i) => ({
        id: i,
        x: 22 + i * 28,
        y: 30 + (i % 2) * 35,
        vx: (i % 2 === 0 ? 1 : -1) * 1.15,
        vy: (i === 1 ? -1 : 1) * 0.9,
        defused: false,
      })),
    );
  }, [sabotageKey, sabotages.length]);

  const finishCurrentLayer = () => {
    if (layerIdx + 1 < sabotages.length) {
      setLayerIdx((i) => i + 1);
      setIceHits(0);
      setLockHits(0);
      setZipPct(0);
      knowledgeSound.play('lockPop');
    } else if (!clearedRef.current) {
      clearedRef.current = true;
      setCleared(true);
      onAllCleared();
    }
  };

  // Auto-unlock timer for lockdown after 4.5s
  useEffect(() => {
    if (activeType !== 'lockdown') return;
    const t = window.setTimeout(() => {
      knowledgeSound.play('lockPop');
      finishCurrentLayer();
    }, 4500);
    return () => window.clearTimeout(t);
  }, [activeType, layerIdx]);

  // Animate moving nibbler bugs
  useEffect(() => {
    if (activeType !== 'nibblers') return;
    const id = window.setInterval(() => {
      setBugs((prev) =>
        prev.map((b) =>
          b.alive
            ? {
                ...b,
                x: Math.max(8, Math.min(86, b.x + (Math.random() - 0.5) * 18)),
                y: Math.max(12, Math.min(82, b.y + (Math.random() - 0.5) * 18)),
              }
            : b,
        ),
      );
    }, 650);
    return () => window.clearInterval(id);
  }, [activeType]);

  // Animate drifting bombs
  useEffect(() => {
    if (activeType !== 'bombs') return;
    const id = window.setInterval(() => {
      setBombs((prev) =>
        prev.map((b) => {
          if (b.defused) return b;
          let nx = b.x + b.vx * 3.2;
          let ny = b.y + b.vy * 3.2;
          let nvx = b.vx;
          let nvy = b.vy;
          if (nx < 10 || nx > 88) nvx = -nvx;
          if (ny < 12 || ny > 86) nvy = -nvy;
          nx = Math.max(10, Math.min(88, nx));
          ny = Math.max(12, Math.min(86, ny));
          return { ...b, x: nx, y: ny, vx: nvx, vy: nvy };
        }),
      );
    }, 90);
    return () => window.clearInterval(id);
  }, [activeType]);

  const aliveBugCount = bugs.filter((b) => b.alive).length;
  const maskText = useMemo(() => {
    if (activeType !== 'nibblers' || aliveBugCount === 0) return (t: string) => t;
    return (t: string) =>
      t
        .split('')
        .map((ch, idx) => (ch !== ' ' && (idx + aliveBugCount) % Math.max(2, 6 - aliveBugCount) === 0 ? '●' : ch))
        .join('');
  }, [activeType, aliveBugCount]);

  const handleSlimeWipe = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeType !== 'gunk') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    setBlobs((prev) => {
      let changed = false;
      const next = prev.map((b) => {
        if (b.opacity <= 0.1) return b;
        const dist = Math.hypot(px - b.x, py - b.y);
        if (dist < 22) {
          changed = true;
          return { ...b, opacity: Math.max(0, b.opacity - 0.28), size: Math.max(24, b.size - 16) };
        }
        return b;
      });
      if (changed) {
        knowledgeSound.play('slimeWipe');
        const cleaned = next.filter((b) => b.opacity <= 0.12).length;
        reportProgress(cleaned / Math.max(1, next.length));
        if (next.every((b) => b.opacity <= 0.12)) {
          window.setTimeout(() => finishCurrentLayer(), 80);
        }
      }
      return next;
    });
  };

  const handleSquashBug = (id: number) => {
    knowledgeSound.play('bugSquash');
    navigator.vibrate?.(35);
    setBugs((prev) => {
      const next = prev.map((b) => (b.id === id ? { ...b, alive: false } : b));
      const dead = next.filter((b) => !b.alive).length;
      reportProgress(dead / Math.max(1, next.length));
      if (next.every((b) => !b.alive)) window.setTimeout(() => finishCurrentLayer(), 100);
      return next;
    });
  };

  const handleWipeInk = (id: number) => {
    knowledgeSound.play('slimeWipe');
    setInkBlots((prev) => {
      const next = prev.map((b) => (b.id === id ? { ...b, opacity: 0 } : b));
      const gone = next.filter((b) => b.opacity === 0).length;
      reportProgress(gone / Math.max(1, next.length));
      if (next.every((b) => b.opacity === 0)) window.setTimeout(() => finishCurrentLayer(), 90);
      return next;
    });
  };

  const handleHitBomb = (id: number) => {
    knowledgeSound.play('bombBoom');
    navigator.vibrate?.([80, 40, 120]);
    setBombStun(true);
    setBombs((prev) => prev.map((b) => (b.id === id ? { ...b, defused: true } : b)));
    window.setTimeout(() => setBombStun(false), 1400);
  };

  const meta = activeType ? POWER_PLAY_META[activeType] : null;

  return (
    <div className="relative w-full">
      {activeSab && meta && (
        <div
          className="mb-2 flex items-center justify-between gap-2 rounded-2xl border px-3 py-1.5 text-xs font-black shadow-lg"
          style={{
            borderColor: meta.color,
            background: 'rgba(15, 23, 42, 0.9)',
            color: meta.color,
          }}
        >
          <span>
            {isDouble && '⚡ ÇİFTE BELA! '}
            {meta.emoji} {meta.name}: {meta.instruction}
          </span>
          <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white">
            {sabotages.length > 1 ? `${layerIdx + 1}/${sabotages.length}` : activeSab.fromName}
          </span>
        </div>
      )}

      <div className={`relative overflow-hidden rounded-3xl ${bombStun ? 'kp-animate-shake' : ''}`}>
        {/* Underlying answer buttons */}
        {children({
          wobble: activeType === 'disco_ink',
          maskText,
        })}

        {/* 1) FREEZE — Rapidly tap 6x to shatter ice */}
        {activeType === 'freeze' && (
          <button
            type="button"
            onClick={() => {
              const next = iceHits + 1;
              setIceHits(next);
              reportProgress(next / 6);
              navigator.vibrate?.(30);
              if (next >= 6) {
                knowledgeSound.play('iceShatter');
                finishCurrentLayer();
              } else {
                knowledgeSound.play('iceCrack');
              }
            }}
            className="absolute inset-0 z-20 flex flex-col items-center justify-center rounded-3xl border-4 border-sky-200/80 backdrop-blur-md transition active:scale-[0.99]"
            style={{ background: 'linear-gradient(135deg, rgba(186,230,253,0.82), rgba(56,189,248,0.68))' }}
          >
            <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-80" viewBox="0 0 100 100" preserveAspectRatio="none">
              {iceHits >= 1 && <path d="M50 50 L20 15 M50 50 L82 24" stroke="white" strokeWidth="1.8" fill="none" />}
              {iceHits >= 2 && <path d="M50 50 L15 80 M50 50 L90 78" stroke="white" strokeWidth="2.1" fill="none" />}
              {iceHits >= 3 && <path d="M20 15 L45 5 M82 24 L95 55 M15 80 L55 95" stroke="white" strokeWidth="2" fill="none" />}
              {iceHits >= 4 && <path d="M35 32 L68 62 M72 30 L28 68" stroke="white" strokeWidth="2.4" fill="none" />}
              {iceHits >= 5 && <path d="M5 48 L95 52 M50 5 L50 95" stroke="white" strokeWidth="2.8" fill="none" />}
            </svg>
            <div className="relative z-10 text-5xl drop-shadow">❄️</div>
            <div className="relative z-10 mt-2 rounded-full bg-slate-950/75 px-4 py-1.5 text-sm font-black text-sky-200">
              BUZU KIR! ({iceHits}/6)
            </div>
          </button>
        )}

        {/* 2) GUNK — Rub / wipe green slime off */}
        {activeType === 'gunk' && (
          <div
            onPointerMove={handleSlimeWipe}
            onPointerDown={handleSlimeWipe}
            style={{ touchAction: 'none' }}
            className="absolute inset-0 z-20 cursor-crosshair rounded-3xl bg-emerald-950/35 backdrop-blur-[3px]"
          >
            {blobs.map(
              (b) =>
                b.opacity > 0.1 && (
                  <div
                    key={b.id}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-100"
                    style={{
                      left: `${b.x}%`,
                      top: `${b.y}%`,
                      width: b.size,
                      height: b.size,
                      opacity: b.opacity,
                      background: 'radial-gradient(circle at 35% 30%, #86efac, #16a34a 55%, #14532d)',
                      boxShadow: '0 0 24px rgba(34,197,94,0.7)',
                    }}
                  />
                ),
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-2 text-center">
              <span className="rounded-full bg-slate-950/80 px-3 py-1 text-xs font-black text-emerald-300">
                🟢 Parmağınla Sil! ({blobs.filter((b) => b.opacity <= 0.12).length}/{blobs.length})
              </span>
            </div>
          </div>
        )}

        {/* 3) NIBBLERS — Squash crawling bugs eating letters */}
        {activeType === 'nibblers' && aliveBugCount > 0 && (
          <div className="pointer-events-none absolute inset-0 z-20">
            {bugs.map(
              (b) =>
                b.alive && (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleSquashBug(b.id)}
                    style={{ left: `${b.x}%`, top: `${b.y}%` }}
                    className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-orange-500/90 p-2 text-2xl shadow-xl ring-2 ring-amber-200 transition-all duration-500 hover:scale-110 active:scale-90"
                  >
                    🐛
                  </button>
                ),
            )}
          </div>
        )}

        {/* 4) ZIPPER — Slide golden pull-tab right */}
        {activeType === 'zipper' && (
          <div className="absolute inset-0 z-20 overflow-hidden rounded-3xl">
            <div
              className="absolute inset-y-0 right-0 flex flex-col items-center justify-center border-l-4 border-amber-300 bg-slate-900/95 transition-all duration-75"
              style={{ left: `${zipPct}%` }}
            >
              <div className="text-4xl">🤐</div>
              <div className="mt-1 text-xs font-black text-purple-200">FERMUARI AÇ!</div>
            </div>
            <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 z-30">
              <input
                type="range"
                min={0}
                max={100}
                value={zipPct}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setZipPct(val);
                  reportProgress(val / 92);
                  if (val % 10 === 0) knowledgeSound.play('zipperPull');
                  if (val >= 92) {
                    knowledgeSound.play('lockPop');
                    finishCurrentLayer();
                  }
                }}
                aria-label="Fermuarı aç"
                className="h-6 w-full cursor-pointer accent-amber-400"
              />
            </div>
          </div>
        )}

        {/* 5) BOMBS — Drifting hazard bombs */}
        {activeType === 'bombs' && (
          <div className="pointer-events-none absolute inset-0 z-20">
            {bombs.map(
              (b) =>
                !b.defused && (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleHitBomb(b.id)}
                    style={{ left: `${b.x}%`, top: `${b.y}%` }}
                    className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-600/90 p-1.5 text-2xl shadow-xl ring-2 ring-amber-300 transition-all duration-75"
                  >
                    💣
                  </button>
                ),
            )}
            {bombStun && (
              <div className="pointer-events-auto absolute inset-0 flex items-center justify-center rounded-3xl bg-rose-950/88 backdrop-blur-sm">
                <div className="text-center">
                  <div className="text-5xl">💥</div>
                  <div className="mt-2 text-lg font-black text-amber-200">BOMBA PATLADI!</div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 6) LOCKDOWN — Pick lock 3x or wait 4.5s */}
        {activeType === 'lockdown' && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center rounded-3xl border-4 border-slate-400 bg-slate-950/88 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => {
                const next = lockHits + 1;
                setLockHits(next);
                reportProgress(next / 3);
                navigator.vibrate?.(40);
                knowledgeSound.play('lockPop');
                if (next >= 3) finishCurrentLayer();
              }}
              className="kp-pulse-gold flex h-24 w-24 items-center justify-center rounded-full border-4 border-amber-300 bg-slate-800 text-5xl transition active:scale-90"
            >
              🔒
            </button>
            <div className="mt-3 text-sm font-black text-amber-200">
              KİLİDİ KIR! ({lockHits}/3)
            </div>
          </div>
        )}

        {/* 7) DISCO INK — Flashing overlay + tap ink blots */}
        {activeType === 'disco_ink' && (
          <div className="kp-disco-layer pointer-events-none absolute inset-0 z-20 rounded-3xl">
            {inkBlots.map(
              (b) =>
                b.opacity > 0 && (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleWipeInk(b.id)}
                    style={{ left: `${b.x}%`, top: `${b.y}%`, width: b.size, height: b.size }}
                    className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-full border-2 border-fuchsia-300/70 bg-slate-950/95 text-3xl shadow-2xl"
                  >
                    🪩
                  </button>
                ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}
