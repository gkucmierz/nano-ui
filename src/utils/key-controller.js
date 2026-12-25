/**
 * @gkucmierz/key-controller (1st-Party Built-In Engine for @gkucmierz/nano-ui)
 * Ultra-minimal, focus-aware keyboard shortcut front-controller with automatic
 * used-modifier collision resolution (`ignoreUsedKeyModifiers`) — supporting both
 * standard modifiers (`Shift`, `Ctrl`, `Alt`, `Meta`) and held letter/key modifiers
 * (e.g. `C+ArrowLeft`, `U+ArrowRight`).
 *
 * Shares the global singleton via `Symbol.for('@gkucmierz/key-controller.global')`.
 */

import { is, isCallable } from './type.js';

export const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'range',
  'button',
  'submit',
  'reset',
  'image',
  'color',
  'file',
  'hidden',
]);

const ARROW_KEYS = new Set(['arrowleft', 'arrowright', 'arrowup', 'arrowdown']);

export const isEditableTextTarget = (target) => {
  if (!is(target, Object)) return false;
  if (target.isContentEditable || target.contentEditable === 'true') return true;

  const tag = String(target.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') {
    return !target.readOnly && !target.disabled;
  }
  if (tag === 'INPUT') {
    const type = String(target.type || 'text').toLowerCase();
    if (NON_TEXT_INPUT_TYPES.has(type)) return false;
    return !target.readOnly && !target.disabled;
  }
  return false;
};

const NATIVE_SPACE_ROLES = new Set([
  'button',
  'switch',
  'checkbox',
  'option',
  'radio',
  'tab',
  'menuitem',
  'gridcell',
]);

const NATIVE_SPACE_ANCESTOR_SELECTOR = [
  'button',
  'a[href]',
  'summary',
  ...[...NATIVE_SPACE_ROLES].map((r) => `[role="${r}"]`),
].join(', ');

export const isNativeControlConflict = (target, normalizedKey) => {
  if (!is(target, Object)) return false;
  const tag = String(target.tagName || '').toUpperCase();
  const type = tag === 'INPUT' ? String(target.type || '').toLowerCase() : '';
  const role = isCallable(target.getAttribute)
    ? String(target.getAttribute('role') || '').toLowerCase()
    : '';

  if (normalizedKey === ' ' || normalizedKey === 'space' || normalizedKey === 'enter') {
    if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return true;
    if (tag === 'INPUT' && NON_TEXT_INPUT_TYPES.has(type) && type !== 'range') return true;
    if (NATIVE_SPACE_ROLES.has(role)) return true;
    if (isCallable(target.closest) && target.closest(NATIVE_SPACE_ANCESTOR_SELECTOR)) {
      return true;
    }
  }

  if (ARROW_KEYS.has(normalizedKey)) {
    if ((tag === 'INPUT' && (type === 'range' || type === 'radio')) || role === 'slider') {
      return true;
    }
  }

  return false;
};

const normalizeKeyName = (rawKey) => {
  const rawStr = String(rawKey ?? '');
  if (rawStr === ' ') return ' ';
  const k = rawStr.trim().toLowerCase();
  if (k === 'space' || k === 'spacebar') return ' ';
  if (k === 'esc') return 'escape';
  if (k === 'left') return 'arrowleft';
  if (k === 'right') return 'arrowright';
  if (k === 'up') return 'arrowup';
  if (k === 'down') return 'arrowdown';
  return k;
};

const sameHeldKeys = (a, b) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
};

