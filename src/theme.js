// Nano UI - Synchronous Theme Initialization (Zero FOUC / Instant Execution)
import { getScopedStorageController, normalizeStorageMode, STORAGE_MODES } from './utils/storage-controller.js';

const themeStorageCtrl = getScopedStorageController('nano-ui');

const normalizeThemeValue = (val) => (val === 'light' || val === 'dark' ? val : null);

const detectHostClassTheme = () => {
  if (typeof document === 'undefined' || !document.documentElement?.classList) return null;
  const cl = document.documentElement.classList;
  const isLight = cl.contains('light') || cl.contains('theme-light');
  const isDark = cl.contains('dark') || cl.contains('theme-dark');
  if (isLight && !isDark) return 'light';
  if (isDark && !isLight) return 'dark';
  return null;
};

const detectHostExplicitTheme = () => {
  if (typeof document === 'undefined' || !document.documentElement) return null;
  const root = document.documentElement;
  const attr = normalizeThemeValue(root.getAttribute('data-theme'));
  if (attr) return attr;
  return detectHostClassTheme();
};

/**
 * Freezes all CSS transitions for 2 animation frames during a theme polarity switch
 * (`THEME-INSTANT-01`), guaranteeing instant 0ms light/dark switching without muddied
 * intermediate color/border/backdrop transitions.
 */
export const freezeThemeTransitions = (doc = typeof document !== 'undefined' ? document : null) => {
  const root = doc?.documentElement;
  if (!root?.classList) return;
  if (root.classList.contains('theme-switching')) return;
  root.classList.add('theme-switching');
  // Force synchronous style recalc before double-RAF cleanup
  void root.offsetHeight;
  const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
  if (raf) {
    raf(() => {
      raf(() => {
        root.classList.remove('theme-switching');
      });
    });
  } else if (typeof setTimeout === 'function') {
    setTimeout(() => root.classList.remove('theme-switching'), 32);
  } else {
    root.classList.remove('theme-switching');
  }
};

/**
 * Synchronizes inline `document.documentElement.style.colorScheme` whenever a host app
 * mutates `data-theme` or `.light`/`.dark` classes (prevents inline `color-scheme: dark`
 * from rendering dark OS checkboxes/scrollbars inside Light Mode), and automatically freezes
 * CSS transitions (`THEME-INSTANT-01`) when theme polarity flips at runtime.
 */
let lastObservedThemePolarity = null;
export const syncDocumentColorSchemeFromDom = () => {
  if (typeof document === 'undefined' || !document.documentElement?.style) return null;
  const resolved = detectHostExplicitTheme() || 'dark';
  if (lastObservedThemePolarity !== null && lastObservedThemePolarity !== resolved) {
    freezeThemeTransitions(document);
  }
  lastObservedThemePolarity = resolved;
  if (document.documentElement.style.colorScheme !== resolved) {
    document.documentElement.style.colorScheme = resolved;
  }
  return resolved;
};

let colorSchemeObserverInstalled = false;
let syncingFromObserver = false;
const extractClassPolarityFromString = (rawClass = '') => {
  const tokens = String(rawClass || '').trim().split(/\s+/).filter(Boolean);
  if (tokens.includes('light') || tokens.includes('theme-light')) return 'light';
  if (tokens.includes('dark') || tokens.includes('theme-dark')) return 'dark';
  return null;
};

