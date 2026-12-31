/**
 * Android TV / D-pad spatial navigation for the Fun-Time web app.
 *
 * Chromium's built-in focus traversal is document-order based and invisible on
 * TVs, which makes remote-control navigation unusable. This module:
 *  - activates a TV focus mode on the first arrow key press (`html.ft-tv-nav`),
 *  - moves focus geometrically (Up/Down/Left/Right) between visible controls,
 *  - activates the focused control with Enter / DPAD_CENTER,
 *  - makes sliders and <select> elements operable with Left/Right / Enter,
 *  - traps focus inside the top-most full-screen modal/overlay,
 *  - focuses the primary control of a modal automatically and skips the close
 *    button when the modal has real content actions (`[data-tv-autofocus]` wins),
 *  - restores the previous focus when an overlay closes,
 *  - maps the hardware Back key (via `window.__ftTvBack`) to: leave text field /
 *    close top overlay / return to lobby from a game / exit app.
 */

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
  '[role="button"]',
  '[data-tv-focusable]',
].join(',');

const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'url',
  'tel',
  'email',
  'password',
  'number',
]);

// Close buttons are usually labelled "Kapat"/"Close" (optionally "Geri Dön"). Longer labels like
// "Lobiye Dön" or "Ödül Töreni" are real content actions, not close controls.
const CLOSE_LABEL_RE = /^(kapat|close|geri(\s*dön)?|dön|don|exit|çık|vazgeç|vazgec|x|✕)$/i;

function isCloseLabelText(raw: string): boolean {
  const label = raw.replace(/\s+/g, ' ').trim();
  return label !== '' && CLOSE_LABEL_RE.test(label);
}

type Direction = 'up' | 'down' | 'left' | 'right';

let installed = false;
let lastGoodFocus: HTMLElement | null = null;
let focusBeforeOverlay: HTMLElement | null = null;
let overlayFocused = false;
let overlayFocusTimer: number | null = null;

function enableTvMode(): void {
  if (!document.documentElement.classList.contains('ft-tv-nav')) {
    document.documentElement.classList.add('ft-tv-nav');
  }
}

function isTvMode(): boolean {
  return document.documentElement.classList.contains('ft-tv-nav');
}

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.closest('[aria-hidden="true"]')) return false;
  if (el.closest('[inert]')) return false;
  if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return false;

  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (style.pointerEvents === 'none') return false;
  if (parseFloat(style.opacity || '1') === 0) return false;

  const rect = el.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return false;

  return true;
}

function makeProgrammaticFocusable(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[role="button"]:not([tabindex])').forEach((el) => {
    el.tabIndex = 0;
  });
}

function collectCandidates(root: ParentNode): HTMLElement[] {
  makeProgrammaticFocusable(root);
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return nodes.filter(isElementVisible);
}

interface OverlayInfo {
  el: HTMLElement;
  z: number;
}

function getFullscreenOverlays(): OverlayInfo[] {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pool = document.querySelectorAll<HTMLElement>(
    '[class*="fixed"], [class*="inset-0"], dialog, [role="dialog"]',
  );
  const overlays: OverlayInfo[] = [];
  pool.forEach((el) => {
    if (el === document.body || el === document.documentElement) return;
    const style = window.getComputedStyle(el);
    if (style.position !== 'fixed') return;
    if (style.display === 'none' || style.visibility === 'hidden') return;
    if (style.pointerEvents === 'none') return;
    const z = parseInt(style.zIndex, 10);
    if (!Number.isFinite(z) || z < 20) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < vw * 0.7 || rect.height < vh * 0.7) return;
    overlays.push({ el, z });
  });
  overlays.sort((a, b) => b.z - a.z);
  return overlays;
}

function findTopOverlay(requireCandidates: boolean): HTMLElement | null {
  const overlays = getFullscreenOverlays();
  for (const { el } of overlays) {
    if (!requireCandidates) return el;
    if (collectCandidates(el).length > 0) return el;
  }
  return null;
}

function findScopeRoot(): ParentNode {
  makeProgrammaticFocusable(document);
  return findTopOverlay(true) ?? document;
}

function findScrollableAncestor(el: HTMLElement): HTMLElement | null {
  let p = el.parentElement;
  while (p && p !== document.body && p !== document.documentElement) {
    const style = window.getComputedStyle(p);
    const scrollable = /(auto|scroll)/.test(style.overflowY) || /(auto|scroll)/.test(style.overflowX);
    if (scrollable && (p.scrollHeight > p.clientHeight + 2 || p.scrollWidth > p.clientWidth + 2)) {
      return p;
    }
    p = p.parentElement;
  }
  return null;
}

