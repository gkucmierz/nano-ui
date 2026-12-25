<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import NanoModal from '../../components/NanoModal.vue';
import NanoDialog from '../../components/NanoDialog.vue';
import NanoLightbox from '../../components/NanoLightbox.vue';
import NanoProcessBadge from '../../components/NanoProcessBadge.vue';
import NanoProcessButton from '../../components/NanoProcessButton.vue';
import { useDialog } from '../../composables/useDialog.js';
import NanoCodeBlock from '../../components/NanoCodeBlock.vue';
import NanoSwitch from '../../components/NanoSwitch.vue';
import { computeFittedFontSize } from '../../utils/fitText.js';
import { getScopedStorageController } from '../../utils/storage-controller.js';
import { createDocTabs } from '../docSnippets.js';

const { showAlert, showConfirm } = useDialog();
const showBasic = ref(false);
const showStackLayer1 = ref(false);
const showStackLayer2 = ref(false);
const showStackLayer3 = ref(false);
const showFloatA = ref(false);
const showFloatB = ref(false);
const showFloatC = ref(false);
const floatFocusOrder = ref([]);
const showProcessModal = ref(false);
const showAdvanced = ref(false);
const showCustom = ref(false);
const showLightbox = ref(false);

const markFloatFocus = (id) => {
  floatFocusOrder.value = [...floatFocusOrder.value.filter((item) => item !== id), id];
};

const removeFloatFocus = (id) => {
  floatFocusOrder.value = floatFocusOrder.value.filter((item) => item !== id);
};

const openFloatWindow = (id) => {
  if (id === 'A') showFloatA.value = true;
  if (id === 'B') showFloatB.value = true;
  if (id === 'C') showFloatC.value = true;
  markFloatFocus(id);
};

const closeFloatWindow = (id) => {
  if (id === 'A') showFloatA.value = false;
  if (id === 'B') showFloatB.value = false;
  if (id === 'C') showFloatC.value = false;
  removeFloatFocus(id);
};

const openAllFloatWindows = () => {
  openFloatWindow('A');
  openFloatWindow('B');
  openFloatWindow('C');
};

const closeAllFloatWindows = () => {
  showFloatA.value = false;
  showFloatB.value = false;
  showFloatC.value = false;
  floatFocusOrder.value = [];
};

const processDemoMode = ref('pending');
let processCycleTimer = null;

const processPresets = {
  pending: {
    status: 'pending',
    label: 'AI WORKING (3)',
    errorCode: '',
    tooltip: '3 autonomous workers auditing packages and unit suites',
  },
  success: {
    status: 'success',
    label: 'Build #112 Passed',
    errorCode: '',
    tooltip: 'All 107 test suites and production Vite bundle succeeded',
  },
  failed: {
    status: 'failed',
    label: 'CI Pipeline Failed',
    errorCode: 'EXIT_1: test:unit:govern:extra-long-suffix',
    tooltip: 'Step test:unit exited with code 1 in @gkucmierz/nano-ui (assertion mismatch on line 42)',
  },
  idle: {
    status: 'idle',
    label: 'AI IDLE',
    errorCode: '',
    tooltip: 'No background build or audit jobs running',
  },
};

const liveProcess = computed(() => processPresets[processDemoMode.value] || processPresets.idle);

const runSimulatedCiCycle = () => {
  if (processCycleTimer) clearTimeout(processCycleTimer);
  processDemoMode.value = 'pending';
  processCycleTimer = setTimeout(() => {
    processDemoMode.value = 'success';
    processCycleTimer = null;
  }, 1600);
};
const glassHeaderDemo = ref(true);
const glassFooterDemo = ref(false);
const lastDialogOutcome = ref('Waiting for dialog interaction...');
const lightboxIdx = ref(0);

const slide1Label = 'NanoLightbox Slide 1';
const slide1CircleRadius = 160;
const slide1SafeChord = Math.floor(2 * Math.sqrt(slide1CircleRadius ** 2 - 12 ** 2) - 56);
const slide1FontSize = computeFittedFontSize(slide1Label, {
  maxWidth: slide1SafeChord,
  minFontSize: 12,
  maxFontSize: 38,
  step: 0.5,
  fontWeight: 700,
});
const slide1BaselineY = Math.round(300 + slide1FontSize * 0.35);

const slide2Label = 'NanoLightbox Slide 2';
const slide2FontSize = computeFittedFontSize(slide2Label, {
  maxWidth: 440 - 64,
  minFontSize: 12,
  maxFontSize: 36,
  step: 0.5,
  fontWeight: 700,
});
const slide2BaselineY = Math.round(300 + slide2FontSize * 0.35);

const slide3Label = 'Portrait 4:5 Aspect';
const slide3FontSize = computeFittedFontSize(slide3Label, {
  maxWidth: 420 - 56,
  minFontSize: 12,
  maxFontSize: 34,
  step: 0.5,
  fontWeight: 700,
});
const slide3BaselineY = Math.round(400 + slide3FontSize * 0.35);

