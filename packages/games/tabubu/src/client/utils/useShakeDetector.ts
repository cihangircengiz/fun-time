import { useEffect, useRef } from 'react';

/**
 * Lightweight phone shake detector using DeviceMotionEvent.
 * Gracefully no-ops on desktop or browsers restricting motion sensors over HTTP.
 */
export function useShakeDetector(enabled: boolean, onShake: () => void, cooldownMs = 2500): void {
  const lastShakeRef = useRef(0);
  const lastMagRef = useRef<number | null>(null);
  const cbRef = useRef(onShake);
  cbRef.current = onShake;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      return;
    }

    const handleMotion = (e: DeviceMotionEvent) => {
      const acc = e.accelerationIncludingGravity;
      if (!acc || acc.x === null || acc.y === null || acc.z === null) return;
      const mag = Math.hypot(acc.x, acc.y, acc.z);
      if (lastMagRef.current === null) {
        lastMagRef.current = mag;
        return;
      }
      const delta = Math.abs(mag - lastMagRef.current);
      lastMagRef.current = mag;

      if (delta > 19) {
        const now = Date.now();
        if (now - lastShakeRef.current >= cooldownMs) {
          lastShakeRef.current = now;
          cbRef.current();
        }
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => {
      window.removeEventListener('devicemotion', handleMotion);
      lastMagRef.current = null;
    };
  }, [enabled, cooldownMs]);
}
