import { is } from './type.js';

export const VOICE_HUD_PHASES = Object.freeze(['idle', 'syllable', 'streaming', 'confirmed']);

export const DEFAULT_VOICE_HUD_LABELS = Object.freeze({
  idle: 'VOICE READY',
  streaming: 'LIVE SYLLABLE STREAM',
  syllable: 'LIVE SYLLABLE STREAM',
  confirmed: 'WORD COMMITTED',
  consensus: 'CONSENSUS',
  streamTag: 'STREAM',
  fullTag: 'FULL',
  ribbon: 'FIFO:',
  candidates: 'LEXICON:',
  committed: 'COMMITTED:',
  orderOk: 'FIFO',
  orderWarn: 'OUT-OF-ORDER',
});

/**
 * Formats a language code pill label deterministically (e.g. 'pl' -> 'PL', 'en-US' -> 'EN-US').
 *
 * @param {string} lang
 * @returns {string}
 */
export function formatVoiceHudLang(lang = 'auto') {
  const clean = String(lang ?? '').trim();
  if (!clean) return 'AUTO';
  return clean.toUpperCase();
}

/**
 * Formats an N/M model consensus ratio string.
 *
 * @param {number} agreeingCount
 * @param {number} totalModels
 * @returns {string}
 */
export function formatVoiceConsensusRatio(agreeingCount = 0, totalModels = 0) {
  const total = Math.max(0, Math.round(Number(totalModels) || 0));
  const agreed = Math.max(0, Math.min(total, Math.round(Number(agreeingCount) || 0)));
  return `${agreed}/${total}`;
}

/**
 * Resolves semantic consensus quorum state: 'unanimous' | 'quorum' | 'disputed' | 'idle'.
 *
 * @param {{ agreeingCount?: number, totalModels?: number, quorumThreshold?: number }} options
 * @returns {'unanimous' | 'quorum' | 'disputed' | 'idle'}
 */
export function resolveVoiceQuorumState({
  agreeingCount = 0,
  totalModels = 0,
  quorumThreshold = 0,
} = {}) {
  const total = Math.max(0, Math.round(Number(totalModels) || 0));
  if (total === 0) return 'idle';
  const agreed = Math.max(0, Math.min(total, Math.round(Number(agreeingCount) || 0)));
  const threshold =
    quorumThreshold > 0 ? Math.min(total, Math.round(quorumThreshold)) : Math.ceil(total * 0.625);
  if (agreed >= total) return 'unanimous';
  if (agreed >= threshold) return 'quorum';
  return 'disputed';
}

/**
 * Computes a bounded percentage width (3%..100%) for a model latency indicator bar.
 *
 * @param {number} latencyMs
 * @param {number} [maxLatencyMs=350]
 * @returns {number}
 */
export function computeVoiceLatencyPct(latencyMs = 0, maxLatencyMs = 350) {
  const maxVal = Math.max(1, Number(maxLatencyMs) || 350);
  const val = Math.max(0, Number(latencyMs) || 0);
  const ratio = Math.min(1, Math.max(0.03, val / maxVal));
  return Math.round(ratio * 100);
}

/**
 * Formats monotonic ordering telemetry badge (e.g. 'FIFO τ=1.00' or 'OUT-OF-ORDER τ=0.60').
 *
 * @param {{ monotonicOrder?: boolean, kendallTau?: number | null, labels?: Record<string, string> }} options
 * @returns {{ text: string, isMonotonic: boolean, tauFormatted: string | null }}
 */
export function formatVoiceOrderIndicator({
  monotonicOrder = true,
  kendallTau = null,
  labels = DEFAULT_VOICE_HUD_LABELS,
} = {}) {
  const hasTau = is(kendallTau, 'number') && Number.isFinite(kendallTau);
  const clampedTau = hasTau ? Math.max(-1, Math.min(1, kendallTau)) : null;
  const isMonotonic = Boolean(monotonicOrder) && (clampedTau === null || clampedTau >= 0.999);
  const baseLabel = isMonotonic
    ? labels.orderOk || DEFAULT_VOICE_HUD_LABELS.orderOk
    : labels.orderWarn || DEFAULT_VOICE_HUD_LABELS.orderWarn;
  const tauFormatted = clampedTau === null ? null : clampedTau.toFixed(2);
  return {
    text: tauFormatted === null ? baseLabel : `${baseLabel} τ=${tauFormatted}`,
    isMonotonic,
    tauFormatted,
  };
}

/**
 * Normalizes a prefix/lexicon candidate entry (string or object) into a uniform display structure.
 *
 * @param {string | Record<string, any>} raw
 * @param {string} [activePrefix='']
 * @param {number} [index=0]
 * @returns {{ id: string, word: string, prefix: string, suffix: string, score: number | null, inLexicon: boolean }}
 */
