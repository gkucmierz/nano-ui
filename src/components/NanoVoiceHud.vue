<script setup>
import { computed } from 'vue';
import { is } from '../utils/type.js';
import {
  DEFAULT_VOICE_HUD_LABELS,
  VOICE_HUD_PHASES,
  formatVoiceHudLang,
  formatVoiceConsensusRatio,
  resolveVoiceQuorumState,
  computeVoiceLatencyPct,
  formatVoiceOrderIndicator,
  normalizeVoiceCandidate,
  normalizeVoiceCommittedWord,
  normalizeVoiceRibbonToken,
  normalizeVoiceModelRow,
} from '../utils/voiceHud.js';

const props = defineProps({
  visible: {
    type: Boolean,
    default: true,
  },
  phase: {
    type: String,
    default: 'idle',
    validator: (v) => VOICE_HUD_PHASES.includes(v),
  },
  language: {
    type: String,
    default: 'auto',
  },
  spokenPrefix: {
    type: String,
    default: '',
  },
  predictedSuffix: {
    type: String,
    default: '',
  },
  agreeingCount: {
    type: Number,
    default: 0,
  },
  totalModels: {
    type: Number,
    default: 0,
  },
  quorumThreshold: {
    type: Number,
    default: 0,
  },
  monotonicOrder: {
    type: Boolean,
    default: true,
  },
  kendallTau: {
    type: Number,
    default: null,
  },
  ribbonTokens: {
    type: Array,
    default: () => [],
  },
  candidates: {
    type: Array,
    default: () => [],
  },
  committedWords: {
    type: Array,
    default: () => [],
  },
  rows: {
    type: Array,
    default: () => [],
  },
  maxLatencyMs: {
    type: Number,
    default: 350,
  },
  theme: {
    type: String,
    default: 'auto',
    validator: (v) => v === 'auto' || v === 'light' || v === 'dark',
  },
  labels: {
    type: Object,
    default: () => ({}),
  },
});

const emit = defineEmits(['select-candidate', 'select-word', 'select-row']);

const mergedLabels = computed(() => ({
  ...DEFAULT_VOICE_HUD_LABELS,
  ...(is(props.labels, 'object') ? props.labels : {}),
}));

const themeClass = computed(() =>
  props.theme === 'light'
    ? 'theme-light'
    : props.theme === 'dark'
      ? 'theme-dark'
      : ''
);

const normalizedRows = computed(() =>
  Array.isArray(props.rows)
    ? props.rows.map((row, idx) => normalizeVoiceModelRow(row, idx))
    : []
);

const effectiveTotalModels = computed(() => {
  if (props.totalModels > 0) return Math.round(props.totalModels);
  return normalizedRows.value.length;
});

const effectiveAgreeingCount = computed(() => {
  if (props.agreeingCount > 0 || props.totalModels > 0) {
    return Math.max(0, Math.round(props.agreeingCount));
  }
  return normalizedRows.value.filter((row) => row.agreed).length;
});

const consensusRatio = computed(() =>
  formatVoiceConsensusRatio(effectiveAgreeingCount.value, effectiveTotalModels.value)
);

const quorumState = computed(() =>
  resolveVoiceQuorumState({
    agreeingCount: effectiveAgreeingCount.value,
    totalModels: effectiveTotalModels.value,
    quorumThreshold: props.quorumThreshold,
  })
);

const phaseLabel = computed(() => {
  if (props.phase === 'confirmed') return mergedLabels.value.confirmed;
  if (props.phase === 'syllable' || props.phase === 'streaming') {
    return mergedLabels.value.streaming;
  }
  return mergedLabels.value.idle;
});

const languagePill = computed(() => formatVoiceHudLang(props.language));

const orderIndicator = computed(() =>
  formatVoiceOrderIndicator({
    monotonicOrder: props.monotonicOrder,
    kendallTau: props.kendallTau,
    labels: mergedLabels.value,
  })
);