export const parseKeyCombo = (combo) => {
  const rawStr = String(combo ?? '');
  if (rawStr === ' ') {
    return { key: ' ', shift: false, ctrl: false, alt: false, meta: false, heldKeys: [] };
  }
  const raw = rawStr.trim();
  if (raw === '+') {
    return { key: '+', shift: false, ctrl: false, alt: false, meta: false, heldKeys: [] };
  }

  const parts = raw
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  const spec = {
    key: '',
    shift: false,
    ctrl: false,
    alt: false,
    meta: false,
    heldKeys: [],
  };

  for (let i = 0; i < parts.length; i++) {
    const token = parts[i].toLowerCase();
    if (i < parts.length - 1) {
      if (token === 'shift') {
        spec.shift = true;
        continue;
      }
      if (token === 'ctrl' || token === 'control') {
        spec.ctrl = true;
        continue;
      }
      if (token === 'alt' || token === 'option') {
        spec.alt = true;
        continue;
      }
      if (token === 'meta' || token === 'cmd' || token === 'command') {
        spec.meta = true;
        continue;
      }
      const modKey = normalizeKeyName(parts[i]);
      if (modKey && !spec.heldKeys.includes(modKey)) {
        spec.heldKeys.push(modKey);
      }
      continue;
    }
    spec.key = normalizeKeyName(parts[i]);
  }

  spec.heldKeys.sort();
  return spec;
};

const MODIFIER_ONLY_KEYS = new Set(['shift', 'control', 'alt', 'meta', 'capslock', 'dead', 'process']);