export function normalizeVoiceCandidate(raw, activePrefix = '', index = 0) {
  if (is(raw, 'string')) {
    const word = raw.trim();
    const prefLen =
      activePrefix && word.toLowerCase().startsWith(activePrefix.toLowerCase())
        ? activePrefix.length
        : 0;
    return {
      id: `cand-${index}-${word}`,
      word,
      prefix: word.slice(0, prefLen),
      suffix: word.slice(prefLen),
      score: null,
      inLexicon: true,
    };
  }
  const obj = is(raw, 'object') ? raw : {};
  const word = String(obj.word ?? obj.fullWord ?? obj.predictedWord ?? '').trim();
  const explicitPrefix = is(obj.prefix, 'string')
    ? obj.prefix
    : is(obj.spokenPrefix, 'string')
      ? obj.spokenPrefix
      : null;
  const explicitSuffix = is(obj.suffix, 'string')
    ? obj.suffix
    : is(obj.predictedSuffix, 'string')
      ? obj.predictedSuffix
      : null;

  let prefix = explicitPrefix;
  let suffix = explicitSuffix;
  if (prefix === null || suffix === null) {
    const prefLen =
      activePrefix && word.toLowerCase().startsWith(activePrefix.toLowerCase())
        ? activePrefix.length
        : 0;
    prefix = word.slice(0, prefLen);
    suffix = word.slice(prefLen);
  }
  const scoreVal = is(obj.score, 'number') && Number.isFinite(obj.score) ? obj.score : null;
  return {
    id: String(obj.id ?? `cand-${index}-${word}`),
    word,
    prefix,
    suffix,
    score: scoreVal,
    inLexicon: obj.inLexicon !== false,
  };
}

/**
 * Normalizes a committed word item with its N/M consensus metadata.
 *
 * @param {string | Record<string, any>} raw
 * @param {number} [defaultTotalModels=8]
 * @param {number} [index=0]
 * @returns {{ id: string, word: string, votes: number, totalModels: number, ratio: string, quorumState: string, language: string | null }}
 */
export function normalizeVoiceCommittedWord(raw, defaultTotalModels = 8, index = 0) {
  if (is(raw, 'string')) {
    const word = raw.trim();
    const total = Math.max(1, Math.round(Number(defaultTotalModels) || 1));
    return {
      id: `word-${index}-${word}`,
      word,
      votes: total,
      totalModels: total,
      ratio: formatVoiceConsensusRatio(total, total),
      quorumState: 'unanimous',
      language: null,
    };
  }
  const obj = is(raw, 'object') ? raw : {};
  const word = String(obj.word ?? obj.text ?? '').trim();
  const totalModels = Math.max(
    1,
    Math.round(Number(obj.totalModels ?? defaultTotalModels) || 1)
  );
  const votes = Math.max(
    0,
    Math.min(totalModels, Math.round(Number(obj.votes ?? obj.agreeingCount ?? totalModels) || 0))
  );
  return {
    id: String(obj.id ?? `word-${index}-${word}`),
    word,
    votes,
    totalModels,
    ratio: formatVoiceConsensusRatio(votes, totalModels),
    quorumState: resolveVoiceQuorumState({ agreeingCount: votes, totalModels }),
    language: is(obj.language, 'string') && obj.language.trim() ? formatVoiceHudLang(obj.language) : null,
  };
}

/**
 * Normalizes a streaming syllable/chunk ribbon item.
 *
 * @param {string | Record<string, any>} raw
 * @param {number} [index=0]
 * @returns {{ id: string, word: string, syllables: string[], status: 'confirmed' | 'syllable' }}
 */
export function normalizeVoiceRibbonToken(raw, index = 0) {
  if (is(raw, 'string')) {
    const word = raw.trim();
    return {
      id: `rib-${index}-${word}`,
      word,
      syllables: word ? [word] : [],
      status: 'confirmed',
    };
  }
  const obj = is(raw, 'object') ? raw : {};
  const word = String(obj.word ?? obj.text ?? '').trim();
  const syllables =
    Array.isArray(obj.syllables) && obj.syllables.length
      ? obj.syllables.map((s) => String(s))
      : word
        ? [word]
        : [];
  const status = obj.status === 'syllable' || obj.status === 'streaming' ? 'syllable' : 'confirmed';
  return {
    id: String(obj.id ?? `rib-${index}-${word}`),
    word,
    syllables,
    status,
  };
}

/**
 * Normalizes a multi-model voter row for display in NanoVoiceHud.
 *
 * @param {Record<string, any>} raw
 * @param {number} [index=0]
 * @returns {{
 *   id: string,
 *   code: string,
 *   label: string,
 *   supportsStreaming: boolean,
 *   status: 'streaming' | 'buffering' | 'done' | 'idle',
 *   spokenPrefix: string,
 *   predictedSuffix: string,
 *   displayWord: string,
 *   latencyMs: number,
 *   agreed: boolean
 * }}
 */
export function normalizeVoiceModelRow(raw, index = 0) {
  const obj = is(raw, 'object') ? raw : {};
  const id = String(obj.id ?? obj.modelId ?? `model-${index + 1}`);
  const code = String(obj.code ?? `M${index + 1}`);
  const label = String(obj.label ?? obj.name ?? code);
  const supportsStreaming = Boolean(obj.supportsStreaming ?? obj.supportsSyllableStream);
  const rawStatus = String(obj.status ?? 'idle');
  const status =
    rawStatus === 'streaming' || rawStatus === 'buffering' || rawStatus === 'done'
      ? rawStatus
      : 'idle';
  const spokenPrefix = String(obj.spokenPrefix ?? '');
  const predictedSuffix = String(obj.predictedSuffix ?? '');
  const displayWord = String(obj.displayWord ?? `${spokenPrefix}${predictedSuffix}`);
  const latencyMs = Number.isFinite(Number(obj.latencyMs)) ? Number(obj.latencyMs) : 0;
  return {
    id,
    code,
    label,
    supportsStreaming,
    status,
    spokenPrefix,
    predictedSuffix,
    displayWord,
    latencyMs,
    agreed: Boolean(obj.agreed),
  };
}