function scrollElementVisible(el: HTMLElement): void {
  const scroller = findScrollableAncestor(el);
  if (scroller) {
    const er = el.getBoundingClientRect();
    const cr = scroller.getBoundingClientRect();
    const padY = 28;
    const padX = 28;
    const outY = er.top < cr.top + padY || er.bottom > cr.bottom - padY;
    const outX = er.left < cr.left + padX || er.right > cr.right - padX;
    if (outY) {
      scroller.scrollTop += er.top + er.height / 2 - (cr.top + cr.height / 2);
    }
    if (outX) {
      scroller.scrollLeft += er.left + er.width / 2 - (cr.left + cr.width / 2);
    }
    return;
  }
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
}

function focusElement(el: HTMLElement): void {
  el.focus({ preventScroll: true });
  scrollElementVisible(el);
  lastGoodFocus = el;
}

function isCloseControl(el: HTMLElement, overlay: HTMLElement): boolean {
  if (el.hasAttribute('data-tv-close')) return true;
  const labels = [
    el.getAttribute('aria-label') || '',
    el.getAttribute('title') || '',
    (el.textContent || '').trim(),
  ];
  if (labels.some(isCloseLabelText)) return true;

  // Icon-only buttons at the top-right corner of an overlay are close buttons.
  const overlayRect = overlay.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const text = (el.textContent || '').trim();
  const isIconOnly = text === '' && el.querySelector('svg') !== null;
  if (
    isIconOnly &&
    r.top < overlayRect.top + overlayRect.height * 0.3 &&
    r.right > overlayRect.right - overlayRect.width * 0.3
  ) {
    return true;
  }
  return false;
}

function pickInitialFocus(overlay: HTMLElement): HTMLElement | null {
  const candidates = collectCandidates(overlay);
  if (candidates.length === 0) return null;

  const explicit = candidates.find((el) => el.hasAttribute('data-tv-autofocus'));
  if (explicit) return explicit;

  const primary = candidates.find((el) => !isCloseControl(el, overlay));
  if (primary) return primary;

  return candidates[0];
}

function moveFocus(dir: Direction, fromElement?: HTMLElement | null): boolean {
  const scope = findScopeRoot();
  const candidates = collectCandidates(scope);
  if (candidates.length === 0) return false;

  const active = (fromElement ?? (document.activeElement as HTMLElement | null)) || null;
  const activeValid = active && active !== document.body && candidates.includes(active);

  if (!activeValid) {
    // Prefer the previously focused control if it is back in scope (e.g. modal closed).
    if (lastGoodFocus && candidates.includes(lastGoodFocus)) {
      focusElement(lastGoodFocus);
      return true;
    }
    const overlay = scope === document ? null : (scope as HTMLElement);
    const initial = overlay ? pickInitialFocus(overlay) : candidates[0];
    if (initial) {
      focusElement(initial);
      return true;
    }
    focusElement(candidates[0]);
    return true;
  }

  const current = active as HTMLElement;
  const curRect = current.getBoundingClientRect();
  const curCx = curRect.left + curRect.width / 2;
  const curCy = curRect.top + curRect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const cand of candidates) {
    if (cand === current) continue;
    // Skip controls nested inside the currently focused control.
    if (current.contains(cand) || cand.contains(current)) continue;

    const rect = cand.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = cx - curCx;
    const dy = cy - curCy;

    let primary: number;
    let secondary: number;
    let overlap: number;

    if (dir === 'left' || dir === 'right') {
      primary = dir === 'right' ? dx : -dx;
      secondary = Math.abs(dy);
      overlap = Math.min(curRect.bottom, rect.bottom) - Math.max(curRect.top, rect.top);
    } else {
      primary = dir === 'down' ? dy : -dy;
      secondary = Math.abs(dx);
      overlap = Math.min(curRect.right, rect.right) - Math.max(curRect.left, rect.left);
    }

    // Candidate must be in the requested direction.
    if (primary <= 1) continue;

    let score = primary + secondary * 2.4;
    if (overlap > 0) score *= 0.3;
    if (overlap > 0 && secondary < 2) score *= 0.8;

    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  if (best) {
    focusElement(best);
    return true;
  }
  return false;
}

function focusFirstInScope(): boolean {
  const scope = findScopeRoot();
  const candidates = collectCandidates(scope);
  if (candidates.length === 0) return false;
  if (lastGoodFocus && candidates.includes(lastGoodFocus)) {
    focusElement(lastGoodFocus);
    return true;
  }
  const overlay = scope === document ? null : (scope as HTMLElement);
  const initial = overlay ? pickInitialFocus(overlay) : candidates[0];
  focusElement(initial ?? candidates[0]);
  return true;
}