const ensureColorSchemeObserver = () => {
  if (
    colorSchemeObserverInstalled ||
    typeof MutationObserver === 'undefined' ||
    typeof document === 'undefined' ||
    !document.documentElement
  ) {
    return;
  }
  colorSchemeObserverInstalled = true;
  const obs = new MutationObserver((mutations) => {
    if (syncingFromObserver) return;
    syncingFromObserver = true;
    try {
      const root = document.documentElement;
      const classMutations = Array.isArray(mutations)
        ? mutations.filter((m) => m.attributeName === 'class')
        : [];
      const attrChanged = Array.isArray(mutations) && mutations.some((m) => m.attributeName === 'data-theme');
      if (classMutations.length > 0 && !attrChanged) {
        const classPolarity = detectHostClassTheme();
        const prevPolarity = classMutations[0].oldValue !== undefined
          ? extractClassPolarityFromString(classMutations[0].oldValue)
          : undefined;
        // Only mirror class polarity onto data-theme when an actual theme class (dark/light)
        // changed — never clobber data-theme="light" on unrelated utility classes like `preload`!
        const polarityActuallyChanged = prevPolarity === undefined || prevPolarity !== classPolarity;
        if (polarityActuallyChanged && classPolarity) {
          if (classPolarity === 'light') {
            if (root.getAttribute('data-theme') !== 'light') {
              root.setAttribute('data-theme', 'light');
            }
          } else if (root.getAttribute('data-theme') === 'light') {
            root.removeAttribute('data-theme');
          }
        }
      }
      syncDocumentColorSchemeFromDom();
    } finally {
      syncingFromObserver = false;
    }
  });
  obs.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'class'],
    attributeOldValue: true,
  });
};

/**
 * Initializes data-theme and colorScheme attributes on <html> synchronously.
 * Reads saved user preference from @gkucmierz/storage-controller (`DA_NU_theme` / `storageKey`)
 * or detects OS prefers-color-scheme.
 * Adds 'preload' class to suppress CSS transition flashes during boot.
 *
 * @param {Object} options
 * @param {string} [options.storageKey='theme'] Key in storage-controller / localStorage
 * @param {string|boolean} [options.storage='ls'] Storage mode ('ls' | 'ss' | 'none')
 * @param {string} [options.appPrefix=''] Optional host application prefix override
 * @param {string} [options.defaultTheme='dark'] Fallback theme ('dark' | 'light')
 * @returns {string} The active theme ('dark' | 'light')
 */
export const initTheme = ({
  storageKey = 'theme',
  storage = 'ls',
  appPrefix = '',
  defaultTheme = 'dark',
} = {}) => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return defaultTheme;
  }

  try {
    const mode = normalizeStorageMode(storage, STORAGE_MODES.LS);
    let saved = null;

    if (mode !== STORAGE_MODES.NONE) {
      const fromCtrl = themeStorageCtrl.get(storageKey, null, {
        mode,
        appPrefix,
        raw: true,
      });
      saved = normalizeThemeValue(fromCtrl);

      if (!saved && typeof localStorage !== 'undefined' && mode === STORAGE_MODES.LS) {
        saved =
          normalizeThemeValue(localStorage.getItem(storageKey)) ||
          normalizeThemeValue(localStorage.getItem('nano-ui-theme'));
      }
    }

    const hostExplicit = detectHostExplicitTheme();
    const supportDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved || hostExplicit || (supportDark ? 'dark' : defaultTheme || 'light');

    if (theme === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }

    if (document.documentElement.style) {
      document.documentElement.style.colorScheme = theme;
    }
    const rootEl = document.documentElement;
    rootEl.classList?.add('preload');
    if (typeof setTimeout === 'function') {
      const preloadTimer = setTimeout(() => {
        rootEl.classList?.remove('preload');
      }, 60);
      if (preloadTimer && typeof preloadTimer.unref === 'function') {
        preloadTimer.unref();
      }
    }
    ensureColorSchemeObserver();
    return theme;
  } catch {
    return defaultTheme;
  }
};

/**
 * Detects whether Nano UI is loaded inside a VitePress host application
 * (where VitePress owns `<html class="dark">` and `vitepress-theme-appearance`).
 *
 * @returns {boolean}
 */
export const isVitePressHost = () => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (window.__VP_HASH_MAP__ || window.__VP_SITE_DATA__) return true;
  if (typeof document.querySelector === 'function') {
    const gen = document.querySelector('meta[name="generator"]');
    if (gen && /^VitePress\b/i.test(gen.getAttribute('content') || '')) return true;
  }
  return false;
};

