import React from 'react';

function SnowSplatSvg({ variant = 0 }) {
  return (
    <svg
      className="rx-snow-svg"
      viewBox="0 0 220 220"
      style={{ transform: `rotate(${(variant % 4) * 37 - 40}deg)` }}
    >
      <defs>
        <radialGradient id="snowGrad" cx="42%" cy="38%" r="58%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
          <stop offset="68%" stopColor="#e2f3ff" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#b8e1fb" stopOpacity="0.72" />
        </radialGradient>
        <filter id="snowGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#60a5fa" floodOpacity="0.35" />
        </filter>
      </defs>
      <g filter="url(#snowGlow)" fill="url(#snowGrad)">
        <path d="M112 36c13 0 18 19 29 19 10 0 22-14 31-6 8 8-4 23 1 33 6 11 26 11 26 24 0 13-20 14-24 25-4 10 11 27 2 35-9 8-24-8-35-3-11 4-11 25-24 25-13 0-16-20-27-22-11-3-26 11-35 2-8-8 5-23 1-33-5-11-26-14-25-27 1-12 22-12 27-23 5-10-8-27 1-35 9-8 23 6 33 3 10-4 7-17 19-17z" />
        <circle cx="38" cy="64" r="10" />
        <circle cx="182" cy="52" r="8" />
        <circle cx="192" cy="148" r="11" />
        <circle cx="48" cy="164" r="9" />
        <circle cx="122" cy="196" r="7" />
        <circle cx="96" cy="24" r="6" />
      </g>
      {/* Frosty specular highlight */}
      <ellipse cx="92" cy="86" rx="22" ry="12" fill="#ffffff" opacity="0.7" transform="rotate(-18 92 86)" />
    </svg>
  );
}

function ChampagneFluteSvg({ side }) {
  return (
    <svg className={`rx-flute rx-flute-${side}`} viewBox="0 0 70 120">
      <defs>
        <linearGradient id="champGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff4b8" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <path d="M18 12 L52 12 L46 58 Q35 72 24 58 Z" fill="rgba(255,255,255,0.22)" stroke="#fff7e6" strokeWidth="2.8" />
      <path d="M22 30 L48 30 L44 56 Q35 67 26 56 Z" fill="url(#champGrad)" opacity="0.92" />
      <circle cx="31" cy="40" r="2.2" fill="#fffdf5" />
      <circle cx="39" cy="48" r="1.8" fill="#fffdf5" />
      <circle cx="35" cy="36" r="1.6" fill="#fffdf5" />
      <line x1="35" y1="66" x2="35" y2="104" stroke="#fff7e6" strokeWidth="3.2" strokeLinecap="round" />
      <ellipse cx="35" cy="106" rx="16" ry="5" fill="rgba(255,247,230,0.75)" />
    </svg>
  );
}

export default function ReactionOverlay({ reactions = [] }) {
  return (
    <div className="reaction-layer" aria-hidden="true">
      {reactions.map((rx, idx) => {
        if (rx.type === 'snow') {
          return (
            <div
              key={rx.id}
              className="rx-snow-splat"
              style={{ left: `${rx.xPct ?? 50}%`, top: `${rx.yPct ?? 42}%` }}
            >
              <SnowSplatSvg variant={idx} />
              <div className="rx-tag snow-tag">❄️ {rx.playerName} kartopu attı!</div>
            </div>
          );
        }

        if (rx.type === 'cheers') {
          return (
            <div
              key={rx.id}
              className="rx-cheers-scene"
              style={{ left: `${rx.xPct ?? 50}%`, top: `${rx.yPct ?? 44}%` }}
            >
              <div className="rx-flutes-wrap">
                <ChampagneFluteSvg side="left" />
                <span className="rx-clink-star">✨</span>
                <ChampagneFluteSvg side="right" />
              </div>
              <div className="rx-tag gold-tag">🥂 {rx.playerName} · Şerefe!</div>
            </div>
          );
        }

        if (rx.type === 'firework') {
          return (
            <div
              key={rx.id}
              className="rx-firework-scene"
              style={{ left: `${rx.xPct ?? 50}%`, top: `${rx.yPct ?? 28}%` }}
            >
              <div className="rx-firework-ring" />
              <div className="rx-tag gold-tag">🎆 {rx.playerName}</div>
            </div>
          );
        }

        if (rx.type === 'clap') {
          return (
            <div
              key={rx.id}
              className="rx-clap-burst"
              style={{ left: `${rx.xPct ?? 50}%` }}
            >
              <div className="rx-clap-hands">
                <span style={{ '--dx': '-58px', '--dy': '-18vh', '--rot': '-18deg' }}>👏</span>
                <span style={{ '--dx': '-28px', '--dy': '-28vh', '--rot': '-8deg' }}>✨</span>
                <span style={{ '--dx': '0px', '--dy': '-34vh', '--rot': '0deg' }}>👏</span>
                <span style={{ '--dx': '28px', '--dy': '-27vh', '--rot': '10deg' }}>✨</span>
                <span style={{ '--dx': '58px', '--dy': '-17vh', '--rot': '18deg' }}>👏</span>
              </div>
              <div className="rx-tag gold-tag">👏 {rx.playerName} alkışlıyor!</div>
            </div>
          );
        }

        if (rx.type === 'oneaway') {
          return (
            <div
              key={rx.id}
              className="rx-oneaway-banner"
              style={{ left: `${rx.xPct ?? 50}%` }}
            >
              🔥 {rx.playerName}: 1 KALDI! 🔥
            </div>
          );
        }

        if (rx.type === 'totem') {
          return (
            <div
              key={rx.id}
              className="rx-totem-card"
              style={{ left: `${rx.xPct ?? 50}%`, top: `${rx.yPct ?? 36}%` }}
            >
              🧲 <strong>{rx.playerName}</strong> {rx.number} sayısını çağırıyor!
            </div>
          );
        }

        if (rx.type === 'totemHit') {
          return (
            <div
              key={rx.id}
              className="rx-totem-hit"
              style={{ left: `${rx.xPct ?? 50}%`, top: `${rx.yPct ?? 30}%` }}
            >
              🔮 TOTEM TUTTU! {rx.playerName} · #{rx.number}! 🔮
            </div>
          );
        }

        if (rx.type === 'roast') {
          return (
            <div
              key={rx.id}
              className="rx-roast-bubble"
              style={{ left: `${rx.xPct ?? 50}%`, top: `${rx.yPct ?? 24}%` }}
            >
              <div className="rx-roast-head">
                <span>💬 {rx.senderName} → {rx.targetName}</span>
                {rx.isAi && <span className="rx-roast-ai">AI</span>}
              </div>
              <div className="rx-roast-text">&ldquo;{rx.text}&rdquo;</div>
            </div>
          );
        }

        return (
          <div
            key={rx.id}
            className="reaction-bubble"
            style={{ left: `${rx.xPct ?? 50}%` }}
          >
            <span className="reaction-emoji">{rx.emoji}</span>
            <span>{rx.playerName}</span>
          </div>
        );
      })}
    </div>
  );
}
