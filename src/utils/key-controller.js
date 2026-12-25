/**
 * @gkucmierz/nano-ui Keyboard Controller Bridge & UI DOM-Group Navigation Helpers.
 *
 * Re-exports the canonical Layer-0 `@gkucmierz/key-controller` engine (Single Source of Truth —
 * zero duplicated engine code) and adds ONLY Nano UI-specific DOM pill/card group stepping
 * and global shell shortcut dispatch helpers.
 *
 * Shares the global singleton via `Symbol.for('@gkucmierz/key-controller.global')`.
 */

import {
  NON_TEXT_INPUT_TYPES,
  isEditableTextTarget,
  isKeyAcceptedByEditableTarget,
  isNativeControlConflict,
  parseKeyCombo,
  createKeyController,
  getGlobalKeyController,
} from '@gkucmierz/key-controller';

export {
  NON_TEXT_INPUT_TYPES,
  isEditableTextTarget,
  isKeyAcceptedByEditableTarget,
  isNativeControlConflict,
  parseKeyCombo,
  createKeyController,
  getGlobalKeyController,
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
  if (!el || Object.prototype.toString.call(el) !== '[object Object]' && !el.nodeType) return false;
  if (el.classList && ACTIVE_OPTION_CLASSES.some((cls) => el.classList.contains(cls))) {
    return true;
  }
  if (el.getAttribute instanceof Function) {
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
  if (!el || (Object.prototype.toString.call(el) !== '[object Object]' && !el.nodeType)) return false;
  if (el.disabled || (el.getAttribute instanceof Function && el.getAttribute('aria-disabled') === 'true')) {
    return false;
  }
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'BUTTON') return true;
  if (el.classList && INTERACTIVE_ITEM_CLASSES.some((cls) => el.classList.contains(cls))) {
    return true;
  }
  const role = el.getAttribute instanceof Function ? String(el.getAttribute('role') || '') : '';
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
  while (cur && cur !== boundaryEl && cur !== globalThis.document?.body) {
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
  if (!boundaryEl || !(boundaryEl.querySelectorAll instanceof Function)) return false;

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
  if (nextEl && nextEl.click instanceof Function) {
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
 */
export const dispatchGlobalShellShortcut = (event, handlers = {}) => {
  if (!event || !handlers) return false;
  if (isEditableTextTarget(event.target)) return false;

  if (event.key === 'Escape') {
    if (handlers.onEscape instanceof Function) {
      const closed = handlers.onEscape(event);
      if (closed !== false) {
        if (event.preventDefault instanceof Function) event.preventDefault();
        return true;
      }
    }
    return false;
  }

  if (event.ctrlKey || event.metaKey || event.altKey) return false;

  if (event.key === '?' && handlers.onHelp instanceof Function) {
    if (event.preventDefault instanceof Function) event.preventDefault();
    handlers.onHelp(event);
    return true;
  }

  const lower = String(event.key || '').toLowerCase();
  if (lower === 'l' && handlers.onLocale instanceof Function) {
    if (event.preventDefault instanceof Function) event.preventDefault();
    handlers.onLocale(event);
    return true;
  }
  if (lower === 't' && handlers.onTheme instanceof Function) {
    if (event.preventDefault instanceof Function) event.preventDefault();
    handlers.onTheme(event);
    return true;
  }
  if (lower === 'm' && handlers.onMute instanceof Function) {
    if (event.preventDefault instanceof Function) event.preventDefault();
    handlers.onMute(event);
    return true;
  }

  return false;
};

export default createKeyController;
