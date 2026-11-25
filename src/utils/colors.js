import { clamp, normalizeAngle } from './math.js';

const toStringTag = (val) => Object.prototype.toString.call(val);
const isString = (val) => toStringTag(val) === '[object String]';
const isObject = (val) => val !== null && toStringTag(val) === '[object Object]';

/**
 * Unified SSoT lookup table mapping Nano UI semantic color preset names
 * to theme-aware CSS custom properties defined in `assets/colors.css`.
 */
export const NANO_COLOR_PRESETS = Object.freeze({
  primary: 'var(--nano-preset-primary, #0284c7)',
  indigo: 'var(--nano-preset-indigo, #6366f1)',
  cyan: 'var(--nano-preset-cyan, #00f2fe)',
  active: 'var(--nano-preset-active, #00f2fe)',
  info: 'var(--nano-preset-info, #38bdf8)',
  purple: 'var(--nano-preset-purple, #a855f7)',
  emerald: 'var(--nano-preset-emerald, #10b981)',
  success: 'var(--nano-preset-success, #16a34a)',
  danger: 'var(--nano-preset-danger, #ef4444)',
  rose: 'var(--nano-preset-rose, #f43f5e)',
  gold: 'var(--nano-preset-gold, #d97706)',
  amber: 'var(--nano-preset-amber, #f59e0b)',
  orange: 'var(--nano-preset-orange, #f97316)',
  warn: 'var(--nano-preset-warn, #facc15)',
});

/**
 * Curated list of distinct Nano UI accent preset names for deterministic cycling (`port % NANO_ACCENT_PRESETS.length`).
 */
export const NANO_ACCENT_PRESETS = Object.freeze([
  'cyan',
  'emerald',
  'purple',
  'gold',
  'indigo',
  'rose',
  'orange',
  'primary',
  'amber',
  'danger',
]);

/**
 * Deterministically maps an integer port (e.g. from `@gkucmierz/dport`) to a Nano UI color preset name
 * via `Math.abs(port) % palette.length`, keeping UI controls strictly within the Nano UI palette.
 *
 * @param {number} port - Integer port number (or hash integer)
 * @param {ReadonlyArray<string>} [palette=NANO_ACCENT_PRESETS] - Allowed Nano UI preset names
 * @returns {string} Nano UI preset name
 */
export const pickNanoPresetByPort = (port, palette = NANO_ACCENT_PRESETS) => {
  const list = Array.isArray(palette) && palette.length > 0 ? palette : NANO_ACCENT_PRESETS;
  const n = Math.trunc(Number(port));
  if (!Number.isFinite(n)) return list[0];
  const idx = ((Math.abs(n) % list.length) + list.length) % list.length;
  return list[idx];
};

/**
 * Checks whether a given color value is a named Nano UI color preset.
 *
 * @param {string} color
 * @returns {boolean}
 */
export const isNanoColorPreset = (color) =>
  isString(color) && Object.prototype.hasOwnProperty.call(NANO_COLOR_PRESETS, color.trim());

/**
 * Resolves a named Nano UI color preset (e.g. 'primary', 'cyan', 'purple', 'emerald', 'danger', 'gold')
 * to its theme-aware CSS variable, or passes through any custom CSS color string (hex, rgb, oklch, var).
 *
 * @param {string} color - Preset name or custom CSS color
 * @param {string} [fallback='primary'] - Fallback preset or CSS color when `color` is empty
 * @returns {string}
 */
export const resolveNanoColor = (color, fallback = 'primary') => {
  const key = isString(color) ? color.trim() : '';
  if (!key) return NANO_COLOR_PRESETS[fallback] || fallback;
  return NANO_COLOR_PRESETS[key] || key;
};

/**
 * Converts a single sRGB channel in [0, 1] to linear-light sRGB.
 *
 * @param {number} c - Normalized sRGB channel in [0, 1]
 * @returns {number} Linear-light value in [0, 1]
 */
export const srgbToLinear = (c) => {
  const v = clamp(c, 0, 1);
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};

