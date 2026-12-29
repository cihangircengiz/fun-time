import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Smartphone } from 'lucide-react';
import type { ServerInfoResponse } from '../../shared/types';

interface QrJoinPanelProps {
  roomCode: string;
  serverInfo: ServerInfoResponse | null;
}

export function QrJoinPanel({ roomCode, serverInfo }: QrJoinPanelProps) {
  const [selectedIp, setSelectedIp] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (serverInfo?.lanIp && !selectedIp) {
      setSelectedIp(serverInfo.lanIp);
    }
  }, [serverInfo, selectedIp]);

  const currentHost = window.location.hostname;
  const currentPort = window.location.port;
  const isLocalHost = currentHost === 'localhost' || currentHost === '127.0.0.1';
  const effectiveHost = isLocalHost && selectedIp ? selectedIp : currentHost;
  const portSegment = currentPort
    ? `:${currentPort}`
    : serverInfo && !serverInfo.isProd
      ? ':5173'
      : '';
  const protocol = window.location.protocol;
  const joinUrl = `${protocol}//${effectiveHost}${portSegment}/play?room=${roomCode}`;

  useEffect(() => {
    if (!roomCode) return;
    let cancelled = false;
    QRCode.toDataURL(joinUrl, {
      width: 560,
      margin: 2,
      color: {
        dark: '#1c100b',
        light: '#fff8ec',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [joinUrl, roomCode]);

  return (
    <div className="qr-panel glass-card">
      <div className="qr-header">
        <span className="pill-badge">
          <Smartphone size={15} /> QR OKUT & KATIL
        </span>
        <div className="room-code-box" aria-label="Oda Kodu">
          <span className="room-code-label">ODA KODU</span>
          <strong className="room-code-value">{roomCode || '----'}</strong>
        </div>
      </div>

      <div className="qr-body">
        <div className="qr-frame">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`Oda ${roomCode} QR kodu`} className="qr-image" />
          ) : (
            <div className="qr-placeholder">QR hazırlanıyor...</div>
          )}
        </div>

        {serverInfo && serverInfo.allIps.length > 1 && isLocalHost && (
          <label className="ip-picker">
            <span>Ağ:</span>
            <select
              value={selectedIp}
              onChange={(e) => setSelectedIp(e.target.value)}
            >
              {serverInfo.allIps.map((entry) => (
                <option key={entry.address} value={entry.address}>
                  {entry.address} ({entry.name})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  );
}
