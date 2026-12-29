import { X } from 'lucide-react';
import { ROLES, ROLE_ORDER } from '../../shared/constants';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export function RulesModal({ open, onClose }: RulesModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        className="glass-panel max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-3xl p-5 text-slate-100 animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-amber-200">🎄 Roller & Kurallar</h2>
            <p className="text-xs text-slate-300">
              Roller kişi sayısına göre otomatik ve gizlice dağıtılır.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/10 p-2 text-slate-200 hover:bg-white/20"
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          {ROLE_ORDER.map((id) => {
            const role = ROLES[id];
            return (
              <div
                key={id}
                className="rounded-2xl border border-white/10 bg-white/5 p-3"
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <span className="text-lg">{role.emoji}</span>
                    <span>{role.name}</span>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${role.badgeClass}`}
                  >
                    {role.teamLabel}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">{role.detailedRule}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-4 space-y-2 rounded-2xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100">
          <div className="font-semibold">Oyun Akışı</div>
          <ul className="list-disc space-y-1 pl-4 text-amber-100/90">
            <li>Gece sadece aksiyonu olan roller (Katil, Doktor, Eskort) seçim yapar; diğerleri uyur.</li>
            <li>Eskort birini engellerse sabah o kişiye özel bildirim gider ve gece aksiyonu iptal olur.</li>
            <li>Gündüz oylamada eşitlik olursa kimse asılmaz. Ölen/asılan herkesin rolü açıklanır.</li>
            <li>Tüm Katiller elenirse Köylüler; Katiller çoğunluğa geçerse Katiller; Soytarı asılırsa tek başına Soytarı kazanır!</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
