<script setup>
import { ref, computed, onUnmounted } from 'vue';
import NanoColorPickerOklch from '../../components/NanoColorPickerOklch.vue';
import NanoSwitch from '../../components/NanoSwitch.vue';
import NanoSlider from '../../components/NanoSlider.vue';
import NanoIcon from '../../components/NanoIcon.vue';
import NanoCodeBlock from '../../components/NanoCodeBlock.vue';
import {
  resolveOrbitBorderOptions,
  computeOrbitBorderArcs,
} from '../../directives/orbitBorder.js';
import { t, currentLang } from '../../locales.js';

// Section 1: Interactive Weighted Orbit Laboratory State
const isActive = ref(true);
const isPaused = ref(false);
const isReverse = ref(false);
const fillPct = ref(75);
const blendPct = ref(2);
const borderWidthPx = ref(2);
const durationSec = ref(3.2);
const glowIntensity = ref(0.55);
const quantizeStep = ref(0);

const weightedStops = ref([
  { id: 'seg-1', label: 'Primary', color: '#f59e0b', weight: 1.0 },
  { id: 'seg-2', label: 'Secondary', color: '#38bdf8', weight: 2.3 },
]);

const EXTRA_STOP_PALETTE = ['#10b981', '#a855f7', '#f43f5e', '#06b6d4'];

const addSegment = () => {
  if (weightedStops.value.length >= 5) return;
  const idx = weightedStops.value.length;
  const color = EXTRA_STOP_PALETTE[(idx - 2 + EXTRA_STOP_PALETTE.length) % EXTRA_STOP_PALETTE.length];
  weightedStops.value = [
    ...weightedStops.value,
    {
      id: `seg-${Date.now()}-${idx}`,
      label: `Channel ${idx + 1}`,
      color,
      weight: 1.0,
    },
  ];
};

const removeSegment = (id) => {
  if (weightedStops.value.length <= 1) return;
  weightedStops.value = weightedStops.value.filter((s) => s.id !== id);
};

const labBinding = computed(() => ({
  active: isActive.value,
  segments: weightedStops.value.map((s) => ({
    color: s.color,
    weight: Number(s.weight) || 0,
  })),
  fill: fillPct.value / 100,
  blend: blendPct.value / 100,
  stepPct: quantizeStep.value,
  width: borderWidthPx.value,
  duration: durationSec.value,
  direction: isReverse.value ? 'ccw' : 'cw',
  paused: isPaused.value,
  glow: glowIntensity.value,
}));

const resolvedLab = computed(() => resolveOrbitBorderOptions(labBinding.value));
const labArcs = computed(() => computeOrbitBorderArcs(resolvedLab.value));

const liveDirectiveSnippet = computed(() => {
  if (!isActive.value) {
    return '<div v-orbit-border="false" class="card">...</div>';
  }
  const segList = weightedStops.value
    .map((s) => `{ color: '${s.color}', weight: ${Number(s.weight).toFixed(1)} }`)
    .join(', ');
  const isPureArray =
    fillPct.value === 100 &&
    borderWidthPx.value === 1.5 &&
    durationSec.value === 3.2 &&
    !isReverse.value &&
    !isPaused.value &&
    quantizeStep.value === 0;
  if (isPureArray) {
    return `<div v-orbit-border="[${segList}]" class="card">...</div>`;
  }
  const fields = [`segments: [${segList}]`];
  if (fillPct.value < 100) fields.push(`fill: ${(fillPct.value / 100).toFixed(2)}`);
  if (blendPct.value !== 2) fields.push(`blend: ${(blendPct.value / 100).toFixed(3)}`);
  if (quantizeStep.value > 0) fields.push(`stepPct: ${quantizeStep.value}`);
  if (borderWidthPx.value !== 1.5) fields.push(`width: ${borderWidthPx.value}`);
  if (durationSec.value !== 3.2) fields.push(`duration: ${durationSec.value}`);
  if (isReverse.value) fields.push("direction: 'ccw'");
  if (isPaused.value) fields.push('paused: true');
  return `<div v-orbit-border="{ ${fields.join(', ')} }" class="card">...</div>`;
});

