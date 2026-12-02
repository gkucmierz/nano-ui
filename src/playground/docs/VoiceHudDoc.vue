<script setup>
import { ref, computed, onUnmounted } from 'vue';
import NanoVoiceHud from '../../components/NanoVoiceHud.vue';
import NanoSwitch from '../../components/NanoSwitch.vue';
import NanoCodeBlock from '../../components/NanoCodeBlock.vue';
import { createDocTabs } from '../docSnippets.js';

const hudVisible = ref(true);
const activePhase = ref('streaming');
const activeLang = ref('en');
const monotonicOrder = ref(true);
const kendallTau = ref(1.0);
const selectedNotice = ref('');
let stepTimer = null;

const SAMPLE_ROWS = [
  { id: 'v1', code: '01 STREAM-A', supportsStreaming: true, status: 'streaming', spokenPrefix: 'comfor', predictedSuffix: 'table', latencyMs: 12, agreed: true },
  { id: 'v2', code: '02 DAWG-LEX', supportsStreaming: true, status: 'streaming', spokenPrefix: 'comfor', predictedSuffix: 'table', latencyMs: 0.1, agreed: true },
  { id: 'v3', code: '03 LEV-1', supportsStreaming: true, status: 'streaming', spokenPrefix: 'comfor', predictedSuffix: 'table', latencyMs: 0.4, agreed: true },
  { id: 'v4', code: '04 PHON-G2P', supportsStreaming: true, status: 'streaming', spokenPrefix: 'comfor', predictedSuffix: 'table', latencyMs: 1.2, agreed: true },
  { id: 'v5', code: '05 TINY-W1', supportsStreaming: true, status: 'streaming', spokenPrefix: 'comfor', predictedSuffix: 'table', latencyMs: 64, agreed: true },
  { id: 'v6', code: '06 BASE-B3', supportsStreaming: false, status: 'buffering', spokenPrefix: 'comfor', predictedSuffix: '…', latencyMs: 140, agreed: false },
  { id: 'v7', code: '07 SMALL-Q8', supportsStreaming: false, status: 'buffering', spokenPrefix: 'comfor', predictedSuffix: '…', latencyMs: 210, agreed: false },
  { id: 'v8', code: '08 SMALL-B5', supportsStreaming: false, status: 'buffering', spokenPrefix: 'comfor', predictedSuffix: '…', latencyMs: 325, agreed: false },
];

const displayRows = computed(() => {
  if (activePhase.value === 'confirmed') {
    return SAMPLE_ROWS.map((row) => ({
      ...row,
      status: 'done',
      spokenPrefix: 'comfortable',
      predictedSuffix: '',
      displayWord: 'comfortable',
      agreed: true,
    }));
  }
  return SAMPLE_ROWS;
});

const agreeingCount = computed(() =>
  displayRows.value.filter((r) => r.agreed).length
);

const ribbonTokens = computed(() => [
  { id: 't0', word: 'voice', syllables: ['voice'], status: 'confirmed' },
  { id: 't1', word: 'streaming', syllables: ['stream', 'ing'], status: 'confirmed' },
  {
    id: 't2',
    word: activePhase.value === 'confirmed' ? 'comfortable' : 'comfor',
    syllables: activePhase.value === 'confirmed' ? ['com', 'fort', 'able'] : ['com', 'for'],
    status: activePhase.value === 'confirmed' ? 'confirmed' : 'syllable',
  },
]);

const candidates = computed(() => [
  { id: 'c1', word: 'comfortable', prefix: 'comfor', suffix: 'table', inLexicon: true },
  { id: 'c2', word: 'comforting', prefix: 'comfor', suffix: 'ting', inLexicon: true },
  { id: 'c3', word: 'comfortably', prefix: 'comfor', suffix: 'tably', inLexicon: true },
]);

const committedWords = computed(() => [
  { id: 'w1', word: 'voice', votes: 8, totalModels: 8 },
  { id: 'w2', word: 'streaming', votes: 8, totalModels: 8 },
  { id: 'w3', word: 'consensus', votes: 7, totalModels: 8 },
]);

const playTransitionDemo = () => {
  if (stepTimer) clearTimeout(stepTimer);
  activePhase.value = 'streaming';
  stepTimer = setTimeout(() => {
    activePhase.value = 'confirmed';
    stepTimer = null;
  }, 650);
};

onUnmounted(() => {
  if (stepTimer) {
    clearTimeout(stepTimer);
    stepTimer = null;
  }
});

