export interface YTPlayerOptions {
  height?: string | number;
  width?: string | number;
  videoId?: string;
  playerVars?: Record<string, string | number | undefined>;
  events?: {
    onReady?: (ev: { target: YTPlayerInstance }) => void;
    onStateChange?: (ev: { target: YTPlayerInstance; data: number }) => void;
    onError?: (ev: { target: YTPlayerInstance; data: number }) => void;
  };
}

export interface YTPlayerInstance {
  loadVideoById: (args: {
    videoId: string;
    startSeconds?: number;
    endSeconds?: number;
  }) => void;
  cueVideoById: (args: {
    videoId: string;
    startSeconds?: number;
    endSeconds?: number;
  }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  mute: () => void;
  unMute: () => void;
  setVolume: (volume: number) => void;
  destroy: () => void;
}

export const YT_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

interface YTGlobal {
  Player: new (element: HTMLElement | string, options: YTPlayerOptions) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTGlobal> | null = null;

export function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window mevcut değil'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (apiPromise) return apiPromise;

  apiPromise = new Promise<YTGlobal>((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube IFrame API yüklenemedi'));
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        apiPromise = null;
        reject(new Error('YouTube API betiği indirilemedi'));
      };
      document.head.appendChild(script);
    }

    window.setTimeout(() => {
      if (!window.YT?.Player) {
        apiPromise = null;
        reject(new Error('YouTube API zaman aşımına uğradı'));
      }
    }, 10000);
  });

  return apiPromise;
}

function parseTimeParam(raw: string | null): number {
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return Math.max(0, Number(raw));
  const match = raw.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
  if (!match) return 0;
  const h = Number(match[1] ?? 0);
  const m = Number(match[2] ?? 0);
  const s = Number(match[3] ?? 0);
  return h * 3600 + m * 60 + s;
}

export function extractYouTubeInfoFromUrl(
  rawUrl: string,
): { videoId: string; startSec: number } | null {
  const input = rawUrl.trim();
  if (!input) return null;

  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) {
    return { videoId: input, startSec: 0 };
  }

  try {
    const u = new URL(input.startsWith('http') ? input : `https://${input}`);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    let videoId = '';

    if (host === 'youtu.be') {
      videoId = u.pathname.replace(/^\//, '').slice(0, 11);
    } else if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      if (u.pathname === '/watch') {
        videoId = u.searchParams.get('v') ?? '';
      } else {
        const seg = u.pathname.match(/\/(?:embed|shorts|v|live)\/([a-zA-Z0-9_-]{11})/);
        if (seg) videoId = seg[1];
      }
    }

    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
    const startSec = parseTimeParam(u.searchParams.get('t') || u.searchParams.get('start'));
    return { videoId, startSec };
  } catch {
    return null;
  }
}
