import { is, isCallable } from '../utils/type.js';

export const ORBIT_BORDER_CLASS = 'nano-v-orbit-border';
export const ORBIT_BORDER_ACTIVE_CLASS = 'is-nano-orbit-active';
export const ORBIT_BORDER_PAUSED_CLASS = 'is-nano-orbit-paused';

export const ORBIT_BORDER_DEFAULTS = Object.freeze({
  colors: Object.freeze(['#f59e0b', '#38bdf8']),
  segments: Object.freeze([
    Object.freeze({ color: '#f59e0b', weight: 1 }),
    Object.freeze({ color: '#38bdf8', weight: 1 }),
  ]),
  ratio: 0.5,
  fill: 1,
  blend: 0.02,
  stepPct: 0,
  width: 1.5,
  inset: 0,
  duration: 3.2,
  direction: 'cw',
  paused: false,
  glow: 0.45,
  trackAlpha: 0.15,
  softEdgeDeg: 12,
});

const ORBIT_STYLE_PROPS = Object.freeze([
  '--nano-ob-stops',
  '--nano-ob-width',
  '--nano-ob-inset',
  '--nano-ob-duration',
  '--nano-ob-direction',
  '--nano-ob-shadow',
]);

const isStr = (val) => is(val, 'string');
const isNum = (val) => is(val, 'number');
const isArr = (val) => is(val, 'array');
const isObj = (val) => is(val, 'object');
const isFn = (val) => isCallable(val);

const clampNum = (val, min, max) => Math.min(max, Math.max(min, val));
const fmtDeg = (deg) => `${Number(clampNum(deg, 0, 360).toFixed(2))}deg`;

const normalizeUnitFraction = (raw, fallback) => {
  if (!isNum(raw) || !Number.isFinite(raw)) return fallback;
  if (raw <= 0) return 0;
  const scaled = raw > 1 ? raw / 100 : raw;
  return clampNum(scaled, 0, 1);
};

const normalizeBlendFraction = (raw, fallback) => {
  if (!isNum(raw) || !Number.isFinite(raw)) return fallback;
  if (raw <= 0) return 0;
  const scaled = raw > 1 ? raw / 100 : raw;
  return Number(clampNum(scaled, 0, 0.25).toFixed(4));
};

const sanitizeColorToken = (raw) => {
  if (!isStr(raw)) return '';
  const trimmed = raw.trim();
  if (!trimmed || /[;{}<>]/.test(trimmed)) return '';
  return trimmed;
};

const parseWeightedList = (rawList) => {
  if (!isArr(rawList)) return { segments: [], hasExplicitWeights: false };
  const segments = [];
  let hasExplicitWeights = false;

  for (const item of rawList) {
    if (isStr(item)) {
      const color = sanitizeColorToken(item);
      if (color) {
        segments.push({ color, weight: 1 });
      }
      continue;
    }

    if (isObj(item)) {
      const color = sanitizeColorToken(item.color ?? item.hex ?? item.value);
      if (!color) continue;
      if ('weight' in item) {
        hasExplicitWeights = true;
        const w = Number(item.weight);
        if (!Number.isFinite(w) || w <= 0) continue;
        segments.push({ color, weight: w });
      } else {
        segments.push({ color, weight: 1 });
      }
    }
  }

  return { segments, hasExplicitWeights };
};