const demoLightboxItems = [
  {
    src: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600"><rect width="960" height="600" fill="%23111827"/><circle cx="480" cy="300" r="${slide1CircleRadius}" fill="%236366f1" opacity="0.88"/><text x="480" y="${slide1BaselineY}" text-anchor="middle" fill="%23f8fafc" font-family="sans-serif" font-size="${slide1FontSize}" font-weight="700">${slide1Label}</text></svg>`,
    width: 960,
    height: 600,
    aspectRatio: '16/10',
    alt: slide1Label,
    caption: `Top-layer native <dialog> lightbox — circle label auto-fitted to ${slide1FontSize}px via naturalSearch (safe chord ${slide1SafeChord}px).`,
    badge: 'Studio Render 16:10',
  },
  {
    src: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600"><rect width="960" height="600" fill="%230f172a"/><rect x="260" y="140" width="440" height="320" rx="28" fill="%2310b981" opacity="0.88"/><text x="480" y="${slide2BaselineY}" text-anchor="middle" fill="%23f8fafc" font-family="sans-serif" font-size="${slide2FontSize}" font-weight="700">${slide2Label}</text></svg>`,
    width: 960,
    height: 600,
    aspectRatio: '16/10',
    alt: slide2Label,
    caption: 'Click the + button (or image) to expand across the available screen while preserving margins and 16:10 aspect ratio.',
    badge: 'Color-Graded 5500K',
  },
  {
    src: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800" viewBox="0 0 640 800"><rect width="640" height="800" fill="%23090d16"/><rect x="110" y="120" width="420" height="560" rx="32" fill="%23f59e0b" opacity="0.88"/><text x="320" y="${slide3BaselineY}" text-anchor="middle" fill="%230f172a" font-family="sans-serif" font-size="${slide3FontSize}" font-weight="700">${slide3Label}</text></svg>`,
    width: 640,
    height: 800,
    aspectRatio: '4/5',
    alt: slide3Label,
    caption: 'Portrait 4:5 media — expanding (+) fills available screen height while respecting margins and 4:5 aspect ratio.',
    badge: 'Portrait 4:5',
  },
  {
    id: 'vector-mermaid-flow',
    svg: '<svg id="demo-flow" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 220" style="max-width: 560px;"><defs><marker id="demo-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="#6366f1"/></marker></defs><rect x="28" y="66" width="184" height="88" rx="16" fill="rgba(99, 102, 241, 0.16)" stroke="#6366f1" stroke-width="2"/><text x="120" y="116" text-anchor="middle" fill="currentColor" font-family="sans-serif" font-size="16" font-weight="700">Flat Asset AST</text><line x1="212" y1="110" x2="338" y2="110" stroke="#6366f1" stroke-width="2.5" marker-end="url(#demo-arrow)"/><rect x="348" y="66" width="184" height="88" rx="16" fill="rgba(16, 185, 129, 0.16)" stroke="#10b981" stroke-width="2"/><text x="440" y="116" text-anchor="middle" fill="currentColor" font-family="sans-serif" font-size="16" font-weight="700">NanoLightbox SVG</text></svg>',
    alt: 'Flat Asset AST to NanoLightbox SVG Flow',
    caption: 'Native vector SVG graph — inline max-width is stripped and <marker id> references are isolated automatically.',
    badge: 'Vector SVG',
  },
];

const triggerInfoAlert = async () => {
  await showAlert('Operation completed cleanly.', {
    title: 'System Notice',
    type: 'info',
    glassHeader: glassHeaderDemo.value,
    glassFooter: glassFooterDemo.value,
  });
  lastDialogOutcome.value = 'Alert (info) acknowledged -> true';
};

const triggerSuccessAlert = async () => {
  await showAlert('Configuration snapshot exported and verified.', {
    title: 'Export Complete',
    type: 'success',
    okText: 'Done',
    glassHeader: glassHeaderDemo.value,
    glassFooter: glassFooterDemo.value,
  });
  lastDialogOutcome.value = 'Alert (success) acknowledged -> true';
};

const triggerStandardConfirm = async () => {
  const confirmed = await showConfirm('Proceed with configuration reset?', {
    title: 'Confirm Action',
    glassHeader: glassHeaderDemo.value,
    glassFooter: glassFooterDemo.value,
  });
  lastDialogOutcome.value = `Confirm resolved -> ${confirmed}`;
};

const triggerDangerConfirm = async () => {
  const confirmed = await showConfirm(
    'This will permanently delete the selected workspace snapshot. Safe focus starts on Cancel.',
    {
      title: 'Delete Snapshot?',
      dangerous: true,
      okText: 'Delete Permanently',
      glassHeader: glassHeaderDemo.value,
      glassFooter: glassFooterDemo.value,
    }
  );
  lastDialogOutcome.value = `Destructive confirm resolved -> ${confirmed}`;
};

const advancedModalRef = ref(null);
const storageMode = ref('ls');
const hostAppPrefix = ref('dashboard-app');
const customPropKey = ref('demo_geometry');
const storageTick = ref(0);

const lightboxRef = ref(null);
const lightboxStorageMode = ref('ls');
const lightboxAppPrefix = ref('science-blog');
const lightboxStorageKey = ref('lightbox_state');
const lightboxPersistIndex = ref(true);

const nanoStorage = getScopedStorageController('nano-ui');
let unsubscribeStorage = null;

onMounted(() => {
  unsubscribeStorage = nanoStorage.subscribe(() => {
    storageTick.value += 1;
  });
});

onUnmounted(() => {
  if (unsubscribeStorage) unsubscribeStorage();
  if (processCycleTimer) clearTimeout(processCycleTimer);
});

watch(
  [
    storageMode,
    hostAppPrefix,
    customPropKey,
    lightboxStorageMode,
    lightboxAppPrefix,
    lightboxStorageKey,
    lightboxPersistIndex,
  ],
  () => {
    storageTick.value += 1;
  }
);

const storageOptions = [
  {
    value: 'ls',
    badge: 'ls',
    label: 'localStorage (Trwały)',
    desc: 'Persists geometry across browser restarts & tabs',
  },
  {
    value: 'ss',
    badge: 'ss',
    label: 'sessionStorage (Ulotny)',
    desc: 'Persists geometry only for current tab session',
  },
  {
    value: 'none',
    badge: 'none',
    label: 'Brak zapisu (Disabled)',
    desc: 'No Web Storage write — resets on reopen',
  },
];

const appPrefixPresets = ['dashboard-app', 'workflow-app', 'cv-app', 'nano-ui'];
const lightboxPrefixPresets = ['science-blog', 'dashboard-app', 'workflow-app', 'nano-ui'];

const lightboxStorageOptions = [
  {
    value: 'ls',
    badge: 'ls',
    label: 'localStorage (Trwały)',
    desc: 'Persists [🔍+] zoom & optional slide index across restarts',
  },
  {
    value: 'ss',
    badge: 'ss',
    label: 'sessionStorage (Ulotny)',
    desc: 'Persists lightbox state only for the current browser tab',
  },
  {
    value: 'none',
    badge: 'none',
    label: 'Brak zapisu (Disabled)',
    desc: 'No Web Storage write — resets zoom to defaultZoomed on close',
  },
];