// Section 2: Independent Surface Archetype States
const pillBusy = ref(true);
const triCardPaused = ref(false);
const singleArcFill = ref(60);

const copiedLive = ref(false);
let copyTimer = null;

const copyLiveDirective = async () => {
  try {
    if (globalThis.navigator?.clipboard?.writeText) {
      await globalThis.navigator.clipboard.writeText(liveDirectiveSnippet.value);
    }
    copiedLive.value = true;
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copiedLive.value = false;
      copyTimer = null;
    }, 1400);
  } catch {
    copiedLive.value = false;
  }
};

onUnmounted(() => {
  if (copyTimer) {
    clearTimeout(copyTimer);
    copyTimer = null;
  }
});

const codeTabs = computed(() => [
  {
    id: 'weighted',
    label: 'Weighted Segments (N Colors)',
    lang: 'vue',
    code: `<template>
  <!-- 1. Direct weighted array (sum = 3.3 -> normalized to 30.3% / 69.7%) -->
  <div
    v-orbit-border="[
      { color: '#f59e0b', weight: 1 },
      { color: '#38bdf8', weight: 2.3 },
    ]"
    class="telemetry-card"
  >
    Proportional 2-Color Orbit
  </div>

  <!-- 2. Partial perimeter fill + 10% step quantization + inset pill border -->
  <button
    type="button"
    v-orbit-border="{
      active: isWorking,
      segments: [
        { color: '#f59e0b', weight: writeBytes },
        { color: '#38bdf8', weight: readBytes },
      ],
      fill: 0.7,
      stepPct: 10,
      width: 1.5,
      inset: -1,
      duration: 2.8,
      paused: isPaused,
    }"
    class="status-pill"
  >
    Live Activity
  </button>

  <!-- 3. Single-color shorthand & N-color multi-channel ring -->
  <div v-orbit-border="'#10b981'" class="focus-tile">Single Color</div>
  <div v-orbit-border="['#f59e0b', '#38bdf8', '#10b981']" class="focus-tile">3-Way Equal</div>
</template>`,
  },
  {
    id: 'headless',
    label: 'Headless Arc Math',
    lang: 'javascript',
    code: `import {
  resolveOrbitBorderOptions,
  computeOrbitBorderArcs,
  buildOrbitBorderStyleVars,
} from '@gkucmierz/nano-ui';

const opts = resolveOrbitBorderOptions({
  segments: [
    { color: '#f59e0b', weight: 1 },
    { color: '#38bdf8', weight: 2.3 },
  ],
  fill: 0.8,
  width: 2,
});
// opts.totalWeight === 3.3
// opts.segments[0].share === 0.30303, opts.segments[1].share === 0.69697

const arcs = computeOrbitBorderArcs(opts);
// arcs.fillDeg === 288 -> [{ startDeg: 0, endDeg: 87 }, { startDeg: 87, endDeg: 288 }]

const cssVars = buildOrbitBorderStyleVars(opts);
// -> { '--nano-ob-conic', '--nano-ob-width', '--nano-ob-inset', '--nano-ob-duration', '--nano-ob-direction', '--nano-ob-shadow' }`,
  },
  {
    id: 'css-architecture',
    label: 'CSS Mask & Reduced Motion',
    lang: 'css',
    code: `/* Rendered on ::before with mask-composite: exclude:
 * - Zero background override (preserves host gradients & backdrop-filter)
 * - Zero layout shift (CLS = 0) and unclipped host :focus-visible outline
 * - Perceptual color-mix(in oklab, ...) works with HEX, OKLCH, RGB, var(--*)
 * - Static ring by default; rotation opts in under prefers-reduced-motion: no-preference
 */
.nano-v-orbit-border.is-nano-orbit-active::before {
  content: '';
  position: absolute;
  inset: var(--nano-ob-inset, 0px);
  padding: var(--nano-ob-width, 1.5px);
  border-radius: inherit;
  background: var(--nano-ob-conic, none);
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  pointer-events: none;
}`,
  },
]);
</script>