/**
 * Converts a single linear-light channel in [0, 1] to gamma-encoded sRGB.
 *
 * @param {number} c - Linear-light channel
 * @returns {number} Normalized sRGB value in [0, 1]
 */
export const linearToSrgb = (c) => {
  const v = clamp(c, 0, 1);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
};

/**
 * Converts 8-bit sRGB channels (0-255) to OKLCH { l, c, h } using Björn Ottosson's Oklab model.
 *
 * @param {number} r255 - Red [0, 255]
 * @param {number} g255 - Green [0, 255]
 * @param {number} b255 - Blue [0, 255]
 * @returns {{ l: number, c: number, h: number }}
 */
export const rgbToOklch = (r255, g255, b255) => {
  const r = srgbToLinear(r255 / 255);
  const g = srgbToLinear(g255 / 255);
  const b = srgbToLinear(b255 / 255);

  const lCone = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const mCone = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const sCone = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const lRoot = Math.cbrt(lCone);
  const mRoot = Math.cbrt(mCone);
  const sRoot = Math.cbrt(sCone);

  const L = clamp(0.2104542553 * lRoot + 0.7936177850 * mRoot - 0.0040720468 * sRoot, 0, 1);
  const a = 1.9779984951 * lRoot - 2.4285922050 * mRoot + 0.4505937099 * sRoot;
  const bOk = 0.0259040371 * lRoot + 0.7827717662 * mRoot - 0.8086757660 * sRoot;

  const C = Math.max(0, Math.sqrt(a * a + bOk * bOk));
  const H = C < 1e-6 ? 0 : normalizeAngle((Math.atan2(bOk, a) * 180) / Math.PI);

  return { l: L, c: C, h: H };
};

/**
 * Converts OKLCH { l, c, h } to 8-bit sRGB { r, g, b }.
 *
 * @param {number} l - Perceptual lightness in [0, 1]
/**
 * Converts OKLCH { l, c, h } directly into unclipped linear sRGB channels { rLin, gLin, bLin }.
 *
 * @param {number} l - Perceptual lightness in [0, 1]
 * @param {number} c - Chroma >= 0
 * @param {number} h - Hue angle in degrees [0, 360)
 * @returns {{ rLin: number, gLin: number, bLin: number }}
 */
export const oklchToLinearRgb = (l, c, h) => {
  const L = clamp(l, 0, 1);
  const C = Math.max(0, c);
  const hRad = (normalizeAngle(h) * Math.PI) / 180;

  const a = C * Math.cos(hRad);
  const bOk = C * Math.sin(hRad);

  const lRoot = L + 0.3963377774 * a + 0.2158037573 * bOk;
  const mRoot = L - 0.1055613458 * a - 0.0638541728 * bOk;
  const sRoot = L - 0.0894841775 * a - 1.2914855480 * bOk;

  const lCone = lRoot * lRoot * lRoot;
  const mCone = mRoot * mRoot * mRoot;
  const sCone = sRoot * sRoot * sRoot;

  return {
    rLin: +4.0767416621 * lCone - 3.3077115913 * mCone + 0.2309699292 * sCone,
    gLin: -1.2684380046 * lCone + 2.6097574011 * mCone - 0.3413193965 * sCone,
    bLin: -0.0041960863 * lCone - 0.7034186147 * mCone + 1.7076147010 * sCone,
  };
};

/**
 * Tests whether an OKLCH coordinate `(l, c, h)` lies inside the displayable sRGB gamut `[0, 1]^3`.
 *
 * @param {number} l - Perceptual lightness in [0, 1]
 * @param {number} c - Chroma >= 0
 * @param {number} h - Hue angle in degrees
 * @param {number} [epsilon=0.0001] - Numerical tolerance
 * @returns {boolean}
 */
export const isOklchInSrgbGamut = (l, c, h, epsilon = 0.0001) => {
  const { rLin, gLin, bLin } = oklchToLinearRgb(l, c, h);
  return (
    rLin >= -epsilon &&
    rLin <= 1 + epsilon &&
    gLin >= -epsilon &&
    gLin <= 1 + epsilon &&
    bLin >= -epsilon &&
    bLin <= 1 + epsilon
  );
};

