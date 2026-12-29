function safeVibrate(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    navigator.vibrate(pattern);
  } catch {
    // ignore vibration errors on unsupported devices
  }
}

export const haptics = {
  tap: () => safeVibrate(18),
  vote: () => safeVibrate([25, 30, 35]),
  nightTurn: () => safeVibrate([60, 40, 60]),
  blocked: () => safeVibrate([40, 40, 40, 40, 90]),
  death: () => safeVibrate([160, 60, 220]),
  mayor: () => safeVibrate([70, 35, 70, 35, 140]),
  boo: () => safeVibrate([35, 25, 85]),
  victory: () => safeVibrate([80, 40, 80, 40, 120, 40, 200]),
};