const liveInspection = computed(() => {
  // Depend on reactive tick so drag/resize updates immediately
  const _tick = storageTick.value;
  return nanoStorage.inspect(customPropKey.value, {
    mode: storageMode.value,
    appPrefix: hostAppPrefix.value,
  });
});

const lightboxInspection = computed(() => {
  const _tick = storageTick.value;
  return nanoStorage.inspect(lightboxStorageKey.value, {
    mode: lightboxStorageMode.value,
    appPrefix: lightboxAppPrefix.value,
  });
});

const handleGeometryChange = () => {
  storageTick.value += 1;
};

const handleLightboxStateChange = () => {
  storageTick.value += 1;
};

const handleResetSavedGeometry = () => {
  if (advancedModalRef.value) {
    advancedModalRef.value.resetGeometry();
  } else {
    nanoStorage.remove(customPropKey.value, {
      mode: storageMode.value,
      appPrefix: hostAppPrefix.value,
    });
  }
  storageTick.value += 1;
};

const handleResetSavedLightboxState = () => {
  if (lightboxRef.value) {
    lightboxRef.value.resetState();
  } else {
    nanoStorage.remove(lightboxStorageKey.value, {
      mode: lightboxStorageMode.value,
      appPrefix: lightboxAppPrefix.value,
    });
  }
  lightboxIdx.value = 0;
  storageTick.value += 1;
};

const codeTabs = createDocTabs({
  componentName: 'NanoModal',
  stateRef: 'isModalOpen',
  initialValue: 'false',
  templateAttrs: [
    'v-model="isModalOpen"',
    'title="Draggable & Resizable Modal"',
    ':width="600"',
    ':draggable="true"',
    ':resizable="true"',
    'storage="ls"',
    'app-prefix="dashboard-app"',
    'storage-key="modal_demo_geometry"',
  ],
  slotContent: '<template #body><p>Modal content</p></template>',
  apiSections: [
    {
      title: 'Props',
      items: [
        'modelValue / visible / show: Boolean (default: false) - Modal visibility (supports v-model)',
        'title: String (default: "") - Header title text',
        'width: String | Number (default: 600) - Modal window width',
        'height: String | Number (default: "auto") - Modal window height',
        'draggable: Boolean (default: false) - Allow dragging window via header bar',
        'resizable: Boolean (default: false) - Allow resizing window via bottom-right handle & header double-click fullscreen',
        'storage: "ls" | "ss" | "none" | Boolean (default: "ls") - Storage persistence mode (localStorage, sessionStorage, or disabled)',
        'appPrefix: String (default: auto-detected) - Host app prefix for hierarchical key <appPrefix>_nano-ui_<storageKey>',
        'storageKey: String (default: "") - Prop/modal key suffix persisted via @gkucmierz/storage-controller',
        'showHeader / showBody / showFooter: Boolean (default: true) - Toggle modal sections',
        'closeOnBackdrop: Boolean (default: true) - Close modal when clicking dimmed backdrop',
        'backdrop: Boolean (default: true) - Render dimmed overlay & lock background scroll; set false for simultaneous floating modeless windows with click-to-front Z-index focus',
        'glassmorphism: Boolean (default: false) - Enable backdrop blur overlay',
        'glassHeader / glassFooter: Boolean (default: false) - Frosted backdrop-filter blur on modal header / footer',
        'okVariant: "primary" | "danger" | "success" (default: "primary") - Semantic OK button color & safe Cancel focus on danger',
        'process: Object | String (default: null) - Shared SSoT { status: "pending"|"success"|"failed"|"idle", label, errorCode, tooltip } mirrored into .nano-modal-header',
        'processState / processLabel / processErrorCode / processTooltip: String - Declarative flat overrides for header NanoProcessBadge (errorCode auto-truncated <= 24 mono chars)',
        'sound: Boolean | String | Object (default: undefined) - Semantic modal-open / modal-close sound override',
      ],
    },
    {
      title: 'Events',
      items: [
        '@update:modelValue / @close: () => void - Emitted when modal closes (X button, ESC, backdrop)',
        '@focus: () => void - Emitted when the modal is promoted to the top of the shared Z-index modalStack',
        '@ok: () => void - Emitted on OK button click',
        '@cancel: () => void - Emitted on Cancel button click (auto-closes modal)',
        '@geometry-change: ({ x, y, width, height, isMaximized, mode, storageKey }) => void - Emitted on drag/resize/reset',
      ],
    },
    {
      title: 'Exposed Methods & State (via template ref)',
      items: [
        'open() / close(): void - Programmatically open or close modal',
        'bringToFront(): void - Promote this modal to the highest Z-index in modalStack',
        'toggleMaximize(): void - Toggle fullscreen vs restored window geometry',
        'resetGeometry(): void - Clear saved position/size in active storage and recenter modal',
        'effectiveStorageKey / resolvedStorageMode: ComputedRef<String>',
        'isVisible / isMaximized / isDragging / isResizing: ComputedRef/Ref',
      ],
    },
    {
      title: 'NanoLightbox Storage Props & Methods',
      items: [
        'storage: "ls" | "ss" | "none" | Boolean (default: "ls") - Persist [🔍+] zoom (isZoomed) via getScopedStorageController("nano-ui")',
        'storageKey: String (default: "lightbox_state") - Hierarchical suffix (<appPrefix>_nano-ui_<storageKey> -> SB_NU_lightbox_state)',
        'appPrefix: String (default: "") - Optional host app prefix for acronym scoping',
        'persistIndex: Boolean (default: false) - Also persist and restore activeIndex across reopens/reloads',
        '@state-change: ({ isZoomed, activeIndex, mode, storageKey }) => void - Emitted when zoom/index state is saved or reset',
        'resetState(): void - Clear saved lightbox state in active storage and restore defaultZoomed',
      ],
    },
  ],
});
</script>

