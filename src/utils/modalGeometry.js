import { is } from './type.js';
import { MODAL_FLOATING_EDGE_MARGIN_PX } from './selectPositioning.js';

/**
 * Extracts a deterministic per-feature slug from a modal title by stripping
 * dynamic per-entity / per-repository / per-instance suffixes (`—`, `–`, ` - `, `(`, `:`, `|`, `·`).
 *
 * Examples:
 * - "Working Tree Diff — bitcoin-logo (±5 uncommitted on main)" -> "working_tree_diff"
 * - "Confirm Git Push — milowice-pl" -> "confirm_git_push"
 * - "🏗️ Gitea Live Build Stream — dashboard-app" -> "gitea_live_build_stream"
 */
export function extractFeatureTitleSlug(title) {
  const raw = is(title, 'string') ? title : String(title || '');
  if (!raw.trim()) return '';

  const featurePart = raw
    .split(/\s+[—–|-]\s+|\s*[:|·]\s+|\s*\(/)[0]
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  return featurePart;
}

/**
 * Parses numeric pixel values or CSS viewport-unit strings ('80vh', '94vw', '680px')
 * into concrete pixels for bounding-box clamping.
 */
export function resolveCssViewportPixels(dim, viewportSpan, fallbackPx) {
  if (is(dim, 'number') && Number.isFinite(dim) && dim > 0) {
    return dim;
  }
  if (is(dim, 'string')) {
    const trimmed = dim.trim().toLowerCase();
    const num = Number.parseFloat(trimmed);
    if (Number.isFinite(num) && num > 0) {
      if (trimmed.endsWith('vh') || trimmed.endsWith('vw') || trimmed.endsWith('%')) {
        return Math.round((num / 100) * viewportSpan);
      }
      if (trimmed.endsWith('px') || /^[0-9.]+$/.test(trimmed)) {
        return Math.round(num);
      }
    }
  }
  return fallbackPx;
}

/**
 * Resolves the CSS Layout Viewport (`window.innerWidth` / `window.innerHeight`), intentionally
 * ignoring `window.visualViewport` (`LAYOUT-VIEWPORT-01`).
 *
 * Why:
 * - Browser layout zoom (`Cmd+` / `Cmd-`) and window resizes update `window.innerWidth / innerHeight`
 *   and fire `window` `resize` -> modals/lightboxes clamp gracefully and restore when zoomed back out.
 * - Trackpad/touch pinch-zoom only shrinks `window.visualViewport` (`scale > 1`) without changing
 *   the layout viewport -> optical magnification MUST NEVER shrink, clamp, or mutate modal layout.
 */
export function resolveLayoutViewport(
  win = globalThis.window,
  { width: fallbackWidth = 1280, height: fallbackHeight = 800 } = {}
) {
  if (!is(win, Object)) {
    return { width: fallbackWidth, height: fallbackHeight };
  }
  const rawW = Number(win.innerWidth) || Number(win.document?.documentElement?.clientWidth) || fallbackWidth;
  const rawH = Number(win.innerHeight) || Number(win.document?.documentElement?.clientHeight) || fallbackHeight;
  return {
    width: Math.round(rawW > 0 ? rawW : fallbackWidth),
    height: Math.round(rawH > 0 ? rawH : fallbackHeight),
  };
}

/**
 * Clamps persisted modal geometry (`x`, `y`, `width`, `height`) to the active viewport
 * while preserving user-chosen coordinates on split-screen panes where default modal
 * width (e.g. 1160px) exceeds the current browser width.
 */
export function clampModalGeometryBox(
  box,
  {
    viewportWidth = 1280,
    viewportHeight = 800,
    minWidth = 320,
    minHeight = 200,
    fallbackWidth = 600,
    fallbackHeight = 460,
    edgeMargin = MODAL_FLOATING_EDGE_MARGIN_PX,
  } = {}
) {
  const vw = is(viewportWidth, 'number') && viewportWidth > 0 ? viewportWidth : 1280;
  const vh = is(viewportHeight, 'number') && viewportHeight > 0 ? viewportHeight : 800;
  const margin = Math.max(0, Number(edgeMargin ?? MODAL_FLOATING_EDGE_MARGIN_PX) || 0);
  const sizeGutter = Math.max(16, margin * 2);
  const safeMinW = Math.min(minWidth, Math.max(240, vw - sizeGutter));
  const safeMinH = Math.min(minHeight, Math.max(160, vh - sizeGutter));

  let w = is(box?.width, 'number') && Number.isFinite(box.width) ? box.width : null;
  let h = is(box?.height, 'number') && Number.isFinite(box.height) ? box.height : null;

  if (w !== null) {
    w = Math.max(safeMinW, Math.min(w, Math.max(safeMinW, vw - sizeGutter)));
  }
  if (h !== null) {
    h = Math.max(safeMinH, Math.min(h, Math.max(safeMinH, vh - sizeGutter)));
  }

  let x = is(box?.x, 'number') && Number.isFinite(box.x) ? box.x : null;
  let y = is(box?.y, 'number') && Number.isFinite(box.y) ? box.y : null;

  if (x !== null && y !== null) {
    const resolvedFallbackW = Math.min(
      resolveCssViewportPixels(fallbackWidth, vw, 600),
      Math.max(safeMinW, vw - sizeGutter)
    );
    const resolvedFallbackH = Math.min(
      resolveCssViewportPixels(fallbackHeight, vh, 460),
      Math.max(safeMinH, vh - sizeGutter)
    );
    const effectiveW = w ?? resolvedFallbackW;
    const effectiveH = h ?? resolvedFallbackH;

    // Guarantee at least 160px of horizontal window & 48px of header remain reachable inside viewport.
    // Modals default to `edgeMargin = 0` so they may dock flush against screen edges (unlike selects/tooltips at 8px).
    const requiredVisibleW = Math.min(effectiveW, Math.max(160, Math.min(effectiveW, vw - sizeGutter)));
    const requiredVisibleH = Math.min(effectiveH, Math.max(48, Math.min(effectiveH, vh - sizeGutter)));

    const minX = margin;
    const minY = margin;
    const maxX = Math.max(minX, vw - margin - requiredVisibleW);
    const maxY = Math.max(minY, vh - margin - requiredVisibleH);

    x = Math.max(minX, Math.min(x, maxX));
    y = Math.max(minY, Math.min(y, maxY));
  }

  return { x, y, width: w, height: h };
}
