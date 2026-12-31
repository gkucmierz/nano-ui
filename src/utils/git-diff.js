import { highlightCode, escapeHtml } from './syntax-highlighter.js';

const EXT_LANG_MAP = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  vue: 'vue',
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'scss',
  less: 'less',
  json: 'json',
  jsonld: 'json',
  md: 'markdown',
  markdown: 'markdown',
  yml: 'yaml',
  yaml: 'yaml',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  py: 'python',
  rb: 'ruby',
  rs: 'rust',
  go: 'go',
  kt: 'kotlin',
  kts: 'kotlin',
  kotlin: 'kotlin',
  java: 'java',
  c: 'c',
  cpp: 'cpp',
  h: 'c',
  sql: 'sql',
  xml: 'xml',
  svg: 'xml',
  dockerfile: 'dockerfile',
  nsd: 'nanosound',
  nanosound: 'nanosound',
  glsl: 'glsl',
  frag: 'glsl',
  vert: 'glsl',
  fs: 'glsl',
  vs: 'glsl',
  wgsl: 'glsl',
  hlsl: 'glsl',
  shader: 'glsl',
  bpy: 'bpy',
  bmesh: 'bpy',
  glb: 'glb',
  gltf: 'glb',
  logo: 'logo',
  lgo: 'logo',
  lgm: 'logo',
  logomocja: 'logo',
  '7uaudio': 'json',
  '7jap': 'json',
  meme: 'json',
};

const IMAGE_EXTS = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'svg',
  'ico',
  'avif',
  'bmp',
  'apng',
  'jfif',
  'cur',
]);

const AUDIO_EXTS = new Set([
  'mp3',
  'wav',
  'ogg',
  'oga',
  'm4a',
  'flac',
  'aac',
  'opus',
  'weba',
]);

const VIDEO_EXTS = new Set([
  'mp4',
  'webm',
  'mov',
  'm4v',
  'mkv',
  'ogv',
]);

const FONT_EXTS = new Set([
  'woff2',
  'woff',
  'ttf',
  'otf',
]);

export const PREVIEW_MEDIA_TYPES = new Set([
  'image',
  'audio',
  'video',
  'pdf',
  'font',
  'nsd',
  '7uaudio',
  'meme',
]);

const isStr = (val) => Object.prototype.toString.call(val) === '[object String]';

/**
 * Detects whether a file path represents a visual/audio media asset, font, or custom 7u RFC format.
 * Returns: 'image' | 'audio' | 'video' | 'pdf' | 'font' | 'nsd' | '7uaudio' | 'meme' | null
 * @param {string} [filePath='']
 * @returns {string|null}
 */
export const detectMediaTypeFromPath = (filePath = '') => {
  if (!filePath || !isStr(filePath)) return null;
  const clean = filePath.split('?')[0].split('#')[0].trim().toLowerCase();
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx === -1) return null;
  const ext = clean.slice(dotIdx + 1);
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (FONT_EXTS.has(ext)) return 'font';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'nsd' || ext === 'nanosound') return 'nsd';
  if (ext === '7uaudio' || ext === '7jap') return '7uaudio';
  if (ext === 'meme') return 'meme';
  return null;
};

const parseSvgLengthPx = (rawAttr) => {
  if (!rawAttr || !isStr(rawAttr)) return 0;
  const trimmed = rawAttr.trim().toLowerCase();
  if (!trimmed || trimmed.endsWith('%')) return 0;
  const match = trimmed.match(/^([0-9]*\.?[0-9]+)(?:px)?$/);
  if (!match) return 0;
  const val = Number(match[1]);
  return Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : 0;
};

/**
 * Extracts intrinsic pixel/coordinate dimensions from raw `<svg>` markup,
 * falling back from explicit `width`/`height` attributes to `viewBox="minX minY w h"`.
 * Prevents `0×0` metadata and collapsed flex previews on `viewBox`-only SVG icons.
 *
 * @param {string} [svgText='']
 * @returns {{ width: number, height: number, source: 'attributes'|'viewBox'|null }}
 */
