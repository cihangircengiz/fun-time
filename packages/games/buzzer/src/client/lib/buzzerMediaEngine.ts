import type { BuzzerMelodyNote, BuzzerQuestionPublic } from '../../shared/types';
import {
  YT_STATE,
  loadYouTubeIframeApi,
  type YTPlayerInstance,
} from './youtubePlayer';

export interface MediaPlaybackState {
  playing: boolean;
  progress: number;
  fallbackActive: boolean;
  autoplayBlocked?: boolean;
  youtubeError?: string;
  artworkUrl?: string;
  sourceLabel?: string;
  mode: 'preview' | 'youtube' | 'audio' | 'melody' | 'tts' | 'text' | 'idle';
  debugLogs?: string[];
}

const YT_STATE_NAME: Record<number, string> = {
  [-1]: 'UNSTARTED',
  0: 'ENDED',
  1: 'PLAYING',
  2: 'PAUSED',
  3: 'BUFFERING',
  5: 'CUED',
};

const YT_ERROR_DESC: Record<number, string> = {
  2: 'Geçersiz parametre / videoId',
  5: 'HTML5 oynatıcı hatası',
  100: 'Video bulunamadı veya silinmiş/gizli',
  101: 'Sahibi gömmeyi (embed) kapatmış',
  150: 'Sahibi gömmeyi (embed) kapatmış',
  153: 'Referer/Origin güvenlik hatası (153)',
};

const MEDIA_ERROR_NAME: Record<number, string> = {
  1: 'MEDIA_ERR_ABORTED',
  2: 'MEDIA_ERR_NETWORK',
  3: 'MEDIA_ERR_DECODE',
  4: 'MEDIA_ERR_SRC_NOT_SUPPORTED',
};

type StateListener = (state: MediaPlaybackState) => void;

const DEFAULT_INTRO_SEC = 6.5;
const DEFAULT_CLIP_LEN_SEC = 28;

let globalDuckListener: ((active: boolean) => void) | null = null;
let lastNotifiedPlaying = false;

export function setBuzzerDuckListener(fn: ((active: boolean) => void) | null): void {
  globalDuckListener = fn;
  if (!fn && lastNotifiedPlaying) {
    lastNotifiedPlaying = false;
  }
}

export class BuzzerMediaEngine {
  private ytContainer: HTMLElement | null = null;
  private ytPlayer: YTPlayerInstance | null = null;
  private ytReady = false;
  private ytInitPromise: Promise<YTPlayerInstance | null> | null = null;
  private ytCandidateIds: string[] = [];
  private ytCandidateIdx = 0;
  private ytStartSec = 0;
  private ytIntroSec = DEFAULT_INTRO_SEC;
  private ytEndSec = DEFAULT_CLIP_LEN_SEC;
  private ytIntroStopArmed = false;
  private ytInitTimer: number | null = null;
  private ytLoadTimer: number | null = null;
  private ytAutoplayTimer: number | null = null;
  private muted = false;

  private audioEl: HTMLAudioElement | null = null;
  private audioIntroStopArmed = false;
  private audioIntroSec = DEFAULT_INTRO_SEC;
  private ctx: AudioContext | null = null;
  private activeOscs: OscillatorNode[] = [];
  private progressTimer: number | null = null;
  private stopTimer: number | null = null;
  private listener: StateListener | null = null;
  private currentQuestion: BuzzerQuestionPublic | null = null;

  private activeMode: MediaPlaybackState['mode'] = 'idle';
  private fallbackActive = false;
  private autoplayBlocked = false;
  private youtubeError = '';
  private artworkUrl = '';
  private sourceLabel = '';
  private playing = false;
  private progress = 0;

  private melodyNotes: BuzzerMelodyNote[] = [];
  private melodyTotalSec = 0;
  private melodyOffsetSec = 0;
  private melodyStartedAtMs = 0;
  private loadSeq = 0;
  private debugLogs: string[] = [];