export const createKeyController = ({
  target = typeof window !== 'undefined' ? window : null,
  now = () => Date.now(),
} = {}) => {
  const bindings = new Set();
  const sequenceBindings = new Set();
  const heldKeyState = new Map();
  let seqBuffer = '';
  let seqLastTs = 0;
  let isListening = false;

  const resetSequenceBuffer = () => {
    seqBuffer = '';
    seqLastTs = 0;
  };

  const getActiveSequenceEntries = (inEditableText) => {
    const active = [];
    for (const entry of sequenceBindings) {
      if (entry.enabled && entry.enabled() === false) continue;
      if (inEditableText && !entry.allowInInput) continue;
      active.push(entry);
    }
    return active;
  };

  const handleSequenceKeyDown = (e, eventKey, inEditableText, ctrl, alt, meta) => {
    if (sequenceBindings.size === 0) return false;

    const activeEntries = getActiveSequenceEntries(inEditableText);
    if (activeEntries.length === 0) {
      resetSequenceBuffer();
      return false;
    }

    if (eventKey === 'escape') {
      if (seqBuffer.length > 0) {
        resetSequenceBuffer();
        if (typeof e.preventDefault === 'function') e.preventDefault();
        return true;
      }
      return false;
    }

    if (ctrl || alt || meta) {
      resetSequenceBuffer();
      return false;
    }

    if (MODIFIER_ONLY_KEYS.has(eventKey)) {
      return false;
    }

    const rawChar = String(e.key ?? '');
    if (rawChar.length !== 1) {
      resetSequenceBuffer();
      return false;
    }

    if (e.repeat) {
      return seqBuffer.length > 0;
    }

    const ts = Number(now());
    const maxTimeout = activeEntries.reduce((acc, entry) => Math.max(acc, entry.timeoutMs), 0);
    if (seqBuffer.length > 0 && ts - seqLastTs > maxTimeout) {
      resetSequenceBuffer();
    }

    const char = rawChar.toLowerCase();
    const candidate = seqBuffer + char;

    const exactMatches = [];
    const prefixMatches = [];
    for (const entry of activeEntries) {
      if (seqBuffer.length > 0 && ts - seqLastTs > entry.timeoutMs) continue;
      if (entry.sequence === candidate) {
        exactMatches.push(entry);
      } else if (entry.sequence.startsWith(candidate) && entry.sequence.length > candidate.length) {
        prefixMatches.push(entry);
      }
    }

    if (exactMatches.length > 0) {
      resetSequenceBuffer();
      const orderedMatches = [...exactMatches].reverse();
      for (const entry of orderedMatches) {
        if (entry.preventDefault !== false && typeof e.preventDefault === 'function') {
          e.preventDefault();
        }
        const result = entry.handler(e);
        if (result !== false && !entry.bubble && entry.stopPropagation !== false) {
          break;
        }
      }
      return true;
    }

    if (prefixMatches.length > 0) {
      seqBuffer = candidate;
      seqLastTs = ts;
      const shouldSuppress = prefixMatches.some((entry) => entry.suppressShortcuts !== false);
      if (shouldSuppress) {
        if (
          prefixMatches.some((entry) => entry.preventDefault !== false) &&
          typeof e.preventDefault === 'function'
        ) {
          e.preventDefault();
        }
        return true;
      }
      return false;
    }

    if (seqBuffer.length > 0) {
      resetSequenceBuffer();
      const freshPrefix = activeEntries.filter(
        (entry) => entry.sequence.startsWith(char) && entry.sequence.length > 1
      );
      if (freshPrefix.length > 0) {
        seqBuffer = char;
        seqLastTs = ts;
        const shouldSuppress = freshPrefix.some((entry) => entry.suppressShortcuts !== false);
        if (shouldSuppress) {
          if (
            freshPrefix.some((entry) => entry.preventDefault !== false) &&
            typeof e.preventDefault === 'function'
          ) {
            e.preventDefault();
          }
          return true;
        }
      }
    }

    return false;
  };

  const isKeyUsedAsModifier = (key) => {
    for (const b of bindings) {
      if (b.enabled && b.enabled() === false) continue;
      if (b.heldKeys.length > 0 && b.heldKeys.includes(key)) return true;
    }
    return false;
  };

  const hasSpecificModifierBinding = (eventKey, shift, ctrl, alt, meta, activeHeldKeys) => {
    for (const b of bindings) {
      if (b.enabled && b.enabled() === false) continue;
      if (
        b.key === eventKey &&
        b.shift === shift &&
        b.ctrl === ctrl &&
        b.alt === alt &&
        b.meta === meta &&
        sameHeldKeys(b.heldKeys, activeHeldKeys)
      ) {
        return true;
      }
    }
    return false;
  };

  const handleKeyDown = (e) => {
    if (!e || e.defaultPrevented) return;
    const eventKey = normalizeKeyName(e.key);
    if (!eventKey) return;

    const domTarget = (typeof e.composedPath === 'function' && e.composedPath()[0]) || e.target;
    const inEditableText = isEditableTextTarget(domTarget);
    const shift = Boolean(e.shiftKey);
    const ctrl = Boolean(e.ctrlKey);
    const alt = Boolean(e.altKey);
    const meta = Boolean(e.metaKey);

    if (handleSequenceKeyDown(e, eventKey, inEditableText, ctrl, alt, meta)) {
      return;
    }

    if (heldKeyState.has(eventKey)) {
      return;
    }

    if (
      !shift &&
      !ctrl &&
      !alt &&
      !meta &&
      heldKeyState.size === 0 &&
      isKeyUsedAsModifier(eventKey)
    ) {
      if (!inEditableText && !isNativeControlConflict(domTarget, eventKey)) {
        heldKeyState.set(eventKey, {
          chordUsed: false,
          domTarget,
          inEditableText,
        });
        return;
      }
    }

    const activeHeldKeys = [...heldKeyState.keys()].filter((k) => k !== eventKey).sort();
    if (activeHeldKeys.length > 0) {
      for (const k of activeHeldKeys) {
        const st = heldKeyState.get(k);
        if (st) st.chordUsed = true;
      }
    }

    const anyModifierHeld = shift || ctrl || alt || meta || activeHeldKeys.length > 0;
    const exactComboClaimed = anyModifierHeld
      ? hasSpecificModifierBinding(eventKey, shift, ctrl, alt, meta, activeHeldKeys)
      : false;

    // Iterate in LIFO order (innermost / most-recently mounted local tool first,
    // bubbling down to outermost / root application bindings last).
    const orderedBindings = [...bindings].reverse();

    for (const b of orderedBindings) {
      if (b.key !== eventKey) continue;
      if (b.enabled && b.enabled() === false) continue;
      if (!b.allowRepeat && e.repeat) continue;

      if (inEditableText && !b.allowInInput && eventKey !== 'escape') continue;
      if (isNativeControlConflict(domTarget, eventKey)) continue;

      if (b.ctrl !== ctrl || b.alt !== alt || b.meta !== meta) continue;

      if (b.shift !== shift) {
        if (b.shift && !shift) continue;
        if (b.strictModifiers) continue;
        if (b.ignoreUsedKeyModifiers && exactComboClaimed) continue;
      }

      if (!sameHeldKeys(b.heldKeys, activeHeldKeys)) {
        if (b.heldKeys.length > 0) continue;
        if (b.strictModifiers) continue;
        if (b.ignoreUsedKeyModifiers && exactComboClaimed) continue;
      }

      if (b.preventDefault !== false && typeof e.preventDefault === 'function') {
        e.preventDefault();
      }
      const result = b.handler(e);
      if (result !== false && !b.bubble && b.stopPropagation !== false) {
        break;
      }
    }
  };

  const handleKeyUp = (e) => {
    if (!e) return;
    const eventKey = normalizeKeyName(e.key);
    if (!eventKey) return;

    const st = heldKeyState.get(eventKey);
    if (!st) return;
    heldKeyState.delete(eventKey);

    if (!st.chordUsed) {
      const orderedBindings = [...bindings].reverse();
      for (const b of orderedBindings) {
        if (b.key !== eventKey) continue;
        if (b.heldKeys.length > 0 || b.shift || b.ctrl || b.alt || b.meta) continue;
        if (b.enabled && b.enabled() === false) continue;
        if (st.inEditableText && !b.allowInInput && eventKey !== 'escape') continue;
        if (isNativeControlConflict(st.domTarget, eventKey)) continue;
        const result = b.handler(e);
        if (result !== false && !b.bubble && b.stopPropagation !== false) {
          break;
        }
      }
    }
  };

  const handleBlur = () => {
    heldKeyState.clear();
    resetSequenceBuffer();
  };

  const attach = () => {
    if (isListening || !target || typeof target.addEventListener !== 'function') return;
    target.addEventListener('keydown', handleKeyDown);
    target.addEventListener('keyup', handleKeyUp);
    target.addEventListener('blur', handleBlur);
    isListening = true;
  };

  const detach = () => {
    if (!isListening || !target || typeof target.removeEventListener !== 'function') return;
    target.removeEventListener('keydown', handleKeyDown);
    target.removeEventListener('keyup', handleKeyUp);
    target.removeEventListener('blur', handleBlur);
    heldKeyState.clear();
    resetSequenceBuffer();
    isListening = false;
  };

  const on = (combos, handler, options = {}) => {
    const list = Array.isArray(combos) ? combos : [combos];
    const added = [];

    for (const rawCombo of list) {
      const parsed = parseKeyCombo(rawCombo);
      const entry = {
        ...parsed,
        handler,
        ignoreUsedKeyModifiers: options.ignoreUsedKeyModifiers !== false,
        strictModifiers: Boolean(options.strictModifiers),
        allowInInput: Boolean(options.allowInInput || options.allowInEditable),
        allowRepeat: Boolean(options.allowRepeat),
        preventDefault: options.preventDefault !== false,
        bubble: Boolean(options.bubble),
        stopPropagation: options.stopPropagation !== false,
        enabled: typeof options.enabled === 'function' ? options.enabled : null,
      };
      bindings.add(entry);
      added.push(entry);
    }

    if (bindings.size + sequenceBindings.size > 0) attach();

    return () => {
      for (const entry of added) {
        bindings.delete(entry);
      }
      if (bindings.size + sequenceBindings.size === 0) detach();
    };
  };

  const onSequence = (sequences, handler, options = {}) => {
    const list = Array.isArray(sequences) ? sequences : [sequences];
    const added = [];
    const timeoutMs =
      Number.isFinite(Number(options.timeoutMs)) && Number(options.timeoutMs) > 0
        ? Number(options.timeoutMs)
        : 2000;

    for (const rawSeq of list) {
      const normalized = String(rawSeq ?? '').trim().toLowerCase();
      if (!normalized) continue;
      const entry = {
        sequence: normalized,
        handler,
        timeoutMs,
        suppressShortcuts: options.suppressShortcuts !== false,
        allowInInput: Boolean(options.allowInInput || options.allowInEditable),
        preventDefault: options.preventDefault !== false,
        bubble: Boolean(options.bubble),
        stopPropagation: options.stopPropagation !== false,
        enabled: typeof options.enabled === 'function' ? options.enabled : null,
      };
      sequenceBindings.add(entry);
      added.push(entry);
    }

    if (bindings.size + sequenceBindings.size > 0) attach();

    return () => {
      for (const entry of added) {
        sequenceBindings.delete(entry);
      }
      if (sequenceBindings.size === 0) resetSequenceBuffer();
      if (bindings.size + sequenceBindings.size === 0) detach();
    };
  };

  const bindAll = (map, sharedOptions = {}) => {
    const disposers = [];
    for (const [combo, val] of Object.entries(map || {})) {
      if (typeof val === 'function') {
        disposers.push(on(combo, val, sharedOptions));
      } else if (val && typeof val.handler === 'function') {
        disposers.push(on(combo, val.handler, { ...sharedOptions, ...val }));
      }
    }
    return () => {
      for (const off of disposers) off();
    };
  };

  const clear = () => {
    bindings.clear();
    sequenceBindings.clear();
    heldKeyState.clear();
    resetSequenceBuffer();
    detach();
  };

  return {
    on,
    onSequence,
    bindAll,
    clear,
    destroy: clear,
    resetSequenceBuffer,
    handleKeyDown,
    handleKeyUp,
    handleBlur,
    get size() {
      return bindings.size + sequenceBindings.size;
    },
  };
};