/**
 * Synchronizes `<html data-theme="...">` and `style.colorScheme` from a boolean `isDark` signal
 * (used when Nano UI components are embedded inside VitePress or external theme hosts).
 *
 * @param {boolean} isDark
 * @returns {'dark' | 'light'}
 */
export const syncThemeWithHostDark = (isDark) => {
  const active = isDark ? 'dark' : 'light';
  if (typeof document !== 'undefined' && document.documentElement) {
    if (active === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    if (document.documentElement.style) {
      document.documentElement.style.colorScheme = active;
    }
  }
  return active;
};

/**
 * Auto-initializes theme polarity on module evaluation.
 * Respects VitePress or any host app that has already stamped an explicit theme
 * (`<html class="dark|light">` or `<html data-theme="dark|light">`) so unrelated
 * `localStorage` keys never create a dark-app + light-controls split-brain state.
 */
export const autoSyncHostThemeOnBoot = () => {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.documentElement) {
    return null;
  }
  if (isVitePressHost()) {
    const active = syncThemeWithHostDark(document.documentElement.classList.contains('dark'));
    ensureColorSchemeObserver();
    return active;
  }
  const hostExplicit = detectHostExplicitTheme();
  if (hostExplicit) {
    const active = syncThemeWithHostDark(hostExplicit === 'dark');
    ensureColorSchemeObserver();
    return active;
  }
  return initTheme();
};

// Immediate instant execution on module evaluation (respects VitePress or host explicit polarity)
autoSyncHostThemeOnBoot();

/**
 * Inlined client-side theme initialization logic.
 * Encapsulated as a standard JavaScript function for static analysis and clean formatting.
 *
 * @param {string} storageKey
 * @param {string} defaultTheme
 */
const clientThemeBoot = (storageKey, defaultTheme) => {
  try {
    const saved = localStorage.getItem(storageKey);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const active = (saved === 'light' || saved === 'dark')
      ? saved
      : (prefersDark ? 'dark' : defaultTheme);

    if (active === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }

    document.documentElement.style.colorScheme = active;
    document.documentElement.classList.add('preload');
  } catch {}
};

/**
 * Generates the inlined JavaScript string for synchronous execution in <head>.
 * Serializes the clean typed function into an IIFE to guarantee zero static analysis issues.
 *
 * @param {Object} [options]
 * @param {string} [options.storageKey='nano-ui-theme']
 * @param {string} [options.defaultTheme='dark']
 * @returns {string}
 */
export const getZeroFoucScript = ({ storageKey = 'nano-ui-theme', defaultTheme = 'dark' } = {}) => {
  const serializedFn = clientThemeBoot.toString();
  const safeKey = JSON.stringify(storageKey);
  const safeDefault = JSON.stringify(defaultTheme);

  return `(${serializedFn})(${safeKey}, ${safeDefault});`;
};

/**
 * Generates the critical CSS for zero FOUC and transition freezing.
 *
 * @returns {string}
 */
export const getZeroFoucStyle = () => {
  return [
    'html { background-color: #09090b; color-scheme: dark; }',
    'html[data-theme="light"] { background-color: #f8fafc; color-scheme: light; }',
    'html.preload, html.preload *, html.preload *::before, html.preload *::after,',
    'html.theme-switching, html.theme-switching *, html.theme-switching *::before, html.theme-switching *::after {',
    '  transition: none !important;',
    '}',
  ].join('\n');
};

/**
 * Generates the full HTML snippet (<script> + <style>) for inclusion in <head>.
 *
 * @param {Object} [options]
 * @returns {string}
 */
export const getZeroFoucHtml = ({ storageKey = 'nano-ui-theme', defaultTheme = 'dark' } = {}) => {
  return `<script id="nano-ui-zero-fouc">${getZeroFoucScript({ storageKey, defaultTheme })}</script>\n<style id="nano-ui-zero-fouc-style">\n${getZeroFoucStyle()}\n</style>`;
};