const resolveRawSegments = (rawValue) => {
  if (isStr(rawValue)) {
    const c = sanitizeColorToken(rawValue);
    return {
      segments: c ? [{ color: c, weight: 1 }] : ORBIT_BORDER_DEFAULTS.segments.map((s) => ({ ...s })),
      hasExplicitWeights: false,
    };
  }

  if (isArr(rawValue)) {
    const parsed = parseWeightedList(rawValue);
    if (parsed.segments.length > 0) return parsed;
    return {
      segments: ORBIT_BORDER_DEFAULTS.segments.map((s) => ({ ...s })),
      hasExplicitWeights: false,
    };
  }

  if (isObj(rawValue)) {
    if (isArr(rawValue.segments)) {
      const parsed = parseWeightedList(rawValue.segments);
      if (parsed.segments.length > 0) return parsed;
      return { segments: [], hasExplicitWeights: parsed.hasExplicitWeights };
    }
    if (isArr(rawValue.colors)) {
      const parsed = parseWeightedList(rawValue.colors);
      if (parsed.segments.length > 0) return parsed;
      if (parsed.hasExplicitWeights) {
        return { segments: [], hasExplicitWeights: true };
      }
    }
    const primary = sanitizeColorToken(rawValue.color ?? rawValue.primary ?? rawValue.primaryColor);
    const secondary = sanitizeColorToken(rawValue.secondaryColor ?? rawValue.secondary);
    if (primary && secondary) {
      return {
        segments: [
          { color: primary, weight: 1 },
          { color: secondary, weight: 1 },
        ],
        hasExplicitWeights: false,
      };
    }
    if (primary) {
      return { segments: [{ color: primary, weight: 1 }], hasExplicitWeights: false };
    }
    if (secondary) {
      return { segments: [{ color: secondary, weight: 1 }], hasExplicitWeights: false };
    }
  }

  return {
    segments: ORBIT_BORDER_DEFAULTS.segments.map((s) => ({ ...s })),
    hasExplicitWeights: false,
  };
};

const normalizeAndQuantizeSegments = (rawSegments, stepPct = 0) => {
  const valid = rawSegments.filter((s) => s && s.color && isNum(s.weight) && Number.isFinite(s.weight) && s.weight > 0);
  if (valid.length === 0) {
    return { segments: [], totalWeight: 0 };
  }

  const totalWeight = valid.reduce((acc, s) => acc + s.weight, 0);
  if (totalWeight <= 0) {
    return { segments: [], totalWeight: 0 };
  }

  const rawShares = valid.map((s) => s.weight / totalWeight);

  if (stepPct > 0 && valid.length >= 2 && stepPct * valid.length <= 100) {
    const totalSteps = Math.round(100 / stepPct);
    const exactSteps = rawShares.map((sh) => sh * totalSteps);
    const floored = exactSteps.map((v) => Math.max(1, Math.floor(v)));
    let diff = totalSteps - floored.reduce((acc, n) => acc + n, 0);

    if (diff > 0) {
      const order = exactSteps
        .map((v, idx) => ({ idx, rem: v - Math.floor(v) }))
        .sort((a, b) => b.rem - a.rem);
      for (let i = 0; i < diff; i++) {
        floored[order[i % order.length].idx] += 1;
      }
    } else if (diff < 0) {
      const order = exactSteps
        .map((v, idx) => ({ idx, rem: v - Math.floor(v) }))
        .sort((a, b) => a.rem - b.rem);
      let remaining = -diff;
      for (const entry of order) {
        if (remaining <= 0) break;
        if (floored[entry.idx] > 1) {
          const drop = Math.min(remaining, floored[entry.idx] - 1);
          floored[entry.idx] -= drop;
          remaining -= drop;
        }
      }
    }

    return {
      totalWeight: Number(totalWeight.toFixed(6)),
      segments: valid.map((s, idx) => ({
        color: s.color,
        weight: s.weight,
        share: Number(((floored[idx] * stepPct) / 100).toFixed(6)),
      })),
    };
  }

  return {
    totalWeight: Number(totalWeight.toFixed(6)),
    segments: valid.map((s, idx) => ({
      color: s.color,
      weight: s.weight,
      share: Number(rawShares[idx].toFixed(6)),
    })),
  };
};

/**
 * Normalizes any `v-orbit-border` binding value into a deterministic descriptor.
 *
 * Supported binding forms:
 * - `v-orbit-border` / `v-orbit-border="true"` -> default 2-color full-perimeter orbit
 * - `v-orbit-border="false"` / `null` -> inactive
 * - `v-orbit-border="'#f59e0b'"` -> single-color orbiting border
 * - `v-orbit-border="['#f59e0b', '#38bdf8']"` -> equal-weight 2-color orbiting border
 * - `v-orbit-border="[{ color: '#000', weight: 1 }, { color: '#fff', weight: 2.3 }]"` -> N weighted stops (auto-normalized to sum = 1)
 * - `v-orbit-border="{ active, segments, colors, color, secondaryColor, ratio, fill, blend, stepPct, width, inset, duration, direction, paused, glow, trackAlpha, softEdgeDeg }"`
 *
 * @param {unknown} rawValue
 */
