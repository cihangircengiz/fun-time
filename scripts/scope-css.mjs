import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

/**
 * Splits a CSS stylesheet into top-level blocks (respecting strings & comments).
 */
function parseTopLevel(css) {
  const blocks = [];
  let i = 0;
  const len = css.length;

  const skipWhitespaceAndComments = () => {
    while (i < len) {
      if (/\s/.test(css[i])) {
        i++;
      } else if (css[i] === '/' && css[i + 1] === '*') {
        const end = css.indexOf('*/', i + 2);
        i = end === -1 ? len : end + 2;
      } else {
        break;
      }
    }
  };

  const readBalancedBlock = (startIdx) => {
    let depth = 0;
    let j = startIdx;
    while (j < len) {
      const ch = css[j];
      if (ch === '/' && css[j + 1] === '*') {
        const end = css.indexOf('*/', j + 2);
        j = end === -1 ? len : end + 2;
        continue;
      }
      if (ch === '"' || ch === "'") {
        const q = ch;
        j++;
        while (j < len && css[j] !== q) {
          if (css[j] === '\\') j++;
          j++;
        }
        j++;
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return j;
      }
      j++;
    }
    return len - 1;
  };

  while (i < len) {
    skipWhitespaceAndComments();
    if (i >= len) break;
    let headerStart = i;
    while (i < len && css[i] !== '{' && css[i] !== ';') {
      if (css[i] === '/' && css[i + 1] === '*') {
        const end = css.indexOf('*/', i + 2);
        i = end === -1 ? len : end + 2;
      } else {
        i++;
      }
    }
    if (i >= len) break;
    if (css[i] === ';') {
      blocks.push({ type: 'at-stmt', raw: css.slice(headerStart, i + 1).trim() });
      i++;
      continue;
    }
    const header = css.slice(headerStart, i).trim();
    const endBrace = readBalancedBlock(i);
    const body = css.slice(i + 1, endBrace);
    blocks.push({ type: 'rule', header, body });
    i = endBrace + 1;
  }
  return blocks;
}

