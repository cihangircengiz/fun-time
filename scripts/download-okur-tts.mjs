import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const targetDir = (process.env.OKUR_MODEL_DIR || '').trim() || path.join(rootDir, 'apps', 'server', 'assets', 'okur-tts');
const BASE_URL = 'https://huggingface.co/ahakan/okur-tts/resolve/main/onnx';

async function downloadFile(filename, expectedSize) {
  const dest = path.join(targetDir, filename);
  if (fs.existsSync(dest)) {
    const stat = fs.statSync(dest);
    if (!expectedSize || stat.size === expectedSize) {
      console.log(`[okur-tts] Already exists: ${filename} (${stat.size} bytes)`);
      return;
    }
  }
  const url = `${BASE_URL}/${filename}`;
  console.log(`[okur-tts] Downloading ${filename}...`);
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (expectedSize && buf.length !== expectedSize) {
    throw new Error(`Size mismatch for ${filename}: expected ${expectedSize}, got ${buf.length}`);
  }
  const tmp = `${dest}.tmp`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, dest);
  console.log(`[okur-tts] Saved ${filename} (${buf.length} bytes)`);
}

async function main() {
  fs.mkdirSync(targetDir, { recursive: true });
  await downloadFile('config.json');
  const config = JSON.parse(fs.readFileSync(path.join(targetDir, 'config.json'), 'utf8'));
  for (const key of ['text', 'sample', 'decoder']) {
    const file = config.files[key];
    const size = config.bytes?.[key];
    if (file) {
      await downloadFile(file, size);
    }
  }
  console.log(`[okur-tts] Ready in ${targetDir}`);
}

main().catch((err) => {
  console.error('[okur-tts] Download error:', err);
  process.exit(1);
});