<template>
  <div class="doc-page">
    <h2>{{ t('orbitBorderDoc.title') }}</h2>
    <p class="desc">{{ t('orbitBorderDoc.desc') }}</p>

    <!-- 1. Interactive Weighted Orbit Laboratory -->
    <div class="demo-section">
      <h3>{{ t('orbitBorderDoc.labTitle') }}</h3>
      <p class="demo-desc">{{ t('orbitBorderDoc.labDesc') }}</p>

      <div class="orbit-lab-grid">
        <!-- Left: Live Stage, Normalized Proportions & Copyable Snippet -->
        <div class="orbit-stage-col">
          <div
            v-orbit-border="labBinding"
            class="orbit-interactive-stage"
          >
            <div class="stage-badge">
              <NanoIcon name="sparkles" :size="15" />
              <span>{{ isActive ? (isPaused ? 'PAUSED (static)' : `${durationSec}s · ${isReverse ? 'CCW' : 'CW'}`) : 'INACTIVE' }}</span>
            </div>
            <strong class="stage-headline">{{ t('orbitBorderDoc.stageHeadline') }}</strong>
            <span class="stage-sub">{{ t('orbitBorderDoc.stageSub') }}</span>

            <!-- Visual Proportion Bar -->
            <div v-if="labArcs.segments.length" class="proportion-bar" aria-label="Normalized segment shares">
              <div
                v-for="(seg, idx) in labArcs.segments"
                :key="idx"
                class="proportion-slice"
                :style="{
                  width: `${(seg.share * 100).toFixed(2)}%`,
                  background: seg.color,
                }"
              ></div>
            </div>
          </div>

          <div class="telemetry-strip">
            <div class="telemetry-cell">
              <span class="telemetry-label">{{ t('orbitBorderDoc.telemetryWeightSum') }}</span>
              <code class="telemetry-val">{{ labArcs.totalWeight.toFixed(2) }}</code>
            </div>
            <div class="telemetry-cell">
              <span class="telemetry-label">{{ t('orbitBorderDoc.telemetryFillArc') }}</span>
              <code class="telemetry-val">{{ labArcs.fillDeg }}° ({{ fillPct }}%)</code>
            </div>
            <div class="telemetry-cell">
              <span class="telemetry-label">{{ t('orbitBorderDoc.telemetrySegments') }}</span>
              <code class="telemetry-val">
                {{ labArcs.segments.map((s) => `${Math.round(s.share * 100)}% (${s.deg}°)`).join(' · ') || '—' }}
              </code>
            </div>
          </div>

          <div class="live-snippet-bar">
            <code class="live-snippet-code">{{ liveDirectiveSnippet }}</code>
            <button
              type="button"
              class="copy-pill-btn"
              :aria-label="t('common.clickToCopy')"
              @click="copyLiveDirective"
            >
              {{ copiedLive ? 'Copied' : 'Copy' }}
            </button>
          </div>
        </div>

        <!-- Right: Controls Panel -->
        <div class="orbit-controls-card">
          <div class="ctrl-toggle-pair">
            <label class="ctrl-toggle-row">
              <span class="ctrl-label">{{ t('orbitBorderDoc.activeToggle') }}</span>
              <NanoSwitch v-model="isActive" size="compact" />
            </label>
            <label class="ctrl-toggle-row">
              <span class="ctrl-label">{{ t('orbitBorderDoc.pausedToggle') }}</span>
              <NanoSwitch v-model="isPaused" size="compact" />
            </label>
            <label class="ctrl-toggle-row">
              <span class="ctrl-label">{{ t('orbitBorderDoc.reverseToggle') }}</span>
              <NanoSwitch v-model="isReverse" size="compact" />
            </label>
          </div>

          <!-- Weighted Color Stops -->
          <div class="segments-editor">
            <div class="segments-header">
              <span class="ctrl-label">{{ t('orbitBorderDoc.segmentsLabel') }}</span>
              <button
                type="button"
                class="add-seg-btn"
                :disabled="weightedStops.length >= 5"
                @click="addSegment"
              >
                + {{ t('orbitBorderDoc.addSegment') }}
              </button>
            </div>

            <div
              v-for="(seg, idx) in weightedStops"
              :key="seg.id"
              class="segment-row"
            >
              <NanoColorPickerOklch
                :id="`orbit-seg-color-${idx}`"
                v-model="seg.color"
                popover
                size="sm"
                :aria-label="`Segment ${idx + 1} color`"
              />
              <div class="segment-weight-box">
                <div class="ctrl-slider-head">
                  <span class="seg-tag">#{{ idx + 1 }}</span>
                  <code class="ctrl-readout">w = {{ Number(seg.weight).toFixed(1) }}</code>
                </div>
                <NanoSlider
                  v-model="seg.weight"
                  :min="0.1"
                  :max="5"
                  :step="0.1"
                  size="sm"
                />
              </div>
              <button
                type="button"
                class="remove-seg-btn"
                :disabled="weightedStops.length <= 1"
                :aria-label="`Remove segment ${idx + 1}`"
                @click="removeSegment(seg.id)"
              >
                ×
              </button>
            </div>
          </div>

          <div class="ctrl-slider-block">
            <div class="ctrl-slider-head">
              <span class="ctrl-label">{{ t('orbitBorderDoc.fillLabel') }}</span>
              <code class="ctrl-readout">{{ fillPct }}%</code>
            </div>
            <NanoSlider v-model="fillPct" :min="0" :max="100" :step="1" size="sm" />
          </div>

          <div class="ctrl-slider-block">
            <div class="ctrl-slider-head">
              <span class="ctrl-label">{{ t('orbitBorderDoc.blendLabel') }}</span>
              <code class="ctrl-readout">{{ (blendPct / 100).toFixed(3) }} ({{ blendPct }}%)</code>
            </div>
            <NanoSlider v-model="blendPct" :min="0" :max="12" :step="0.5" size="sm" />
          </div>

          <div class="ctrl-slider-block">
            <div class="ctrl-slider-head">
              <span class="ctrl-label">{{ t('orbitBorderDoc.widthLabel') }}</span>
              <code class="ctrl-readout">{{ borderWidthPx }}px</code>
            </div>
            <NanoSlider v-model="borderWidthPx" :min="1" :max="6" :step="0.5" size="sm" />
          </div>

          <div class="ctrl-slider-block">
            <div class="ctrl-slider-head">
              <span class="ctrl-label">{{ t('orbitBorderDoc.durationLabel') }}</span>
              <code class="ctrl-readout">{{ durationSec }}s</code>
            </div>
            <NanoSlider v-model="durationSec" :min="0.8" :max="10" :step="0.2" size="sm" />
          </div>

          <div class="ctrl-slider-block">
            <div class="ctrl-slider-head">
              <span class="ctrl-label">{{ t('orbitBorderDoc.glowLabel') }}</span>
              <code class="ctrl-readout">{{ Math.round(glowIntensity * 100) }}%</code>
            </div>
            <NanoSlider v-model="glowIntensity" :min="0" :max="1" :step="0.05" size="sm" />
          </div>
        </div>
      </div>
    </div>

    <!-- 2. Surface Archetypes Gallery (Independent Demo States) -->
    <div class="demo-section">
      <h3>{{ t('orbitBorderDoc.archetypesTitle') }}</h3>
      <p class="demo-desc">{{ t('orbitBorderDoc.archetypesDesc') }}</p>

      <div class="archetype-grid">
        <!-- Archetype A: Status Pill with inset: -1 -->
        <div class="archetype-card">
          <h4>{{ t('orbitBorderDoc.archPillTitle') }}</h4>
          <p class="archetype-desc">{{ t('orbitBorderDoc.archPillDesc') }}</p>
          <div class="pill-demo-row">
            <button
              type="button"
              class="demo-status-pill"
              v-orbit-border="
                pillBusy
                  ? {
                      segments: [
                        { color: '#f59e0b', weight: 1.4 },
                        { color: '#38bdf8', weight: 2.6 },
                      ],
                      fill: 0.7,
                      inset: -1,
                      width: 1.5,
                      duration: 2.6,
                    }
                  : false
              "
              @click="pillBusy = !pillBusy"
            >
              <span class="pill-dot" :class="{ 'is-live': pillBusy }"></span>
              <span>{{ pillBusy ? (currentLang === 'pl' ? 'Aktywny proces (kliknij)' : 'Live Process (click)') : (currentLang === 'pl' ? 'Bezczynny (kliknij)' : 'Idle (click)') }}</span>
            </button>
          </div>
        </div>

        <!-- Archetype B: 3-Color Weighted Card with Pause Control -->
        <div class="archetype-card">
          <h4>{{ t('orbitBorderDoc.archMultiTitle') }}</h4>
          <p class="archetype-desc">{{ t('orbitBorderDoc.archMultiDesc') }}</p>
          <div
            class="multi-glass-card"
            v-orbit-border="{
              segments: [
                { color: '#f59e0b', weight: 1 },
                { color: '#38bdf8', weight: 2.3 },
                { color: '#10b981', weight: 1.7 },
              ],
              width: 2,
              duration: 4.0,
              paused: triCardPaused,
            }"
          >
            <div class="multi-card-top">
              <strong>1.0 : 2.3 : 1.7</strong>
              <button
                type="button"
                class="copy-pill-btn"
                @click="triCardPaused = !triCardPaused"
              >
                {{ triCardPaused ? 'Resume' : 'Pause' }}
              </button>
            </div>
            <small class="multi-sub">20% Amber · 46% Sky · 34% Emerald (sum = 5.0)</small>
          </div>
        </div>

        <!-- Archetype C: Single-Color Volume Arc -->
        <div class="archetype-card">
          <h4>{{ t('orbitBorderDoc.archSingleTitle') }}</h4>
          <p class="archetype-desc">{{ t('orbitBorderDoc.archSingleDesc') }}</p>
          <div
            class="single-arc-card"
            v-orbit-border="{
              color: '#a855f7',
              fill: singleArcFill / 100,
              width: 2,
              duration: 3.0,
            }"
          >
            <span class="single-arc-val">{{ singleArcFill }}% perimeter</span>
            <NanoSlider v-model="singleArcFill" :min="20" :max="100" :step="10" size="sm" />
          </div>
        </div>
      </div>
    </div>

    <!-- 3. Code & Architecture Reference -->
    <NanoCodeBlock :tabs="codeTabs" />
  </div>
