import os from 'node:os';
import type { Request } from 'express';
import QRCode from 'qrcode';
import type { HubNetworkInfo, NetworkInterfaceInfo } from '@fun-time/shared';
import { isTrustProxyEnabled } from '../config/env.ts';

const VIRTUAL_IFACE_PATTERN = /vethernet|wsl|docker|vmware|virtualbox|vbox|hyper-v|loopback|teredo|bluetooth|tun|tap|hamachi|zerotier/i;
const SAFE_HOST_RE = /^(?:\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i;

export function detectLanInterfaces(): NetworkInterfaceInfo[] {
  const nets = os.networkInterfaces();
  const preferred: NetworkInterfaceInfo[] = [];
  const secondary: NetworkInterfaceInfo[] = [];

  for (const [name, list] of Object.entries(nets)) {
    if (!list) continue;
    for (const addr of list) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (addr.address.startsWith('169.254.')) continue;
      const item: NetworkInterfaceInfo = { name, address: addr.address };
      if (VIRTUAL_IFACE_PATTERN.test(name)) {
        secondary.push(item);
      } else {
        preferred.push(item);
      }
    }
  }

  const sortPrivate = (a: NetworkInterfaceInfo, b: NetworkInterfaceInfo) => {
    const score = (ip: string) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3);
    return score(a.address) - score(b.address);
  };

  preferred.sort(sortPrivate);
  secondary.sort(sortPrivate);
  const all = [...preferred, ...secondary];
  return all.length > 0 ? all : [{ name: 'localhost', address: '127.0.0.1' }];
}

export function resolvePublicBaseUrl(req: Request | null, port: number, selectedIp?: string | null): { baseUrl: string; isPublic: boolean; resolvedIp: string; interfaces: NetworkInterfaceInfo[] } {
  const envPublic = (process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (envPublic && /^https?:\/\//i.test(envPublic)) {
    return {
      baseUrl: envPublic,
      isPublic: true,
      resolvedIp: '',
      interfaces: [],
    };
  }

  if (req) {
    const trustProxy = isTrustProxyEnabled();
    const rawHostSource = trustProxy
      ? req.headers['x-forwarded-host'] || req.headers.host || ''
      : req.headers.host || '';
    const rawHost = rawHostSource.toString().split(',')[0].trim();
    const hostWithoutPort = rawHost.replace(/:\d+$/, '').toLowerCase();
    const isLocalHost =
      !hostWithoutPort ||
      hostWithoutPort === 'localhost' ||
      hostWithoutPort === '127.0.0.1' ||
      hostWithoutPort === '::1' ||
      /^192\.168\./.test(hostWithoutPort) ||
      /^10\./.test(hostWithoutPort) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostWithoutPort);

    if (!isLocalHost && rawHost && SAFE_HOST_RE.test(rawHost)) {
      const rawProtoSource = trustProxy
        ? req.headers['x-forwarded-proto'] || req.protocol || 'https'
        : req.protocol || 'http';
      const candidateProto = rawProtoSource.toString().split(',')[0].trim().toLowerCase();
      const proto = candidateProto === 'http' || candidateProto === 'https' ? candidateProto : 'https';
      return {
        baseUrl: `${proto}://${rawHost}`,
        isPublic: true,
        resolvedIp: '',
        interfaces: [],
      };
    }
  }

  const interfaces = detectLanInterfaces();
  const validSelected = selectedIp && interfaces.some((i) => i.address === selectedIp)
    ? selectedIp
    : interfaces[0]?.address || '127.0.0.1';

  return {
    baseUrl: `http://${validSelected}:${port}`,
    isPublic: false,
    resolvedIp: validSelected,
    interfaces,
  };
}

export async function buildHubNetworkInfo(
  req: Request | null,
  port: number,
  roomCode?: string,
  selectedIp?: string | null,
): Promise<HubNetworkInfo> {
  const { baseUrl, isPublic, resolvedIp, interfaces } = resolvePublicBaseUrl(req, port, selectedIp);
  const playUrl = roomCode
    ? `${baseUrl}/play?room=${encodeURIComponent(roomCode.toUpperCase())}`
    : `${baseUrl}/play`;

  const qrDataUrl = await QRCode.toDataURL(playUrl, {
    width: 720,
    margin: 3,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#ffffff',
    },
  });

  return {
    baseUrl,
    playUrl,
    qrDataUrl,
    isPublic,
    selectedIp: resolvedIp,
    interfaces,
    port,
  };
}