export const extractSvgIntrinsicDimensions = (svgText = '') => {
  if (!svgText || !isStr(svgText)) {
    return { width: 0, height: 0, source: null };
  }
  const openTagMatch = svgText.match(/<svg\b[^>]*>/i);
  if (!openTagMatch) {
    return { width: 0, height: 0, source: null };
  }
  const tag = openTagMatch[0];
  const widthMatch = tag.match(/\bwidth\s*=\s*["']([^"']+)["']/i);
  const heightMatch = tag.match(/\bheight\s*=\s*["']([^"']+)["']/i);
  const attrW = widthMatch ? parseSvgLengthPx(widthMatch[1]) : 0;
  const attrH = heightMatch ? parseSvgLengthPx(heightMatch[1]) : 0;
  if (attrW > 0 && attrH > 0) {
    return { width: attrW, height: attrH, source: 'attributes' };
  }

  const viewBoxMatch = tag.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (viewBoxMatch) {
    const nums = viewBoxMatch[1]
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (nums.length === 4 && Number.isFinite(nums[2]) && Number.isFinite(nums[3]) && nums[2] > 0 && nums[3] > 0) {
      return {
        width: Math.round(nums[2] * 100) / 100,
        height: Math.round(nums[3] * 100) / 100,
        source: 'viewBox',
      };
    }
  }

  return { width: 0, height: 0, source: null };
};

/**
 * Normalizes raw `<svg>` markup for `<img>` data-URL rendering:
 * - Injects `xmlns="http://www.w3.org/2000/svg"` if missing
 * - Backfills `width` and `height` from `viewBox` when omitted so `<img>` inside
 *   shrink-wrapped flex containers never collapses to `0×0` px (`naturalWidth === 0`).
 *
 * @param {string} [svgText='']
 * @returns {string}
 */