</template>

<style scoped>
.doc-page {
  padding-top: 0.5rem;
}

.desc {
  color: var(--nano-text-muted);
  margin-bottom: 1.75rem;
  line-height: 1.6;
}

.orbit-lab-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(260px, 1fr);
  gap: 1.25rem;
  align-items: start;
}

@media (max-width: 900px) {
  .orbit-lab-grid {
    grid-template-columns: 1fr;
  }
}

.orbit-stage-col {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  min-width: 0;
}

.orbit-interactive-stage {
  border-radius: 16px;
  padding: 2rem 1.5rem;
  min-height: 210px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  text-align: center;
  background:
    radial-gradient(circle at 20% 0%, color-mix(in oklab, var(--nano-accent-primary, #6366f1) 14%, transparent), transparent 60%),
    var(--nano-bg-card, rgba(15, 23, 42, 0.72));
  border: 1px solid color-mix(in oklab, var(--nano-border-card, rgba(148, 163, 184, 0.24)) 55%, transparent);
  box-sizing: border-box;
}

.stage-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
  font-family: var(--nano-font-mono, ui-monospace, monospace);
  background: color-mix(in oklab, var(--nano-accent-primary, #6366f1) 14%, transparent);
  color: var(--nano-text-main);
}

.stage-headline {
  font-size: 1.08rem;
  color: var(--nano-text-main);
}

.stage-sub {
  font-size: 0.84rem;
  color: var(--nano-text-muted);
  max-width: 42ch;
}

.proportion-bar {
  width: 100%;
  max-width: 320px;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  display: flex;
  margin-top: 0.35rem;
  background: color-mix(in oklab, var(--nano-text-muted) 18%, transparent);
}

.proportion-slice {
  height: 100%;
  transition: width 0.2s ease, background-color 0.2s ease;
}

.telemetry-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.6rem;
}

@media (max-width: 640px) {
  .telemetry-strip {
    grid-template-columns: 1fr;
  }
}

.telemetry-cell {
  padding: 0.6rem 0.75rem;
  border-radius: 10px;
  background: var(--nano-bg-subtle, rgba(148, 163, 184, 0.08));
  border: 1px solid var(--nano-border-card, rgba(148, 163, 184, 0.2));
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.telemetry-label {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--nano-text-muted);
}

.telemetry-val {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--nano-text-main);
  overflow-wrap: anywhere;
}

.live-snippet-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  padding: 0.6rem 0.85rem;
  border-radius: 10px;
  background: var(--nano-bg-subtle, rgba(148, 163, 184, 0.08));
  border: 1px solid var(--nano-border-card, rgba(148, 163, 184, 0.22));
}

.live-snippet-code {
  font-size: 0.75rem;
  color: var(--nano-text-main);
  overflow-x: auto;
  white-space: nowrap;
}

.copy-pill-btn {
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--nano-border-card, rgba(148, 163, 184, 0.3));
  background: var(--nano-bg-card, transparent);
  color: var(--nano-text-main);
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
}

