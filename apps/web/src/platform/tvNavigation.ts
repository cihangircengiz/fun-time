/**
 * Android TV / D-pad spatial navigation for the Fun-Time web app.
 *
 * Chromium's built-in focus traversal is document-order based and invisible on
 * TVs, which makes remote-control navigation unusable. This module:
 *  - activates a TV focus mode on the first arrow key press (`html.ft-tv-nav`),
 *  - moves focus geometrically (Up/Down/Left/Right) between visible controls,
 *  - activates the focused control with Enter / DPAD_CENTER,
 *  - traps focus inside the top-most full-screen modal/overlay,
 *  - remembers the previous focus when an overlay closes,
 *  - exposes `window.__ftTvBack()` for the Android TV WebView wrapper's Back key.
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

type Direction = 'up' | 'down' | 'left' | 'right';

let installed = false;
let lastGoodFocus: HTMLElement | null = null;
let overlayFocusTimer: number | null = null;

const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'url',
  'tel',
  'email',
  'password',
  'number',
]);

function enableTvMode(): void {
  if (!document.documentElement.classList.contains('ft-tv-nav')) {
    document.documentElement.classList.add('ft-tv-nav');
  }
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

function focusElement(el: HTMLElement, scroll = true): void {
  el.focus({ preventScroll: true });
  if (scroll) {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
  }
  lastGoodFocus = el;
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
      const vOverlap = Math.min(curRect.bottom, rect.bottom) - Math.max(curRect.top, rect.top);
      overlap = vOverlap;
    } else {
      primary = dir === 'down' ? dy : -dy;
      secondary = Math.abs(dx);
      const hOverlap = Math.min(curRect.right, rect.right) - Math.max(curRect.left, rect.left);
      overlap = hOverlap;
    }

    // Candidate must be in the requested direction.
    if (primary <= 1) continue;

    let score = primary + secondary * 2.4;
    if (overlap > 0) score *= 0.3;
    // Prefer candidates that are more closely aligned on the perpendicular axis.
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
  focusElement(candidates[0]);
  return true;
}

function scheduleOverlayFocus(): void {
  if (overlayFocusTimer !== null) window.clearTimeout(overlayFocusTimer);
  overlayFocusTimer = window.setTimeout(() => {
    overlayFocusTimer = null;
    const overlay = findTopOverlay(true);
    if (!overlay) return;
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && overlay.contains(active) && isElementVisible(active)) {
      return;
    }
    const candidates = collectCandidates(overlay);
    if (candidates.length > 0) focusElement(candidates[0]);
  }, 70);
}

function findCloseButton(overlay: HTMLElement): HTMLElement | null {
  const buttons = Array.from(overlay.querySelectorAll<HTMLElement>('button, [role="button"]')).filter(
    isElementVisible,
  );
  if (buttons.length === 0) return null;

  const closeLabel = /(kapat|close|geri|dön|don|exit|çık|vazgeç)/i;
  const labelled = buttons.find((b) => {
    const label = `${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''} ${b.textContent || ''}`;
    return closeLabel.test(label);
  });
  if (labelled) return labelled;

  // Icon-only buttons placed in the top-right corner are almost always close buttons.
  const overlayRect = overlay.getBoundingClientRect();
  const corner = buttons.find((b) => {
    const r = b.getBoundingClientRect();
    const text = (b.textContent || '').trim();
    return (
      text === '' &&
      r.top < overlayRect.top + overlayRect.height * 0.25 &&
      r.right > overlayRect.right - overlayRect.width * 0.25
    );
  });
  if (corner) return corner;

  // Dialog: use first icon-only button if present.
  const iconOnly = buttons.find((b) => (b.textContent || '').trim() === '');
  return iconOnly ?? null;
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

function handleBack(): boolean {
  const active = document.activeElement as HTMLElement | null;
  if (isNativeTextControl(active) || active?.tagName === 'SELECT') {
    active?.blur();
    return true;
  }

  // Let page-level Escape listeners (modals, QR overlay, countdown) run first;
  // our own keydown listener sees the same event so we also close the top overlay here.
  const overlay = findTopOverlay(false);
  if (overlay) {
    const closeBtn = findCloseButton(overlay);
    if (closeBtn) {
      closeBtn.click();
      return true;
    }
    return true; // swallow back inside a modal even if no close button is detected
  }
  return false;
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
    // Escape should also reach existing window listeners; don't stop propagation.
    if (handled && key === 'Escape') e.preventDefault();
    return;
  }

  if (!dir && !isEnter) return;

  const active = document.activeElement as HTMLElement | null;
  const tag = active?.tagName ?? '';
  const inputType = tag === 'INPUT' ? (active as HTMLInputElement).type : '';
  let spatialAnchor: HTMLElement | null = active;

  // Native form controls keep their own arrow-key behaviour where it matters.
  if (tag === 'SELECT') return;

  if (tag === 'TEXTAREA' || active?.isContentEditable) {
    if (!isEnter || e.shiftKey) return; // let text editing work; Ctrl/Enter or blur to leave
  }

  if (tag === 'INPUT' && TEXT_INPUT_TYPES.has(inputType)) {
    if (dir === 'left' || dir === 'right') return; // caret movement
    if (isEnter) {
      // D-pad center on a text field: drop focus so the user can navigate to the submit button.
      e.preventDefault();
      active?.blur();
      return;
    }
    if (dir === 'up' || dir === 'down') {
      // fall through to spatial navigation, anchored on the text field's position
      spatialAnchor = active;
      active?.blur();
    }
  }

  if (tag === 'INPUT' && inputType === 'range' && (dir === 'left' || dir === 'right')) {
    return; // native slider adjust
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

    if (tag === 'INPUT' && inputType === 'range') {
      e.preventDefault();
      enableTvMode();
      active.click();
      return;
    }
    if (tag === 'SELECT' || tag === 'TEXTAREA' || active.isContentEditable) {
      return;
    }
    if (tag === 'INPUT' && TEXT_INPUT_TYPES.has(inputType)) {
      e.preventDefault();
      active.focus();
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

  // Air-mouse / mouse users keep normal browser behaviour until a D-pad arrow is pressed.
  window.addEventListener(
    'pointerdown',
    () => {
      document.documentElement.classList.remove('ft-tv-nav');
    },
    true,
  );

  const observer = new MutationObserver(() => {
    if (!document.documentElement.classList.contains('ft-tv-nav')) return;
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
    if (key === 'ArrowUp') {
      enableTvMode();
      moveFocus('up');
    } else if (key === 'ArrowDown') {
      enableTvMode();
      moveFocus('down');
    } else if (key === 'ArrowLeft') {
      enableTvMode();
      moveFocus('left');
    } else if (key === 'ArrowRight') {
      enableTvMode();
      moveFocus('right');
    } else if (key === 'Enter') {
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body) active.click();
      else {
        enableTvMode();
        focusFirstInScope();
      }
    }
  };
}