export const resolveOrbitBorderOptions = (rawValue) => {
  if (rawValue === false || rawValue === null) {
    return {
      active: false,
      colors: [...ORBIT_BORDER_DEFAULTS.colors],
      segments: [],
      totalWeight: 0,
      ratio: ORBIT_BORDER_DEFAULTS.ratio,
      fill: ORBIT_BORDER_DEFAULTS.fill,
      blend: ORBIT_BORDER_DEFAULTS.blend,
      stepPct: ORBIT_BORDER_DEFAULTS.stepPct,
      width: ORBIT_BORDER_DEFAULTS.width,
      inset: ORBIT_BORDER_DEFAULTS.inset,
      duration: ORBIT_BORDER_DEFAULTS.duration,
      direction: ORBIT_BORDER_DEFAULTS.direction,
      paused: false,
      glow: ORBIT_BORDER_DEFAULTS.glow,
      trackAlpha: ORBIT_BORDER_DEFAULTS.trackAlpha,
      softEdgeDeg: ORBIT_BORDER_DEFAULTS.softEdgeDeg,
    };
  }

  const parsed = resolveRawSegments(rawValue);

  if (!isObj(rawValue)) {
    const normalized = normalizeAndQuantizeSegments(parsed.segments, 0);
    const firstShare = normalized.segments[0]?.share ?? 1;
    return {
      active: normalized.segments.length > 0,
      colors: normalized.segments.map((s) => s.color),
      segments: normalized.segments,
      totalWeight: normalized.totalWeight,
      ratio: normalized.segments.length > 1 ? firstShare : 1,
      fill: ORBIT_BORDER_DEFAULTS.fill,
      blend: ORBIT_BORDER_DEFAULTS.blend,
      stepPct: ORBIT_BORDER_DEFAULTS.stepPct,
      width: ORBIT_BORDER_DEFAULTS.width,
      inset: ORBIT_BORDER_DEFAULTS.inset,
      duration: ORBIT_BORDER_DEFAULTS.duration,
      direction: ORBIT_BORDER_DEFAULTS.direction,
      paused: false,
      glow: ORBIT_BORDER_DEFAULTS.glow,
      trackAlpha: ORBIT_BORDER_DEFAULTS.trackAlpha,
      softEdgeDeg: ORBIT_BORDER_DEFAULTS.softEdgeDeg,
    };
  }

  const active = !(rawValue.active === false || rawValue.enabled === false || rawValue.disabled === true);
  const stepPct = isNum(rawValue.stepPct) && rawValue.stepPct > 0
    ? Math.round(clampNum(rawValue.stepPct, 1, 50))
    : 0;

  let workingSegments = parsed.segments.map((s) => ({ ...s }));
  if (!parsed.hasExplicitWeights && workingSegments.length === 2 && 'ratio' in rawValue) {
    const r = normalizeUnitFraction(rawValue.ratio, ORBIT_BORDER_DEFAULTS.ratio);
    if (r <= 0) {
      workingSegments = [{ color: workingSegments[1].color, weight: 1 }];
    } else if (r >= 1) {
      workingSegments = [{ color: workingSegments[0].color, weight: 1 }];
    } else {
      workingSegments[0].weight = r;
      workingSegments[1].weight = Number((1 - r).toFixed(6));
    }
  }

  const normalized = normalizeAndQuantizeSegments(workingSegments, stepPct);
  const ratio = normalized.segments.length > 1
    ? Number((normalized.segments[0]?.share ?? ORBIT_BORDER_DEFAULTS.ratio).toFixed(4))
    : 1;

  let fill = normalizeUnitFraction(rawValue.fill, ORBIT_BORDER_DEFAULTS.fill);
  if (stepPct > 0 && fill > 0 && fill < 1) {
    const snappedFill = Math.round((fill * 100) / stepPct) * stepPct;
    fill = Number((clampNum(snappedFill, stepPct, 100) / 100).toFixed(4));
  }

  const blend = normalizeBlendFraction(rawValue.blend, ORBIT_BORDER_DEFAULTS.blend);

  const width = isNum(rawValue.width) && Number.isFinite(rawValue.width)
    ? Number(clampNum(rawValue.width, 0.5, 12).toFixed(2))
    : ORBIT_BORDER_DEFAULTS.width;

  const inset = isNum(rawValue.inset) && Number.isFinite(rawValue.inset)
    ? Number(clampNum(rawValue.inset, -8, 8).toFixed(2))
    : ORBIT_BORDER_DEFAULTS.inset;

  const duration = isNum(rawValue.duration) && Number.isFinite(rawValue.duration)
    ? Number(clampNum(rawValue.duration, 0.4, 60).toFixed(2))
    : ORBIT_BORDER_DEFAULTS.duration;

  const direction = rawValue.direction === 'ccw' || rawValue.direction === 'reverse' ? 'ccw' : 'cw';
  const paused = rawValue.paused === true;
  const glow = rawValue.glow === false
    ? 0
    : rawValue.glow === true
      ? ORBIT_BORDER_DEFAULTS.glow
      : normalizeUnitFraction(rawValue.glow, ORBIT_BORDER_DEFAULTS.glow);

  const trackAlpha = normalizeUnitFraction(rawValue.trackAlpha, ORBIT_BORDER_DEFAULTS.trackAlpha);
  const softEdgeDeg = isNum(rawValue.softEdgeDeg) && Number.isFinite(rawValue.softEdgeDeg)
    ? Math.round(clampNum(rawValue.softEdgeDeg, 0, 30))
    : ORBIT_BORDER_DEFAULTS.softEdgeDeg;

  return {
    active: active && fill > 0 && normalized.segments.length > 0,
    colors: normalized.segments.map((s) => s.color),
    segments: normalized.segments,
    totalWeight: normalized.totalWeight,
    ratio,
    fill,
    blend,
    stepPct,
    width,
    inset,
    duration,
    direction,
    paused,
    glow,
    trackAlpha,
    softEdgeDeg,
  };
};