const normalizedRibbon = computed(() =>
  Array.isArray(props.ribbonTokens)
    ? props.ribbonTokens
        .map((item, idx) => normalizeVoiceRibbonToken(item, idx))
        .filter((item) => item.syllables.length > 0)
    : []
);

const normalizedCandidates = computed(() =>
  Array.isArray(props.candidates)
    ? props.candidates
        .map((item, idx) => normalizeVoiceCandidate(item, props.spokenPrefix, idx))
        .filter((item) => item.word.length > 0)
    : []
);

const normalizedCommittedWords = computed(() =>
  Array.isArray(props.committedWords)
    ? props.committedWords
        .map((item, idx) =>
          normalizeVoiceCommittedWord(item, effectiveTotalModels.value || 8, idx)
        )
        .filter((item) => item.word.length > 0)
    : []
);

const latencyBarWidth = (latencyMs) =>
  `${computeVoiceLatencyPct(latencyMs, props.maxLatencyMs)}%`;

const handleCandidateClick = (candidate) => {
  emit('select-candidate', candidate);
};

const handleCommittedWordClick = (wordItem) => {
  emit('select-word', wordItem);
};

const handleRowClick = (row) => {
  emit('select-row', row);
};

defineExpose({
  consensusRatio,
  quorumState,
  languagePill,
  orderIndicator,
  normalizedRows,
  normalizedCandidates,
  normalizedCommittedWords,
});
</script>

