import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';

function getNextNewYearTarget() {
  const now = new Date();
  return new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0, 0).getTime();
}

function formatRemaining(ms) {
  const clamped = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(clamped / 86400);
  const hours = Math.floor((clamped % 86400) / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const pad = (v) => String(v).padStart(2, '0');
  if (days > 0) return `${days}g ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export default function CountdownWidget({ onMidnight }) {
  const targetRef = useRef(getNextNewYearTarget());
  const firedRef = useRef(false);
  const [remaining, setRemaining] = useState(() => targetRef.current - Date.now());

  useEffect(() => {
    const id = setInterval(() => {
      const diff = targetRef.current - Date.now();
      setRemaining(diff);
      if (diff <= 0 && !firedRef.current) {
        firedRef.current = true;
        onMidnight?.();
      }
    }, 500);
    return () => clearInterval(id);
  }, [onMidnight]);

  const targetYear = new Date(targetRef.current).getFullYear();

  return (
    <div className="countdown-pill" title={`${targetYear} Yılbaşına Kalan Süre`}>
      <Sparkles size={16} color="#f4c66a" />
      <div>
        <div className="countdown-label">{targetYear}&apos;e Kalan</div>
        <div className="countdown-time">
          {remaining <= 0 ? 'MUTLU YILLAR!' : formatRemaining(remaining)}
        </div>
      </div>
    </div>
  );
}
