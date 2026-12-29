export function supportsVibration(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function safeVibrate(pattern: number | number[]): void {
  try {
    if (supportsVibration()) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Bazı tarayıcılar etkileşim öncesi titreşimi engeller
  }
}

export function vibrateTurnStart(): void {
  safeVibrate([100, 45, 140]);
}

export function vibrateTick(heat: number): void {
  const h = Math.max(0, Math.min(1, heat));
  const duration = Math.round(28 + h * 54);
  safeVibrate(duration);
}

export function vibrateChaos(): void {
  safeVibrate([70, 40, 70, 40, 140]);
}

export function vibrateExplosion(isVictim: boolean): void {
  if (isVictim) {
    safeVibrate([250, 60, 280, 60, 500]);
  } else {
    safeVibrate([90]);
  }
}

export function vibrateBuzzerWin(): void {
  safeVibrate([90, 35, 160]);
}

export function vibrateBuzzerUnlock(): void {
  safeVibrate([55, 35, 55]);
}

export function vibrateBuzzerWrong(): void {
  safeVibrate([220, 60, 220]);
}

export function stopVibration(): void {
  safeVibrate(0);
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

let currentWakeLock: WakeLockSentinelLike | null = null;

export async function acquireWakeLock(): Promise<void> {
  try {
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock || currentWakeLock) return;
    currentWakeLock = await nav.wakeLock.request('screen');
  } catch {
    currentWakeLock = null;
  }
}

export async function releaseWakeLock(): Promise<void> {
  try {
    if (currentWakeLock) {
      await currentWakeLock.release();
      currentWakeLock = null;
    }
  } catch {
    currentWakeLock = null;
  }
}

/**
 * Opsiyonel arka kamera LED flaş kontrolcüsü.
 * HTTPS/localhost ve destekleyen Android Chrome tarayıcılarda çalışır.
 * Desteklenmeyen cihazlarda (iOS Safari veya HTTP LAN) sessizce devre dışı kalır;
 * ekran feneri (strobe) her cihazda tam güç çalışmaya devam eder.
 */
export class TorchController {
  private stream: MediaStream | null = null;
  private track: MediaStreamTrack | null = null;
  private supported: boolean | null = null;
  private active = false;
  private pulseTimer: number | null = null;

  public isEnvironmentSupported(): boolean {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    return Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia);
  }

  public get isActive(): boolean {
    return this.active && Boolean(this.track);
  }

  public async enable(): Promise<{ ok: boolean; message?: string }> {
    if (!this.isEnvironmentSupported()) {
      return {
        ok: false,
        message: 'Kamera LED flaş sadece HTTPS üzerinde çalışır; ekran ışığı aktif!',
      };
    }

    try {
      if (!this.stream) {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      }
      const track = this.stream.getVideoTracks()[0];
      if (!track) {
        return { ok: false, message: 'Arka kamera bulunamadı.' };
      }

      const caps = track.getCapabilities?.() as unknown as { torch?: boolean } | undefined;
      if (!caps || !caps.torch) {
        this.disable();
        this.supported = false;
        return { ok: false, message: 'Bu cihaz/tarayıcı kamera flaş kontrolünü desteklemiyor.' };
      }

      this.track = track;
      this.supported = true;
      this.active = true;
      return { ok: true };
    } catch {
      this.disable();
      return { ok: false, message: 'Kamera izni verilmedi; ekran ışığı kullanılmaya devam edecek.' };
    }
  }

  public setOn(on: boolean): void {
    if (!this.active || !this.track || this.supported === false) return;
    try {
      this.track
        .applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
        .catch(() => {
          // Sessizce yoksay
        });
    } catch {
      // Sessizce yoksay
    }
  }

  public pulse(durationMs = 80): void {
    if (!this.isActive) return;
    if (this.pulseTimer !== null) {
      window.clearTimeout(this.pulseTimer);
      this.pulseTimer = null;
    }
    this.setOn(true);
    this.pulseTimer = window.setTimeout(() => {
      this.setOn(false);
      this.pulseTimer = null;
    }, durationMs);
  }

  public disable(): void {
    if (this.pulseTimer !== null) {
      window.clearTimeout(this.pulseTimer);
      this.pulseTimer = null;
    }
    if (this.track) {
      try {
        this.track
          .applyConstraints({ advanced: [{ torch: false } as MediaTrackConstraintSet] })
          .catch(() => {});
      } catch {
        // ignore
      }
      this.track.stop();
      this.track = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.active = false;
  }
}

export const torchController = new TorchController();