/**
 * Computes exact angular arc spans (in degrees `0..360`) for 1 or N weighted color
 * segments normalized to `sum(share) = 1`.
 *
 * @param {object} opts
 */
export const computeOrbitBorderArcs = (opts) => {
  const fillDeg = Math.round(clampNum(opts.fill, 0, 1) * 360);
  const srcSegments = isArr(opts.segments) && opts.segments.length > 0
    ? opts.segments
    : normalizeAndQuantizeSegments(
      (isArr(opts.colors) ? opts.colors : []).map((color) => ({ color, weight: 1 })),
      0
    ).segments;

  if (fillDeg <= 0 || srcSegments.length === 0) {
    return {
      fillDeg: 0,
      totalWeight: 0,
      segments: [],
      primaryDeg: 0,
      secondaryDeg: 0,
      isDual: false,
      isMulti: false,
    };
  }

  if (srcSegments.length === 1) {
    const s = srcSegments[0];
    return {
      fillDeg,
      totalWeight: opts.totalWeight || s.weight || 1,
      segments: [
        {
          color: s.color,
          weight: s.weight,
          share: 1,
          startDeg: 0,
          endDeg: fillDeg,
          deg: fillDeg,
        },
      ],
      primaryDeg: fillDeg,
      secondaryDeg: 0,
      isDual: false,
      isMulti: false,
    };
  }

  // Distribute fillDeg across N segments with exact cumulative sum === fillDeg
  const totalShare = srcSegments.reduce((acc, s) => acc + (isNum(s.share) ? s.share : 0), 0) || 1;
  const segments = [];
  let cursorDeg = 0;

  for (let i = 0; i < srcSegments.length; i++) {
    const seg = srcSegments[i];
    const normShare = (isNum(seg.share) ? seg.share : 0) / totalShare;
    const isLast = i === srcSegments.length - 1;
    const remainingSlots = srcSegments.length - 1 - i;
    const remainingDeg = fillDeg - cursorDeg;
    const rawDeg = isLast ? remainingDeg : Math.round(fillDeg * normShare);
    const deg = isLast
      ? Math.max(0, remainingDeg)
      : clampNum(rawDeg, remainingDeg > remainingSlots ? 1 : 0, Math.max(0, remainingDeg - remainingSlots));
    const startDeg = cursorDeg;
    const endDeg = startDeg + deg;
    cursorDeg = endDeg;

    segments.push({
      color: seg.color,
      weight: seg.weight,
      share: Number(normShare.toFixed(6)),
      startDeg,
      endDeg,
      deg,
    });
  }

  return {
    fillDeg,
    totalWeight: opts.totalWeight || segments.reduce((acc, s) => acc + s.weight, 0),
    segments,
    primaryDeg: segments[0]?.deg || 0,
    secondaryDeg: segments[1]?.deg || 0,
    isDual: segments.length === 2,
    isMulti: segments.length >= 2,
  };
};

