import { ArrowRight, Check, FastForward, X } from 'lucide-react';
import { SPECIAL_TILE_META } from '../../shared/boardLayout';
import type { CardOutcome, Player, TeamState, TurnSummaryState } from '../../shared/types';
import { toUpperTR } from '../utils/haptics';

interface TurnSummaryModalProps {
  summary: TurnSummaryState;
  team: TeamState;
  narrator: Player | null;
  canEdit: boolean;
  onEditCard: (recordId: string, outcome: CardOutcome) => void;
  onNextTurn: () => void;
  embedded?: boolean;
}

const OUTCOME_BTNS: Array<{
  outcome: CardOutcome;
  label: string;
  activeClass: string;
  icon: typeof Check;
}> = [
  {
    outcome: 'correct',
    label: 'Doğru',
    activeClass: 'bg-emerald-500 text-slate-950 border-emerald-300',
    icon: Check,
  },
  {
    outcome: 'taboo',
    label: 'Tabu',
    activeClass: 'bg-rose-500 text-white border-rose-300',
    icon: X,
  },
  {
    outcome: 'pass',
    label: 'Pas',
    activeClass: 'bg-amber-400 text-slate-950 border-amber-200',
    icon: FastForward,
  },
];

export function TurnSummaryModal({
  summary,
  team,
  narrator,
  canEdit,
  onEditCard,
  onNextTurn,
  embedded = false,
}: TurnSummaryModalProps) {
  const specialMeta = summary.triggeredSpecial
    ? SPECIAL_TILE_META[summary.triggeredSpecial]
    : null;

  return (
    <div
      className={`animate-pop-in glass-panel flex flex-col overflow-hidden rounded-3xl ${
        embedded ? 'max-h-full w-full' : 'max-h-[82vh] w-full max-w-2xl'
      }`}
    >
      {/* Header */}
      <div
        className="border-b border-white/10 px-5 py-4"
        style={{
          background: `linear-gradient(120deg, ${team.color}33, rgba(15,29,58,0.65))`,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-extrabold tracking-[0.16em] text-amber-200 uppercase">
              {summary.turnNumber}. Tur Özeti · {team.name}
            </p>
            <h2 className="font-display text-2xl font-black text-white sm:text-3xl">
              {narrator ? `${narrator.avatar} ${narrator.name}` : team.name}
            </h2>
          </div>
          <div className="flex items-center gap-3 rounded-2xl bg-slate-950/55 px-4 py-2">
            <span className="text-xs font-bold text-slate-300">Net</span>
            <span
              className={`font-display text-3xl font-black tabular-nums ${
                summary.deltaTotal > 0
                  ? 'text-emerald-300'
                  : summary.deltaTotal < 0
                    ? 'text-rose-300'
                    : 'text-slate-200'
              }`}
            >
              {summary.deltaTotal > 0 ? `+${summary.deltaTotal}` : summary.deltaTotal}
            </span>
            <span className="text-xs font-bold text-slate-400">→ {summary.endScore}</span>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-emerald-200">
            ✅ {summary.correctCount} Doğru (+{summary.pointsPerCorrect})
          </span>
          <span className="rounded-full bg-rose-500/20 px-3 py-1 text-rose-200">
            ❌ {summary.tabooCount} Tabu (-{summary.tabooPenalty})
          </span>
          <span className="rounded-full bg-amber-400/20 px-3 py-1 text-amber-200">
            ⏭️ {summary.passCount} Pas
          </span>
        </div>

        {specialMeta && (
          <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-amber-300/40 bg-amber-400/15 px-3.5 py-2.5 text-sm text-amber-100">
            <span className="text-2xl">{specialMeta.emoji}</span>
            <div>
              <p className="font-display font-extrabold">
                Özel Kare Açıldı: {specialMeta.title}!
              </p>
              <p className="text-xs text-amber-200/90">{specialMeta.description}</p>
            </div>
          </div>
        )}
      </div>

      {/* Played cards list */}
      <div className="scrollable-area flex-1 space-y-2 p-4">
        {summary.cards.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-slate-900/50 py-8 text-center text-sm font-semibold text-slate-400">
            Bu turda hiç kart oynanmadı.
          </div>
        ) : (
          summary.cards.map((rec) => (
            <div
              key={rec.recordId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-slate-900/65 px-3.5 py-2.5"
            >
              <div className="min-w-[120px] flex-1">
                <p className="font-display text-lg font-extrabold text-white">
                  {toUpperTR(rec.card.word)}
                </p>
                <p className="truncate text-[11px] font-semibold text-slate-400">
                  {rec.card.forbidden.join(' · ')}
                </p>
              </div>
              {canEdit ? (
                <div className="flex items-center gap-1.5">
                  {OUTCOME_BTNS.map((btn) => {
                    const active = rec.outcome === btn.outcome;
                    const Icon = btn.icon;
                    return (
                      <button
                        key={btn.outcome}
                        type="button"
                        onClick={() => onEditCard(rec.recordId, btn.outcome)}
                        className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-extrabold transition ${
                          active
                            ? btn.activeClass
                            : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/15'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{btn.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span
                  className={`rounded-xl px-3 py-1 text-xs font-extrabold ${
                    rec.outcome === 'correct'
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : rec.outcome === 'taboo'
                        ? 'bg-rose-500/20 text-rose-200'
                        : 'bg-amber-400/20 text-amber-200'
                  }`}
                >
                  {rec.outcome === 'correct'
                    ? 'Doğru'
                    : rec.outcome === 'taboo'
                      ? 'Tabu'
                      : 'Pas'}
                </span>
              )}
            </div>
          ))
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-white/10 bg-slate-950/45 px-5 py-3.5">
        {canEdit ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-400">
              İtiraz varsa kartın sonucunu yukarıdan değiştirebilirsiniz; 3D piyon hemen güncellenir.
            </span>
            <button
              type="button"
              onClick={onNextTurn}
              className="flex cursor-pointer items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-300 px-6 py-3 font-display text-base font-black text-slate-950 shadow-lg transition hover:brightness-105 active:scale-95"
            >
              <span>Sonraki Tura Geç</span>
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        ) : (
          <p className="text-center text-sm font-bold text-amber-200/90">
            Tur Moderatörü özeti kontrol edip sonraki tura geçecek...
          </p>
        )}
      </div>
    </div>
  );
}
