import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const entry = path.join(rootDir, 'apps', 'server', 'src', 'index.ts');
const outfile = path.join(rootDir, 'apps', 'server', 'dist', 'index.cjs');

fs.mkdirSync(path.dirname(outfile), { recursive: true });

// Keep all third-party npm packages external while bundling @fun-time/* workspace TS sources.
const externalizeDepsPlugin = {
  name: 'externalize-node-modules',
  setup(build) {
    build.onResolve({ filter: /^[^./]/ }, (args) => {
      if (
        args.kind === 'entry-point' ||
        path.isAbsolute(args.path) ||
        args.path.startsWith('@fun-time/') ||
        args.path.startsWith('node:')
      ) {
        return null;
      }
      return { path: args.path, external: true };
    });
  },
};

await esbuild.build({
  entryPoints: [entry],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  sourcemap: true,
  loader: {
    '.json': 'json',
  },
  plugins: [externalizeDepsPlugin],
});

console.log(`[build-server] Built ${path.relative(rootDir, outfile)}`);
