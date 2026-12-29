import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cloud, Mic, MicOff, Play, RotateCcw, Sparkles, Square, Volume2, X } from 'lucide-react';
import {
  HUB_VOICE_OPTIONS,
  buildHubTtsUrl,
  getHubVoiceSettings,
  setHubVoiceSettings,
  subscribeHubVoiceSettings,
  type HubVoiceSettings,
} from '@fun-time/shared';
import { audioBus } from '../platform/audioBus.ts';

interface VoiceSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const PREVIEW_TEXT = 'Merhaba! Fun-Time parti gecesi başlıyor. İyi eğlenceler!';

export function VoiceSettingsModal({ open, onClose }: VoiceSettingsModalProps) {
  const [settings, setSettings] = useState<HubVoiceSettings>(() => getHubVoiceSettings());
  const [googleCloudReady, setGoogleCloudReady] = useState(false);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [testing, setTesting] = useState(false);
  const [previewPhase, setPreviewPhase] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [lastResult, setLastResult] = useState<{ provider: string; contentType: string; ms: number } | null>(null);
  const [testError, setTestError] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const previewSeqRef = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const stopPreview = useCallback(() => {
    previewSeqRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (objUrlRef.current) {
      URL.revokeObjectURL(objUrlRef.current);
      objUrlRef.current = null;
    }
    audioBus.release('voice-preview');
    setTesting(false);
    setPreviewPhase('idle');
  }, []);

  useEffect(() => subscribeHubVoiceSettings(setSettings), []);

  useEffect(() => {
    if (!open) {
      stopPreview();
      return;
    }
    setLoadingHealth(true);
    setTestError('');
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setGoogleCloudReady(Boolean(d?.googleCloudTtsConfigured));
      })
      .catch(() => {
        // ignore network hiccup
      })
      .finally(() => setLoadingHealth(false));

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stopPreview();
    };
  }, [open, stopPreview]);

  const update = (partial: Partial<HubVoiceSettings>) => {
    const next = setHubVoiceSettings(partial);
    setSettings(next);
  };

  const handlePreview = async (overrides?: Partial<HubVoiceSettings>) => {
    stopPreview();
    const seq = ++previewSeqRef.current;
    const effective = { ...settings, ...overrides, enabled: true };
    setTestError('');
    setTesting(true);
    setPreviewPhase('loading');
    const controller = new AbortController();
    abortRef.current = controller;
    audioBus.acquire('voice-preview', 'duck');
    const started = performance.now();
    try {
      const url = buildHubTtsUrl(PREVIEW_TEXT, effective);
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const provider = (res.headers.get('x-tts-provider') || 'google').toUpperCase();
      const contentType = res.headers.get('content-type') || 'audio/mpeg';
      const speedApplied = res.headers.get('x-tts-speed-applied') === '1';
      const blob = await res.blob();
      if (controller.signal.aborted || seq !== previewSeqRef.current) return;
      const ms = Math.round(performance.now() - started);
      setLastResult({ provider, contentType, ms });

      const objUrl = URL.createObjectURL(blob);
      objUrlRef.current = objUrl;
      const el = new Audio(objUrl);
      if (!speedApplied) {
        el.playbackRate = effective.speed;
      }
      audioRef.current = el;
      const done = () => {
        if (seq === previewSeqRef.current && audioRef.current === el) stopPreview();
      };
      el.onended = done;
      el.onerror = () => {
        if (seq === previewSeqRef.current) {
          setTestError('Ses dosyası tarayıcıda çözümlenemedi.');
          stopPreview();
        }
      };
      await el.play();
      if (seq === previewSeqRef.current) {
        setPreviewPhase('playing');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (seq !== previewSeqRef.current) return;
      const msg = err instanceof Error ? err.message : 'Bilinmeyen hata';
      setTestError(`Örnek ses oynatılamadı: ${msg}`);
      stopPreview();
    }
  };

  if (!open) return null;

  const statusText = loadingHealth
    ? 'Ses motoru kontrol ediliyor...'
    : settings.provider === 'edge'
      ? '☁️ Microsoft Edge Neural Türkçe aktif'
      : googleCloudReady
        ? '🟢 Google Cloud WaveNet stüdyo sesleri hazır'
        : '🟢 Google TTS aktif (Ücretsiz Türkçe)';

  const showMaleCloudHint =
    settings.provider === 'google' && !googleCloudReady && settings.voiceId === 'male';

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Seslendirme Ayarları"
    >
      <div
        className="ft-glass w-full max-w-lg space-y-5 rounded-3xl border border-amber-300/35 p-6 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-black text-white">
              <Volume2 className="h-5 w-5 text-amber-300" />
              Seslendirme Ayarları
            </h2>
            <p className="mt-0.5 text-xs font-semibold text-slate-300">
              Tüm oyunlarda ve yılbaşı kutlamasında tek ortak Türkçe ses ayarı
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/10 p-2 text-slate-200 transition hover:bg-white/20"
            aria-label="Kapat"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Master Toggle + Live Status */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/12 bg-white/5 px-4 py-3">
          <div className="flex items-center gap-2.5">
            {settings.enabled ? (
              <Mic className="h-5 w-5 text-emerald-300" />
            ) : (
              <MicOff className="h-5 w-5 text-slate-400" />
            )}
            <div>
              <div className="text-sm font-black text-white">Türkçe Seslendirme</div>
              <div className="text-[11px] font-semibold text-slate-300">{statusText}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => update({ enabled: !settings.enabled })}
            className={`rounded-full px-4 py-1.5 text-xs font-black transition ${
              settings.enabled
                ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
            }`}
          >
            {settings.enabled ? 'Açık' : 'Kapalı'}
          </button>
        </div>

        {/* Provider Switcher */}
        <div className="space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
            Ses Motoru
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => update({ provider: 'google' })}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-black transition ${
                settings.provider === 'google'
                  ? 'border-emerald-300/70 bg-emerald-500/25 text-emerald-100'
                  : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <Sparkles className="h-4 w-4" /> Google TTS (Varsayılan)
            </button>
            <button
              type="button"
              onClick={() => update({ provider: 'edge' })}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-black transition ${
                settings.provider === 'edge'
                  ? 'border-sky-300/70 bg-sky-500/25 text-sky-100'
                  : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <Cloud className="h-4 w-4" /> Edge Neural (Yedek)
            </button>
          </div>
        </div>

        {/* Speaker Selection */}
        <div className="space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
            Spiker Sesi
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {HUB_VOICE_OPTIONS.map((opt) => {
              const selected = settings.voiceId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ voiceId: opt.id })}
                  className={`relative flex flex-col items-start gap-1 rounded-2xl border p-3.5 text-left transition ${
                    selected
                      ? 'border-amber-300 bg-amber-400/20 shadow-[0_0_24px_rgba(251,191,36,0.18)]'
                      : 'border-white/12 bg-white/5 hover:bg-white/10'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-base font-black text-white">{opt.name}</span>
                    {selected && <CheckCircle2 className="h-4 w-4 shrink-0 text-amber-300" />}
                  </div>
                  <span className="rounded-full bg-indigo-500/30 px-2 py-0.5 text-[10px] font-extrabold text-indigo-100">
                    {opt.badge}
                  </span>
                  <div className="text-[11px] font-semibold leading-snug text-slate-300">
                    {opt.description}
                  </div>
                </button>
              );
            })}
          </div>
          {showMaleCloudHint && (
            <p className="rounded-xl border border-amber-300/30 bg-amber-500/15 px-3 py-2 text-[11px] font-semibold text-amber-100">
              Ücretsiz Google TTS tek Türkçe kadın sesi sunar. Erkek ses için <code className="font-mono">.env</code>{' '}
              dosyasına <code className="font-mono">GOOGLE_TTS_API_KEY</code> ekleyin veya <strong>Edge Neural</strong> seçin.
            </p>
          )}
        </div>

        {/* Speed Slider */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-extrabold">
            <span className="uppercase tracking-wider text-amber-300">Konuşma Hızı</span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm text-white">{settings.speed.toFixed(2)}×</span>
              {settings.speed !== 1.0 && (
                <button
                  type="button"
                  onClick={() => update({ speed: 1.0 })}
                  className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-white/20"
                >
                  <RotateCcw className="h-2.5 w-2.5" /> Sıfırla
                </button>
              )}
            </div>
          </div>
          <input
            type="range"
            min={0.85}
            max={1.25}
            step={0.05}
            value={settings.speed}
            onChange={(e) => update({ speed: Number(e.target.value) })}
            className="w-full accent-amber-400"
          />
          <div className="flex justify-between text-[10px] font-bold text-slate-400">
            <span>0.85× Yavaş</span>
            <span>1.00× Doğal</span>
            <span>1.25× Hızlı</span>
          </div>
        </div>

        {/* Test Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/12 pt-4">
          <div className="min-w-0 text-[11px] font-bold">
            {testError ? (
              <span className="text-rose-300">{testError}</span>
            ) : lastResult ? (
              <span className="text-emerald-200">
                {lastResult.provider} · MP3 · {lastResult.ms} ms
              </span>
            ) : (
              <span className="text-slate-400">Tüm oyunlar bu ayarı anında kullanır.</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {testing ? (
              <button
                type="button"
                onClick={stopPreview}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black text-white ${
                  previewPhase === 'loading'
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-rose-500 hover:bg-rose-400'
                }`}
              >
                <Square className="h-3.5 w-3.5 fill-current" />{' '}
                {previewPhase === 'loading' ? 'Hazırlanıyor...' : 'Durdur'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handlePreview()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                <Play className="h-3.5 w-3.5 fill-current" /> Örnek Dinle
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