  private log(level: 'info' | 'warn' | 'error', msg: string): void {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}.${String(now.getMilliseconds()).padStart(3, '0')}`;
    const line = `[${ts}] ${msg}`;
    this.debugLogs = [...this.debugLogs.slice(-24), line];
    if (level === 'error') console.error('[BuzzerMedia]', line);
    else if (level === 'warn') console.warn('[BuzzerMedia]', line);
    else console.info('[BuzzerMedia]', line);
    this.emit();
  }

  public attachYouTubeContainer(el: HTMLElement | null): void {
    if (this.ytContainer === el) return;
    this.ytContainer = el;
    if (!el) {
      this.destroyYouTubePlayer();
      return;
    }
    this.ensureYouTubePlayer().catch(() => {});
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.audioEl) {
      this.audioEl.muted = muted;
    }
    if (this.ytPlayer && this.ytReady) {
      try {
        if (muted) {
          this.ytPlayer.mute();
          this.ytPlayer.pauseVideo();
        } else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(100);
        }
      } catch {
        // ignore
      }
    }
    if (muted) {
      this.pause();
    }
  }

  private destroyYouTubePlayer(): void {
    this.clearYtTimers();
    if (this.ytPlayer) {
      try {
        this.ytPlayer.destroy();
      } catch {
        // ignore
      }
      this.ytPlayer = null;
    }
    this.ytReady = false;
    this.ytInitPromise = null;
  }

  private ensureYouTubePlayer(): Promise<YTPlayerInstance | null> {
    if (this.ytPlayer && this.ytReady) return Promise.resolve(this.ytPlayer);
    if (this.ytInitPromise) return this.ytInitPromise;
    if (!this.ytContainer) {
      this.log('warn', '[YT] ytContainer DOM elementi yok (null)');
      return Promise.resolve(null);
    }

    const mountEl = this.ytContainer;
    this.log('info', `[YT] IFrame API yükleniyor... origin=${window.location.origin}`);
    this.ytInitPromise = loadYouTubeIframeApi()
      .then((YT) => {
        this.log('info', '[YT] IFrame API yüklendi, iframe oluşturuluyor');
        return new Promise<YTPlayerInstance | null>((resolve) => {
          // Error 153 kesin çözümü: iframe'i referrerpolicy ile önceden oluşturup
          // youtube.com (YouTube Premium oturumu destekli) üzerinden YT.Player'a bağla!
          const iframe = document.createElement('iframe');
          iframe.id = `yt-buzzer-player-${Date.now()}`;
          iframe.width = '100%';
          iframe.height = '100%';
          iframe.title = 'YouTube Buzzer Oynatıcı';
          iframe.setAttribute('frameborder', '0');
          iframe.referrerPolicy = 'strict-origin-when-cross-origin';
          iframe.allow =
            'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
          iframe.allowFullscreen = true;

          const params = new URLSearchParams({
            enablejsapi: '1',
            autoplay: '0',
            controls: '1',
            rel: '0',
            playsinline: '1',
            modestbranding: '1',
            iv_load_policy: '3',
            origin: window.location.origin,
          });
          iframe.src = `https://www.youtube.com/embed/7pbOfkCd5GM?${params.toString()}`;

          mountEl.innerHTML = '';
          mountEl.appendChild(iframe);

          const player = new YT.Player(iframe, {
            events: {
              onReady: (ev) => {
                if (this.ytInitTimer !== null) {
                  window.clearTimeout(this.ytInitTimer);
                  this.ytInitTimer = null;
                }
                this.ytPlayer = ev.target;
                this.ytReady = true;
                this.log('info', '[YT] Player onReady tetiklendi');
                try {
                  if (this.muted) ev.target.mute();
                  else {
                    ev.target.unMute();
                    ev.target.setVolume(100);
                  }
                } catch {
                  // ignore
                }
                resolve(ev.target);
              },
              onStateChange: (ev) => {
                const stName = YT_STATE_NAME[ev.data] ?? String(ev.data);
                this.log('info', `[YT] onStateChange -> ${stName} (${ev.data}) [mode=${this.activeMode}]`);
                if (this.activeMode !== 'youtube') return;
                if (ev.data === YT_STATE.PLAYING) {
                  this.clearYtTimers();
                  this.playing = true;
                  this.autoplayBlocked = false;
                  this.startYtProgressPoll();
                  this.emit();
                } else if (ev.data === YT_STATE.PAUSED) {
                  this.playing = false;
                  this.clearPlaybackTimers();
                  this.emit();
                } else if (ev.data === YT_STATE.ENDED) {
                  this.playing = false;
                  this.progress = 1;
                  this.clearPlaybackTimers();
                  this.emit();
                }
              },
              onError: (ev) => {
                const code = ev.data;
                const desc = YT_ERROR_DESC[code] ?? 'Bilinmeyen hata';
                const curVid = this.ytCandidateIds[this.ytCandidateIdx] ?? '?';
                this.log('error', `[YT] onError code=${code} (${desc}) videoId=${curVid} [mode=${this.activeMode}]`);
                if (this.activeMode !== 'youtube') return;
                this.clearYtTimers();
                this.youtubeError =
                  code === 101 || code === 150
                    ? `YouTube gömme kısıtı (${code})`
                    : `YouTube hata kodu ${code}`;
                this.tryNextYouTubeCandidateOrFallback(this.loadSeq);
              },
            },
          });

