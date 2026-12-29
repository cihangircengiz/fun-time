import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Maximize2, RefreshCw, Sparkles, Wifi, X } from 'lucide-react';
import type { NetworkInfoResponse } from '../../shared/types';

interface QrJoinCardProps {
  roomCode?: string;
  compact?: boolean;
  large?: boolean;
}

export function QrJoinCard({ roomCode, compact = false, large = false }: QrJoinCardProps) {
  const [networkInfo, setNetworkInfo] = useState<NetworkInfoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const fetchInfo = useCallback(() => {
    setLoading(true);
    setFailed(false);
    const params = new URLSearchParams();
    if (roomCode) params.set('room', roomCode);
    const qs = params.toString();

    fetch(`/api/network${qs ? `?${qs}` : ''}`)
      .then((r) => {
        if (!r.ok) throw new Error('network failed');
        return r.json();
      })
      .then((data: {
        playUrl?: string;
        baseUrl?: string;
        selectedIp?: string;
        port?: number;
        qrDataUrl?: string;
      }) => {
        if (data && data.qrDataUrl && data.playUrl) {
          setNetworkInfo({
            primaryIp: data.selectedIp || '',
            port: data.port || 0,
            primaryUrl: data.baseUrl || data.playUrl,
            urls: [data.playUrl],
            joinUrl: data.playUrl,
            qrDataUrl: data.qrDataUrl,
          });
        } else {
          setFailed(true);
        }
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [roomCode]);

  useEffect(() => {
    fetchInfo();
  }, [fetchInfo]);

  const handleCopy = async () => {
    if (!networkInfo) return;
    try {
      await navigator.clipboard.writeText(networkInfo.joinUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard API may be unavailable on non-HTTPS LAN origins
    }
  };

  return (
    <>
      <div className="glass-panel rounded-3xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div
            className={`flex items-center gap-2 font-bold text-amber-200 ${
              large ? 'text-base sm:text-lg' : 'text-xs sm:text-sm'
            }`}
          >
            <Wifi className={large ? 'h-5 w-5 shrink-0' : 'h-4 w-4 shrink-0'} />
            <span>
              {roomCode ? 'Arkadaşların Telefonla Katılsın' : 'Telefonla Katıl (Wi-Fi QR)'}
            </span>
          </div>
          {networkInfo && (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-100 hover:bg-white/20 active:scale-95"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Büyüt
            </button>
          )}
        </div>

        <div
          className={`mt-3 flex items-center gap-4 ${
            compact ? 'flex-row' : 'flex-col sm:flex-row sm:items-start'
          }`}
        >
          {/* QR Box */}
          {loading ? (
            <div
              className={`flex shrink-0 items-center justify-center rounded-2xl bg-white/10 text-xs text-slate-300 animate-pulse ${
                compact ? 'h-24 w-24' : large ? 'h-56 w-56 sm:h-64 sm:w-64' : 'h-32 w-32'
              }`}
            >
              QR...
            </div>
          ) : failed || !networkInfo ? (
            <button
              type="button"
              onClick={fetchInfo}
              className={`flex shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-red-400/40 bg-red-950/40 px-2 text-center text-xs text-red-100 hover:bg-red-950/60 ${
                compact ? 'h-24 w-24' : large ? 'h-56 w-56 sm:h-64 sm:w-64' : 'h-32 w-32'
              }`}
            >
              <RefreshCw className="h-5 w-5" />
              <span>Tekrar dene</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="group relative shrink-0 overflow-hidden rounded-2xl bg-white p-2.5 shadow-lg transition hover:scale-[1.03] active:scale-95"
              title="QR kodu büyüt"
            >
              <img
                src={networkInfo.qrDataUrl}
                alt={roomCode ? `Oda ${roomCode} QR kodu` : 'Wi-Fi katılım QR kodu'}
                className={compact ? 'h-24 w-24' : large ? 'h-56 w-56 sm:h-64 sm:w-64' : 'h-32 w-32'}
              />
            </button>
          )}

          {/* Info & Copy */}
          <div
            className={`flex min-w-0 flex-1 flex-col gap-2.5 ${
              compact ? 'items-start text-left' : 'items-center text-center sm:items-start sm:text-left'
            }`}
          >
            <p
              className={`leading-relaxed text-slate-200 ${
                large ? 'text-sm sm:text-base' : 'text-[11px] sm:text-xs'
              }`}
            >
              {roomCode ? (
                <>
                  Aynı Wi-Fi ağındaki telefonlarla okutun veya{' '}
                  <span className="font-mono font-bold text-amber-300">{roomCode}</span> kodunu
                  girin.
                </>
              ) : (
                'Aynı Wi-Fi ağındaki telefonların kamerasıyla okutup doğrudan siteye girin.'
              )}
            </p>

            {networkInfo && (
              <div className="flex w-full items-center gap-2 rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2">
                <span
                  className={`min-w-0 flex-1 truncate font-mono text-sky-200 ${
                    large ? 'text-sm sm:text-base font-semibold' : 'text-[11px] sm:text-xs'
                  }`}
                >
                  {networkInfo.joinUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-400/20 px-2.5 py-1 font-semibold text-amber-200 hover:bg-amber-400/30 ${
                    large ? 'text-sm' : 'text-[11px]'
                  }`}
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Tamam' : 'Kopyala'}
                </button>
              </div>
            )}

            {roomCode && (
              <div
                className={`inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 font-semibold text-emerald-200 ${
                  large ? 'text-xs sm:text-sm' : 'text-[11px]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Roller kişi sayısına göre otomatik ve gizli dağıtılır
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Fullscreen QR Modal */}
      {expanded && networkInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          onClick={() => setExpanded(false)}
        >
          <div
            className="glass-panel w-full max-w-sm rounded-3xl p-6 text-center text-white animate-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="text-base font-bold text-amber-200">
                {roomCode ? `Oda ${roomCode} — QR Kod` : 'Wi-Fi Katılım QR Kodu'}
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="rounded-full bg-white/10 p-1.5 text-slate-200 hover:bg-white/20"
                aria-label="Kapat"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mx-auto inline-block overflow-hidden rounded-3xl bg-white p-3 shadow-2xl">
              <img
                src={networkInfo.qrDataUrl}
                alt={roomCode ? `Oda ${roomCode} QR kodu` : 'Wi-Fi katılım QR kodu'}
                className="h-72 w-72"
              />
            </div>
            <div className="mt-4 break-all font-mono text-sm font-semibold text-sky-200">
              {networkInfo.joinUrl}
            </div>
            <p className="mt-1.5 text-xs text-slate-300">
              Telefon kameranı bu koda tutarak aynı Wi-Fi ağından hemen katılabilirsin.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