const GLOBAL_KEY_CONTROLLER_SYMBOL = Symbol.for('@gkucmierz/key-controller.global');

export const getGlobalKeyController = () => {
  if (!globalThis[GLOBAL_KEY_CONTROLLER_SYMBOL]) {
    globalThis[GLOBAL_KEY_CONTROLLER_SYMBOL] = createKeyController();
  }
  return globalThis[GLOBAL_KEY_CONTROLLER_SYMBOL];
};

/**
 * Pure modulo-wrapped index stepper: ((currentIndex + delta) % length + length) % length
 */
export const stepWrappedIndex = (currentIndex, delta, length) => {
  const n = Number(length) || 0;
  if (n <= 0) return 0;
  const cur = Math.max(0, Number(currentIndex) || 0);
  const step = Number(delta) || 0;
  return (((cur + step) % n) + n) % n;
};

const ACTIVE_OPTION_CLASSES = ['active', 'is-active', 'is-selected', 'selected'];
const INTERACTIVE_ITEM_CLASSES = [
  'nano-pill',
  'cshr-pill',
  'cshr-card',
  'nano-tri-border-card',
  'bounded-scroll-item',
  'slice-row',
  'seg-btn',
  'mode-btn',
  'preset-btn',
  'theme-pill',
  'parser-pill',
  'parser-card',
];