const codeTabs = createDocTabs({
  componentName: 'NanoVoiceHud',
  stateRef: 'hudVisible',
  initialValue: 'true',
  templateAttrs: [
    ':visible="hudVisible"',
    'phase="streaming"',
    'language="en"',
    'spoken-prefix="comfor"',
    'predicted-suffix="table"',
    ':agreeing-count="5"',
    ':total-models="8"',
    ':monotonic-order="true"',
    ':kendall-tau="1.0"',
    ':ribbon-tokens="ribbonTokens"',
    ':candidates="candidates"',
    ':committed-words="committedWords"',
    ':rows="rows"',
  ],
  apiSections: [
    {
      title: 'Props',
      items: [
        'visible: Boolean (default: true) - Show or hide the HUD overlay',
        "phase: 'idle' | 'syllable' | 'streaming' | 'confirmed' (default: 'idle') - Active recognition stage",
        "language: String (default: 'auto') - Language pill badge (e.g. 'pl', 'en', 'auto')",
        'spokenPrefix / predictedSuffix: String - Live spoken syllable prefix and lexicon completion suffix',
        'agreeingCount / totalModels / quorumThreshold: Number - Consensus N/M quorum badge telemetry',
        'monotonicOrder: Boolean (default: true) & kendallTau: Number | null - Monotonic ordering indicator',
        'ribbonTokens: Array - Chronological streaming syllable chunks',
        'candidates: Array - Interactive DAWG/lexicon prefix completion candidates',
        'committedWords: Array - Committed words with per-word N/M consensus badges',
        'rows: Array - Multi-model voter rows with streaming/full tag and latency bars',
        "theme: 'auto' | 'dark' | 'light' (default: 'auto') - Automatic token polarity or explicit theme override",
      ],
    },
    {
      title: 'Events',
      items: [
        '@select-candidate: (candidate) => void - Emitted when a lexicon prefix candidate chip is clicked',
        '@select-word: (wordEntry) => void - Emitted when a committed word badge is clicked',
        '@select-row: (row) => void - Emitted when a voter telemetry row is clicked',
      ],
    },
  ],
});
</script>

<template>
  <div class="doc-page">
    <div class="header-section">
      <h2>NanoVoiceHud</h2>
      <p class="desc">
        Consumer-blind real-time streaming speech HUD for displaying live syllable chunks, lexicon prefix candidates, committed words with <code>N/M</code> consensus badges, language polarity, and monotonic ordering telemetry (<code>τ = 1.00</code>).
      </p>
    </div>

    <div class="controls-bar">
      <button type="button" class="ctrl-btn" @click="playTransitionDemo">
        Simulate Stream → Commit
      </button>
      <button
        type="button"
        class="ctrl-btn"
        :class="{ 'is-active': activeLang === 'pl' }"
        @click="activeLang = 'pl'"
      >
        PL
      </button>
      <button
        type="button"
        class="ctrl-btn"
        :class="{ 'is-active': activeLang === 'en' }"
        @click="activeLang = 'en'"
      >
        EN
      </button>
      <button
        type="button"
        class="ctrl-btn"
        :class="{ 'is-active': activeLang === 'auto' }"
        @click="activeLang = 'auto'"
      >
        AUTO
      </button>
      <label class="switch-inline">
        <NanoSwitch v-model="monotonicOrder" size="sm" />
        <span>Monotonic Order</span>
      </label>
      <span v-if="selectedNotice" class="notice-pill">{{ selectedNotice }}</span>
    </div>

    <div class="hud-stage">
      <NanoVoiceHud
        :visible="hudVisible"
        :phase="activePhase"
        :language="activeLang"
        :spoken-prefix="activePhase === 'confirmed' ? 'comfortable' : 'comfor'"
        :predicted-suffix="activePhase === 'confirmed' ? '' : 'table'"
        :agreeing-count="agreeingCount"
        :total-models="displayRows.length"
        :monotonic-order="monotonicOrder"
        :kendall-tau="monotonicOrder ? kendallTau : 0.67"
        :ribbon-tokens="ribbonTokens"
        :candidates="candidates"
        :committed-words="committedWords"
        :rows="displayRows"
        @select-candidate="(c) => (selectedNotice = `Candidate: ${c.word}`)"
        @select-word="(w) => (selectedNotice = `Committed: ${w.word} (${w.ratio})`)"
      />
    </div>

    <NanoCodeBlock :tabs="codeTabs" />
  </div>
</template>

<style scoped>
.doc-page {
  display: flex;
  flex-direction: column;
  gap: var(--nano-space-lg, 24px);
  max-width: 900px;
}

.header-section h2 {
  margin: 0 0 var(--nano-space-xs, 4px) 0;
  color: var(--nano-text-main);
  font-size: 1.5rem;
  font-weight: 700;
}

.desc {
  color: var(--nano-text-muted);
  margin: 0;
  font-size: 0.95rem;
  line-height: 1.5;
}

.controls-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ctrl-btn {
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--nano-border-card);
  background: var(--nano-bg-card);
  color: var(--nano-text-main);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  line-height: 1;
}

.ctrl-btn.is-active {
  border-color: var(--nano-state-active);
  background: var(--nano-status-info-bg);
}

.switch-inline {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 0.84rem;
  color: var(--nano-text-main);
  cursor: pointer;
  user-select: none;
}

.notice-pill {
  font-size: 0.78rem;
  color: var(--nano-status-info-text);
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--nano-status-info-bg);
  border: 1px solid var(--nano-status-info-border);
}

.hud-stage {
  padding: 18px;
  border-radius: var(--nano-radius-lg, 12px);
  border: 1px solid var(--nano-border-card);
  background: var(--nano-bg-muted);
}
</style>