export const normalizeSvgPreviewMarkup = (svgText = '') => {
  if (!svgText || !isStr(svgText)) return '';
  const trimmed = svgText.trim();
  const openTagMatch = trimmed.match(/<svg\b[^>]*>/i);
  if (!openTagMatch) return '';

  let tag = openTagMatch[0];
  if (!/\bxmlns\s*=/i.test(tag)) {
    tag = tag.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  const dims = extractSvgIntrinsicDimensions(tag);
  const hasExplicitWidth = /\bwidth\s*=\s*["'][^"']+["']/i.test(tag);
  const hasExplicitHeight = /\bheight\s*=\s*["'][^"']+["']/i.test(tag);

  if ((!hasExplicitWidth || !hasExplicitHeight) && dims.width > 0 && dims.height > 0) {
    const injectAttrs = [
      !hasExplicitWidth ? `width="${dims.width}"` : '',
      !hasExplicitHeight ? `height="${dims.height}"` : '',
    ]
      .filter(Boolean)
      .join(' ');
    if (injectAttrs) {
      tag = tag.replace(/\/?>$/, (ending) => ` ${injectAttrs}${ending}`);
    }
  }

  return trimmed.slice(0, openTagMatch.index) + tag + trimmed.slice(openTagMatch.index + openTagMatch[0].length);
};

/**
 * Deterministic view-mode state resolver for NanoCodeEditor ('preview' | 'diff' | 'code').
 * Eliminates sync/async tab-clobbering races when `filePath`/`mediaUrl` bind synchronously at t=0ms
 * and `diff` / `beforeMediaUrl` / `code` resolve asynchronously over HTTP at t>0ms.
 *
 * @param {{
 *   propMode?: string,
 *   userLockedMode?: string|null,
 *   mediaType?: string|null,
 *   hasMediaPreview?: boolean,
 *   hasEmbeddedNsd?: boolean,
 *   hasDiff?: boolean,
 *   hasCode?: boolean,
 *   loading?: boolean
 * }} state
 * @returns {'preview'|'diff'|'code'}
 */
export const resolveEditorViewMode = ({
  propMode = 'auto',
  userLockedMode = null,
  mediaType = null,
  hasMediaPreview = false,
  hasEmbeddedNsd = false,
  hasDiff = false,
  hasCode = false,
  loading = false,
} = {}) => {
  if (propMode && propMode !== 'auto') {
    return propMode;
  }

  const canPreview = Boolean(
    hasMediaPreview ||
    hasEmbeddedNsd ||
    (loading && mediaType && PREVIEW_MEDIA_TYPES.has(mediaType))
  );

  if (userLockedMode) {
    if (userLockedMode === 'preview' && canPreview) return 'preview';
    if (userLockedMode === 'diff' && (hasDiff || loading)) return 'diff';
    if (userLockedMode === 'code') return 'code';
  }

  if (mediaType && PREVIEW_MEDIA_TYPES.has(mediaType) && canPreview) {
    return 'preview';
  }

  if (hasDiff) {
    return 'diff';
  }

  if (loading && !hasCode) {
    return 'diff';
  }

  return 'code';
};

/**
 * Formats byte count into a human-readable KB / MB string.
 * @param {number} bytes
 * @returns {string}
 */
export const formatFileSizeBytes = (bytes) => {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

/**
 * Infers syntax highlighting language from a file path or explicit language hint.
 * @param {string} [filePath='']
 * @param {string} [explicitLang='']
 * @returns {string}
 */
export const detectLangFromPath = (filePath = '', explicitLang = '') => {
  if (explicitLang && explicitLang !== 'auto') {
    return String(explicitLang).toLowerCase().trim();
  }
  if (!filePath || !isStr(filePath)) return '';
  const clean = filePath.split('?')[0].split('#')[0].trim();
  const base = clean.split('/').pop() || '';
  const lowerBase = base.toLowerCase();
  if (lowerBase === 'dockerfile') return 'dockerfile';
  if (lowerBase.endsWith('.bpy.py') || /(?:^|[._-])blender\.py$/.test(lowerBase)) {
    return 'bpy';
  }
  const dotIdx = lowerBase.lastIndexOf('.');
  if (dotIdx === -1) return '';
  const ext = lowerBase.slice(dotIdx + 1);
  return EXT_LANG_MAP[ext] || ext;
};

/**
 * Normalizes a git file status indicator ('A', 'M', 'D', 'R', 'added', 'modified', etc.)
 * into a canonical descriptor for badges and icons.
 * @param {string} [status='M']
 * @returns {{ code: string, type: string, symbol: string, label: string }}
 */
export const normalizeFileStatus = (status = 'M') => {
  const raw = String(status || 'M').trim().toUpperCase();
  if (raw === 'A' || raw === 'ADDED' || raw === 'NEW' || raw === '?') {
    return { code: 'A', type: 'added', symbol: '+', label: 'Added' };
  }
  if (raw === 'D' || raw === 'DELETED' || raw === 'REMOVED') {
    return { code: 'D', type: 'deleted', symbol: '−', label: 'Deleted' };
  }
  if (raw.startsWith('R') || raw === 'RENAMED' || raw === 'MOVED') {
    return { code: 'R', type: 'renamed', symbol: '→', label: 'Renamed' };
  }
  return { code: 'M', type: 'modified', symbol: '•', label: 'Modified' };
};

/**
 * Smart middle-truncation for file paths modeled after GitHub Desktop:
 * Keeps leading root segment and file basename readable while collapsing middle segments
 * into '...' when the total path exceeds `maxLength`.
 *
 * Returns separate `displayDir` (muted prefix) and `displayFile` (emphasized basename)
 * so UI components can style them distinctly.
 *
 * @param {string} filePath
 * @param {number} [maxLength=34]
 * @returns {{ fullPath: string, dirPart: string, fileName: string, displayDir: string, displayFile: string, displayPath: string }}
 */
export const middleTruncatePath = (filePath, maxLength = 34) => {
  const fullPath = String(filePath || '').trim();
  if (!fullPath) {
    return { fullPath: '', dirPart: '', fileName: '', displayDir: '', displayFile: '', displayPath: '' };
  }

  const lastSlash = fullPath.lastIndexOf('/');
  const dirPart = lastSlash !== -1 ? fullPath.slice(0, lastSlash + 1) : '';
  const fileName = lastSlash !== -1 ? fullPath.slice(lastSlash + 1) : fullPath;

  if (fullPath.length <= maxLength) {
    return {
      fullPath,
      dirPart,
      fileName,
      displayDir: dirPart,
      displayFile: fileName,
      displayPath: fullPath,
    };
  }

  const segments = fullPath.split('/');

  // Single filename without directory
  if (segments.length === 1) {
    const half = Math.max(4, Math.floor((maxLength - 3) / 2));
    const truncated = `${fileName.slice(0, half)}...${fileName.slice(-half)}`;
    return {
      fullPath,
      dirPart: '',
      fileName,
      displayDir: '',
      displayFile: truncated,
      displayPath: truncated,
    };
  }

  const firstSeg = segments[0];

  // If collapsing middle directory segments into `firstSeg/.../fileName` is enough (or only 2 segments exist)
  if (firstSeg.length + 5 + fileName.length > maxLength) {
    if (segments.length >= 3 && firstSeg.length + 5 + fileName.length <= maxLength + 6) {
      const shortDir = `${firstSeg}/.../`;
      return {
        fullPath,
        dirPart,
        fileName,
        displayDir: shortDir,
        displayFile: fileName,
        displayPath: `${shortDir}${fileName}`,
      };
    }
    const availForFile = Math.max(10, maxLength - firstSeg.length - 5);
    if (fileName.length > availForFile) {
      const keepEnd = Math.max(6, availForFile - 5);
      const keepStart = Math.max(2, availForFile - keepEnd - 3);
      const shortFile = `${fileName.slice(0, keepStart)}...${fileName.slice(-keepEnd)}`;
      const shortDir = `${firstSeg}/`;
      return {
        fullPath,
        dirPart,
        fileName,
        displayDir: shortDir,
        displayFile: shortFile,
        displayPath: `${shortDir}${shortFile}`,
      };
    }
    const shortDir = `${firstSeg}/.../`;
    return {
      fullPath,
      dirPart,
      fileName,
      displayDir: shortDir,
      displayFile: fileName,
      displayPath: `${shortDir}${fileName}`,
    };
  }

  // Otherwise keep as much of the leading directory prefix as fits before '.../' + fileName
  const budgetForDir = maxLength - fileName.length - 4; // reserve '.../'
  let accDir = firstSeg;
  for (let i = 1; i < segments.length - 1; i++) {
    const candidate = `${accDir}/${segments[i]}`;
    if (candidate.length <= budgetForDir) {
      accDir = candidate;
    } else {
      const remaining = budgetForDir - accDir.length - 1;
      if (remaining >= 3) {
        accDir = `${accDir}/${segments[i].slice(0, remaining)}`;
      }
      break;
    }
  }

  const displayDir = `${accDir}.../`;
  return {
    fullPath,
    dirPart,
    fileName,
    displayDir,
    displayFile: fileName,
    displayPath: `${displayDir}${fileName}`,
  };
};

const INLINE_TOKEN_RE = /\p{L}[\p{L}\p{N}_]*|\p{N}+|\s+|[^\s\p{L}\p{N}]/gu;
const HTML_ENTITY_RE = /^&(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/;

const tokenizeForInlineDiff = (text) => {
  const tokens = [];
  if (!text) return tokens;
  INLINE_TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = INLINE_TOKEN_RE.exec(text)) !== null) {
    tokens.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  }
  return tokens;
};

const mergeAdjacentRanges = (ranges, sourceText) => {
  if (ranges.length <= 1) return ranges;
  const merged = [{ start: ranges[0].start, end: ranges[0].end }];
  for (let i = 1; i < ranges.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = ranges[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else if (curr.start - prev.end <= 2 && /^\s+$/.test(sourceText.slice(prev.end, curr.start))) {
      // Bridge single-space gaps between consecutively edited words into one clean visual span
      prev.end = curr.end;
    } else {
      merged.push({ start: curr.start, end: curr.end });
    }
  }
  return merged;
};

/**
 * Computes exact changed character ranges [start, end) between an old line and a new line
 * using Unicode word/token prefix-suffix trimming + bounded LCS DP.
 * Returns empty arrays when the two lines are identical or too dissimilar (<25% shared text)
 * so unrelated line replacements do not turn into noisy full-line highlights.
 *
 * @param {string} oldText
 * @param {string} newText
 * @returns {{ delRanges: Array<{ start: number, end: number }>, addRanges: Array<{ start: number, end: number }> }}
 */
export const computeInlineDiffRanges = (oldText = '', newText = '') => {
  if (!isStr(oldText) || !isStr(newText) || oldText === newText) {
    return { delRanges: [], addRanges: [] };
  }
  if (!oldText.length || !newText.length) {
    return { delRanges: [], addRanges: [] };
  }

  const a = tokenizeForInlineDiff(oldText);
  const b = tokenizeForInlineDiff(newText);

  // Fast O(N) common prefix & suffix trim
  let prefix = 0;
  const minLen = Math.min(a.length, b.length);
  while (prefix < minLen && a[prefix].text === b[prefix].text) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    a[a.length - 1 - suffix].text === b[b.length - 1 - suffix].text
  ) {
    suffix++;
  }

  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);

  let commonChars = 0;
  for (let i = 0; i < prefix; i++) commonChars += a[i].text.length;
  for (let i = 0; i < suffix; i++) commonChars += a[a.length - 1 - i].text.length;

  const delRanges = [];
  const addRanges = [];

  if (midA.length === 0 && midB.length === 0) {
    return { delRanges: [], addRanges: [] };
  }

  // Exact token LCS on the differing middle slice (capped at 220 tokens per side for O(1) ms responsiveness)
  if (midA.length > 0 && midB.length > 0 && midA.length <= 220 && midB.length <= 220) {
    const m = midA.length;
    const n = midB.length;
    const stride = n + 1;
    const dp = new Uint16Array((m + 1) * stride);

    for (let i = m - 1; i >= 0; i--) {
      const aTok = midA[i].text;
      const rowOffset = i * stride;
      const nextRowOffset = (i + 1) * stride;
      for (let j = n - 1; j >= 0; j--) {
        if (aTok === midB[j].text) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
        } else {
          const down = dp[nextRowOffset + j];
          const right = dp[rowOffset + j + 1];
          dp[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i].text === midB[j].text) {
        commonChars += midA[i].text.length;
        i++;
        j++;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
        delRanges.push({ start: midA[i].start, end: midA[i].end });
        i++;
      } else {
        addRanges.push({ start: midB[j].start, end: midB[j].end });
        j++;
      }
    }
    while (i < m) {
      delRanges.push({ start: midA[i].start, end: midA[i].end });
      i++;
    }
    while (j < n) {
      addRanges.push({ start: midB[j].start, end: midB[j].end });
      j++;
    }
  } else {
    if (midA.length > 0) {
      delRanges.push({ start: midA[0].start, end: midA[midA.length - 1].end });
    }
    if (midB.length > 0) {
      addRanges.push({ start: midB[0].start, end: midB[midB.length - 1].end });
    }
  }

  const maxChars = Math.max(oldText.length, newText.length);
  if (maxChars > 0 && commonChars / maxChars < 0.25) {
    return { delRanges: [], addRanges: [] };
  }

  return {
    delRanges: mergeAdjacentRanges(delRanges, oldText),
    addRanges: mergeAdjacentRanges(addRanges, newText),
  };
};