          this.ytPlayer = player;
          if (this.ytInitTimer !== null) window.clearTimeout(this.ytInitTimer);
          this.ytInitTimer = window.setTimeout(() => {
            this.ytInitTimer = null;
            if (!this.ytReady) {
              this.log('error', '[YT] ensureYouTubePlayer 8000ms zaman aşımı! onReady hiç gelmedi.');
              this.ytInitPromise = null;
              resolve(null);
            }
          }, 8000);
        });
      })
      .catch((err) => {
        this.log('error', `[YT] IFrame API yükleme hatası: ${err instanceof Error ? err.message : String(err)}`);
        this.ytInitPromise = null;
        return null;
      });

    return this.ytInitPromise;
  }

  private clearYtTimers(): void {
    if (this.ytInitTimer !== null) {
      window.clearTimeout(this.ytInitTimer);
      this.ytInitTimer = null;
    }
    if (this.ytLoadTimer !== null) {
      window.clearTimeout(this.ytLoadTimer);
      this.ytLoadTimer = null;
    }
    if (this.ytAutoplayTimer !== null) {
      window.clearTimeout(this.ytAutoplayTimer);
      this.ytAutoplayTimer = null;
    }
  }

  private startYtProgressPoll(): void {
    this.clearPlaybackTimers();
    this.progressTimer = window.setInterval(() => {
      if (!this.ytPlayer || !this.ytReady || this.activeMode !== 'youtube') return;
      try {
        const cur = this.ytPlayer.getCurrentTime();
        const span = Math.max(1, this.ytEndSec - this.ytStartSec);
        this.progress = Math.max(0, Math.min(1, (cur - this.ytStartSec) / span));

        if (this.ytIntroStopArmed && cur >= this.ytStartSec + this.ytIntroSec) {
          this.ytIntroStopArmed = false;
          this.ytPlayer.pauseVideo();
          this.playing = false;
          this.clearPlaybackTimers();
        }
        this.emit();
      } catch {
        // ignore transient iframe read error
      }
    }, 120);
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private emit(): void {
    if (this.playing !== lastNotifiedPlaying) {
      lastNotifiedPlaying = this.playing;
      try {
        globalDuckListener?.(this.playing);
      } catch {
        // ignore
      }
    }
    this.listener?.({
      playing: this.playing,
      progress: Number(Math.max(0, Math.min(1, this.progress)).toFixed(3)),
      fallbackActive: this.fallbackActive,
      autoplayBlocked: this.autoplayBlocked,
      youtubeError: this.youtubeError || undefined,
      artworkUrl: this.artworkUrl || undefined,
      sourceLabel: this.sourceLabel || undefined,
      mode: this.activeMode,
      debugLogs: this.debugLogs,
    });
  }

  private clearPlaybackTimers(): void {
    if (this.progressTimer !== null) {
      window.clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
    if (this.stopTimer !== null) {
      window.clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
  }

  private stopOscillators(): void {
    for (const osc of this.activeOscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeOscs = [];
  }

  private stopAudioElement(): void {
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.onended = null;
        this.audioEl.onerror = null;
        this.audioEl.ontimeupdate = null;
        this.audioEl.src = '';
      } catch {
        // ignore
      }
      this.audioEl = null;
    }
    this.audioIntroStopArmed = false;
  }

  private stopSpeech(): void {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  }

  public stop(): void {
    this.loadSeq += 1;
    this.clearYtTimers();
    this.clearPlaybackTimers();
    this.stopOscillators();
    this.stopAudioElement();
    this.stopSpeech();
    if (this.ytPlayer && this.ytReady) {
      try {
        this.ytPlayer.pauseVideo();
      } catch {
        // ignore
      }
    }
    this.playing = false;
    this.progress = 0;
    this.melodyOffsetSec = 0;
    this.autoplayBlocked = false;
    this.ytIntroStopArmed = false;
    this.emit();
  }

  public async loadAndPlayIntro(
    question: BuzzerQuestionPublic,
    onUpdate: StateListener,
  ): Promise<void> {
    this.stop();
    const mySeq = this.loadSeq;
    this.currentQuestion = question;
    this.listener = onUpdate;
    this.fallbackActive = false;
    this.autoplayBlocked = false;
    this.youtubeError = '';
    this.artworkUrl = '';
    this.sourceLabel = '';
    this.progress = 0;
    this.melodyOffsetSec = 0;
    this.debugLogs = [];
    this.log(
      'info',
      `Soru yüklendi: id=${question.id} type=${question.type} musicQuery=${question.musicQuery ?? 'YOK'} youtubeId=${question.youtubeId ?? 'YOK'} backups=${(question.backupYoutubeIds ?? []).join(',') || 'YOK'}`,
    );

    // 1. ÖNCELİK: Resmi 30 sn Stüdyo Müzik Önizleme (iTunes TR / Deezer — sıfır reklam, sıfır Error 150!)
    if (question.musicQuery) {
      const started = await this.tryStartMusicPreview(
        question.musicQuery,
        question.youtubeIntroSec ?? DEFAULT_INTRO_SEC,
        mySeq,
      );
      if (mySeq !== this.loadSeq) return;
      if (started) return;
      this.log('warn', '[Preview] Stüdyo önizleme başarısız -> YouTube/Fallback deneniyor');
    }

    // 2. ÖNCELİK: Gerçek YouTube Klibi (Film replikleri, dizi jenerikleri veya müzik yedeği)
    if (question.youtubeId) {
      const ok = await this.startYouTubePlayback(question, mySeq, true);
      if (mySeq !== this.loadSeq) return;
      if (ok) return;
      this.log('warn', '[YT] startYouTubePlayback false döndü -> Fallback');
    }

    await this.startFallbackChain(mySeq, question);
  }

  private async tryStartMusicPreview(
    query: string,
    introSec: number,
    mySeq: number,
  ): Promise<boolean> {
    const endpoint = `/api/music-preview?q=${encodeURIComponent(query)}`;
    this.log('info', `[Preview] İstek: ${endpoint}`);
    try {
      const r = await fetch(endpoint);
      if (mySeq !== this.loadSeq) return false;
      if (!r.ok) {
        let errBody = '';
        try {
          errBody = await r.text();
        } catch {
          // ignore
        }
        this.log('warn', `[Preview] HTTP ${r.status} yanıtı: ${errBody.slice(0, 140)}`);
        return false;
      }
      const data = (await r.json()) as {
        ok: boolean;
        previewUrl?: string;
        artworkUrl?: string;
        source?: 'itunes' | 'deezer';
        error?: string;
      };
      if (!data.ok || !data.previewUrl || mySeq !== this.loadSeq) {
        this.log('warn', `[Preview] JSON ok=false veya previewUrl yok: ${data.error ?? 'bilinmiyor'}`);
        return false;
      }

      this.log('info', `[Preview] Bulundu (${data.source ?? 'itunes'}): ${data.previewUrl.slice(0, 72)}...`);
      this.artworkUrl = data.artworkUrl ?? '';
      this.sourceLabel = data.source === 'deezer' ? 'Deezer 30sn Stüdyo' : 'Apple Music 30sn Stüdyo';
      return await this.tryStartAudioElement(data.previewUrl, mySeq, true, introSec, 'preview');
    } catch (err) {
      this.log('error', `[Preview] Fetch hatası: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  private async startYouTubePlayback(
    question: BuzzerQuestionPublic,
    mySeq: number,
    isIntro: boolean,
  ): Promise<boolean> {
    if (!question.youtubeId) return false;
    const ids = [question.youtubeId, ...(question.backupYoutubeIds ?? [])].filter(Boolean);
    this.ytCandidateIds = ids;
    this.ytCandidateIdx = 0;
    this.ytStartSec = Math.max(0, question.youtubeStartSec ?? 0);
    this.ytIntroSec = Math.max(3, question.youtubeIntroSec ?? DEFAULT_INTRO_SEC);
    this.ytEndSec = Math.max(
      this.ytStartSec + this.ytIntroSec + 6,
      question.youtubeEndSec ?? this.ytStartSec + DEFAULT_CLIP_LEN_SEC,
    );
    this.ytIntroStopArmed = isIntro;
    this.activeMode = 'youtube';
    this.sourceLabel = 'YouTube Canlı';
    this.emit();

    const player = await this.ensureYouTubePlayer();
    if (mySeq !== this.loadSeq) return false;
    if (!player) {
      this.fallbackActive = true;
      return false;
    }
    this.loadCurrentYouTubeCandidate(mySeq);
    return true;
  }

  private loadCurrentYouTubeCandidate(mySeq: number): void {
    if (mySeq !== this.loadSeq || !this.ytPlayer || !this.ytReady) return;
    const videoId = this.ytCandidateIds[this.ytCandidateIdx];
    if (!videoId) {
      this.fallbackActive = true;
      if (this.currentQuestion) {
        this.startFallbackChain(mySeq, this.currentQuestion);
      }
      return;
    }

    this.clearYtTimers();
    this.activeMode = 'youtube';
    this.autoplayBlocked = false;

    try {
      this.log(
        'info',
        `[YT] loadVideoById(${videoId}, start=${this.ytStartSec}s, end=${this.ytEndSec}s) [aday ${this.ytCandidateIdx + 1}/${this.ytCandidateIds.length}]`,
      );
      if (this.muted) this.ytPlayer.mute();
      else {
        this.ytPlayer.unMute();
        this.ytPlayer.setVolume(100);
      }
      this.ytPlayer.loadVideoById({
        videoId,
        startSeconds: this.ytStartSec,
        endSeconds: this.ytEndSec,
      });
    } catch (err) {
      this.log('error', `[YT] loadVideoById istisnası: ${err instanceof Error ? err.message : String(err)}`);
      this.tryNextYouTubeCandidateOrFallback(mySeq);
      return;
    }

    this.ytAutoplayTimer = window.setTimeout(() => {
      if (mySeq !== this.loadSeq || !this.ytPlayer || this.activeMode !== 'youtube') return;
      try {
        const st = this.ytPlayer.getPlayerState();
        this.log('info', `[YT] 2.4s kontrolü: playerState=${YT_STATE_NAME[st] ?? st} (${st})`);
        if (st === YT_STATE.UNSTARTED || st === YT_STATE.CUED) {
          this.autoplayBlocked = true;
          this.emit();
        }
      } catch {
        // ignore
      }
    }, 2400);

    this.ytLoadTimer = window.setTimeout(() => {
      if (mySeq !== this.loadSeq || this.activeMode !== 'youtube') return;
      if (!this.playing && !this.autoplayBlocked) {
        let stLabel = '?';
        try {
          const st = this.ytPlayer?.getPlayerState();
          if (typeof st === 'number') stLabel = `${YT_STATE_NAME[st] ?? st} (${st})`;
        } catch {
          // ignore
        }
        this.log('warn', `[YT] 6s yükleme zaman aşımı (videoId=${videoId}, state=${stLabel}) -> sonraki aday/fallback`);
        this.tryNextYouTubeCandidateOrFallback(mySeq);
      }
    }, 6000);
  }

  private tryNextYouTubeCandidateOrFallback(mySeq: number): void {
    if (mySeq !== this.loadSeq) return;
    this.ytCandidateIdx += 1;
    if (this.ytCandidateIdx < this.ytCandidateIds.length) {
      this.loadCurrentYouTubeCandidate(mySeq);
      return;
    }
    this.fallbackActive = true;
    this.autoplayBlocked = false;
    if (this.currentQuestion) {
      this.startFallbackChain(mySeq, this.currentQuestion);
    } else {
      this.activeMode = 'text';
      this.playing = false;
      this.emit();
    }
  }

  private async startFallbackChain(
    mySeq: number,
    question: BuzzerQuestionPublic,
  ): Promise<void> {
    if (question.audioUrl) {
      const started = await this.tryStartAudioElement(
        question.audioUrl,
        mySeq,
        true,
        DEFAULT_INTRO_SEC,
        'audio',
      );
      if (mySeq !== this.loadSeq) return;
      if (started) return;
      this.fallbackActive = true;
    }

    if (question.melody && question.melody.length > 0) {
      this.activeMode = 'melody';
      this.melodyNotes = question.melody;
      this.melodyTotalSec = question.melody.reduce(
        (sum, n) => sum + n.dur + (n.gap ?? 0.04),
        0,
      );
      this.startMelody(0, true);
      return;
    }

    this.activeMode = 'text';
    this.playing = false;
    this.progress = 0;
    this.fallbackActive = true;
    this.log('warn', '[Fallback] Alternatif moda (metin/sessiz) düşüldü');
    this.emit();
  }

  private tryStartAudioElement(
    url: string,
    mySeq: number,
    isIntro: boolean,
    introSec: number,
    mode: 'preview' | 'audio',
  ): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      const audio = new Audio();
      audio.preload = 'auto';
      audio.muted = this.muted;
      audio.src = url;
      this.audioEl = audio;
      this.audioIntroSec = introSec;
      this.audioIntroStopArmed = isIntro;

      const failTimer = window.setTimeout(() => {
        if (!settled) {
          this.log('warn', `[Audio] 5000ms oncanplay zaman aşımı (readyState=${audio.readyState}, networkState=${audio.networkState})`);
          this.stopAudioElement();
          done(false);
        }
      }, 5000);

      audio.onerror = () => {
        window.clearTimeout(failTimer);
        const code = audio.error?.code ?? 0;
        const name = MEDIA_ERROR_NAME[code] ?? `CODE_${code}`;
        const msg = audio.error?.message || 'detay yok';
        this.log('error', `[Audio] onerror: ${name} (${code}) - ${msg}`);
        this.stopAudioElement();
        done(false);
      };

      audio.oncanplay = () => {
        if (mySeq !== this.loadSeq) {
          window.clearTimeout(failTimer);
          this.stopAudioElement();
          done(false);
          return;
        }
        window.clearTimeout(failTimer);
        audio.oncanplay = null;
        this.activeMode = mode;
        this.log('info', `[Audio] oncanplay hazır (duration=${Number.isFinite(audio.duration) ? audio.duration.toFixed(1) : '?'}s)`);

        audio.ontimeupdate = () => {
          if (audio.duration && Number.isFinite(audio.duration)) {
            this.progress = audio.currentTime / audio.duration;
          }
          if (this.audioIntroStopArmed && audio.currentTime >= this.audioIntroSec) {
            this.audioIntroStopArmed = false;
            audio.pause();
            this.playing = false;
          }
          this.emit();
        };

        audio.onended = () => {
          this.playing = false;
          this.progress = 1;
          this.audioIntroStopArmed = false;
          this.emit();
        };

        audio
          .play()
          .then(() => {
            this.playing = true;
            this.autoplayBlocked = false;
            this.log('info', '[Audio] Çalma başladı!');
            this.emit();
            done(true);
          })
          .catch((err) => {
            // Tarayıcı autoplay engellediyse çökme, başlatma butonu göster
            this.playing = false;
            this.autoplayBlocked = true;
            this.log('warn', `[Audio] play() engellendi: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`);
            this.emit();
            done(true);
          });
      };

      audio.load();
    });
  }

  private startMelody(offsetSec: number, isIntro: boolean): void {
    const ctx = this.ensureAudioContext();
    if (!ctx || this.melodyNotes.length === 0) {
      this.activeMode = 'text';
      this.playing = false;
      this.emit();
      return;
    }

    this.clearPlaybackTimers();
    this.stopOscillators();

    this.activeMode = 'melody';
    this.melodyOffsetSec = Math.max(0, Math.min(this.melodyTotalSec, offsetSec));
    this.melodyStartedAtMs = Date.now();
    this.playing = true;

    const now = ctx.currentTime + 0.03;
    let cursorSec = 0;

    for (const note of this.melodyNotes) {
      const noteStep = note.dur + (note.gap ?? 0.04);
      const noteEnd = cursorSec + note.dur;
      if (noteEnd <= this.melodyOffsetSec) {
        cursorSec += noteStep;
        continue;
      }
      const relStart = Math.max(0, cursorSec - this.melodyOffsetSec);
      const playDur = Math.max(0.04, noteEnd - Math.max(cursorSec, this.melodyOffsetSec));
      const startTime = now + relStart;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.wave ?? 'triangle';
      osc.frequency.setValueAtTime(note.freq, startTime);
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.2, startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + playDur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + playDur + 0.03);
      this.activeOscs.push(osc);
      cursorSec += noteStep;
    }

    const remainingSec = Math.max(0.1, this.melodyTotalSec - this.melodyOffsetSec);
    this.progressTimer = window.setInterval(() => {
      if (!this.playing) return;
      const elapsedSec = (Date.now() - this.melodyStartedAtMs) / 1000;
      this.progress = Math.min(
        1,
        (this.melodyOffsetSec + elapsedSec) / Math.max(0.2, this.melodyTotalSec),
      );
      this.emit();
    }, 100);

    this.stopTimer = window.setTimeout(
      () => {
        if (!this.playing) return;
        if (isIntro && remainingSec * 1000 > 3800) {
          this.pause();
        } else {
          this.clearPlaybackTimers();
          this.stopOscillators();
          this.playing = false;
          this.progress = 1;
          this.melodyOffsetSec = 0;
          this.emit();
        }
      },
      isIntro ? Math.min(remainingSec * 1000, 3500) : Math.round(remainingSec * 1000 + 80),
    );
    this.emit();
  }

  public pause(): void {
    this.clearPlaybackTimers();
    this.clearYtTimers();
    if (this.activeMode === 'youtube' && this.ytPlayer && this.ytReady) {
      try {
        this.ytPlayer.pauseVideo();
      } catch {
        // ignore
      }
    } else if ((this.activeMode === 'preview' || this.activeMode === 'audio') && this.audioEl) {
      this.audioEl.pause();
    } else if (this.activeMode === 'melody') {
      const elapsedSec = this.playing ? (Date.now() - this.melodyStartedAtMs) / 1000 : 0;
      this.melodyOffsetSec = Math.min(this.melodyTotalSec, this.melodyOffsetSec + elapsedSec);
      this.stopOscillators();
    } else if (this.activeMode === 'tts') {
      this.stopSpeech();
    }
    this.playing = false;
    this.emit();
  }

  public resume(): void {
    if (!this.currentQuestion) return;
    if ((this.activeMode === 'preview' || this.activeMode === 'audio') && this.audioEl) {
      this.audioIntroStopArmed = false;
      this.autoplayBlocked = false;
      if (this.audioEl.ended || this.progress >= 0.99) {
        this.audioEl.currentTime = 0;
      }
      this.audioEl.muted = this.muted;
      this.audioEl
        .play()
        .then(() => {
          this.playing = true;
          this.emit();
        })
        .catch(() => {});
      return;
    }

    if (this.activeMode === 'youtube' && this.ytPlayer && this.ytReady) {
      this.ytIntroStopArmed = false;
      this.autoplayBlocked = false;
      try {
        if (this.muted) this.ytPlayer.mute();
        else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(100);
        }
        this.ytPlayer.playVideo();
      } catch {
        // ignore
      }
      return;
    }

    if (this.activeMode === 'melody') {
      this.startMelody(this.progress >= 0.98 ? 0 : this.melodyOffsetSec, false);
    }
  }

  public playFull(): void {
    if (!this.currentQuestion) return;
    if ((this.activeMode === 'preview' || this.activeMode === 'audio') && this.audioEl) {
      this.audioIntroStopArmed = false;
      this.autoplayBlocked = false;
      this.audioEl.currentTime = 0;
      this.audioEl.muted = this.muted;
      this.audioEl
        .play()
        .then(() => {
          this.playing = true;
          this.emit();
        })
        .catch(() => {});
      return;
    }
    if (this.activeMode === 'youtube' && this.ytPlayer && this.ytReady) {
      this.ytIntroStopArmed = false;
      this.autoplayBlocked = false;
      try {
        this.ytPlayer.seekTo(this.ytStartSec, true);
        if (!this.muted) {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(100);
        }
        this.ytPlayer.playVideo();
      } catch {
        // ignore
      }
      return;
    }
    if (this.currentQuestion.melody && this.currentQuestion.melody.length > 0) {
      this.startMelody(0, false);
    }
  }

  /** Cevap açıldığında moderatör "YouTube Klibini İzle" derse gerçek videoyu başlatır */
  public async playRevealYouTube(): Promise<void> {
    if (!this.currentQuestion?.youtubeId) return;
    this.stopAudioElement();
    this.loadSeq += 1;
    const mySeq = this.loadSeq;
    await this.startYouTubePlayback(this.currentQuestion, mySeq, false);
  }
}