const mixBright = (color, whitePct = 24) =>
  `color-mix(in oklab, ${color} ${100 - whitePct}%, #ffffff)`;

const mixAlpha = (color, alphaPct) =>
  `color-mix(in oklab, ${color} ${Math.round(clampNum(alphaPct, 0, 100))}%, transparent)`;

const mixMid = (colorA, colorB) =>
  `color-mix(in oklab, ${colorA} 50%, ${colorB} 50%)`;

/**
 * Builds deterministic CSS custom property values for `v-orbit-border`.
 *
 * CRITICAL CSS-SPEC ARCHITECTURE:
 * Emits ONLY pure color stops in `--nano-ob-stops` (never embedding `var(--nano-border-angle)`
 * inside an inline custom property on the host element, which would freeze at `0deg` before
 * inheriting into `::before`). The `conic-gradient(from var(--nano-border-angle, 0deg) ...)`
 * wrapper is evaluated directly on `.nano-v-orbit-border.is-nano-orbit-active::before` where
 * `--nano-border-angle` animates live at 60/120fps.
 *
 * Supports smooth normalized seam blending (`blend = 0.02` -> 2% of 360° = 7.2°, i.e. ±3.6°
 * feather across every color junction and cyclic 0°/360° wrap).
 *
 * @param {object} opts
 */
