import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Resolves the repository root cleanly across:
 * - `tsx watch src/index.ts` (cwd = apps/server or repo root)
 * - `node apps/server/dist/index.cjs` (Windows .bat or Docker /app)
 */
export function getRepoRoot(): string {
  const candidates = [
    process.env.FUN_TIME_ROOT || '',
    process.cwd(),
    path.resolve(process.cwd(), '..', '..'),
    typeof __dirname !== 'undefined' ? path.resolve(__dirname, '..', '..', '..') : '',
  ].filter(Boolean);

  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'apps', 'server', 'assets')) ||
      fs.existsSync(path.join(dir, 'apps', 'web', 'dist'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

export function getAssetsDir(): string {
  return path.join(getRepoRoot(), 'apps', 'server', 'assets');
}

export function getTombalakAudioDir(): string {
  return path.join(getAssetsDir(), 'tombalak-audio');
}

export function getTessdataDir(): string {
  return path.join(getAssetsDir(), 'tessdata');
}

export function getOkurModelDir(): string {
  return (process.env.OKUR_MODEL_DIR || '').trim() || path.join(getAssetsDir(), 'okur-tts');
}

export function getWebDistDir(): string {
  return path.join(getRepoRoot(), 'apps', 'web', 'dist');
}

export function getTempPhotosDir(): string {
  return path.join(os.tmpdir(), 'fun-time-photos');
}