/**
 * Injects `<mark class="...">` highlights into already syntax-highlighted HTML at exact
 * plain-text character offsets without breaking existing HTML tags or HTML entities.
 *
 * @param {string} html
 * @param {Array<{ start: number, end: number }>} ranges
 * @param {string} className
 * @returns {string}
 */
export const injectInlineDiffMarks = (html = '', ranges = [], className = 'nce-inline-add') => {
  if (!html || !Array.isArray(ranges) || ranges.length === 0) return html;

  let out = '';
  let plainIdx = 0;
  let rIdx = 0;
  let inMark = false;
  const openTag = `<mark class="${className}">`;
  const closeTag = '</mark>';

  let i = 0;
  const len = html.length;
  while (i < len) {
    if (html[i] === '<') {
      const closeIdx = html.indexOf('>', i);
      if (closeIdx !== -1) {
        if (inMark) {
          out += closeTag;
          inMark = false;
        }
        out += html.slice(i, closeIdx + 1);
        i = closeIdx + 1;
        continue;
      }
    }

    while (rIdx < ranges.length && plainIdx >= ranges[rIdx].end) {
      rIdx++;
    }
    const shouldMark = rIdx < ranges.length && plainIdx >= ranges[rIdx].start && plainIdx < ranges[rIdx].end;

    if (shouldMark && !inMark) {
      out += openTag;
      inMark = true;
    } else if (!shouldMark && inMark) {
      out += closeTag;
      inMark = false;
    }

    if (html[i] === '&') {
      const entityMatch = HTML_ENTITY_RE.exec(html.slice(i));
      if (entityMatch) {
        out += entityMatch[0];
        i += entityMatch[0].length;
        plainIdx++;
        continue;
      }
    }

    out += html[i];
    i++;
    plainIdx++;
  }

  if (inMark) {
    out += closeTag;
  }
  return out;
};

