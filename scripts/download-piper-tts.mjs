import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const targetDir = (process.env.PIPER_DIR || '').trim() || path.join(rootDir, 'apps', 'server', 'assets', 'piper-tts');
const binBaseDir = path.join(targetDir, 'bin');
const modelsDir = path.join(targetDir, 'models');
const force = process.argv.includes('--force');

const PIPER_RELEASE = '2023.11.14-2';
const PIPER_BIN_MAP = {
  'win32:x64': {
    file: 'piper_windows_amd64.zip',
    type: 'zip',
    exe: path.join(binBaseDir, 'piper', 'piper.exe'),
  },
  'linux:x64': {
    file: 'piper_linux_x86_64.tar.gz',
    type: 'tar.gz',
    exe: path.join(binBaseDir, 'piper', 'piper'),
  },
  'linux:arm64': {
    file: 'piper_linux_aarch64.tar.gz',
    type: 'tar.gz',
    exe: path.join(binBaseDir, 'piper', 'piper'),
  },
  'darwin:arm64': {
    file: 'piper_macos_aarch64.tar.gz',
    type: 'tar.gz',
    exe: path.join(binBaseDir, 'piper', 'piper'),
  },
  'darwin:x64': {
    file: 'piper_macos_x64.tar.gz',
    type: 'tar.gz',
    exe: path.join(binBaseDir, 'piper', 'piper'),
  },
};

const MODEL_FILES = [
  {
    name: 'Cem (Erkek · High 24 kHz · MIT)',
    url: 'https://huggingface.co/dcx514ai/piper-tr-turkish-tts-high/resolve/main/last.onnx',
    dest: path.join(modelsDir, 'tr_TR-cem-high.onnx'),
    minBytes: 50_000_000,
  },
  {
    name: 'Cem config (.onnx.json)',
    url: 'https://huggingface.co/dcx514ai/piper-tr-turkish-tts-high/resolve/main/last.onnx.json',
    dest: path.join(modelsDir, 'tr_TR-cem-high.onnx.json'),
    minBytes: 1_000,
  },
  {
    name: 'Antalia (Kadın · Medium 22 kHz · CC-BY-4.0)',
    url: 'https://huggingface.co/ozgurguler/piper-tr-antalia-medium/resolve/main/tr_TR-antalia-medium.onnx',
    dest: path.join(modelsDir, 'tr_TR-antalia-medium.onnx'),
    minBytes: 1_000_000,
  },
  {
    name: 'Antalia config (.onnx.json)',
    url: 'https://huggingface.co/ozgurguler/piper-tr-antalia-medium/resolve/main/tr_TR-antalia-medium.onnx.json',
    dest: path.join(modelsDir, 'tr_TR-antalia-medium.onnx.json'),
    minBytes: 1_000,
  },
];

async function downloadFile(url, dest, minBytes, label) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.tmp`;
  console.log(`[piper] İndiriliyor: ${label}`);
  console.log(`        ${url}`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok || !res.body) {
    throw new Error(`İndirme başarısız (${res.status} ${res.statusText}): ${url}`);
  }

  const totalBytes = Number(res.headers.get('content-length') || 0);
  let downloaded = 0;
  let lastLoggedPct = -1;

  const nodeStream = Readable.fromWeb(res.body);
  nodeStream.on('data', (chunk) => {
    downloaded += chunk.length;
    if (totalBytes > 0) {
      const pct = Math.floor((downloaded / totalBytes) * 100);
      if (pct >= lastLoggedPct + 25 || pct === 100) {
        lastLoggedPct = pct;
        process.stdout.write(`        %${pct} (${(downloaded / 1024 / 1024).toFixed(1)} / ${(totalBytes / 1024 / 1024).toFixed(1)} MB)\n`);
      }
    }
  });

  await pipeline(nodeStream, fs.createWriteStream(tmp));
  const stat = fs.statSync(tmp);
  if (stat.size < minBytes) {
    fs.unlinkSync(tmp);
    throw new Error(`İndirilen dosya çok küçük (${stat.size} bayt): ${label}`);
  }
  fs.renameSync(tmp, dest);
  console.log(`[piper] Hazır: ${path.basename(dest)} (${(stat.size / 1024 / 1024).toFixed(2)} MB)`);
}

function extractArchive(archivePath, type, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  if (type === 'zip') {
    if (process.platform === 'win32') {
      const tr = spawnSync('tar', ['-xf', archivePath, '-C', destDir], { stdio: 'inherit' });
      if (tr.status === 0) return;
      const ps = spawnSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${archivePath.replace(/'/g, "''")}', '${destDir.replace(/'/g, "''")}')`,
        ],
        { stdio: 'inherit' },
      );
      if (ps.status !== 0) throw new Error(`ZIP açılamadı (exit ${ps.status})`);
    } else {
      const uz = spawnSync('unzip', ['-o', archivePath, '-d', destDir], { stdio: 'inherit' });
      if (uz.status !== 0) throw new Error(`unzip başarısız (exit ${uz.status})`);
    }
  } else {
    const tr = spawnSync('tar', ['-xzf', archivePath, '-C', destDir], { stdio: 'inherit' });
    if (tr.status !== 0) throw new Error(`tar başarısız (exit ${tr.status})`);
  }
}

