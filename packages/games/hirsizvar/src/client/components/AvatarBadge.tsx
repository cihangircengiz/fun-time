import { useId } from 'react';
import type { AvatarConfig } from '../../shared/types';

interface AvatarBadgeProps {
  avatar: AvatarConfig;
  size?: number;
  dead?: boolean;
  mayor?: boolean;
  className?: string;
}

const HEAD_FILL_MAP: Record<AvatarConfig['base'], string> = {
  kardan_adam: '#f8fafc',
  ayi: '#f8fafc',
  geyik: '#9c6232',
  penguen: '#1e293b',
  kedi: '#e2e8f0',
  elf: '#fcd5b5',
  tilki: '#ea580c',
  panda: '#f8fafc',
  kopek: '#c28144',
  tavsan: '#f1f5f9',
  baykus: '#6d4c3d',
  robot: '#94a3b8',
  uzayli: '#4ade80',
  kurabiye: '#b4692e',
};

export function AvatarBadge({
  avatar,
  size = 48,
  dead = false,
  mayor = false,
  className = '',
}: AvatarBadgeProps) {
  const rawClipId = useId();
  const clipId = `ft-av-${rawClipId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const { base, color, hat, detail, photoDataUrl } = avatar;
  const headFill = HEAD_FILL_MAP[base] || '#f8fafc';

  if (photoDataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`relative shrink-0 select-none ${dead ? 'grayscale opacity-55' : ''} ${className}`}
      >
        <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow-md">
          <defs>
            <clipPath id={clipId}>
              <circle cx="32" cy="34" r="24.5" />
            </clipPath>
          </defs>
          <circle cx="32" cy="34" r="27" fill={color} fillOpacity="0.28" stroke={color} strokeWidth="2.8" />
          <image
            href={photoDataUrl}
            x="7.5"
            y="9.5"
            width="49"
            height="49"
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${clipId})`}
          />
          <g transform="translate(0 -4)">
            {hat === 'noel' && (
              <>
                <polygon points="18,21 35,4 46,21" fill="#dc2626" />
                <rect x="16" y="18.5" width="32" height="6" rx="3" fill="#f8fafc" />
                <circle cx="36" cy="5.5" r="3.6" fill="#f8fafc" />
              </>
            )}
            {hat === 'tac_2026' && (
              <polygon points="19,21 21,9 27,16 32,7 37,16 43,9 45,21" fill="#fbbf24" stroke="#b45309" strokeWidth="1" />
            )}
            {hat === 'bere' && (
              <>
                <path d="M17,22 Q32,4 47,22 Z" fill={color} />
                <rect x="16" y="18.5" width="32" height="5" rx="2.5" fill="#f8fafc" />
                <circle cx="32" cy="8.5" r="3.8" fill="#f8fafc" />
              </>
            )}
            {hat === 'silindir' && (
              <>
                <rect x="22" y="5" width="20" height="15" rx="2" fill="#0f172a" />
                <rect x="22" y="15" width="20" height="3.2" fill="#fbbf24" />
                <rect x="15" y="18.5" width="34" height="4" rx="2" fill="#0f172a" />
              </>
            )}
            {hat === 'boynuz' && (
              <>
                <path d="M23,19 L17,7 M19,12 L13,12" stroke="#92400e" strokeWidth="2.8" strokeLinecap="round" />
                <path d="M41,19 L47,7 M45,12 L51,12" stroke="#92400e" strokeWidth="2.8" strokeLinecap="round" />
                <circle cx="17" cy="6.5" r="2.4" fill="#fde047" />
                <circle cx="47" cy="6.5" r="2.4" fill="#fde047" />
              </>
            )}
            {hat === 'korsan' && (
              <>
                <path d="M12,22 Q32,2 52,22 L47,16 L17,16 Z" fill="#111827" stroke="#fbbf24" strokeWidth="1.2" />
                <rect x="15" y="18.5" width="34" height="4" rx="2" fill="#111827" />
                <circle cx="32" cy="14" r="2.6" fill="#f8fafc" />
              </>
            )}
            {hat === 'buyucu' && (
              <>
                <polygon points="18,20 34,3 46,20" fill="#4c1d95" />
                <rect x="13" y="18" width="38" height="4" rx="2" fill="#4c1d95" />
                <rect x="19" y="15.5" width="26" height="3" fill="#fbbf24" />
                <circle cx="32" cy="11" r="2.1" fill="#fde047" />
              </>
            )}
            {hat === 'kulaklik' && (
              <>
                <path d="M14,34 A18,18 0 0,1 50,34" fill="none" stroke="#1e293b" strokeWidth="3.2" />
                <rect x="9" y="29" width="6" height="12" rx="3" fill={color} stroke="#22d3ee" strokeWidth="1.2" />
                <rect x="49" y="29" width="6" height="12" rx="3" fill={color} stroke="#22d3ee" strokeWidth="1.2" />
              </>
            )}
            {hat === 'parti' && (
              <>
                <polygon points="22,20 35,3 44,18" fill="#ec4899" />
                <line x1="25" y1="15" x2="40" y2="12" stroke="#fbbf24" strokeWidth="2.2" />
                <line x1="29" y1="10" x2="38" y2="8" stroke="#22d3ee" strokeWidth="1.8" />
                <circle cx="35" cy="3.5" r="3" fill="#fbbf24" />
              </>
            )}
          </g>
        </svg>

        {dead && (
          <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[11px] ring-2 ring-slate-600">
            💀
          </span>
        )}
        {!dead && mayor && (
          <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-[11px] shadow ring-2 ring-amber-200">
            👑
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative shrink-0 select-none ${dead ? 'grayscale opacity-55' : ''} ${className}`}
    >
      <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow-md">
        {/* Background badge circle */}
        <circle cx="32" cy="32" r="30" fill={color} fillOpacity="0.28" stroke={color} strokeWidth="2.5" />

        {/* Shoulders / outfit */}
        <ellipse cx="32" cy="54" rx="18" ry="11" fill={base === 'robot' ? '#64748b' : base === 'kurabiye' ? '#92400e' : color} />

        {/* Base-specific ears / silhouette elements behind head */}
        {base === 'geyik' && (
          <>
            <ellipse cx="15" cy="28" rx="6" ry="3.2" fill="#8d5524" transform="rotate(-25 15 28)" />
            <ellipse cx="49" cy="28" rx="6" ry="3.2" fill="#8d5524" transform="rotate(25 49 28)" />
          </>
        )}
        {base === 'ayi' && (
          <>
            <circle cx="19" cy="20" r="6" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
            <circle cx="45" cy="20" r="6" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
          </>
        )}
        {base === 'panda' && (
          <>
            <circle cx="19" cy="19" r="6.2" fill="#0f172a" />
            <circle cx="45" cy="19" r="6.2" fill="#0f172a" />
          </>
        )}
        {base === 'kedi' && (
          <>
            <polygon points="16,28 20,12 29,22" fill="#e2e8f0" />
            <polygon points="19,25 21,16 26,22" fill="#f9a8d4" />
            <polygon points="48,28 44,12 35,22" fill="#e2e8f0" />
            <polygon points="45,25 43,16 38,22" fill="#f9a8d4" />
          </>
        )}
        {base === 'tilki' && (
          <>
            <polygon points="15,28 18,11 29,22" fill="#ea580c" />
            <polygon points="18,11 19,17 23,17" fill="#0f172a" />
            <polygon points="49,28 46,11 35,22" fill="#ea580c" />
            <polygon points="46,11 45,17 41,17" fill="#0f172a" />
          </>
        )}
        {base === 'kopek' && (
          <>
            <ellipse cx="14" cy="34" rx="5.5" ry="11" fill="#7c4a1e" transform="rotate(14 14 34)" />
            <ellipse cx="50" cy="34" rx="5.5" ry="11" fill="#7c4a1e" transform="rotate(-14 50 34)" />
          </>
        )}
        {base === 'tavsan' && (
          <>
            <ellipse cx="23" cy="15" rx="5" ry="12" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1" transform="rotate(-8 23 15)" />
            <ellipse cx="23" cy="15" rx="2.6" ry="8.2" fill="#fda4af" transform="rotate(-8 23 15)" />
            <ellipse cx="41" cy="16" rx="5" ry="12" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1" transform="rotate(12 41 16)" />
            <ellipse cx="41" cy="16" rx="2.6" ry="8.2" fill="#fda4af" transform="rotate(12 41 16)" />
          </>
        )}
        {base === 'baykus' && (
          <>
            <polygon points="18,22 14,12 27,20" fill="#4e342e" />
            <polygon points="46,22 50,12 37,20" fill="#4e342e" />
          </>
        )}
        {base === 'elf' && (
          <>
            <polygon points="17,31 6,27 16,37" fill="#fcd5b5" />
            <polygon points="47,31 58,27 48,37" fill="#fcd5b5" />
          </>
        )}
        {base === 'robot' && (
          <>
            <line x1="32" y1="18" x2="32" y2="9" stroke="#64748b" strokeWidth="2.6" />
            <circle cx="32" cy="8.5" r="3.4" fill="#22d3ee" />
            <rect x="13" y="27" width="5" height="10" rx="2" fill={color} />
            <rect x="46" y="27" width="5" height="10" rx="2" fill={color} />
          </>
        )}
        {base === 'uzayli' && (
          <>
            <line x1="25" y1="19" x2="18" y2="8" stroke="#4ade80" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="18" cy="8" r="3" fill="#fde047" />
            <line x1="39" y1="19" x2="46" y2="8" stroke="#4ade80" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="46" cy="8" r="3" fill="#fde047" />
          </>
        )}

        {/* Scarf detail */}
        {(detail === 'atki' || base === 'kardan_adam') && (
          <>
            <rect x="19" y="42" width="26" height="7" rx="3.5" fill={base === 'kardan_adam' ? color : '#ef4444'} />
            <rect x="36" y="46" width="6" height="12" rx="2" fill={base === 'kardan_adam' ? color : '#ef4444'} transform="rotate(-10 39 52)" />
          </>
        )}

        {/* Bow tie detail */}
        {detail === 'papyon' && (
          <g transform="translate(32 45)">
            <polygon points="-9,-4 0,0 -9,4" fill="#e11d48" />
            <polygon points="9,-4 0,0 9,4" fill="#e11d48" />
            <circle cx="0" cy="0" r="2.6" fill="#fbbf24" />
          </g>
        )}

        {/* Head shape */}
        {base === 'robot' ? (
          <>
            <rect x="17" y="18" width="30" height="27" rx="6" fill={headFill} stroke="#475569" strokeWidth="1.2" />
            <rect x="20.5" y="24" width="23" height="14" rx="4" fill="#0f172a" />
          </>
        ) : base === 'uzayli' ? (
          <ellipse cx="32" cy="32" rx="14.5" ry="16.5" fill={headFill} stroke="rgba(15,23,42,0.18)" strokeWidth="1" />
        ) : (
          <circle cx="32" cy="32" r="15" fill={headFill} stroke="rgba(15,23,42,0.18)" strokeWidth="1" />
        )}

        {/* Face markings */}
        {base === 'penguen' && <ellipse cx="32" cy="35" rx="11" ry="10" fill="#f8fafc" />}
        {base === 'geyik' && <ellipse cx="32" cy="38" rx="9" ry="6" fill="#c68642" />}
        {base === 'ayi' && <ellipse cx="32" cy="38" rx="7" ry="5" fill="#e2e8f0" />}
        {base === 'kopek' && <ellipse cx="32" cy="38" rx="8.5" ry="5.5" fill="#e5b887" />}
        {base === 'tilki' && (
          <>
            <path d="M18,34 Q24,45 32,46 Q40,45 46,34 Q38,32 32,39 Q26,32 18,34 Z" fill="#fef3c7" />
          </>
        )}
        {base === 'panda' && (
          <>
            <ellipse cx="25.5" cy="31" rx="5" ry="4.1" fill="#0f172a" transform="rotate(-18 25.5 31)" />
            <ellipse cx="38.5" cy="31" rx="5" ry="4.1" fill="#0f172a" transform="rotate(18 38.5 31)" />
          </>
        )}
        {base === 'baykus' && (
          <>
            <circle cx="25.5" cy="31" r="6.2" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.2" />
            <circle cx="38.5" cy="31" r="6.2" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.2" />
          </>
        )}
        {base === 'tavsan' && (
          <>
            <ellipse cx="22.5" cy="36" rx="3.2" ry="1.9" fill="#fda4af" opacity="0.8" />
            <ellipse cx="41.5" cy="36" rx="3.2" ry="1.9" fill="#fda4af" opacity="0.8" />
          </>
        )}
        {base === 'kurabiye' && (
          <>
            <circle cx="22.5" cy="35.5" r="2.8" fill="#f472b6" opacity="0.7" />
            <circle cx="41.5" cy="35.5" r="2.8" fill="#f472b6" opacity="0.7" />
            <path d="M25,38 Q32,44 39,38" fill="none" stroke="#f8fafc" strokeWidth="2.1" strokeLinecap="round" />
            <circle cx="32" cy="52" r="2.2" fill="#ef4444" />
            <circle cx="32" cy="57.5" r="2.2" fill="#22c55e" />
          </>
        )}

        {/* Eyes */}
        {base === 'uzayli' ? (
          <>
            <ellipse cx="25.5" cy="31" rx="4.2" ry="5.8" fill="#0f172a" transform="rotate(-18 25.5 31)" />
            <ellipse cx="38.5" cy="31" rx="4.2" ry="5.8" fill="#0f172a" transform="rotate(18 38.5 31)" />
            <circle cx="24.5" cy="28.5" r="1.1" fill="#a7f3d0" />
            <circle cx="37.5" cy="28.5" r="1.1" fill="#a7f3d0" />
          </>
        ) : base === 'robot' ? (
          <>
            <circle cx="26.5" cy="31" r="2.8" fill="#22d3ee" />
            <circle cx="37.5" cy="31" r="2.8" fill="#22d3ee" />
            <circle cx="27.3" cy="30.2" r="0.9" fill="#ffffff" />
            <circle cx="38.3" cy="30.2" r="0.9" fill="#ffffff" />
          </>
        ) : (
          <>
            <circle cx="26" cy="31" r={base === 'baykus' ? 2.8 : 2.3} fill={base === 'panda' ? '#f8fafc' : '#0f172a'} />
            <circle cx="38" cy="31" r={base === 'baykus' ? 2.8 : 2.3} fill={base === 'panda' ? '#f8fafc' : '#0f172a'} />
            <circle cx="26.8" cy="30.2" r="0.9" fill="#ffffff" />
            <circle cx="38.8" cy="30.2" r="0.9" fill="#ffffff" />
          </>
        )}

        {/* Noses & mouths */}
        {base === 'kardan_adam' && <polygon points="32,34 45,36.5 32,39" fill="#f97316" />}
        {(base === 'penguen' || base === 'baykus') && <polygon points="28,34 36,34 32,40" fill="#f59e0b" />}
        {base === 'geyik' && <circle cx="32" cy="36" r="3.4" fill="#ef4444" />}
        {(base === 'kedi' || base === 'tavsan') && <circle cx="32" cy="36.5" r="2.1" fill="#f472b6" />}
        {base === 'tilki' && <circle cx="32" cy="37.5" r="2.5" fill="#0f172a" />}
        {base === 'panda' && <ellipse cx="32" cy="36.5" rx="2.8" ry="2" fill="#0f172a" />}
        {base === 'kopek' && (
          <>
            <ellipse cx="32" cy="36" rx="2.9" ry="2.2" fill="#0f172a" />
            <ellipse cx="33" cy="40.5" rx="2.2" ry="2.6" fill="#f472b6" />
          </>
        )}
        {base === 'ayi' && <ellipse cx="32" cy="36" rx="2.6" ry="2" fill="#0f172a" />}
        {base === 'elf' && <path d="M27,39 Q32,43 37,39" fill="none" stroke="#9a3412" strokeWidth="1.6" strokeLinecap="round" />}

        {/* Face accessories */}
        {detail === 'gunes_gozluk' && (
          <>
            <rect x="20" y="27.5" width="10.5" height="6.5" rx="2" fill="#020617" stroke="#64748b" strokeWidth="1" />
            <rect x="33.5" y="27.5" width="10.5" height="6.5" rx="2" fill="#020617" stroke="#64748b" strokeWidth="1" />
            <line x1="30.5" y1="29.5" x2="33.5" y2="29.5" stroke="#64748b" strokeWidth="1.5" />
          </>
        )}
        {detail === 'yildiz_gozluk' && (
          <>
            <polygon points="25.5,25 27,28.5 30.8,29 27.9,31.3 28.7,35 25.5,33 22.3,35 23.1,31.3 20.2,29 24,28.5" fill="#fbbf24" />
            <polygon points="38.5,25 40,28.5 43.8,29 40.9,31.3 41.7,35 38.5,33 35.3,35 36.1,31.3 33.2,29 37,28.5" fill="#fbbf24" />
            <line x1="29" y1="30" x2="35" y2="30" stroke="#f59e0b" strokeWidth="1.5" />
          </>
        )}
        {detail === 'kalp_gozluk' && (
          <>
            <path d="M25.5,35 C20,31.5 20,27 23,27 C24.5,27 25.5,28.4 25.5,29.2 C25.5,28.4 26.5,27 28,27 C31,27 31,31.5 25.5,35 Z" fill="#f43f5e" stroke="#fbbf24" strokeWidth="0.9" />
            <path d="M38.5,35 C33,31.5 33,27 36,27 C37.5,27 38.5,28.4 38.5,29.2 C38.5,28.4 39.5,27 41,27 C44,27 44,31.5 38.5,35 Z" fill="#f43f5e" stroke="#fbbf24" strokeWidth="0.9" />
            <line x1="30.5" y1="29.5" x2="33.5" y2="29.5" stroke="#fbbf24" strokeWidth="1.4" />
          </>
        )}
        {detail === 'monokl' && (
          <circle cx="38" cy="31" r="5" fill="none" stroke="#fbbf24" strokeWidth="1.8" />
        )}
        {detail === 'maske' && (
          <>
            <path d="M18,27 Q32,25 46,27 L45,35 Q38,34 32,32 Q26,34 19,35 Z" fill="#312e81" stroke="#fbbf24" strokeWidth="1.1" />
            <ellipse cx="25.5" cy="31" rx="3.4" ry="2.2" fill="#f8fafc" />
            <ellipse cx="38.5" cy="31" rx="3.4" ry="2.2" fill="#f8fafc" />
          </>
        )}
        {detail === 'biyik' && (
          <path d="M22,38 Q27,34 32,38 Q37,34 42,38 Q44,36 44.5,34.5 Q42.5,41.5 36.5,40.5 Q33.5,40 32,38.5 Q30.5,40 27.5,40.5 Q21.5,41.5 19.5,34.5 Q20,36 22,38 Z" fill="#3b2314" />
        )}

        {/* Hats */}
        {hat === 'noel' && (
          <>
            <polygon points="18,21 35,4 46,21" fill="#dc2626" />
            <rect x="16" y="18.5" width="32" height="6" rx="3" fill="#f8fafc" />
            <circle cx="36" cy="5.5" r="3.6" fill="#f8fafc" />
          </>
        )}
        {hat === 'tac_2026' && (
          <polygon points="19,21 21,9 27,16 32,7 37,16 43,9 45,21" fill="#fbbf24" stroke="#b45309" strokeWidth="1" />
        )}
        {hat === 'bere' && (
          <>
            <path d="M17,22 Q32,4 47,22 Z" fill={color} />
            <rect x="16" y="18.5" width="32" height="5" rx="2.5" fill="#f8fafc" />
            <circle cx="32" cy="8.5" r="3.8" fill="#f8fafc" />
          </>
        )}
        {hat === 'silindir' && (
          <>
            <rect x="22" y="5" width="20" height="15" rx="2" fill="#0f172a" />
            <rect x="22" y="15" width="20" height="3.2" fill="#fbbf24" />
            <rect x="15" y="18.5" width="34" height="4" rx="2" fill="#0f172a" />
          </>
        )}
        {hat === 'boynuz' && (
          <>
            <path d="M23,19 L17,7 M19,12 L13,12" stroke="#92400e" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M41,19 L47,7 M45,12 L51,12" stroke="#92400e" strokeWidth="2.8" strokeLinecap="round" />
            <circle cx="17" cy="6.5" r="2.4" fill="#fde047" />
            <circle cx="47" cy="6.5" r="2.4" fill="#fde047" />
          </>
        )}
        {hat === 'korsan' && (
          <>
            <path d="M12,22 Q32,2 52,22 L47,16 L17,16 Z" fill="#111827" stroke="#fbbf24" strokeWidth="1.2" />
            <rect x="15" y="18.5" width="34" height="4" rx="2" fill="#111827" />
            <circle cx="32" cy="14" r="2.6" fill="#f8fafc" />
          </>
        )}
        {hat === 'buyucu' && (
          <>
            <polygon points="18,20 34,3 46,20" fill="#4c1d95" />
            <rect x="13" y="18" width="38" height="4" rx="2" fill="#4c1d95" />
            <rect x="19" y="15.5" width="26" height="3" fill="#fbbf24" />
            <circle cx="32" cy="11" r="2.1" fill="#fde047" />
          </>
        )}
        {hat === 'kulaklik' && (
          <>
            <path d="M16,30 A16,16 0 0,1 48,30" fill="none" stroke="#1e293b" strokeWidth="3.5" />
            <rect x="12" y="25" width="6" height="12" rx="3" fill={color} stroke="#22d3ee" strokeWidth="1.2" />
            <rect x="46" y="25" width="6" height="12" rx="3" fill={color} stroke="#22d3ee" strokeWidth="1.2" />
          </>
        )}
        {hat === 'parti' && (
          <>
            <polygon points="22,20 35,3 44,18" fill="#ec4899" />
            <line x1="25" y1="15" x2="40" y2="12" stroke="#fbbf24" strokeWidth="2.2" />
            <line x1="29" y1="10" x2="38" y2="8" stroke="#22d3ee" strokeWidth="1.8" />
            <circle cx="35" cy="3.5" r="3" fill="#fbbf24" />
          </>
        )}
      </svg>

      {dead && (
        <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[11px] ring-2 ring-slate-600">
          💀
        </span>
      )}
      {!dead && mayor && (
        <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-[11px] shadow ring-2 ring-amber-200">
          👑
        </span>
      )}
    </div>
  );
}
