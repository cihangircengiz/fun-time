// Screen Wake Lock API + silent looped video fallback for plain HTTP LAN phones.
// Note: navigator.wakeLock requires HTTPS on some browsers; the looped silent mp4
// plays seamlessly inside a user gesture to keep mobile screens awake over Wi-Fi HTTP.

const SILENT_VIDEO_DATA_URI =
  'data:video/mp4;base64,AAAAIGZ0eXBtcDQyAAAAAGlzb21tcDQyYXZjMW1wNDEAAAAIZnJlZQAAAu1tZGF0AAACrgYF//+q3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE0OCByMjYxMSAxMzIxMDcyIC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlyaWdodCAyMDAzLTIwMTUgLSBodHRwOi8vd3d3LnZpZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvbcO0aW9uczogY2FiYWM9MSByZWY9MyBkZWJsb2NrPTE6MDowIGFuYWx5c2U9MHgzOjB4MTEzIG1lPWhleCBzdWJtZT03IHBzeT0xIHBzeV9yZD0xLjAwOjAuMDAgbWl4ZWRfcmVmPTEgbWVfcmFuZ2U9MTYgY2hyb21hX21lPTEgdHJlbGxpcz0xIDh4OGRjdD0xIGNxbT0wIGRlYWR6b25lPTIxLDExIGZhc3RfcHNraXA9MSBjaHJvbWFfcXBfb2Zmc2V0PS0yIHRocmVhZHM9NiBsb29rYWhlYWRfdGhyZWFkcz0xIHNsaWNlZF90aHJlYWRzPTAgbnI9MCBkZWNpbWF0ZT0xIGludGVybGFjZWQ9MCBibHVyYXlfY29tcGF0PTAgY29uc3RyYWluZWRfaW50cmE9MCBiZnJhbWVzPTMgYl9weXJhbWlkPTIgYl9hZGFwdD0xIGJfYmlhcz0wIGRpcmVjdD0xIHdlaWdodGI9MSBvcGVuX2dvcD0wIHdlaWdodHA9MiBrZXlpbnQ9MjUwIGtleWludF9taW49MjUgc2NlbmVjdXQ9NDAgaW50cmFfcmVmcmVzaD0wIHJjX2xvb2thaGVhZD00MCByYz1jcmYgbWJ0cmVlPTEgY3JmPTIzLjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00IGlwX3JhdGlvPTEuNDAgYXE9MToxLjAwAIAAAAADZWIABAAAEwAA';

class KeepAwakeManager {
  private sentinel: WakeLockSentinel | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private enabled = false;

  public async enable(): Promise<void> {
    if (this.enabled) return;
    this.enabled = true;

    // 1. Native Wake Lock (works on localhost / HTTPS / Chrome Android flags)
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> };
      };
      if (nav.wakeLock) {
        this.sentinel = await nav.wakeLock.request('screen');
        this.sentinel.addEventListener('release', () => {
          this.sentinel = null;
        });
      }
    } catch {
      // Fallback below handles HTTP LAN
    }

    // 2. Hidden muted looped video fallback for HTTP LAN / iOS Safari
    try {
      if (!this.videoEl && typeof document !== 'undefined') {
        const video = document.createElement('video');
        video.setAttribute('playsinline', '');
        video.setAttribute('muted', '');
        video.muted = true;
        video.loop = true;
        video.src = SILENT_VIDEO_DATA_URI;
        video.style.position = 'fixed';
        video.style.width = '1px';
        video.style.height = '1px';
        video.style.opacity = '0.001';
        video.style.pointerEvents = 'none';
        video.style.top = '-10px';
        document.body.appendChild(video);
        this.videoEl = video;
      }
      if (this.videoEl) {
        await this.videoEl.play();
      }
    } catch {
      // Best-effort only
    }

    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private onVisibilityChange = () => {
    if (document.visibilityState === 'visible' && this.enabled) {
      void this.reacquire();
    }
  };

  private async reacquire(): Promise<void> {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> };
      };
      if (nav.wakeLock && !this.sentinel) {
        this.sentinel = await nav.wakeLock.request('screen');
      }
    } catch {
      // Ignore
    }
    try {
      if (this.videoEl && this.videoEl.paused) {
        await this.videoEl.play();
      }
    } catch {
      // Ignore
    }
  }

  public disable(): void {
    this.enabled = false;
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    try {
      void this.sentinel?.release();
      this.sentinel = null;
    } catch {
      // Ignore
    }
    try {
      this.videoEl?.pause();
    } catch {
      // Ignore
    }
  }
}

export const keepAwake = new KeepAwakeManager();
