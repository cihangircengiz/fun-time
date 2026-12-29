// Safe offline Turkish string & vibration helpers

export function toUpperTR(text: string): string {
  return text.toLocaleUpperCase('tr-TR');
}

export function toLowerTR(text: string): string {
  return text.toLocaleLowerCase('tr-TR');
}

export function triggerHaptic(pattern: 'correct' | 'taboo' | 'pass' | 'tick' | 'turnEnd' | 'victory'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    switch (pattern) {
      case 'correct':
        navigator.vibrate([45, 35, 65]);
        break;
      case 'taboo':
        navigator.vibrate([180, 60, 180]);
        break;
      case 'pass':
        navigator.vibrate(40);
        break;
      case 'tick':
        navigator.vibrate(25);
        break;
      case 'turnEnd':
        navigator.vibrate([140, 80, 140, 80, 220]);
        break;
      case 'victory':
        navigator.vibrate([80, 50, 80, 50, 120, 60, 260]);
        break;
    }
  } catch {
    // Ignore unsupported vibration errors
  }
}

export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins > 0) {
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }
  return `${secs}`;
}