function rewriteSelector(selector, scopeClass) {
  return selector
    .split(',')
    .map((part) => {
      let s = part.trim();
      if (!s) return s;
      // Map root-level selectors onto the scope container itself
      if (/^(:root|html|body|#root)$/i.test(s)) {
        return `&`;
      }
      if (/^(html|body)\s*>\s*#root$/i.test(s)) {
        return `&`;
      }
      if (/^body(::before|::after)$/i.test(s)) {
        return `&${s.slice(4)}`;
      }
      if (/^(html|body)\s+(.+)$/i.test(s)) {
        return s.replace(/^(html|body)\s+/i, '');
      }
      if (/^#root\s+(.+)$/i.test(s)) {
        return s.replace(/^#root\s+/i, '');
      }
      if (/^\*$/.test(s)) {
        return `&, & *`;
      }
      if (/^\*::before$/.test(s)) {
        return `&::before, & *::before`;
      }
      if (/^\*::after$/.test(s)) {
        return `&::after, & *::after`;
      }
      if (s.startsWith(':root ')) {
        return s.replace(/^:root\s+/, '');
      }
      return s;
    })
    .join(', ');
}

function scopeCss(rawCss, scopeClass, { dropImports = false, dropLayers = false } = {}) {
  const blocks = parseTopLevel(rawCss);
  const hoistedKeyframes = [];
  const innerRules = [];
  const rootProps = [];

  const processBlocks = (list, target) => {
    for (const blk of list) {
      if (blk.type === 'at-stmt') {
        if (dropImports && /^@import\b/i.test(blk.raw)) continue;
        // Skip tailwind/fontsource imports cleanly
        if (/^@import\s+["'](tailwindcss|@fontsource)/i.test(blk.raw)) continue;
        target.push(blk.raw);
        continue;
      }

      const h = blk.header;
      if (/^@(-webkit-)?keyframes\b/i.test(h)) {
        hoistedKeyframes.push(`${h} {\n${blk.body}\n}`);
        continue;
      }
      if (/^@font-face\b/i.test(h)) {
        hoistedKeyframes.push(`${h} {\n${blk.body}\n}`);
        continue;
      }
      if (/^@layer\b/i.test(h)) {
        if (dropLayers) {
          processBlocks(parseTopLevel(blk.body), target);
        } else {
          const nested = [];
          processBlocks(parseTopLevel(blk.body), nested);
          if (nested.length > 0) target.push(nested.join('\n\n'));
        }
        continue;
      }
      if (/^@(media|supports|container)\b/i.test(h)) {
        const nested = [];
        processBlocks(parseTopLevel(blk.body), nested);
        if (nested.length > 0) {
          target.push(`${h} {\n${nested.join('\n\n')}\n}`);
        }
        continue;
      }

      // Check if pure :root/html/body/#root rule — merge nicely on scope container
      const rewritten = rewriteSelector(h, scopeClass);
      const uniqueParts = Array.from(
        new Set(rewritten.split(',').map((p) => p.trim()).filter(Boolean)),
      ).join(', ');
      if (uniqueParts === '&') {
        rootProps.push(blk.body.trim());
      } else {
        target.push(`${uniqueParts} {\n${blk.body}\n}`);
      }
    }
  };

  processBlocks(blocks, innerRules);

  const rootSection = rootProps.length > 0 ? rootProps.join('\n\n') + '\n\n' : '';
  const bodySection = innerRules.join('\n\n');

  return [
    `/* AUTO-SCOPED FOR ${scopeClass} — DO NOT LEAK GLOBALS */`,
    ...hoistedKeyframes,
    `${scopeClass} {\n  position: relative;\n  isolation: isolate;\n${rootSection}\n${bodySection}\n}`,
  ].join('\n\n');
}

// 1. Hot Potato
const hpPath = path.join(rootDir, 'packages/games/hot-potato/src/client/index.css');
const hpRaw = fs.readFileSync(hpPath, 'utf8');
fs.writeFileSync(hpPath, scopeCss(hpRaw, '.ft-scope-hotpotato'), 'utf8');
console.log('[scope-css] hot-potato scoped');

// 2. Buzzer (identical visuals under .ft-scope-buzzer)
const bzPath = path.join(rootDir, 'packages/games/buzzer/src/client/index.css');
fs.writeFileSync(bzPath, scopeCss(hpRaw, '.ft-scope-buzzer'), 'utf8');
console.log('[scope-css] buzzer scoped');

// 3. Tombalak (combine theme.css + main.css + player.css under .ft-scope-tombalak)
const tmDir = path.join(rootDir, 'packages/games/tombalak/src/client/styles');
const tmTheme = fs.readFileSync(path.join(tmDir, 'theme.css'), 'utf8');
const tmMain = fs.readFileSync(path.join(tmDir, 'main.css'), 'utf8');
const tmPlayer = fs.readFileSync(path.join(tmDir, 'player.css'), 'utf8');
fs.writeFileSync(
  path.join(tmDir, 'scoped.css'),
  scopeCss(`${tmTheme}\n\n${tmMain}\n\n${tmPlayer}`, '.ft-scope-tombalak'),
  'utf8',
);
console.log('[scope-css] tombalak scoped.css generated');

// 4. Hırsız Var
const hvPath = path.join(rootDir, 'packages/games/hirsizvar/src/client/index.css');
const hvRaw = fs.readFileSync(hvPath, 'utf8');
fs.writeFileSync(hvPath, scopeCss(hvRaw, '.ft-scope-hirsizvar', { dropImports: true, dropLayers: true }), 'utf8');
console.log('[scope-css] hirsizvar scoped');

// 5. Tabubu
const tbPath = path.join(rootDir, 'packages/games/tabubu/src/client/styles/index.css');
const tbRaw = fs.readFileSync(tbPath, 'utf8');
fs.writeFileSync(tbPath, scopeCss(tbRaw, '.ft-scope-tabubu', { dropImports: true, dropLayers: true }), 'utf8');
console.log('[scope-css] tabubu scoped');