export const buildOrbitBorderStyleVars = (opts) => {
  const arcs = computeOrbitBorderArcs(opts);
  const trackPct = Math.round(clampNum(opts.trackAlpha, 0, 1) * 100);
  const blendFrac = isNum(opts.blend) ? clampNum(opts.blend, 0, 0.25) : ORBIT_BORDER_DEFAULTS.blend;
  const blendDeg = blendFrac * 360; // 0.02 -> 7.2deg
  const softDeg = Math.max(opts.softEdgeDeg ?? ORBIT_BORDER_DEFAULTS.softEdgeDeg, blendDeg);

  let stops = 'transparent 0deg, transparent 360deg';

  if (arcs.fillDeg > 0 && arcs.segments.length > 0) {
    if (arcs.segments.length === 1) {
      const activeColor = arcs.segments[0].color;
      const bright = mixBright(activeColor, 26);
      const tail = mixAlpha(activeColor, 55);
      const track = mixAlpha(activeColor, trackPct);

      if (arcs.fillDeg >= 360) {
        stops = `${activeColor} 0deg, ${bright} 180deg, ${tail} 300deg, ${activeColor} 360deg`;
      } else {
        const leadDeg = blendDeg > 0 ? Math.min(blendDeg, arcs.fillDeg * 0.25) : 0;
        const peakDeg = Math.max(leadDeg, arcs.fillDeg * 0.72);
        const fadeEnd = Math.min(360, arcs.fillDeg + softDeg);
        const list = [];
        if (leadDeg > 0) {
          list.push(`${track} 0deg`);
          list.push(`${activeColor} ${fmtDeg(leadDeg)}`);
        } else {
          list.push(`${activeColor} 0deg`);
        }
        list.push(`${bright} ${fmtDeg(peakDeg)}`);
        list.push(`${mixAlpha(activeColor, 72)} ${fmtDeg(arcs.fillDeg)}`);
        list.push(`${track} ${fmtDeg(fadeEnd)}`);
        list.push(`${track} 360deg`);
        stops = list.join(', ');
      }
    } else {
      const segs = arcs.segments;
      const list = [];

      if (arcs.fillDeg >= 360) {
        // Full 360° cyclic multi-segment ring with smooth ±halfDeg feather at ALL junctions incl. 360° <-> 0°
        const halfWrap = blendDeg > 0
          ? Math.min(blendDeg / 2, segs[0].deg * 0.4, segs[segs.length - 1].deg * 0.4)
          : 0;
        const firstStartColor = segs[0].color;
        const lastEndColor = mixBright(segs[segs.length - 1].color, 24);
        const wrapMid = mixMid(lastEndColor, firstStartColor);

        if (halfWrap > 0) {
          list.push(`${wrapMid} 0deg`);
        }

        for (let i = 0; i < segs.length; i++) {
          const seg = segs[i];
          const prevSeg = i > 0 ? segs[i - 1] : null;
          const nextSeg = i < segs.length - 1 ? segs[i + 1] : null;

          const startPad = i === 0
            ? halfWrap
            : blendDeg > 0
              ? Math.min(blendDeg / 2, seg.deg * 0.4, prevSeg.deg * 0.4)
              : 0;
          const endPad = i === segs.length - 1
            ? halfWrap
            : blendDeg > 0
              ? Math.min(blendDeg / 2, seg.deg * 0.4, nextSeg.deg * 0.4)
              : 0;

          const sPos = seg.startDeg + startPad;
          const ePos = Math.max(sPos, seg.endDeg - endPad);
          list.push(`${seg.color} ${fmtDeg(sPos)}`);
          list.push(`${mixBright(seg.color, 24)} ${fmtDeg(ePos)}`);
        }

        if (halfWrap > 0) {
          list.push(`${wrapMid} 360deg`);
        }
      } else {
        // Partial perimeter fill (< 360°): smooth leading track->seg[0], smooth inter-segment blends, smooth trailing fade->track
        const firstColor = segs[0].color;
        const lastColor = segs[segs.length - 1].color;
        const trackStart = mixAlpha(firstColor, trackPct);
        const trackEnd = mixAlpha(lastColor, trackPct);
        const gapDeg = 360 - arcs.fillDeg;
        const leadDeg = blendDeg > 0 ? Math.min(blendDeg, segs[0].deg * 0.4, gapDeg * 0.5) : 0;

        if (leadDeg > 0) {
          list.push(`${trackStart} 0deg`);
        }

        for (let i = 0; i < segs.length; i++) {
          const seg = segs[i];
          const prevSeg = i > 0 ? segs[i - 1] : null;
          const nextSeg = i < segs.length - 1 ? segs[i + 1] : null;

          const startPad = i === 0
            ? leadDeg
            : blendDeg > 0
              ? Math.min(blendDeg / 2, seg.deg * 0.4, prevSeg.deg * 0.4)
              : 0;
          const endPad = i === segs.length - 1
            ? 0
            : blendDeg > 0
              ? Math.min(blendDeg / 2, seg.deg * 0.4, nextSeg.deg * 0.4)
              : 0;

          const sPos = seg.startDeg + startPad;
          const ePos = Math.max(sPos, seg.endDeg - endPad);
          list.push(`${seg.color} ${fmtDeg(sPos)}`);
          list.push(`${mixBright(seg.color, 24)} ${fmtDeg(ePos)}`);
        }

        const fadeEnd = Math.min(360, arcs.fillDeg + softDeg);
        list.push(`${trackEnd} ${fmtDeg(fadeEnd)}`);
        list.push(`${trackStart} 360deg`);
      }

      stops = list.join(', ');
    }
  }

  let shadow = 'none';
  if (opts.glow > 0 && arcs.fillDeg > 0 && arcs.segments.length > 0) {
    const spreadPx = Math.round(10 + opts.glow * 12);
    const alphaPct = Math.round(10 + opts.glow * 24);
    if (arcs.segments.length === 1) {
      shadow = `0 0 ${spreadPx}px -2px ${mixAlpha(arcs.segments[0].color, alphaPct)}`;
    } else {
      const topTwo = [...arcs.segments].sort((a, b) => b.share - a.share).slice(0, 2);
      const dualPct = Math.max(8, Math.round(alphaPct * 0.75));
      shadow = topTwo
        .map((seg) => `0 0 ${spreadPx}px -2px ${mixAlpha(seg.color, dualPct)}`)
        .join(', ');
    }
  }

  return {
    '--nano-ob-stops': stops,
    '--nano-ob-conic': `conic-gradient(from var(--nano-border-angle, 0deg), ${stops})`,
    '--nano-ob-width': `${opts.width}px`,
    '--nano-ob-inset': `${opts.inset}px`,
    '--nano-ob-duration': `${opts.duration}s`,
    '--nano-ob-direction': opts.direction === 'ccw' ? 'reverse' : 'normal',
    '--nano-ob-shadow': shadow,
  };
};