/**
 * Computes the exact maximum sRGB-displayable OKLCH chroma $C_{\max}(L, H)$ at fixed `(l, h)`
 * via 18-step binary search (~1.5e-6 precision). Prevents hue shifts caused by naive RGB clipping.
 *
 * @param {number} l - Perceptual lightness in [0, 1]
 * @param {number} h - Hue angle in degrees
 * @param {number} [maxSearch=0.4] - Upper chroma search bound
 * @returns {number}
 */
export const getMaxOklchChroma = (l, h, maxSearch = 0.4) => {
  const L = clamp(l, 0, 1);
  if (L <= 0.0005 || L >= 0.9995) return 0;
  const H = normalizeAngle(h);
  let low = 0;
  let high = Math.max(0.01, Number(maxSearch) || 0.4);
  if (isOklchInSrgbGamut(L, high, H)) return high;
  for (let i = 0; i < 18; i++) {
    const mid = (low + high) * 0.5;
    if (isOklchInSrgbGamut(L, mid, H)) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return low;
};

/**
 * Converts OKLCH { l, c, h } to 8-bit sRGB { r, g, b } with constant-hue gamut chroma clamping
 * so out-of-gamut colors never shift hue during RGB/HEX conversion.
 *
 * @param {number} l - Perceptual lightness in [0, 1]
 * @param {number} c - Chroma >= 0
 * @param {number} h - Hue angle in degrees [0, 360)
 * @returns {{ r: number, g: number, b: number }}
 */
export const oklchToRgb = (l, c, h) => {
  const L = clamp(l, 0, 1);
  const H = normalizeAngle(h);
  const rawC = Math.max(0, c);
  const safeC = isOklchInSrgbGamut(L, rawC, H)
    ? rawC
    : Math.min(rawC, getMaxOklchChroma(L, H, Math.max(0.4, rawC)));

  const { rLin, gLin, bLin } = oklchToLinearRgb(L, safeC, H);

  return {
    r: Math.round(linearToSrgb(rLin) * 255),
    g: Math.round(linearToSrgb(gLin) * 255),
    b: Math.round(linearToSrgb(bLin) * 255),
  };
};

/**
 * Converts HSL { h, s, l } (h in [0, 360), s & l in [0, 1]) to 8-bit sRGB { r, g, b }.
 *
 * @param {number} h - Hue in degrees
 * @param {number} s - Saturation in [0, 1]
 * @param {number} l - Lightness in [0, 1]
 * @returns {{ r: number, g: number, b: number }}
 */
export const hslToRgb = (h, s, l) => {
  const hue = normalizeAngle(h);
  const sat = clamp(s, 0, 1);
  const light = clamp(l, 0, 1);

  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;

  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;

  if (hue < 60) {
    rPrime = c;
    gPrime = x;
  } else if (hue < 120) {
    rPrime = x;
    gPrime = c;
  } else if (hue < 180) {
    gPrime = c;
    bPrime = x;
  } else if (hue < 240) {
    gPrime = x;
    bPrime = c;
  } else if (hue < 300) {
    rPrime = x;
    bPrime = c;
  } else {
    rPrime = c;
    bPrime = x;
  }

  return {
    r: Math.round((rPrime + m) * 255),
    g: Math.round((gPrime + m) * 255),
    b: Math.round((bPrime + m) * 255),
  };
};

/**
 * Parses a color string or object in HEX (3/4/6/8 chars), RGB/RGBA, HSL/HSLA, or OKLCH format
 * into a unified representation containing both 8-bit sRGB and OKLCH coordinates.
 *
 * @param {string|Object} color - Input color value
 * @returns {{ r: number, g: number, b: number, l: number, c: number, h: number } | null}
 */
export const parseColor = (color) => {
  if (!color) return null;

  if (isObject(color)) {
    if (Number.isFinite(color.l) && Number.isFinite(color.c) && Number.isFinite(color.h)) {
      const l = clamp(color.l, 0, 1);
      const c = Math.max(0, color.c);
      const h = normalizeAngle(color.h);
      const rgb = oklchToRgb(l, c, h);
      return { ...rgb, l, c, h };
    }
    if (Number.isFinite(color.r) && Number.isFinite(color.g) && Number.isFinite(color.b)) {
      const r = clamp(Math.round(color.r), 0, 255);
      const g = clamp(Math.round(color.g), 0, 255);
      const b = clamp(Math.round(color.b), 0, 255);
      const oklch = rgbToOklch(r, g, b);
      return { r, g, b, ...oklch };
    }
    return null;
  }

  if (!isString(color)) return null;
  const raw = color.trim();
  if (!raw) return null;

  // 1. HEX (#rgb, #rgba, #rrggbb, #rrggbbaa)
  const hexMatch = raw.match(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
  if (hexMatch) {
    const hex = hexMatch[1];
    let r = 0;
    let g = 0;
    let b = 0;
    if (hex.length === 3 || hex.length === 4) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
    } else {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    }
    const oklch = rgbToOklch(r, g, b);
    return { r, g, b, ...oklch };
  }

  // 2. OKLCH: oklch(L C H) or oklch(L, C, H)
  const oklchMatch = raw.match(/^oklch\(\s*([^\s,/)]+)[\s,]+([^\s,/)]+)[\s,]+([^\s,/)]+)/i);
  if (oklchMatch) {
    const lRaw = oklchMatch[1];
    const cRaw = oklchMatch[2];
    const hRaw = oklchMatch[3];

    let l = parseFloat(lRaw);
    if (lRaw.endsWith('%')) l /= 100;

    let c = parseFloat(cRaw);
    if (cRaw.endsWith('%')) c = (c * 0.4) / 100;

    let h = parseFloat(hRaw);
    if (hRaw.endsWith('rad')) {
      h = (h * 180) / Math.PI;
    } else if (hRaw.endsWith('turn')) {
      h *= 360;
    }

    if (!Number.isFinite(l) || !Number.isFinite(c) || !Number.isFinite(h)) return null;
    const normL = clamp(l, 0, 1);
    const normC = Math.max(0, c);
    const normH = normalizeAngle(h);
    const rgb = oklchToRgb(normL, normC, normH);
    return { ...rgb, l: normL, c: normC, h: normH };
  }

  // 3. RGB / RGBA: rgb(r, g, b) or rgb(r g b)
  const rgbMatch = raw.match(/^rgba?\(\s*([^\s,/)]+)[\s,]+([^\s,/)]+)[\s,]+([^\s,/)]+)/i);
  if (rgbMatch) {
    const parseChannel = (token) => {
      const val = parseFloat(token);
      if (!Number.isFinite(val)) return NaN;
      return token.endsWith('%') ? clamp(Math.round((val / 100) * 255), 0, 255) : clamp(Math.round(val), 0, 255);
    };
    const r = parseChannel(rgbMatch[1]);
    const g = parseChannel(rgbMatch[2]);
    const b = parseChannel(rgbMatch[3]);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
    const oklch = rgbToOklch(r, g, b);
    return { r, g, b, ...oklch };
  }

  // 4. HSL / HSLA: hsl(h, s%, l%) or hsl(h s% l%)
  const hslMatch = raw.match(/^hsla?\(\s*([^\s,/)]+)[\s,]+([^\s,/)]+)[\s,]+([^\s,/)]+)/i);
  if (hslMatch) {
    let h = parseFloat(hslMatch[1]);
    if (hslMatch[1].endsWith('rad')) {
      h = (h * 180) / Math.PI;
    } else if (hslMatch[1].endsWith('turn')) {
      h *= 360;
    }
    const sRaw = hslMatch[2];
    const lRaw = hslMatch[3];
    let s = parseFloat(sRaw);
    if (sRaw.endsWith('%') || s > 1) s /= 100;
    let l = parseFloat(lRaw);
    if (lRaw.endsWith('%') || l > 1) l /= 100;

    if (!Number.isFinite(h) || !Number.isFinite(s) || !Number.isFinite(l)) return null;
    const rgb = hslToRgb(h, s, l);
    const oklch = rgbToOklch(rgb.r, rgb.g, rgb.b);
    return { ...rgb, ...oklch };
  }

  return null;
};