export const isGroupOptionActive = (el) => {
  if (!el || typeof el !== 'object') return false;
  if (el.classList && ACTIVE_OPTION_CLASSES.some((cls) => el.classList.contains(cls))) {
    return true;
  }
  if (typeof el.getAttribute === 'function') {
    if (
      el.getAttribute('aria-selected') === 'true' ||
      el.getAttribute('aria-pressed') === 'true'
    ) {
      return true;
    }
  }
  return false;
};

export const isInteractiveGroupOptionElement = (el) => {
  if (!el || typeof el !== 'object') return false;
  if (el.disabled || (typeof el.getAttribute === 'function' && el.getAttribute('aria-disabled') === 'true')) {
    return false;
  }
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'BUTTON') return true;
  if (el.classList && INTERACTIVE_ITEM_CLASSES.some((cls) => el.classList.contains(cls))) {
    return true;
  }
  const role = typeof el.getAttribute === 'function' ? String(el.getAttribute('role') || '') : '';
  return role === 'tab' || role === 'option' || role === 'radio';
};

export const getGroupInteractiveChildren = (containerEl) => {
  if (!containerEl || !containerEl.children) return [];
  const children = Array.from(containerEl.children).filter(isInteractiveGroupOptionElement);
  if (children.length < 2) return [];
  if (!children.some(isGroupOptionActive)) return [];
  return children;
};