const ensureHostPositioning = (el, state) => {
  if (!el || !el.style) return;
  if (state.appliedRelative) return;

  const win = globalThis.window;
  const computed =
    win && isFn(win.getComputedStyle) && el.nodeType === 1
      ? win.getComputedStyle(el)
      : null;

  if (!computed || !computed.position || computed.position === 'static') {
    if (!el.style.position) {
      state.prevPosition = el.style.position;
      el.style.position = 'relative';
      state.appliedRelative = true;
    }
  }
};

const restoreHostPositioning = (el, state) => {
  if (!el || !el.style || !state || !state.appliedRelative) return;
  el.style.position = state.prevPosition || '';
  state.appliedRelative = false;
  state.prevPosition = '';
};

const clearOrbitStyleVars = (el) => {
  if (!el || !el.style || !isFn(el.style.removeProperty)) return;
  for (const prop of ORBIT_STYLE_PROPS) {
    el.style.removeProperty(prop);
  }
};

const applyOrbitBorder = (el, binding) => {
  if (!el) return;
  if (!el._orbitBorderState) {
    el._orbitBorderState = { appliedRelative: false, prevPosition: '' };
  }
  const state = el._orbitBorderState;
  const opts = resolveOrbitBorderOptions(binding?.value);

  el.classList?.add(ORBIT_BORDER_CLASS);

  if (!opts.active) {
    el.classList?.remove(ORBIT_BORDER_ACTIVE_CLASS, ORBIT_BORDER_PAUSED_CLASS);
    clearOrbitStyleVars(el);
    restoreHostPositioning(el, state);
    return;
  }

  ensureHostPositioning(el, state);
  const vars = buildOrbitBorderStyleVars(opts);
  if (el.style && isFn(el.style.setProperty)) {
    for (const prop of ORBIT_STYLE_PROPS) {
      el.style.setProperty(prop, vars[prop]);
    }
  }

  el.classList?.add(ORBIT_BORDER_ACTIVE_CLASS);
  if (opts.paused) {
    el.classList?.add(ORBIT_BORDER_PAUSED_CLASS);
  } else {
    el.classList?.remove(ORBIT_BORDER_PAUSED_CLASS);
  }
};

const OrbitBorder = {
  mounted(el, binding) {
    applyOrbitBorder(el, binding);
  },
  updated(el, binding) {
    applyOrbitBorder(el, binding);
  },
  unmounted(el) {
    if (!el) return;
    el.classList?.remove(ORBIT_BORDER_CLASS, ORBIT_BORDER_ACTIVE_CLASS, ORBIT_BORDER_PAUSED_CLASS);
    clearOrbitStyleVars(el);
    if (el._orbitBorderState) {
      restoreHostPositioning(el, el._orbitBorderState);
      delete el._orbitBorderState;
    }
  },
};

export default OrbitBorder;