.orbit-controls-card {
  padding: 1rem;
  border-radius: 14px;
  background: var(--nano-bg-subtle, rgba(148, 163, 184, 0.06));
  border: 1px solid var(--nano-border-card, rgba(148, 163, 184, 0.2));
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.ctrl-toggle-pair {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.ctrl-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  cursor: pointer;
  user-select: none;
}

.ctrl-label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--nano-text-main);
}

.segments-editor {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding-top: 0.4rem;
  border-top: 1px solid var(--nano-border-card, rgba(148, 163, 184, 0.16));
}

.segments-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.add-seg-btn {
  padding: 3px 9px;
  border-radius: 6px;
  border: 1px solid var(--nano-border-card, rgba(148, 163, 184, 0.3));
  background: var(--nano-bg-card, transparent);
  color: var(--nano-text-main);
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}

.add-seg-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.segment-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.6rem;
}

.segment-weight-box {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.seg-tag {
  font-size: 0.72rem;
  color: var(--nano-text-muted);
  font-weight: 700;
}

.remove-seg-btn {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 1px solid var(--nano-border-card, rgba(148, 163, 184, 0.25));
  background: transparent;
  color: var(--nano-text-muted);
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
}

.remove-seg-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.ctrl-slider-block {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.ctrl-slider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.ctrl-readout {
  font-size: 0.75rem;
  color: var(--nano-text-muted);
}

.archetype-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 1rem;
}

.archetype-card {
  padding: 1rem;
  border-radius: 14px;
  background: var(--nano-bg-subtle, rgba(148, 163, 184, 0.06));
  border: 1px solid var(--nano-border-card, rgba(148, 163, 184, 0.2));
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.archetype-card h4 {
  margin: 0;
  font-size: 0.92rem;
}

.archetype-desc {
  margin: 0;
  font-size: 0.8rem;
  color: var(--nano-text-muted);
  line-height: 1.5;
}

.pill-demo-row {
  display: flex;
  align-items: center;
  padding: 0.4rem 0;
}

.demo-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 14px;
  border-radius: 10px;
  border: 1px solid var(--nano-border-card, rgba(148, 163, 184, 0.28));
  background: var(--nano-bg-card, rgba(15, 23, 42, 0.72));
  color: var(--nano-text-main);
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
}

.pill-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--nano-text-muted);
}

.pill-dot.is-live {
  background: #f59e0b;
  box-shadow: 0 0 8px #f59e0b;
}

.multi-glass-card,
.single-arc-card {
  padding: 0.9rem 1rem;
  border-radius: 12px;
  background: var(--nano-bg-card, rgba(15, 23, 42, 0.72));
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.multi-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.multi-sub,
.single-arc-val {
  font-size: 0.76rem;
  color: var(--nano-text-muted);
  font-family: var(--nano-font-mono, ui-monospace, monospace);
}
</style>