<template>
  <Transition name="nano-voice-hud-fade">
    <aside
      v-if="visible"
      class="nano-voice-hud"
      :class="[themeClass, `is-phase-${phase}`]"
      role="status"
      aria-live="polite"
    >
      <header class="nano-voice-hud-header">
        <div class="nano-voice-hud-header-left">
          <span class="nano-voice-hud-pulse" :class="`is-${phase}`" aria-hidden="true"></span>
          <span class="nano-voice-hud-phase-label">{{ phaseLabel }}</span>
          <span class="nano-voice-hud-lang-pill">{{ languagePill }}</span>
          <span
            class="nano-voice-hud-order-pill"
            :class="orderIndicator.isMonotonic ? 'is-monotonic' : 'is-reordered'"
          >
            {{ orderIndicator.text }}
          </span>
        </div>

        <div class="nano-voice-hud-header-right">
          <span v-if="spokenPrefix || predictedSuffix" class="nano-voice-hud-word-preview">
            <span class="nano-voice-hud-spoken">{{ spokenPrefix }}</span>
            <span v-if="predictedSuffix" class="nano-voice-hud-predicted">
              {{ predictedSuffix }}
            </span>
          </span>
          <span
            v-if="effectiveTotalModels > 0"
            class="nano-voice-hud-quorum-pill"
            :class="`is-${quorumState}`"
          >
            {{ mergedLabels.consensus }} {{ consensusRatio }}
          </span>
        </div>
      </header>

      <div v-if="normalizedRibbon.length" class="nano-voice-hud-strip nano-voice-hud-ribbon">
        <span class="nano-voice-hud-strip-label">{{ mergedLabels.ribbon }}</span>
        <span
          v-for="item in normalizedRibbon"
          :key="item.id"
          class="nano-voice-hud-ribbon-token"
          :class="`is-${item.status}`"
        >
          <template v-for="(syl, sIdx) in item.syllables" :key="`${item.id}-${sIdx}`">
            <span v-if="sIdx > 0" class="nano-voice-hud-syl-sep" aria-hidden="true">·</span>
            <span>{{ syl }}</span>
          </template>
        </span>
      </div>

      <div v-if="normalizedCandidates.length" class="nano-voice-hud-strip nano-voice-hud-candidates">
        <span class="nano-voice-hud-strip-label">{{ mergedLabels.candidates }}</span>
        <button
          v-for="cand in normalizedCandidates"
          :key="cand.id"
          type="button"
          class="nano-voice-hud-candidate-chip"
          :class="{ 'is-lexicon': cand.inLexicon }"
          @click="handleCandidateClick(cand)"
        >
          <span v-if="cand.prefix" class="nano-voice-hud-cand-prefix">{{ cand.prefix }}</span>
          <span class="nano-voice-hud-cand-suffix">{{ cand.suffix }}</span>
        </button>
      </div>

      <div
        v-if="normalizedCommittedWords.length"
        class="nano-voice-hud-strip nano-voice-hud-committed"
      >
        <span class="nano-voice-hud-strip-label">{{ mergedLabels.committed }}</span>
        <button
          v-for="entry in normalizedCommittedWords"
          :key="entry.id"
          type="button"
          class="nano-voice-hud-word-chip"
          :class="`is-${entry.quorumState}`"
          @click="handleCommittedWordClick(entry)"
        >
          <span class="nano-voice-hud-word-text">{{ entry.word }}</span>
          <span class="nano-voice-hud-word-ratio">{{ entry.ratio }}</span>
        </button>
      </div>

      <div v-if="normalizedRows.length" class="nano-voice-hud-rows">
        <div
          v-for="row in normalizedRows"
          :key="row.id"
          class="nano-voice-hud-row"
          :class="[`is-${row.status}`, { 'is-agreed': row.agreed }]"
          @click="handleRowClick(row)"
        >
          <span class="nano-voice-hud-row-code">{{ row.code }}</span>

          <span
            class="nano-voice-hud-row-tag"
            :class="{ 'is-stream': row.supportsStreaming }"
          >
            {{ row.supportsStreaming ? mergedLabels.streamTag : mergedLabels.fullTag }}
          </span>

          <div class="nano-voice-hud-row-output">
            <template v-if="row.status === 'streaming' && row.predictedSuffix">
              <span class="nano-voice-hud-out-spoken">{{ row.spokenPrefix }}</span>
              <span class="nano-voice-hud-out-predicted">{{ row.predictedSuffix }}</span>
            </template>
            <template v-else-if="row.status === 'buffering'">
              <span class="nano-voice-hud-out-buffering">{{ row.spokenPrefix }}…</span>
            </template>
            <template v-else>
              <span class="nano-voice-hud-out-final">{{ row.displayWord }}</span>
            </template>
          </div>

          <div class="nano-voice-hud-row-speed">
            <div class="nano-voice-hud-speed-track">
              <div
                class="nano-voice-hud-speed-fill"
                :style="{ width: latencyBarWidth(row.latencyMs) }"
              ></div>
            </div>
            <span class="nano-voice-hud-speed-ms">{{ row.latencyMs }} ms</span>
          </div>
        </div>
      </div>

      <slot name="footer" />
    </aside>
  </Transition>
</template>

