import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { PartyPhoto, PhotoStyleId } from '@fun-time/shared';
import { getTempPhotosDir } from '../config/paths.ts';
import { normalizePhotoStyle } from './photoComedy.ts';

const MAX_PHOTOS_PER_ROOM = 60;
const roomPhotos = new Map<string, PartyPhoto[]>();

function sanitizeRoomCode(code: string): string {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function getRoomDir(roomCode: string): string {
  return path.join(getTempPhotosDir(), sanitizeRoomCode(roomCode));
}

export function getRoomPhotos(roomCode: string): PartyPhoto[] {
  return roomPhotos.get(sanitizeRoomCode(roomCode)) || [];
}

export async function addRoomPhoto(params: {
  roomCode: string;
  buffer: Buffer;
  uploaderId: string;
  uploaderName: string;
  caption?: string;
  style?: PhotoStyleId;
  aiHeadline?: string;
  aiVoiceLine?: string;
}): Promise<PartyPhoto> {
  const code = sanitizeRoomCode(params.roomCode);
  const dir = getRoomDir(code);
  fs.mkdirSync(dir, { recursive: true });

  const processed = await sharp(params.buffer)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 84 })
    .toBuffer();

  const id = `ph_${crypto.randomBytes(6).toString('hex')}`;
  const filename = `${id}.jpg`;
  fs.writeFileSync(path.join(dir, filename), processed);

  const normalizedStyle = params.style ? normalizePhotoStyle(params.style) : undefined;
  const cleanHeadline = (params.aiHeadline || '').trim().slice(0, 120);
  const cleanVoiceLine = (params.aiVoiceLine || '').trim().slice(0, 180);

  const photo: PartyPhoto = {
    id,
    roomCode: code,
    filename,
    url: `/api/rooms/${code}/photos/${filename}`,
    uploaderId: params.uploaderId || 'guest',
    uploaderName: (params.uploaderName || 'Misafir').trim().slice(0, 28) || 'Misafir',
    caption: (params.caption || '').trim().slice(0, 90),
    ...(normalizedStyle && normalizedStyle !== 'classic' ? { style: normalizedStyle } : {}),
    ...(cleanHeadline ? { aiHeadline: cleanHeadline } : {}),
    ...(cleanVoiceLine ? { aiVoiceLine: cleanVoiceLine } : {}),
    createdAt: Date.now(),
  };

  let list = roomPhotos.get(code);
  if (!list) {
    list = [];
    roomPhotos.set(code, list);
  }
  list.unshift(photo);

  while (list.length > MAX_PHOTOS_PER_ROOM) {
    const dropped = list.pop();
    if (dropped) {
      try {
        const fp = path.join(dir, dropped.filename);
        if (fs.existsSync(fp)) fs.unlinkSync(fp);
      } catch {
        // ignore
      }
    }
  }

  return photo;
}

export function getPhotoFilePath(roomCode: string, filename: string): string | null {
  const code = sanitizeRoomCode(roomCode);
  if (!/^ph_[a-f0-9]+\.jpg$/i.test(filename)) return null;
  const fp = path.join(getRoomDir(code), filename);
  return fs.existsSync(fp) ? fp : null;
}

export function deleteRoomPhoto(roomCode: string, photoId: string): boolean {
  const code = sanitizeRoomCode(roomCode);
  if (!/^ph_[a-f0-9]+$/i.test(photoId)) return false;
  const list = roomPhotos.get(code);
  if (!list) return false;
  const idx = list.findIndex((p) => p.id === photoId);
  if (idx === -1) return false;
  const [removed] = list.splice(idx, 1);
  try {
    const fp = path.join(getRoomDir(code), removed.filename);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  } catch {
    // ignore
  }
  return true;
}

export function cleanupRoomPhotos(roomCode: string): void {
  const code = sanitizeRoomCode(roomCode);
  roomPhotos.delete(code);
  try {
    const dir = getRoomDir(code);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch {
    // ignore
  }
}

export function cleanupAllTempPhotos(): void {
  roomPhotos.clear();
  try {
    const base = getTempPhotosDir();
    if (fs.existsSync(base)) {
      fs.rmSync(base, { recursive: true, force: true });
    }
  } catch {
    // ignore
  }
}

// Pure Node CRC32 + Store-mode ZIP builder (zero extra dependencies!)
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildRoomPhotosZip(roomCode: string): Buffer | null {
  const code = sanitizeRoomCode(roomCode);
  const list = roomPhotos.get(code) || [];
  const dir = getRoomDir(code);

  const files: Array<{ name: string; data: Buffer }> = [];
  list.forEach((photo, idx) => {
    const fp = path.join(dir, photo.filename);
    if (!fs.existsSync(fp)) return;
    const safeName = photo.uploaderName.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'misafir';
    files.push({
      name: `${String(idx + 1).padStart(2, '0')}_${safeName}_${photo.filename}`,
      data: fs.readFileSync(fp),
    });
  });

  if (files.length === 0) return null;

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const crc = crc32(file.data);
    const size = file.data.length;

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(size, 18);
    localHeader.writeUInt32LE(size, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    localParts.push(localHeader, file.data);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(size, 20);
    centralHeader.writeUInt32LE(size, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + file.data.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}