<template>
  <div class="doc-page">
    <h2>NanoModal Component</h2>
    <p>A fully configurable, generic modal window component with draggable, resizable, glassmorphism, and hierarchical storage persistence (<code>@gkucmierz/storage-controller</code>).</p>

    <div class="demo-section">
      <h3>Basic Usage</h3>
      <button class="demo-btn" @click="showBasic = true">Open Basic Modal</button>

      <NanoModal
        :visible="showBasic"
        title="Basic Modal"
        @close="showBasic = false"
        @ok="showBasic = false"
        @cancel="showBasic = false"
      >
        <template #body>
          <p>This is a standard modal with default settings. Press ESC or click outside to close.</p>
        </template>
      </NanoModal>
    </div>

    <div class="demo-section">
      <h3>Multi-Window &amp; Stacked Modals (<code>:backdrop="true"</code> vs <code>:backdrop="false"</code>)</h3>
      <p class="section-subtitle">
        Every <code>&lt;NanoModal&gt;</code> registers in the shared <code>modalStack</code> Z-index manager.
        With <code>:backdrop="true"</code> (default), nested modals stack with layered backdrops where closing the top modal reveals the one underneath.
        With <code>:backdrop="false"</code>, multiple draggable &amp; resizable windows stay open simultaneously — clicking any window brings it to the top Z-index, and <code>ESC</code> closes only the top-most window.
      </p>

      <div class="multi-modal-grid">
        <div class="multi-modal-card">
          <div class="multi-modal-card-head">
            <span class="storage-badge badge-ss">backdrop="true"</span>
            <span class="storage-label">Stacked Backdrop Modals (Layered)</span>
          </div>
          <p class="storage-desc">
            Open Layer 1, then trigger Layer 2 and Layer 3 on top. Each backdrop dims the layer below; pressing <code>ESC</code> or clicking outside dismisses only the top-most modal.
          </p>
          <div class="inspector-actions">
            <button type="button" class="demo-btn" @click="showStackLayer1 = true">
              Open Stacked Layer 1
            </button>
          </div>
        </div>

        <div class="multi-modal-card">
          <div class="multi-modal-card-head">
            <span class="storage-badge badge-ls">backdrop="false"</span>
            <span class="storage-label">Simultaneous Modeless Floating Windows</span>
          </div>
          <p class="storage-desc">
            Open multiple independent windows at once without blocking the page. Drag, resize, and click any window to promote its Z-index to the front.
          </p>
          <div class="inspector-actions">
            <button type="button" class="demo-btn" @click="openAllFloatWindows">
              Open All 3 Windows
            </button>
            <button type="button" class="demo-btn secondary-btn" @click="openFloatWindow('A')">
              Window A
            </button>
            <button type="button" class="demo-btn secondary-btn" @click="openFloatWindow('B')">
              Window B
            </button>
            <button type="button" class="demo-btn secondary-btn" @click="openFloatWindow('C')">
              Window C
            </button>
            <button
              v-if="showFloatA || showFloatB || showFloatC"
              type="button"
              class="demo-btn secondary-btn"
              @click="closeAllFloatWindows"
            >
              Close All
            </button>
          </div>
          <div class="float-stack-readout">
            <span class="inspector-caption">Z-index stack (bottom &rarr; top):</span>
            <span v-if="floatFocusOrder.length === 0" class="status-pill is-muted">No floating windows open</span>
            <span
              v-for="(winId, idx) in floatFocusOrder"
              :key="`stack-${winId}`"
              class="status-pill"
              :class="idx === floatFocusOrder.length - 1 ? 'is-saved' : 'is-active'"
            >
              Window {{ winId }}{{ idx === floatFocusOrder.length - 1 ? ' (Top)' : '' }}
            </span>
          </div>
        </div>
      </div>

      <!-- Stacked Backdrop Modals (Layer 1 -> 2 -> 3) -->
      <NanoModal
        :visible="showStackLayer1"
        title="Stacked Modal — Layer 1"
        :width="520"
        :backdrop="true"
        :draggable="true"
        :resizable="true"
        storage="none"
        :show-footer="false"
        @close="showStackLayer1 = false"
      >
        <template #body>
          <p style="margin-top: 0;">
            This is <strong>Layer 1</strong> with a standard backdrop. Opening Layer 2 places a fresh backdrop and higher Z-index window above this modal.
          </p>
          <div class="inspector-actions">
            <button type="button" class="demo-btn" @click="showStackLayer2 = true">
              Open Layer 2 on Top
            </button>
            <button type="button" class="demo-btn secondary-btn" @click="showStackLayer1 = false">
              Close Layer 1
            </button>
          </div>
        </template>
      </NanoModal>

      <NanoModal
        :visible="showStackLayer2"
        title="Stacked Modal — Layer 2"
        :width="460"
        :backdrop="true"
        :draggable="true"
        :resizable="true"
        storage="none"
        :show-footer="false"
        @close="showStackLayer2 = false"
      >
        <template #body>
          <p style="margin-top: 0;">
            <strong>Layer 2</strong> sits above Layer 1. Pressing <code>ESC</code> or clicking the backdrop closes only Layer 2 and reveals Layer 1 intact.
          </p>
          <div class="inspector-actions">
            <button type="button" class="demo-btn" @click="showStackLayer3 = true">
              Open Layer 3 on Top
            </button>
            <button type="button" class="demo-btn secondary-btn" @click="showStackLayer2 = false">
              Close Layer 2
            </button>
          </div>
        </template>
      </NanoModal>

      <NanoModal
        :visible="showStackLayer3"
        title="Stacked Modal — Layer 3 (Top)"
        :width="400"
        :backdrop="true"
        :draggable="true"
        storage="none"
        :show-footer="false"
        @close="showStackLayer3 = false"
      >
        <template #body>
          <p style="margin-top: 0;">
            <strong>Layer 3</strong> is currently on top of the stack. Press <code>ESC</code> three times in a row to unwind Layers 3 &rarr; 2 &rarr; 1 in exact LIFO order.
          </p>
          <button type="button" class="demo-btn secondary-btn" @click="showStackLayer3 = false">
            Dismiss Layer 3
          </button>
        </template>
      </NanoModal>

      <!-- Simultaneous Floating Modeless Windows (A / B / C) -->
      <NanoModal
        :visible="showFloatA"
        title="Floating Window A (Modeless)"
        :width="380"
        :backdrop="false"
        :draggable="true"
        :resizable="true"
        storage="none"
        :show-footer="false"
        @focus="markFloatFocus('A')"
        @close="closeFloatWindow('A')"
      >
        <template #body>
          <p style="margin-top: 0;">
            <strong>Window A</strong> runs with <code>:backdrop="false"</code>. Drag it aside and click Window B or C — clicking back inside Window A immediately raises it to the top Z-index.
          </p>
          <div class="inspector-actions">
            <button type="button" class="demo-btn secondary-btn" @click="openFloatWindow('B')">
              Focus / Open Window B
            </button>
          </div>
        </template>
      </NanoModal>

      <NanoModal
        :visible="showFloatB"
        title="Floating Window B (Modeless)"
        :width="380"
        :backdrop="false"
        :draggable="true"
        :resizable="true"
        storage="none"
        :show-footer="false"
        @focus="markFloatFocus('B')"
        @close="closeFloatWindow('B')"
      >
        <template #body>
          <p style="margin-top: 0;">
            <strong>Window B</strong> coexists freely alongside Window A and Window C without locking background scroll or blocking page controls underneath.
          </p>
          <div class="inspector-actions">
            <button type="button" class="demo-btn secondary-btn" @click="openFloatWindow('C')">
              Focus / Open Window C
            </button>
          </div>
        </template>
      </NanoModal>

      <NanoModal
        :visible="showFloatC"
        title="Floating Window C (Modeless)"
        :width="380"
        :backdrop="false"
        :draggable="true"
        :resizable="true"
        storage="none"
        :show-footer="false"
        @focus="markFloatFocus('C')"
        @close="closeFloatWindow('C')"
      >
        <template #body>
          <p style="margin-top: 0;">
            <strong>Window C</strong> shares the same <code>modalStack</code>. Press <code>ESC</code> to dismiss only whichever floating window is currently on top.
          </p>
          <div class="inspector-actions">
            <button type="button" class="demo-btn secondary-btn" @click="openFloatWindow('A')">
              Focus / Open Window A
            </button>
          </div>
        </template>
      </NanoModal>
    </div>

    <div class="demo-section">
      <h3>Trigger-to-Modal Process Continuity (<code>NanoProcessButton</code> &rarr; <code>NanoModal :process</code>)</h3>
      <p class="section-subtitle">
        When a topbar or card trigger button represents a live background job (<code>pending</code>, <code>success</code>, <code>failed</code>),
        passing the same <code>:process</code> SSoT object into both <code>&lt;NanoProcessButton&gt;</code> and <code>&lt;NanoModal&gt;</code>
        mirrors the spinning ring, emerald completion pill, or truncated crimson mono <code>errorCode</code> (&le; 24 chars with full <code>v-tooltip</code>) directly in <code>.nano-modal-header</code>.
      </p>

      <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; margin-bottom: 1rem;">
        <NanoProcessButton :process="liveProcess" @click="showProcessModal = true">
          Interactive AI / CI Stream
        </NanoProcessButton>

        <button
          v-for="modeKey in ['pending', 'success', 'failed', 'idle']"
          :key="modeKey"
          type="button"
          class="preset-chip"
          :class="{ active: processDemoMode === modeKey }"
          @click="processDemoMode = modeKey"
        >
          State: {{ modeKey }}
        </button>

        <button type="button" class="demo-btn secondary-btn" @click="runSimulatedCiCycle">
          Simulate 1.6s Build
        </button>
      </div>

      <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 0.65rem;">
        <NanoProcessBadge status="pending" label="Probing 19 packages…" />
        <NanoProcessBadge status="success" label="✓ Build #112 Passed" />
        <NanoProcessBadge
          status="failed"
          error-code="ERR_NPM_404_REGISTRY_UNREACHABLE_TIMEOUT"
          tooltip="GET https://gitea.7u.pl/api/packages/gkucmierz/npm/@gkucmierz/nano-ui returned HTTP 404"
        />
      </div>

      <NanoModal
        v-model="showProcessModal"
        title="Interactive AI Thought Graph & CI Stream"
        :process="liveProcess"
        @ok="showProcessModal = false"
      >
        <template #body>
          <p style="margin-top: 0;">
            Even while the underlying trigger button is covered by the modal backdrop, the header badge stays synchronized in real time with the shared <code>liveProcess</code> state:
          </p>
          <div style="display: flex; flex-wrap: wrap; gap: 0.5rem;">
            <button
              v-for="modeKey in ['pending', 'success', 'failed', 'idle']"
              :key="`inside-${modeKey}`"
              type="button"
              class="preset-chip"
              :class="{ active: processDemoMode === modeKey }"
              @click="processDemoMode = modeKey"
            >
              Switch to {{ modeKey }}
            </button>
          </div>
        </template>
      </NanoModal>
    </div>

    <div class="demo-section">
      <h3>Draggable, Resizable &amp; Storage Persistence (<code>ls</code> / <code>ss</code> / <code>none</code>)</h3>
      <p class="section-subtitle">
        Choose how <code>NanoModal</code> persists its dragged position and resized dimensions via the
        <code>@gkucmierz/storage-controller</code> singleton and hierarchical key inheritance
        (<code>&lt;appPrefix&gt;_nano-ui_&lt;storageKey&gt;</code>).
      </p>

      <div class="storage-playground-grid">
        <div class="storage-mode-radios" role="radiogroup" aria-label="Storage Persistence Mode">
          <label
            v-for="opt in storageOptions"
            :key="opt.value"
            class="storage-mode-card"
            :class="{ active: storageMode === opt.value }"
          >
            <input
              :id="`nano-modal-storage-mode-${opt.value}`"
              v-model="storageMode"
              type="radio"
              name="nano-modal-storage-mode"
              :value="opt.value"
              class="sr-only-radio"
            />
            <div class="storage-mode-card-top">
              <span class="storage-badge" :class="`badge-${opt.value}`">{{ opt.badge }}</span>
              <span class="storage-label">{{ opt.label }}</span>
            </div>
            <span class="storage-desc">{{ opt.desc }}</span>
          </label>
        </div>

        <div class="prefix-config-row">
          <div class="prefix-field">
            <span class="field-label">Host App Prefix (<code>appPrefix</code>):</span>
            <div class="preset-chips">
              <button
                v-for="preset in appPrefixPresets"
                :key="preset"
                type="button"
                class="preset-chip"
                :class="{ active: hostAppPrefix === preset }"
                @click="hostAppPrefix = preset"
              >
                {{ preset }}
              </button>
            </div>
          </div>

          <div class="prefix-field">
            <label class="field-label" for="modal-storage-key-input">
              Prop Key Suffix (<code>storageKey</code>):
            </label>
            <input
              id="modal-storage-key-input"
              v-model="customPropKey"
              name="modal-storage-key-input"
              type="text"
              class="key-input"
              placeholder="modal_demo_geometry"
            />
          </div>
        </div>

        <div class="storage-inspector-box">
          <div class="inspector-header">
            <div class="resolved-key-display">
              <span class="inspector-caption">Resolved Acronym Key:</span>
              <code
                v-tooltip="`from ${liveInspection.verboseKey}`"
                class="hierarchical-key-pill"
                style="cursor: help;"
              ><template v-if="liveInspection.displayAppSeg && liveInspection.displayAppSeg !== liveInspection.displayScopeSeg"><span class="seg-app">{{ liveInspection.displayAppSeg }}</span>_</template><span class="seg-lib">{{ liveInspection.displayScopeSeg }}</span>_<span class="seg-key">{{ liveInspection.rawKey }}</span></code>
              <span class="inspector-caption">
                (from <code>{{ liveInspection.verboseKey }}</code>)
              </span>
            </div>
            <div class="inspector-badges">
              <span class="status-pill" :class="liveInspection.mode === 'none' ? 'is-muted' : 'is-active'">
                Backend: {{ liveInspection.backend }}
              </span>
              <span class="status-pill" :class="liveInspection.exists ? 'is-saved' : 'is-empty'">
                {{ liveInspection.exists ? `Saved (${liveInspection.byteLength} B)` : 'Not saved yet' }}
              </span>
            </div>
          </div>

          <pre class="inspector-json">{{ liveInspection.exists ? JSON.stringify(liveInspection.parsedValue, null, 2) : (liveInspection.mode === 'none' ? '// Persistence disabled (storage="none")' : '// Drag or resize the modal to persist { x, y, width, height, isMaximized }') }}</pre>

          <div class="inspector-actions">
            <button class="demo-btn" @click="showAdvanced = true">
              Open Draggable &amp; Resizable Modal
            </button>
            <button
              type="button"
              class="demo-btn secondary-btn"
              @click="handleResetSavedGeometry"
            >
              Reset Saved Geometry
            </button>
          </div>
        </div>
      </div>

      <NanoModal
        ref="advancedModalRef"
        :visible="showAdvanced"
        title="Draggable & Resizable (Storage Controller Demo)"
        :draggable="true"
        :resizable="true"
        :storage="storageMode"
        :app-prefix="hostAppPrefix"
        :storage-key="customPropKey"
        :min-width="420"
        :min-height="320"
        @geometry-change="handleGeometryChange"
        @close="showAdvanced = false"
        @ok="showAdvanced = false"
        @cancel="showAdvanced = false"
      >
        <template #body>
          <div class="modal-live-telemetry">
            <p style="margin-top: 0;">
              Drag this window by its header, resize from the bottom-right corner, or double-click the header to toggle fullscreen.
            </p>
            <div class="modal-inline-mode-bar">
              <label
                v-for="opt in storageOptions"
                :key="`inline-${opt.value}`"
                class="inline-mode-pill"
                :class="{ active: storageMode === opt.value }"
              >
                <input
                  :id="`nano-modal-inline-storage-mode-${opt.value}`"
                  v-model="storageMode"
                  type="radio"
                  name="nano-modal-inline-storage-mode"
                  :value="opt.value"
                  class="sr-only-radio"
                />
                <span>{{ opt.badge.toUpperCase() }} — {{ opt.label }}</span>
              </label>
            </div>
            <div class="modal-telemetry-readout">
              <div><strong>Key:</strong> <code>{{ liveInspection.resolvedKey }}</code></div>
              <div><strong>Backend:</strong> <code>{{ liveInspection.backend }}</code></div>
              <div><strong>Stored Payload:</strong> <code>{{ liveInspection.rawValue || 'null (center default)' }}</code></div>
            </div>
          </div>
        </template>
      </NanoModal>
    </div>

    <div class="demo-section">
      <h3>No Header, No Footer</h3>
      <button class="demo-btn" @click="showCustom = true">Open Custom Modal</button>

      <NanoModal
        :visible="showCustom"
        :show-header="false"
        :show-footer="false"
        @close="showCustom = false"
      >
        <template #body>
          <div style="text-align: center; padding: 2rem;">
            <h2>Look ma, no header!</h2>
            <p>This modal only has a body slot.</p>
            <button class="demo-btn" style="margin-top: 1rem;" @click="showCustom = false">Close Me</button>
          </div>
        </template>
      </NanoModal>
    </div>

    <div class="demo-section">
      <h3>Promise-Based Alert &amp; Confirm (NanoDialog + useDialog)</h3>
      <p class="section-subtitle">
        Semantic variants (<code>info</code>, <code>success</code>, <code>confirm</code>, <code>danger</code>),
        frosted <code>glassHeader</code> / <code>glassFooter</code> bars, and safe initial focus on <code>Cancel</code>
        for destructive confirmations (<code>{ dangerous: true }</code>).
      </p>
      <div style="display: flex; gap: 1.25rem; flex-wrap: wrap; align-items: center; margin-bottom: 1rem;">
        <label style="display: inline-flex; align-items: center; gap: 0.5rem; cursor: pointer; user-select: none;">
          <NanoSwitch v-model="glassHeaderDemo" size="sm" />
          <span class="field-label"><code>glassHeader</code></span>
        </label>
        <label style="display: inline-flex; align-items: center; gap: 0.5rem; cursor: pointer; user-select: none;">
          <NanoSwitch v-model="glassFooterDemo" size="sm" />
          <span class="field-label"><code>glassFooter</code></span>
        </label>
        <span class="status-pill is-active">{{ lastDialogOutcome }}</span>
      </div>
      <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
        <button type="button" class="demo-btn" @click="triggerInfoAlert">
          Trigger Alert (Info)
        </button>
        <button type="button" class="demo-btn" style="background: #10b981;" @click="triggerSuccessAlert">
          Trigger Success
        </button>
        <button type="button" class="demo-btn secondary-btn" @click="triggerStandardConfirm">
          Trigger Confirm
        </button>
        <button type="button" class="demo-btn" style="background: #ef4444;" @click="triggerDangerConfirm">
          Trigger Destructive Confirm
        </button>
      </div>
      <NanoDialog />
    </div>

    <div class="demo-section">
      <h3>Blurred Backdrop Photo Lightbox &amp; Storage Persistence (<code>NanoLightbox</code>)</h3>
      <p class="section-subtitle">
        <code>NanoLightbox</code> persists the user&apos;s expand/compact zoom preference (<code>[🔍+]</code> / <code>isZoomed</code>)
        and optional <code>activeIndex</code> (<code>persistIndex</code>) via the built-in <code>getScopedStorageController('nano-ui')</code>
        singleton (<code>ls</code> / <code>ss</code> / <code>none</code>).
      </p>

      <div class="storage-playground-grid">
        <div class="storage-mode-radios" role="radiogroup" aria-label="Lightbox Storage Persistence Mode">
          <label
            v-for="opt in lightboxStorageOptions"
            :key="`lb-${opt.value}`"
            class="storage-mode-card"
            :class="{ active: lightboxStorageMode === opt.value }"
          >
            <input
              :id="`nano-lightbox-storage-mode-${opt.value}`"
              v-model="lightboxStorageMode"
              type="radio"
              name="nano-lightbox-storage-mode"
              :value="opt.value"
              class="sr-only-radio"
            />
            <div class="storage-mode-card-top">
              <span class="storage-badge" :class="`badge-${opt.value}`">{{ opt.badge }}</span>
              <span class="storage-label">{{ opt.label }}</span>
            </div>
            <span class="storage-desc">{{ opt.desc }}</span>
          </label>
        </div>

        <div class="prefix-config-row">
          <div class="prefix-field">
            <span class="field-label">Host App Prefix (<code>appPrefix</code>):</span>
            <div class="preset-chips">
              <button
                v-for="preset in lightboxPrefixPresets"
                :key="`lb-preset-${preset}`"
                type="button"
                class="preset-chip"
                :class="{ active: lightboxAppPrefix === preset }"
                @click="lightboxAppPrefix = preset"
              >
                {{ preset }}
              </button>
            </div>
          </div>

          <div class="prefix-field">
            <label class="field-label" for="lightbox-storage-key-input">
              Prop Key Suffix (<code>storageKey</code>):
            </label>
            <input
              id="lightbox-storage-key-input"
              v-model="lightboxStorageKey"
              name="lightbox-storage-key-input"
              type="text"
              class="key-input"
              placeholder="lightbox_state"
            />
          </div>

          <div class="prefix-field">
            <label style="display: inline-flex; align-items: center; gap: 0.5rem; cursor: pointer; user-select: none;">
              <NanoSwitch v-model="lightboxPersistIndex" size="sm" />
              <span class="field-label">Persist slide index (<code>persistIndex</code>)</span>
            </label>
          </div>
        </div>

        <div class="storage-inspector-box">
          <div class="inspector-header">
            <div class="resolved-key-display">
              <span class="inspector-caption">Resolved Acronym Key:</span>
              <code
                v-tooltip="`from ${lightboxInspection.verboseKey}`"
                class="hierarchical-key-pill"
                style="cursor: help;"
              ><template v-if="lightboxInspection.displayAppSeg && lightboxInspection.displayAppSeg !== lightboxInspection.displayScopeSeg"><span class="seg-app">{{ lightboxInspection.displayAppSeg }}</span>_</template><span class="seg-lib">{{ lightboxInspection.displayScopeSeg }}</span>_<span class="seg-key">{{ lightboxInspection.rawKey }}</span></code>
              <span class="inspector-caption">
                (from <code>{{ lightboxInspection.verboseKey }}</code>)
              </span>
            </div>
            <div class="inspector-badges">
              <span class="status-pill" :class="lightboxInspection.mode === 'none' ? 'is-muted' : 'is-active'">
                Backend: {{ lightboxInspection.backend }}
              </span>
              <span class="status-pill" :class="lightboxInspection.exists ? 'is-saved' : 'is-empty'">
                {{ lightboxInspection.exists ? `Saved (${lightboxInspection.byteLength} B)` : 'Not saved yet' }}
              </span>
            </div>
          </div>

          <pre class="inspector-json">{{ lightboxInspection.exists ? JSON.stringify(lightboxInspection.parsedValue, null, 2) : (lightboxInspection.mode === 'none' ? '// Persistence disabled (storage="none")' : '// Open Lightbox and click [🔍+] (or switch slides) to persist { isZoomed, activeIndex }') }}</pre>

          <div class="inspector-actions">
            <button type="button" class="demo-btn" @click="showLightbox = true">
              Open Photo Lightbox
            </button>
            <button
              type="button"
              class="demo-btn secondary-btn"
              @click="handleResetSavedLightboxState"
            >
              Reset Saved Lightbox State
            </button>
          </div>
        </div>
      </div>

      <NanoLightbox
        ref="lightboxRef"
        v-model="showLightbox"
        v-model:active-index="lightboxIdx"
        :items="demoLightboxItems"
        :storage="lightboxStorageMode"
        :app-prefix="lightboxAppPrefix"
        :storage-key="lightboxStorageKey"
        :persist-index="lightboxPersistIndex"
        @state-change="handleLightboxStateChange"
      />
    </div>

    <NanoCodeBlock :tabs="codeTabs" />
  </div>