<style scoped>
.nano-voice-hud {
  --nvh-bg: var(--nano-voice-hud-bg, var(--nano-bg-surface, rgba(10, 14, 24, 0.86)));
  --nvh-fg: var(--nano-voice-hud-fg, var(--nano-text-main, #f8fafc));
  --nvh-muted: var(--nano-voice-hud-muted, var(--nano-text-muted, #94a3b8));
  --nvh-border: var(--nano-voice-hud-border, var(--nano-border-card, rgba(255, 255, 255, 0.14)));
  --nvh-row-bg: var(--nano-voice-hud-row-bg, var(--nano-bg-card, rgba(255, 255, 255, 0.04)));
  --nvh-strip-bg: var(--nano-voice-hud-strip-bg, var(--nano-bg-muted, rgba(15, 23, 42, 0.42)));
  --nvh-info: var(--nano-status-info-text, #38bdf8);
  --nvh-info-bg: var(--nano-status-info-bg, rgba(56, 189, 248, 0.16));
  --nvh-info-border: var(--nano-status-info-border, rgba(56, 189, 248, 0.34));
  --nvh-ok: var(--nano-status-success-text, #4ade80);
  --nvh-ok-bg: var(--nano-status-success-bg, rgba(34, 197, 94, 0.14));
  --nvh-ok-border: var(--nano-status-success-border, rgba(34, 197, 94, 0.36));
  --nvh-warn: var(--nano-status-warn-text, #fbbf24);
  --nvh-warn-bg: var(--nano-status-warn-bg, rgba(245, 158, 11, 0.16));
  --nvh-warn-border: var(--nano-status-warn-border, rgba(245, 158, 11, 0.36));
  --nvh-danger: var(--nano-status-danger-text, #f87171);
  --nvh-danger-bg: var(--nano-status-danger-bg, rgba(239, 68, 68, 0.16));
  --nvh-danger-border: var(--nano-status-danger-border, rgba(239, 68, 68, 0.38));
  --nvh-shadow: var(--nano-shadow-elevated, 0 12px 32px rgba(0, 0, 0, 0.32));

  width: 100%;
  box-sizing: border-box;
  padding: 12px 16px;
  border-radius: var(--nano-radius-lg, 16px);
  background: var(--nvh-bg);
  color: var(--nvh-fg);
  border: 1px solid var(--nvh-border);
  box-shadow: var(--nvh-shadow);
  backdrop-filter: blur(16px) saturate(135%);
  -webkit-backdrop-filter: blur(16px) saturate(135%);
  font-family: 'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, monospace;
  user-select: none;
  -webkit-user-select: none;
  contain: layout style;
}

.nano-voice-hud.theme-light {
  color-scheme: light;
  --nvh-bg: rgba(255, 255, 255, 0.95);
  --nvh-fg: #0f172a;
  --nvh-muted: #475569;
  --nvh-border: rgba(15, 23, 42, 0.14);
  --nvh-row-bg: #f8fafc;
  --nvh-strip-bg: #f1f5f9;
  --nvh-info: #0369a1;
  --nvh-info-bg: rgba(2, 132, 199, 0.12);
  --nvh-info-border: rgba(2, 132, 199, 0.32);
  --nvh-ok: #15803d;
  --nvh-ok-bg: rgba(22, 163, 74, 0.12);
  --nvh-ok-border: rgba(22, 163, 74, 0.34);
  --nvh-warn: #b45309;
  --nvh-warn-bg: rgba(217, 119, 6, 0.14);
  --nvh-warn-border: rgba(217, 119, 6, 0.34);
  --nvh-danger: #b91c1c;
  --nvh-danger-bg: rgba(220, 38, 38, 0.12);
  --nvh-danger-border: rgba(220, 38, 38, 0.34);
  --nvh-shadow: 0 14px 34px -10px rgba(15, 23, 42, 0.12);
}

.nano-voice-hud.theme-dark {
  color-scheme: dark;
  --nvh-bg: rgba(10, 14, 24, 0.78);
  --nvh-fg: #f8fafc;
  --nvh-muted: #94a3b8;
  --nvh-border: rgba(255, 255, 255, 0.14);
  --nvh-row-bg: rgba(255, 255, 255, 0.04);
  --nvh-strip-bg: rgba(15, 23, 42, 0.48);
  --nvh-info: #38bdf8;
  --nvh-info-bg: rgba(56, 189, 248, 0.16);
  --nvh-info-border: rgba(56, 189, 248, 0.36);
  --nvh-ok: #4ade80;
  --nvh-ok-bg: rgba(34, 197, 94, 0.16);
  --nvh-ok-border: rgba(34, 197, 94, 0.38);
  --nvh-warn: #fbbf24;
  --nvh-warn-bg: rgba(251, 191, 36, 0.16);
  --nvh-warn-border: rgba(251, 191, 36, 0.38);
  --nvh-danger: #f87171;
  --nvh-danger-bg: rgba(239, 68, 68, 0.16);
  --nvh-danger-border: rgba(239, 68, 68, 0.38);
  --nvh-shadow: 0 12px 32px rgba(0, 0, 0, 0.38);
}

.nano-voice-hud-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 28px;
  padding-bottom: 8px;
  margin-bottom: 8px;
  border-bottom: 1px solid var(--nvh-border);
  flex-wrap: wrap;
}

.nano-voice-hud-header-left,
.nano-voice-hud-header-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.nano-voice-hud-pulse {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--nvh-info);
  box-shadow: 0 0 8px var(--nvh-info);
  flex-shrink: 0;
}

.nano-voice-hud-pulse.is-confirmed {
  background: var(--nvh-ok);
  box-shadow: 0 0 8px var(--nvh-ok);
}

.nano-voice-hud-pulse.is-idle {
  background: var(--nvh-muted);
  box-shadow: none;
}

.nano-voice-hud-phase-label {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--nvh-muted);
}

.nano-voice-hud-lang-pill,
.nano-voice-hud-order-pill,
.nano-voice-hud-quorum-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 0.67rem;
  font-weight: 800;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  box-sizing: border-box;
}

.nano-voice-hud-lang-pill {
  background: var(--nvh-row-bg);
  color: var(--nvh-fg);
  border: 1px solid var(--nvh-border);
}

.nano-voice-hud-order-pill.is-monotonic {
  background: var(--nvh-ok-bg);
  color: var(--nvh-ok);
  border: 1px solid var(--nvh-ok-border);
}

.nano-voice-hud-order-pill.is-reordered {
  background: var(--nvh-danger-bg);
  color: var(--nvh-danger);
  border: 1px solid var(--nvh-danger-border);
}

.nano-voice-hud-word-preview {
  display: inline-flex;
  align-items: baseline;
  font-size: 0.92rem;
  font-weight: 800;
  padding: 2px 10px;
  border-radius: 7px;
  background: var(--nvh-strip-bg);
  border: 1px solid var(--nvh-border);
  min-height: 24px;
  box-sizing: border-box;
}

.nano-voice-hud-spoken {
  color: var(--nvh-fg);
}

.nano-voice-hud-predicted {
  color: var(--nvh-info);
  text-decoration: underline dotted var(--nvh-info);
}

.nano-voice-hud-quorum-pill {
  background: var(--nvh-info-bg);
  color: var(--nvh-info);
  border: 1px solid var(--nvh-info-border);
}

.nano-voice-hud-quorum-pill.is-unanimous {
  background: var(--nvh-ok-bg);
  color: var(--nvh-ok);
  border-color: var(--nvh-ok-border);
}

.nano-voice-hud-quorum-pill.is-disputed {
  background: var(--nvh-warn-bg);
  color: var(--nvh-warn);
  border-color: var(--nvh-warn-border);
}

.nano-voice-hud-strip {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 6px 10px;
  margin-bottom: 8px;
  border-radius: 8px;
  background: var(--nvh-strip-bg);
  border: 1px solid var(--nvh-border);
  font-size: 0.74rem;
}

.nano-voice-hud-strip-label {
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  color: var(--nvh-muted);
  flex-shrink: 0;
}

.nano-voice-hud-ribbon-token {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--nvh-ok-bg);
  border: 1px solid var(--nvh-ok-border);
  color: var(--nvh-ok);
  font-weight: 600;
}

.nano-voice-hud-ribbon-token.is-syllable {
  background: var(--nvh-info-bg);
  border-color: var(--nvh-info-border);
  color: var(--nvh-info);
}

.nano-voice-hud-syl-sep {
  opacity: 0.55;
  margin: 0 1px;
}

.nano-voice-hud-candidate-chip,
.nano-voice-hud-word-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--nvh-border);
  background: var(--nvh-row-bg);
  color: var(--nvh-fg);
  font-family: inherit;
  font-size: 0.72rem;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  box-sizing: border-box;
  outline: none;
  transition:
    background-color var(--nano-duration-fast, 150ms) ease,
    border-color var(--nano-duration-fast, 150ms) ease,
    color var(--nano-duration-fast, 150ms) ease;
}

.nano-voice-hud-candidate-chip:hover,
.nano-voice-hud-word-chip:hover {
  border-color: var(--nvh-info-border);
  background: var(--nvh-info-bg);
}

.nano-voice-hud-cand-prefix {
  color: var(--nvh-fg);
  font-weight: 800;
}

.nano-voice-hud-cand-suffix {
  color: var(--nvh-info);
}

.nano-voice-hud-word-chip.is-unanimous {
  border-color: var(--nvh-ok-border);
  background: var(--nvh-ok-bg);
}

.nano-voice-hud-word-chip.is-disputed {
  border-color: var(--nvh-warn-border);
  background: var(--nvh-warn-bg);
}

.nano-voice-hud-word-text {
  color: var(--nvh-fg);
}

.nano-voice-hud-word-ratio {
  font-size: 0.65rem;
  font-weight: 800;
  color: var(--nvh-ok);
  font-variant-numeric: tabular-nums;
}

.nano-voice-hud-word-chip.is-quorum .nano-voice-hud-word-ratio {
  color: var(--nvh-info);
}

.nano-voice-hud-word-chip.is-disputed .nano-voice-hud-word-ratio {
  color: var(--nvh-warn);
}

.nano-voice-hud-rows {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.nano-voice-hud-row {
  display: grid;
  grid-template-columns: 122px 58px 1fr 135px;
  align-items: center;
  gap: 10px;
  min-height: 28px;
  padding: 4px 8px;
  border-radius: 7px;
  background: var(--nvh-row-bg);
  border: 1px solid transparent;
  font-size: 0.78rem;
  box-sizing: border-box;
  transition:
    background-color var(--nano-duration-fast, 150ms) ease,
    border-color var(--nano-duration-fast, 150ms) ease;
}

.nano-voice-hud-row:hover {
  border-color: var(--nvh-border);
}

.nano-voice-hud-row.is-done {
  background: var(--nvh-ok-bg);
  border-color: var(--nvh-ok-border);
}

.nano-voice-hud-row-code {
  font-weight: 700;
  color: var(--nvh-fg);
  font-size: 0.72rem;
  white-space: nowrap;
}

.nano-voice-hud-row-tag {
  font-size: 0.62rem;
  font-weight: 700;
  padding: 2px 5px;
  border-radius: 4px;
  text-align: center;
  background: var(--nvh-strip-bg);
  color: var(--nvh-muted);
}

.nano-voice-hud-row-tag.is-stream {
  background: var(--nvh-info-bg);
  color: var(--nvh-info);
}

.nano-voice-hud-row-output {
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nano-voice-hud-out-spoken {
  color: var(--nvh-fg);
}

.nano-voice-hud-out-predicted {
  color: var(--nvh-warn);
  background: var(--nvh-warn-bg);
  padding: 0 4px;
  margin-left: 1px;
  border-radius: 4px;
}

.nano-voice-hud-out-buffering {
  color: var(--nvh-muted);
}

.nano-voice-hud-out-final {
  color: var(--nvh-ok);
}

.nano-voice-hud-row-speed {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.nano-voice-hud-speed-track {
  width: 58px;
  height: 5px;
  border-radius: 999px;
  background: var(--nvh-border);
  overflow: hidden;
}

.nano-voice-hud-speed-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--nvh-ok), var(--nvh-info));
}

.nano-voice-hud-speed-ms {
  font-size: 0.7rem;
  color: var(--nvh-muted);
  min-width: 56px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.nano-voice-hud-fade-enter-active,
.nano-voice-hud-fade-leave-active {
  transition: opacity var(--nano-duration-fast, 150ms) ease-out;
}

.nano-voice-hud-fade-enter-from,
.nano-voice-hud-fade-leave-to {
  opacity: 0;
}

@media (max-width: 640px) {
  .nano-voice-hud-row {
    grid-template-columns: 102px 48px 1fr 70px;
  }
  .nano-voice-hud-speed-track {
    display: none;
  }
}
</style>