function scheduleOverlayFocus(): void {
  if (overlayFocusTimer !== null) window.clearTimeout(overlayFocusTimer);
  overlayFocusTimer = window.setTimeout(() => {
    overlayFocusTimer = null;
    if (!isTvMode()) return;

    const overlay = findTopOverlay(true);
    if (overlay) {
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body && overlay.contains(active) && isElementVisible(active)) {
        return;
      }
      if (
        active &&
        active !== document.body &&
        !overlay.contains(active) &&
        isElementVisible(active)
      ) {
        focusBeforeOverlay = active;
      }
      const target = pickInitialFocus(overlay);
      if (target) {
        focusElement(target);
        overlayFocused = true;
      }
      return;
    }

    if (overlayFocused) {
      overlayFocused = false;
      const restore =
        focusBeforeOverlay && focusBeforeOverlay.isConnected && isElementVisible(focusBeforeOverlay)
          ? focusBeforeOverlay
          : lastGoodFocus;
      focusBeforeOverlay = null;
      if (restore && isElementVisible(restore)) {
        focusElement(restore);
      }
    }
  }, 70);
}

function findCloseButton(overlay: HTMLElement): HTMLElement | null {
  const controls = Array.from(
    overlay.querySelectorAll<HTMLElement>('button, [role="button"], [data-tv-close]'),
  ).filter(isElementVisible);
  if (controls.length === 0) return null;

  const explicit = controls.find((el) => el.hasAttribute('data-tv-close'));
  if (explicit) return explicit;

  const labelled = controls.find((el) => {
    return [
      el.getAttribute('aria-label') || '',
      el.getAttribute('title') || '',
      (el.textContent || '').trim(),
    ].some(isCloseLabelText);
  });
  if (labelled) return labelled;

  // Icon-only buttons placed in the top-right corner are almost always close buttons.
  const overlayRect = overlay.getBoundingClientRect();
  const corner = controls.find((el) => {
    const r = el.getBoundingClientRect();
    const text = (el.textContent || '').trim();
    return (
      text === '' &&
      r.top < overlayRect.top + overlayRect.height * 0.3 &&
      r.right > overlayRect.right - overlayRect.width * 0.3
    );
  });
  if (corner) return corner;

  // Icon-only button fallback.
  return controls.find((el) => (el.textContent || '').trim() === '') ?? null;
}