</template>

<style scoped>
.doc-page {
  display: flex;
  flex-direction: column;
  gap: 2rem;
}

h2 {
  margin: 0;
  color: var(--nano-text-main);
}

h3 {
  margin-bottom: 0.75rem;
  color: var(--nano-text-main);
  border-bottom: 1px solid var(--nano-border-subtle);
  padding-bottom: 0.5rem;
}

.section-subtitle {
  margin-top: 0;
  margin-bottom: 1rem;
  color: var(--nano-text-muted);
  font-size: 0.92rem;
  line-height: 1.5;
}

.demo-section {
  background: var(--nano-bg-card);
  padding: 1.5rem;
  border-radius: 8px;
  border: 1px solid var(--nano-border-card);
}

.multi-modal-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 1rem;
}

.multi-modal-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem;
  border-radius: 8px;
  background: var(--nano-bg-muted);
  border: 1px solid var(--nano-border-subtle);
}

.multi-modal-card-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.float-stack-readout {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  padding-top: 0.25rem;
}

.storage-playground-grid {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.storage-mode-radios {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 0.75rem;
}

.storage-mode-card {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.85rem 1rem;
  border-radius: 8px;
  border: 1px solid var(--nano-border-card);
  background: var(--nano-bg-muted);
  cursor: pointer;
  user-select: none;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.storage-mode-card.active {
  border-color: var(--nano-accent-primary);
  background: var(--nano-nav-active-bg);
}

.sr-only-radio {
  position: absolute;
  opacity: 0;
  pointer-events: none;
  width: 0;
  height: 0;
}

.storage-mode-card-top {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.storage-badge {
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  padding: 2px 7px;
  border-radius: 4px;
}

.badge-ls {
  background: var(--nano-status-success-bg);
  border: 1px solid var(--nano-status-success-border);
  color: var(--nano-status-success-text);
}

.badge-ss {
  background: var(--nano-status-info-bg);
  border: 1px solid var(--nano-status-info-border);
  color: var(--nano-status-info-text);
}

.badge-none {
  background: var(--nano-status-neutral-bg);
  border: 1px solid var(--nano-status-neutral-border);
  color: var(--nano-status-neutral-text);
}

.storage-label {
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--nano-text-main);
}

.storage-desc {
  font-size: 0.78rem;
  color: var(--nano-text-muted);
  line-height: 1.35;
}

.prefix-config-row {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border-radius: 8px;
  background: var(--nano-bg-muted);
  border: 1px solid var(--nano-border-subtle);
}

.prefix-field {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.field-label {
  font-size: 0.84rem;
  color: var(--nano-text-muted);
}

.preset-chips {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.preset-chip {
  height: 30px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--nano-border-card);
  background: var(--nano-bg-card);
  color: var(--nano-text-main);
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.78rem;
  cursor: pointer;
}

.preset-chip.active {
  border-color: var(--nano-accent-primary);
  background: var(--nano-nav-active-bg);
  color: var(--nano-nav-active-color);
  font-weight: 600;
}

.key-input {
  height: 30px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--nano-border-card);
  background: var(--nano-bg-card);
  color: var(--nano-text-main);
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.82rem;
}

.storage-inspector-box {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem;
  border-radius: 8px;
  background: var(--nano-bg-code);
  border: 1px solid var(--nano-border-card);
}

.inspector-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.resolved-key-display {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.inspector-caption {
  font-size: 0.8rem;
  color: var(--nano-text-muted);
}

.hierarchical-key-pill {
  padding: 4px 10px;
  border-radius: 6px;
  background: var(--nano-bg-muted);
  border: 1px solid var(--nano-border-card);
  color: var(--nano-text-main);
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.84rem;
}

.seg-app {
  color: var(--nano-status-info-text);
  font-weight: 600;
}

.seg-lib {
  color: var(--nano-status-purple-text);
  font-weight: 600;
}

.seg-key {
  color: var(--nano-status-success-text);
  font-weight: 600;
}

.inspector-badges {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.status-pill {
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 4px;
}

.status-pill.is-active {
  background: var(--nano-nav-active-bg);
  border: 1px solid var(--nano-border-card);
  color: var(--nano-nav-active-color);
}

.status-pill.is-muted {
  background: var(--nano-status-neutral-bg);
  border: 1px solid var(--nano-status-neutral-border);
  color: var(--nano-status-neutral-text);
}

.status-pill.is-saved {
  background: var(--nano-status-success-bg);
  border: 1px solid var(--nano-status-success-border);
  color: var(--nano-status-success-text);
}

.status-pill.is-empty {
  background: var(--nano-status-warn-bg);
  border: 1px solid var(--nano-status-warn-border);
  color: var(--nano-status-warn-text);
}

.inspector-json {
  margin: 0;
  padding: 0.75rem;
  border-radius: 6px;
  background: var(--nano-bg-muted);
  border: 1px solid var(--nano-border-subtle);
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.82rem;
  color: var(--nano-text-code);
  overflow-x: auto;
}

.inspector-actions {
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.demo-btn {
  height: 36px;
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  line-height: 1;
  background: #6366f1;
  color: white;
  border: none;
  padding: 0 16px;
  border-radius: 6px;
  cursor: pointer;
  font-weight: 600;
  transition: background-color var(--nano-transition-interactive);
}

.demo-btn:hover {
  background: #4f46e5;
}

.secondary-btn {
  background: transparent;
  color: var(--nano-text-main);
  border: 1px solid var(--nano-border-card);
}

.secondary-btn:hover {
  background: rgba(148, 163, 184, 0.12);
}

.modal-live-telemetry {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.modal-inline-mode-bar {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.inline-mode-pill {
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid var(--nano-border-card);
  background: var(--nano-bg-muted);
  color: var(--nano-text-main);
  font-size: 0.8rem;
  cursor: pointer;
  user-select: none;
}

.inline-mode-pill.active {
  border-color: var(--nano-accent-primary);
  background: var(--nano-nav-active-bg);
  color: var(--nano-nav-active-color);
  font-weight: 600;
}

.modal-telemetry-readout {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.75rem;
  border-radius: 6px;
  background: var(--nano-bg-muted);
  border: 1px solid var(--nano-border-subtle);
  color: var(--nano-text-main);
  font-size: 0.84rem;
}
</style>