export const resolveInteractiveDomGroup = (targetEl, boundaryEl = null) => {
  let cur = targetEl && targetEl.parentElement ? targetEl.parentElement : null;
  while (cur && cur !== boundaryEl && cur !== document?.body) {
    if (cur.classList && (cur.classList.contains('sidebar') || cur.classList.contains('nano-code-block'))) {
      return null;
    }
    const items = getGroupInteractiveChildren(cur);
    if (items.length >= 2) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
};

/**
 * Steps the active option inside a pill bar / segmented control / card grid by `delta` (-1 / +1)
 * with modulo wrap-around and invokes `.click()` on the target element.
 */
export const stepInteractiveDomGroup = (boundaryEl, delta, preferredGroupEl = null) => {
  if (!boundaryEl || typeof boundaryEl.querySelectorAll !== 'function') return false;

  let groupEl = null;
  if (
    preferredGroupEl &&
    boundaryEl.contains(preferredGroupEl) &&
    getGroupInteractiveChildren(preferredGroupEl).length >= 2
  ) {
    groupEl = preferredGroupEl;
  } else {
    const candidates = boundaryEl.querySelectorAll('div, nav, section, ul');
    for (const cand of candidates) {
      if (cand.closest && (cand.closest('.nano-code-block') || cand.closest('.sidebar'))) {
        continue;
      }
      if (getGroupInteractiveChildren(cand).length >= 2) {
        groupEl = cand;
        break;
      }
    }
  }

  if (!groupEl) return false;
  const items = getGroupInteractiveChildren(groupEl);
  if (items.length < 2) return false;

  const curIdx = items.findIndex(isGroupOptionActive);
  const nextIdx = curIdx === -1 ? (delta >= 0 ? 0 : items.length - 1) : stepWrappedIndex(curIdx, delta, items.length);
  const nextEl = items[nextIdx];
  if (nextEl && typeof nextEl.click === 'function') {
    nextEl.click();
    return true;
  }
  return false;
};

/**
 * Dispatches workspace-standard global shell shortcuts (`MODAL-GLOBAL-SHORTCUTS-01`):
 * - `Escape`: Closes the top-most open modal (`onEscape`).
 * - `?`: Toggles or opens the keyboard-shortcuts help modal (`onHelp`).
 * - `L` / `l`: Switches UI language (`onLocale`) — active even when a modal is open!
 * - `T` / `t`: Switches Light/Dark theme (`onTheme`) — active even when a modal is open!
 * - `M` / `m`: Toggles global `.nsd` audio mute (`onMute`) — active even when a modal is open!
 *
 * Automatically ignores editable inputs (`<input>`, `<textarea>`, `[contenteditable]`) and
 * browser/OS modifier combinations (`Ctrl`, `Meta`, `Alt`) so `Cmd+T`, `Cmd+L`, `Cmd+C` are never hijacked.
 *
 * @param {KeyboardEvent} event
 * @param {Object} handlers
 * @param {Function} [handlers.onLocale]
 * @param {Function} [handlers.onTheme]
 * @param {Function} [handlers.onMute]
 * @param {Function} [handlers.onHelp]
 * @param {Function} [handlers.onEscape]
 * @returns {boolean} `true` if a global shell shortcut was handled
 */
export const dispatchGlobalShellShortcut = (event, handlers = {}) => {
  if (!event || !handlers) return false;
  if (isEditableTextTarget(event.target)) return false;

  if (event.key === 'Escape') {
    if (typeof handlers.onEscape === 'function') {
      const closed = handlers.onEscape(event);
      if (closed !== false) {
        if (typeof event.preventDefault === 'function') event.preventDefault();
        return true;
      }
    }
    return false;
  }

  if (event.ctrlKey || event.metaKey || event.altKey) return false;

  if (event.key === '?' && typeof handlers.onHelp === 'function') {
    if (typeof event.preventDefault === 'function') event.preventDefault();
    handlers.onHelp(event);
    return true;
  }

  const lower = String(event.key || '').toLowerCase();
  if (lower === 'l' && typeof handlers.onLocale === 'function') {
    if (typeof event.preventDefault === 'function') event.preventDefault();
    handlers.onLocale(event);
    return true;
  }
  if (lower === 't' && typeof handlers.onTheme === 'function') {
    if (typeof event.preventDefault === 'function') event.preventDefault();
    handlers.onTheme(event);
    return true;
  }
  if (lower === 'm' && typeof handlers.onMute === 'function') {
    if (typeof event.preventDefault === 'function') event.preventDefault();
    handlers.onMute(event);
    return true;
  }

  return false;
};

export default createKeyController;