function isNativeTextControl(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    return TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

function findLobbyButton(): HTMLElement | null {
  const buttons = Array.from(document.querySelectorAll<HTMLElement>('button[title], button[aria-label]'));
  for (const b of buttons) {
    const label = `${b.getAttribute('title') || ''} ${b.getAttribute('aria-label') || ''}`;
    if (/ana lobi/i.test(label) && isElementVisible(b)) return b;
  }
  return null;
}

function handleBack(): boolean {
  const active = document.activeElement as HTMLElement | null;
  if (isNativeTextControl(active) || active?.tagName === 'SELECT') {
    active?.blur();
    return true;
  }

  // Close the top-most modal/overlay via its close button (also triggers React state updates).
  const overlay = findTopOverlay(false);
  if (overlay) {
    const closeBtn = findCloseButton(overlay);
    if (closeBtn) {
      closeBtn.click();
      return true;
    }
    return true; // swallow back inside a modal even if no close button is detected
  }

  // Inside an active game: Back returns to the lobby instead of closing the app.
  const lobbyBtn = findLobbyButton();
  if (lobbyBtn) {
    lobbyBtn.click();
    return true;
  }

  return false;
}

function setRangeValue(input: HTMLInputElement, nextValue: number): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, String(nextValue));
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function handleKeyDown(e: KeyboardEvent): void {
  if (e.defaultPrevented) return;
  if (e.altKey || e.ctrlKey || e.metaKey) return;

  const key = e.key;
  const code = e.keyCode;

  const dir: Direction | null =
    key === 'ArrowUp' || code === 19 || code === 38
      ? 'up'
      : key === 'ArrowDown' || code === 20 || code === 40
        ? 'down'
        : key === 'ArrowLeft' || code === 21 || code === 37
          ? 'left'
          : key === 'ArrowRight' || code === 22 || code === 39
            ? 'right'
            : null;

  const isEnter = key === 'Enter' || key === 'NumpadEnter' || code === 13 || code === 23 || code === 66;
  const isBack = key === 'Escape' || key === 'BrowserBack' || code === 4 || code === 27;

  if (isBack) {
    const handled = handleBack();
    if (handled && key === 'Escape') e.preventDefault();
    return;
  }

  if (!dir && !isEnter) return;

  const active = document.activeElement as HTMLElement | null;
  const tag = active?.tagName ?? '';
  const inputType = tag === 'INPUT' ? (active as HTMLInputElement).type : '';
  let spatialAnchor: HTMLElement | null = active;

  // <select>: Left/Right or OK cycles options (native dropdowns are unusable on TV).
  if (tag === 'SELECT') {
    if (dir === 'left' || dir === 'right' || isEnter) {
      e.preventDefault();
      enableTvMode();
      const select = active as HTMLSelectElement;
      const count = select.options.length;
      if (count > 0) {
        const delta = dir === 'left' ? -1 : 1;
        select.selectedIndex = (select.selectedIndex + delta + count) % count;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }
    // Up/Down: leave the select and move focus spatially.
  }

  // Range sliders: Left/Right adjust the value explicitly (reliable on WebView TV).
  if (tag === 'INPUT' && inputType === 'range') {
    if (dir === 'left' || dir === 'right') {
      e.preventDefault();
      enableTvMode();
      const input = active as HTMLInputElement;
      const min = Number(input.min || 0);
      const max = Number(input.max || 100);
      const step = Number(input.step) || 1;
      const current = Number(input.value);
      const next = Math.min(max, Math.max(min, current + (dir === 'right' ? step : -step)));
      setRangeValue(input, Math.round(next * 1000) / 1000);
      return;
    }
    if (isEnter) {
      e.preventDefault();
      enableTvMode();
      return;
    }
  }

  if (tag === 'TEXTAREA' || (active?.isContentEditable ?? false)) {
    if (!isEnter || e.shiftKey) return; // keep native text editing; Down/Up still navigate
  }

  if (tag === 'INPUT' && TEXT_INPUT_TYPES.has(inputType)) {
    if (dir === 'left' || dir === 'right') return; // caret movement
    if (isEnter) {
      e.preventDefault();
      enableTvMode();
      const input = active as HTMLInputElement;
      if (input.form && typeof input.form.requestSubmit === 'function') {
        input.form.requestSubmit();
      } else {
        input.blur();
      }
      return;
    }
    if (dir === 'up' || dir === 'down') {
      // Spatial navigation anchored on the text field's position.
      spatialAnchor = active;
      active?.blur();
    }
  }

  if (dir) {
    e.preventDefault();
    enableTvMode();
    moveFocus(dir, spatialAnchor);
    return;
  }

  if (isEnter) {
    if (!active || active === document.body || active === document.documentElement) {
      e.preventDefault();
      enableTvMode();
      focusFirstInScope();
      return;
    }

    if (!isElementVisible(active)) {
      e.preventDefault();
      enableTvMode();
      focusFirstInScope();
      return;
    }

    e.preventDefault();
    enableTvMode();
    active.click();
    scheduleOverlayFocus();
  }
}

export function installTvNavigation(): void {
  if (installed) return;
  installed = true;

  document.addEventListener('keydown', handleKeyDown, true);

  document.addEventListener(
    'focusin',
    (e) => {
      const target = e.target as HTMLElement | null;
      if (target && target !== document.body && isElementVisible(target)) {
        lastGoodFocus = target;
      }
    },
    true,
  );

  // Mouse / air-mouse users keep normal browser behaviour until a D-pad arrow is pressed.
  window.addEventListener(
    'pointerdown',
    () => {
      document.documentElement.classList.remove('ft-tv-nav');
    },
    true,
  );

  const observer = new MutationObserver(() => {
    if (!isTvMode()) return;
    scheduleOverlayFocus();
  });
  const startObserver = () => {
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    } else {
      window.setTimeout(startObserver, 50);
    }
  };
  startObserver();

  // Bridge used by the Android TV WebView wrapper for the hardware Back key.
  (window as unknown as { __ftTvBack?: () => boolean }).__ftTvBack = () => {
    enableTvMode();
    return handleBack();
  };
  (window as unknown as { __ftTvKey?: (key: string) => void }).__ftTvKey = (key: string) => {
    enableTvMode();
    if (key === 'ArrowUp') moveFocus('up');
    else if (key === 'ArrowDown') moveFocus('down');
    else if (key === 'ArrowLeft') moveFocus('left');
    else if (key === 'ArrowRight') moveFocus('right');
    else if (key === 'Enter') {
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body) active.click();
      else focusFirstInScope();
    }
  };
}
