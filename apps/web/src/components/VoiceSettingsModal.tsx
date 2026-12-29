import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cloud, Cpu, Mic, MicOff, Play, RotateCcw, Square, Volume2, X } from 'lucide-react';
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

interface HealthPiperStatus {
  installed: boolean;
  binaryFound: boolean;
  voices: { cem: boolean; antalia: boolean };
}

const PREVIEW_TEXT = 'Merhaba! Fun-Time parti gecesi başlıyor. İyi eğlenceler!';

export function VoiceSettingsModal({ open, onClose }: VoiceSettingsModalProps) {
  const [settings, setSettings] = useState<HubVoiceSettings>(() => getHubVoiceSettings());
  const [piperStatus, setPiperStatus] = useState<HealthPiperStatus | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [testing, setTesting] = useState(false);
  const [lastResult, setLastResult] = useState<{ provider: string; contentType: string; ms: number } | null>(null);
  const [testError, setTestError] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const stopPreview = () => {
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
  };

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
        if (d?.piper) setPiperStatus(d.piper as HealthPiperStatus);
      })
      .catch(() => {
        // ignore network hiccup
      })
      .finally(() => setLoadingHealth(false));

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stopPreview();
    };
  }, [open, onClose]);

  const update = (partial: Partial<HubVoiceSettings>) => {
    const next = setHubVoiceSettings(partial);
    setSettings(next);
  };

  const handlePreview = async (overrides?: Partial<HubVoiceSettings>) => {
    stopPreview();
    setTestError('');
    setTesting(true);
    const controller = new AbortController();
    abortRef.current = controller;
    audioBus.acquire('voice-preview', 'duck');
    const started = performance.now();
    try {
      const url = buildHubTtsUrl(PREVIEW_TEXT, { ...settings, ...overrides, enabled: true });
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const provider = (res.headers.get('x-tts-provider') || 'piper').toUpperCase();
      const contentType = res.headers.get('content-type') || 'audio/wav';
      const blob = await res.blob();
      if (controller.signal.aborted) return;
      const ms = Math.round(performance.now() - started);
      setLastResult({ provider, contentType, ms });

      const objUrl = URL.createObjectURL(blob);
      objUrlRef.current = objUrl;
      const el = new Audio(objUrl);
      audioRef.current = el;
      const done = () => {
        if (audioRef.current === el) stopPreview();
      };
      el.onended = done;
      el.onerror = done;
      await el.play();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setTestError('Örnek ses oynatılamadı. Sunucu durumunu kontrol edin.');
      stopPreview();
    }
  };

  if (!open) return null;

  const piperReady = Boolean(piperStatus?.installed);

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
              Tüm oyunlarda ve ödül töreninde tek ortak Türkçe spiker ayarı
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
              <div className="text-[11px] font-semibold text-slate-300">
                {loadingHealth
                  ? 'Motor durumu kontrol ediliyor...'
                  : piperReady
                    ? '🟢 Piper yerel motor hazır'
                    : '⚠️ Piper eksik · Edge Neural yedek kullanılıyor'}
              </div>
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

        {/* Speaker Selection */}
        <div className="space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
            Spiker Sesi
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {HUB_VOICE_OPTIONS.map((opt) => {
              const selected = settings.voiceId === opt.id;
              const installed = piperStatus ? piperStatus.voices[opt.id] : true;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    update({ voiceId: opt.id });
                  }}
                  className={`relative flex flex-col items-start gap-1 rounded-2xl border p-3.5 text-left transition ${
                    selected
                      ? 'border-amber-300 bg-amber-400/20 shadow-[0_0_24px_rgba(251,191,36,0.18)]'
                      : 'border-white/12 bg-white/5 hover:bg-white/10'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-base font-black text-white">
                      {opt.name}{' '}
                      <span className="text-xs font-bold text-slate-300">({opt.genderLabel})</span>
                    </span>
                    {selected && <CheckCircle2 className="h-4 w-4 shrink-0 text-amber-300" />}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-indigo-500/30 px-2 py-0.5 text-[10px] font-extrabold text-indigo-100">
                      {opt.sampleRateLabel}
                    </span>
                    {!installed && (
                      <span className="rounded-full bg-amber-500/25 px-2 py-0.5 text-[10px] font-extrabold text-amber-200">
                        İndirilmemiş
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-semibold leading-snug text-slate-300">
                    {opt.description}
                  </div>
                </button>
              );
            })}
          </div>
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

        {/* Provider Switcher */}
        <div className="space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
            Ses Motoru
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => update({ provider: 'piper' })}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-black transition ${
                settings.provider === 'piper'
                  ? 'border-emerald-300/70 bg-emerald-500/25 text-emerald-100'
                  : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <Cpu className="h-4 w-4" /> Piper (Yerel Offline)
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

        {/* Test Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/12 pt-4">
          <div className="min-w-0 text-[11px] font-bold">
            {testError ? (
              <span className="text-rose-300">{testError}</span>
            ) : lastResult ? (
              <span className="text-emerald-200">
                {lastResult.provider} · {lastResult.contentType.includes('wav') ? 'WAV' : 'MP3'} · {lastResult.ms} ms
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
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-black text-white hover:bg-rose-400"
              >
                <Square className="h-3.5 w-3.5 fill-current" /> Durdur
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