/**
 * Formats parsed color or raw color into a 6-character HEX string (#rrggbb).
 *
 * @param {string|Object} color - Input color
 * @returns {string}
 */
export const formatHex = (color) => {
  const parsed = parseColor(color);
  if (!parsed) return '#000000';
  const toHexByte = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHexByte(parsed.r)}${toHexByte(parsed.g)}${toHexByte(parsed.b)}`;
};

/**
 * Formats parsed color or raw color into a CSS rgb(r, g, b) string.
 *
 * @param {string|Object} color - Input color
 * @returns {string}
 */
export const formatRgb = (color) => {
  const parsed = parseColor(color);
  if (!parsed) return 'rgb(0, 0, 0)';
  return `rgb(${parsed.r}, ${parsed.g}, ${parsed.b})`;
};

/**
 * Curated OKLCH display precision presets (`{ l, c, h }` decimal places).
 * Guarantees fixed-width tabular string formatting (`CLS = 0`) when paired with `fixedDecimals: true`.
 */
export const OKLCH_PRECISION_PRESETS = Object.freeze({
  compact: Object.freeze({ l: 2, c: 2, h: 0 }),
  standard: Object.freeze({ l: 2, c: 3, h: 0 }),
  precise: Object.freeze({ l: 3, c: 3, h: 1 }),
  high: Object.freeze({ l: 4, c: 4, h: 2 }),
});

/**
 * Resolves an OKLCH precision specification (`'compact' | 'standard' | 'precise' | 'high'`,
 * integer `0..4`, or `{ l, c, h }` object) into bounded `{ l, c, h }` decimal counts.
 *
 * @param {string|number|Object} [precision='standard']
 * @returns {{ l: number, c: number, h: number }}
 */
export const resolveOklchPrecision = (precision = 'standard') => {
  if (isString(precision)) {
    const key = precision.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(OKLCH_PRECISION_PRESETS, key)) {
      return { ...OKLCH_PRECISION_PRESETS[key] };
    }
  }
  if (toStringTag(precision) === '[object Number]' && Number.isFinite(precision)) {
    const d = clamp(Math.round(precision), 0, 4);
    return { l: d, c: d, h: d >= 3 ? d - 2 : 0 };
  }
  if (isObject(precision)) {
    const l = Number.isFinite(Number(precision.l)) ? clamp(Math.round(Number(precision.l)), 0, 4) : 2;
    const c = Number.isFinite(Number(precision.c)) ? clamp(Math.round(Number(precision.c)), 0, 4) : 3;
    const h = Number.isFinite(Number(precision.h)) ? clamp(Math.round(Number(precision.h)), 0, 2) : 0;
    return { l, c, h };
  }
  return { ...OKLCH_PRECISION_PRESETS.standard };
};

/**
 * Computes the exact worst-case character count (`ch`) for a formatted color string so monospace
 * trigger pills and readouts can reserve a stable `min-width` (`CLS = 0`) across all colors.
 *
 * @param {'oklch'|'hex'|'rgb'} [format='oklch']
 * @param {string|number|Object} [precision='standard']
 * @returns {number}
 */
export const getColorDisplayMaxChars = (format = 'oklch', precision = 'standard') => {
  if (format === 'hex') return 7; // #rrggbb
  if (format === 'rgb') return 18; // rgb(255, 255, 255)
  const { l, c, h } = resolveOklchPrecision(precision);
  const lChars = 1 + (l > 0 ? 1 + l : 0); // e.g. 0.74 -> 4
  const cChars = 1 + (c > 0 ? 1 + c : 0); // e.g. 0.126 -> 5
  const hChars = 3 + (h > 0 ? 1 + h : 0); // e.g. 359 -> 3, 359.9 -> 5
  return 6 + lChars + 1 + cChars + 1 + hChars + 1; // "oklch(" + L + " " + C + " " + H + ")"
};

/**
 * Formats parsed color or raw color into a CSS oklch(L C H) string.
 * When `options` is omitted, preserves legacy trimmed formatting (`l: 3, c: 3, h: 1`, no trailing zeros).
 * When `options` is provided (`preset` string, integer, or `{ precision, fixedDecimals, l, c, h }`),
 * supports deterministic `toFixed(...)` precision for zero-jump UI readouts.
 *
 * @param {string|Object} color - Input color
 * @param {string|number|Object} [options] - Optional precision preset or `{ precision, fixedDecimals, l, c, h }`
 * @returns {string}
 */
export const formatOklch = (color, options = undefined) => {
  const parsed = parseColor(color);
  const hasOptions = options !== undefined && options !== null;

  if (!hasOptions) {
    if (!parsed) return 'oklch(0 0 0)';
    const l = Number(parsed.l.toFixed(3));
    const c = Number(parsed.c.toFixed(3));
    const h = Number(parsed.h.toFixed(1));
    return `oklch(${l} ${c} ${h})`;
  }

  const fixedDecimals = isObject(options) && options.fixedDecimals !== undefined
    ? Boolean(options.fixedDecimals)
    : true;
  const spec = isObject(options) && options.precision !== undefined ? options.precision : options;
  const { l: lDec, c: cDec, h: hDec } = resolveOklchPrecision(spec);

  const rawL = parsed ? clamp(parsed.l, 0, 1) : 0;
  const rawC = parsed ? Math.max(0, parsed.c) : 0;
  const rawH = parsed ? normalizeAngle(parsed.h) : 0;
  const roundedHNum = Number(rawH.toFixed(hDec));
  const safeH = roundedHNum >= 360 ? 0 : roundedHNum;

  if (fixedDecimals) {
    return `oklch(${rawL.toFixed(lDec)} ${rawC.toFixed(cDec)} ${safeH.toFixed(hDec)})`;
  }
  return `oklch(${Number(rawL.toFixed(lDec))} ${Number(rawC.toFixed(cDec))} ${Number(safeH.toFixed(hDec))})`;
};

/**
 * Computes standardized perceptual lightness L in [0, 1] using the Oklab/OKLCH color space.
 * Supports HEX (#rgb, #rrggbb), RGB, HSL, and OKLCH inputs.
 *
 * @param {string|Object} color - Input color
 * @returns {number} Perceptual lightness in [0, 1]
 */
export const getPerceivedLightness = (color) => {
  const parsed = parseColor(color);
  if (!parsed) return 0;
  return clamp(parsed.l, 0, 1);
};

/**
 * Computes relative luminance Y in [0, 1] according to WCAG 2.1.
 *
 * @param {string|Object} color - Input color
 * @returns {number} Relative luminance in [0, 1]
 */
export const getRelativeLuminance = (color) => {
  const parsed = parseColor(color);
  if (!parsed) return 0;
  const r = srgbToLinear(parsed.r / 255);
  const g = srgbToLinear(parsed.g / 255);
  const b = srgbToLinear(parsed.b / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * Computes the WCAG 2.1 contrast ratio between two colors in [1, 21].
 *
 * @param {string|Object} c1 - First color
 * @param {string|Object} c2 - Second color
 * @returns {number} Contrast ratio >= 1
 */
export const getWcagContrastRatio = (c1, c2) => {
  const y1 = getRelativeLuminance(c1);
  const y2 = getRelativeLuminance(c2);
  const lighter = Math.max(y1, y2);
  const darker = Math.min(y1, y2);
  return (lighter + 0.05) / (darker + 0.05);
};

/**
 * Computes perceived brightness in [0, 1] using Darel Rex Finley's HSP model.
 *
 * @param {string|Object} color - Input color
 * @returns {number} HSP brightness in [0, 1]
 */
export const getHspBrightness = (color) => {
  const parsed = parseColor(color);
  if (!parsed) return 0;
  const { r, g, b } = parsed;
  return Math.sqrt(0.299 * r * r + 0.587 * g * g + 0.114 * b * b) / 255;
};

/**
 * Returns the optimal contrasting text color (`light` or `dark`) for a given background color.
 *
 * @param {string|Object} bgColor - Background color (HEX, RGB, HSL, OKLCH)
 * @param {Object} [options]
 * @param {string} [options.light='#ffffff'] - Light text token
 * @param {string} [options.dark='#0b0f17'] - Dark text token
 * @param {number} [options.threshold=0.62] - Lightness threshold in [0, 1]
 * @param {'oklch'|'wcag'|'hsp'} [options.model='oklch'] - Contrast evaluation model
 * @returns {string} Selected text color (`light` or `dark`)
 */
export const getContrastTextColor = (bgColor, options = {}) => {
  const {
    light = '#ffffff',
    dark = '#0b0f17',
    threshold = 0.62,
    model = 'oklch',
  } = options || {};

  if (model === 'wcag') {
    const lightRatio = getWcagContrastRatio(bgColor, light);
    const darkRatio = getWcagContrastRatio(bgColor, dark);
    return darkRatio >= lightRatio ? dark : light;
  }

  if (model === 'hsp') {
    const hsp = getHspBrightness(bgColor);
    const hasCustomThreshold = isObject(options) && Object.prototype.hasOwnProperty.call(options, 'threshold');
    const effThreshold = threshold > 1 ? threshold / 255 : (hasCustomThreshold ? threshold : 0.5);
    return hsp >= effThreshold ? dark : light;
  }

  const l = getPerceivedLightness(bgColor);
  return l >= threshold ? dark : light;
};

/**
 * Selects the color with the highest contrast against `bgColor` from `candidatePalette`.
 *
 * @param {string|Object} bgColor - Background color
 * @param {Array<string>} candidatePalette - Array of candidate text/foreground colors
 * @param {Object} [options]
 * @param {number} [options.minRatio=0] - Optional minimum WCAG contrast ratio (e.g. 4.5 for AA, 7.0 for AAA)
 * @param {string|null} [options.fallback=undefined] - Fallback color when no candidate meets minRatio
 * @returns {string|null} Best contrasting color from the palette
 */
export const pickBestContrastColor = (bgColor, candidatePalette = [], options = {}) => {
  const { minRatio = 0, fallback = undefined } = options || {};
  if (!Array.isArray(candidatePalette) || candidatePalette.length === 0) {
    return fallback !== undefined ? fallback : getContrastTextColor(bgColor);
  }

  const bgL = getPerceivedLightness(bgColor);
  let bestColor = candidatePalette[0];
  let bestRatio = -1;
  let bestDeltaL = -1;

  for (let i = 0; i < candidatePalette.length; i++) {
    const candidate = candidatePalette[i];
    if (!parseColor(candidate)) continue;

    const ratio = getWcagContrastRatio(bgColor, candidate);
    const deltaL = Math.abs(getPerceivedLightness(candidate) - bgL);

    if (ratio > bestRatio + 1e-6 || (Math.abs(ratio - bestRatio) <= 1e-6 && deltaL > bestDeltaL)) {
      bestRatio = ratio;
      bestDeltaL = deltaL;
      bestColor = candidate;
    }
  }

  if (minRatio > 0 && bestRatio < minRatio) {
    return fallback !== undefined ? fallback : getContrastTextColor(bgColor);
  }

  return bestColor;
};

/**
 * Adjusts perceptual lightness L in OKLCH by `deltaL` while preserving Hue (H) and Chroma (C).
 *
 * @param {string|Object} color - Input color
 * @param {number} deltaL - Lightness shift in [-1, 1]
 * @param {Object} [options]
 * @param {'oklch'|'hex'|'rgb'} [options.format='oklch'] - Output color format
 * @returns {string} Adjusted color string
 */
export const adjustLightness = (color, deltaL = 0, { format = 'oklch' } = {}) => {
  const parsed = parseColor(color);
  if (!parsed) return format === 'hex' ? '#000000' : format === 'rgb' ? 'rgb(0, 0, 0)' : 'oklch(0 0 0)';

  const nextL = clamp(parsed.l + (Number.isFinite(deltaL) ? deltaL : 0), 0, 1);
  const adjusted = { l: nextL, c: parsed.c, h: parsed.h };

  if (format === 'hex') return formatHex(adjusted);
  if (format === 'rgb') return formatRgb(adjusted);
  return formatOklch(adjusted);
};