function sanitizePiperConfigFile(jsonPath) {
  const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const map = raw?.phoneme_id_map;
  if (!map || typeof map !== 'object') return;
  const entries = Object.entries(map);
  const filtered = entries.filter(([k]) => Array.from(k).length === 1);
  if (filtered.length < entries.length) {
    raw.phoneme_id_map = Object.fromEntries(filtered);
    fs.writeFileSync(jsonPath, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
    console.log(
      `[piper] Uyumluluk: ${path.basename(jsonPath)} içinden ${entries.length - filtered.length} çok-kodnoktalı fonem kaldırıldı.`,
    );
  }
}

async function main() {
  console.log(`[piper] Hedef dizin: ${targetDir}`);
  fs.mkdirSync(binBaseDir, { recursive: true });
  fs.mkdirSync(modelsDir, { recursive: true });

  const key = `${process.platform}:${process.arch}`;
  const spec = PIPER_BIN_MAP[key];
  if (!spec) {
    throw new Error(`Desteklenmeyen platform/mimari: ${key}. PIPER_BIN ortam değişkeniyle sistemdeki piper ikilisini belirtebilirsiniz.`);
  }

  if (force || !fs.existsSync(spec.exe)) {
    const archiveUrl = `https://github.com/rhasspy/piper/releases/download/${PIPER_RELEASE}/${spec.file}`;
    const archivePath = path.join(targetDir, spec.file);
    if (force || !fs.existsSync(archivePath) || fs.statSync(archivePath).size < 1_000_000) {
      await downloadFile(archiveUrl, archivePath, 1_000_000, `Piper runtime (${PIPER_RELEASE} · ${key})`);
    } else {
      console.log(`[piper] Arşiv zaten mevcut: ${spec.file}`);
    }
    console.log(`[piper] Arşiv açılıyor: ${spec.file}`);
    extractArchive(archivePath, spec.type, binBaseDir);
    try {
      fs.unlinkSync(archivePath);
    } catch {
      // ignore cleanup errors
    }
    if (process.platform !== 'win32' && fs.existsSync(spec.exe)) {
      fs.chmodSync(spec.exe, 0o755);
    }
    if (!fs.existsSync(spec.exe)) {
      throw new Error(`Piper ikilisi arşivden çıkarılamadı: ${spec.exe}`);
    }
    console.log(`[piper] Runtime hazır: ${spec.exe}`);
  } else {
    console.log(`[piper] Runtime zaten mevcut: ${spec.exe}`);
  }

  for (const m of MODEL_FILES) {
    if (!force && fs.existsSync(m.dest) && fs.statSync(m.dest).size >= m.minBytes) {
      console.log(`[piper] Zaten mevcut: ${path.basename(m.dest)}`);
    } else {
      await downloadFile(m.url, m.dest, m.minBytes, m.name);
    }
    if (m.dest.endsWith('.onnx.json')) {
      sanitizePiperConfigFile(m.dest);
    }
  }

  console.log('\n✅ Piper TTS runtime ve her iki Türkçe model hazır:');
  console.log('   • Cem (Erkek, High 24 kHz)       — MIT License (dcx514ai/piper-tr-turkish-tts-high)');
  console.log('   • Antalia (Kadın, Medium 22 kHz) — CC-BY-4.0 License (ozgurguler/piper-tr-antalia-medium)');
}

main().catch((err) => {
  console.error('[piper] HATA:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