/**
 * Parses a unified git diff (or raw patch) into line objects for both Unified and Split diff views,
 * with per-line syntax highlighting via highlight.js and inline word-level diff marks for paired edits.
 *
 * @param {string} rawDiff
 * @param {string} [lang='']
 * @returns {{
 *   lines: Array<{ id: string, type: 'hunk'|'add'|'del'|'ctx'|'meta', oldNumber: number|null, newNumber: number|null, prefix: string, content: string, html: string }>,
 *   splitRows: Array<{ id: string, type: 'hunk'|'pair', hunkText?: string, left: object|null, right: object|null }>,
 *   additions: number,
 *   deletions: number
 * }}
 */
export const parseUnifiedDiff = (rawDiff = '', lang = '') => {
  if (!rawDiff || !isStr(rawDiff)) {
    return { lines: [], splitRows: [], additions: 0, deletions: 0 };
  }

  const rawLines = rawDiff.replace(/\r\n/g, '\n').split('\n');
  const lines = [];
  let oldLine = 1;
  let newLine = 1;
  let additions = 0;
  let deletions = 0;
  let seenHunk = false;

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];

    // Skip git metadata headers before the first hunk unless there are no hunks at all
    if (
      raw.startsWith('diff --git ') ||
      raw.startsWith('index ') ||
      raw.startsWith('new file mode ') ||
      raw.startsWith('deleted file mode ') ||
      raw.startsWith('similarity index ') ||
      raw.startsWith('rename from ') ||
      raw.startsWith('rename to ') ||
      raw.startsWith('--- ') ||
      raw.startsWith('+++ ') ||
      raw.startsWith('\\ No newline at end of file')
    ) {
      continue;
    }

    const hunkMatch = raw.match(/^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@(.*)$/);
    if (hunkMatch) {
      seenHunk = true;
      oldLine = parseInt(hunkMatch[1], 10);
      newLine = parseInt(hunkMatch[2], 10);
      lines.push({
        id: `L-${i}`,
        type: 'hunk',
        oldNumber: null,
        newNumber: null,
        prefix: '@@',
        content: raw,
        html: escapeHtml(raw),
      });
      continue;
    }

    if (raw.startsWith('+')) {
      const content = raw.slice(1);
      additions++;
      lines.push({
        id: `L-${i}`,
        type: 'add',
        oldNumber: null,
        newNumber: newLine++,
        prefix: '+',
        content,
        html: highlightCode(content, lang) || escapeHtml(content),
      });
    } else if (raw.startsWith('-')) {
      const content = raw.slice(1);
      deletions++;
      lines.push({
        id: `L-${i}`,
        type: 'del',
        oldNumber: oldLine++,
        newNumber: null,
        prefix: '-',
        content,
        html: highlightCode(content, lang) || escapeHtml(content),
      });
    } else {
      // Skip trailing empty line after final newline
      if (i === rawLines.length - 1 && raw === '' && seenHunk) continue;
      const content = raw.startsWith(' ') ? raw.slice(1) : raw;
      lines.push({
        id: `L-${i}`,
        type: 'ctx',
        oldNumber: oldLine++,
        newNumber: newLine++,
        prefix: ' ',
        content,
        html: highlightCode(content, lang) || escapeHtml(content),
      });
    }
  }

  // Build side-by-side split rows by pairing contiguous blocks of 'del' and 'add'
  const splitRows = [];
  let idx = 0;
  while (idx < lines.length) {
    const item = lines[idx];
    if (item.type === 'hunk') {
      splitRows.push({
        id: item.id,
        type: 'hunk',
        hunkText: item.content,
        left: null,
        right: null,
      });
      idx++;
      continue;
    }
    if (item.type === 'ctx') {
      splitRows.push({
        id: item.id,
        type: 'pair',
        left: item,
        right: item,
      });
      idx++;
      continue;
    }

    // Collect contiguous deletions and additions
    const dels = [];
    const adds = [];
    while (idx < lines.length && (lines[idx].type === 'del' || lines[idx].type === 'add')) {
      if (lines[idx].type === 'del') dels.push(lines[idx]);
      else adds.push(lines[idx]);
      idx++;
    }
    const maxLen = Math.max(dels.length, adds.length);
    for (let k = 0; k < maxLen; k++) {
      const left = dels[k] || null;
      const right = adds[k] || null;
      if (left && right) {
        const { delRanges, addRanges } = computeInlineDiffRanges(left.content, right.content);
        if (delRanges.length > 0) {
          left.html = injectInlineDiffMarks(left.html, delRanges, 'nce-inline-del');
        }
        if (addRanges.length > 0) {
          right.html = injectInlineDiffMarks(right.html, addRanges, 'nce-inline-add');
        }
      }
      splitRows.push({
        id: `${left?.id || 'empty'}_${right?.id || 'empty'}_${k}`,
        type: 'pair',
        left,
        right,
      });
    }
  }

  return {
    lines,
    splitRows,
    additions,
    deletions,
  };
};
