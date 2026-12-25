<script setup>
import { ref, watch, onMounted, onUnmounted, nextTick, computed, useSlots, getCurrentInstance } from 'vue';
import NanoIcon from './NanoIcon.vue';
import NanoProcessBadge from './NanoProcessBadge.vue';
import vRipple from '../directives/ripple.js';
import { getScopedStorageController, normalizeStorageMode } from '../utils/storage-controller.js';
import { lockModalBackgroundScroll, unlockModalBackgroundScroll } from '../utils/modalScrollLock.js';
import {
  MODAL_BASE_Z_INDEX,
  registerModal,
  bringModalToFront,
  unregisterModal,
  isTopMostModal,
} from '../utils/modalStack.js';
import { normalizeModalProcessState } from '../utils/modalProcess.js';
import { extractFeatureTitleSlug, clampModalGeometryBox } from '../utils/modalGeometry.js';
import {
  clampFloatingBox2D,
  createFloatingPositionScheduler,
  MODAL_FLOATING_EDGE_MARGIN_PX,
} from '../utils/selectPositioning.js';
import { playNanoUiSound } from '../utils/sound-controller.js';
import { is } from '../utils/type.js';

const nanoStorage = getScopedStorageController('nano-ui');
const modalScrollLockToken = Symbol('nano-modal-scroll-lock');
const modalStackId = Symbol('nano-modal-stack');
let modalInstanceCounter = 0;
const activeZIndex = ref(MODAL_BASE_Z_INDEX);

const isMounted = ref(false);
const activeFullscreenHost = ref(null);
const slots = useSlots();
const instance = getCurrentInstance();
const modalTitleId = `nano-modal-title-${++modalInstanceCounter}`;

function syncFullscreenHost() {
  const fsEl = is(globalThis.document, Object) ? document.fullscreenElement : null;
  activeFullscreenHost.value = fsEl && fsEl.isConnected !== false ? fsEl : null;
}

onMounted(() => {
  syncFullscreenHost();
  if (is(globalThis.document, Object)) {
    document.addEventListener('fullscreenchange', syncFullscreenHost);
  }
  isMounted.value = true;
});

const MODAL_SIZE_WIDTHS = Object.freeze({
  sm: 440,
  md: 600,
  lg: 860,
  xl: 1020,
  full: '94vw',
});

const props = defineProps({
  visible: { type: Boolean, default: undefined },
  modelValue: { type: Boolean, default: undefined },
  show: { type: Boolean, default: undefined },
  open: { type: Boolean, default: undefined },
  title: { type: String, default: '' },
  size: { type: String, default: undefined },
  width: { type: [String, Number], default: undefined },
  height: { type: [String, Number], default: 'auto' },

  showHeader: { type: Boolean, default: true },
  showBody: { type: Boolean, default: true },
  showFooter: { type: Boolean, default: undefined },

  showOk: { type: Boolean, default: true },
  showCancel: { type: Boolean, default: true },
  okText: { type: String, default: 'OK' },
  cancelText: { type: String, default: 'Cancel' },
  okVariant: { type: String, default: 'primary' },

  closeOnBackdrop: { type: Boolean, default: true },
  backdrop: { type: Boolean, default: true },
  glassmorphism: { type: Boolean, default: false },
  glassHeader: { type: Boolean, default: false },
  glassFooter: { type: Boolean, default: false },

  draggable: { type: Boolean, default: false },
  resizable: { type: Boolean, default: false },
  storageKey: { type: String, default: '' },
  storage: { type: [String, Boolean], default: 'ls' },
  appPrefix: { type: String, default: '' },

  minWidth: { type: Number, default: 300 },
  minHeight: { type: Number, default: 200 },

  process: { type: [Object, String], default: null },
  processState: { type: String, default: undefined },
  processLabel: { type: String, default: undefined },
  processErrorCode: { type: String, default: undefined },
  processTooltip: { type: String, default: undefined },
  teleportTo: { type: [String, Object], default: undefined },
  sound: { type: [Boolean, String, Object], default: undefined }
});

const resolvedTeleportTarget = computed(
  () => props.teleportTo || activeFullscreenHost.value || 'body'
);

const emit = defineEmits(['close', 'ok', 'cancel', 'focus', 'update:modelValue', 'update:visible', 'update:show', 'update:open', 'geometry-change']);

const bringToFront = () => {
  if (!isVisible.value) return;
  activeZIndex.value = bringModalToFront(modalStackId);
  emit('focus');
};

const isVisible = computed(() => {
  if (props.modelValue !== undefined) return props.modelValue;
  if (props.visible !== undefined) return props.visible;
  if (props.show !== undefined) return props.show;
  if (props.open !== undefined) return props.open;
  return false;
});

const normalizedProcess = computed(() =>
  normalizeModalProcessState(props.process, {
    processState: props.processState,
    processLabel: props.processLabel,
    processErrorCode: props.processErrorCode,
    processTooltip: props.processTooltip,
  })
);

const computedShowFooter = computed(() => {
  if (props.showFooter !== undefined) return props.showFooter;
  const vnodeProps = instance?.vnode?.props || {};
  return Boolean(slots.footer || vnodeProps.onOk);
});

const modalOverlay = ref(null);
const modalWindow = ref(null);
const cancelBtnRef = ref(null);
const okBtnRef = ref(null);

// State
const posX = ref(null);
const posY = ref(null);
const curWidth = ref(null);
const curHeight = ref(null);
const isMaximized = ref(false);
const restoreSnapshot = ref(null);
// Raw user-saved geometry from storage (never mutated by viewport clamping; only updated on explicit drag/resize)
let persistedGeometrySnapshot = null;

const isDragging = ref(false);
const isResizing = ref(false);

const parentComponentName =
  instance?.parent?.type?.__name ||
  instance?.parent?.type?.name ||
  'app';

const featureTitleSlug = computed(() => extractFeatureTitleSlug(props.title));

const resolvedStorageMode = computed(() => normalizeStorageMode(props.storage, 'ls'));

const resolvedWidth = computed(() => {
  if (props.width !== undefined && props.width !== null && props.width !== '') {
    return props.width;
  }
  if (props.size && MODAL_SIZE_WIDTHS[props.size] !== undefined) {
    return MODAL_SIZE_WIDTHS[props.size];
  }
  return 600;
});

const baseStorageKey = computed(() => {
  if (props.storageKey) return props.storageKey;
  if (!props.draggable && !props.resizable) return '';
  const slug = featureTitleSlug.value || 'modal';
  return `modal_geom_${parentComponentName}_${resolvedWidth.value}x${props.height}_${slug}`;
});

const effectiveStorageKey = computed(() => {
  if (!baseStorageKey.value) return '';
  return nanoStorage.resolveKey(baseStorageKey.value, {
    appPrefix: props.appPrefix,
  });
});

const preFullscreenBaseKey = computed(() =>
  baseStorageKey.value ? `${baseStorageKey.value}__pre_fullscreen` : ''
);

let dragStartX = 0;
let dragStartY = 0;
let initialPosX = 0;
let initialPosY = 0;

let resizeStartX = 0;
let resizeStartY = 0;
let initialWidth = 0;
let initialHeight = 0;

const computedWindowStyle = computed(() => {
  if (isMaximized.value) {
    return {
      position: 'fixed',
      left: '0px',
      top: '0px',
      width: '100vw',
      height: '100vh',
      maxWidth: '100vw',
      maxHeight: '100vh',
      borderRadius: '0px',
      transform: 'none',
      margin: '0'
    };
  }

  const styles = {};

  // Apply explicit width/height if resizing or passed as Number / size preset
  if (curWidth.value !== null) {
    styles.width = `${curWidth.value}px`;
    styles.maxWidth = '100vw';
  } else {
    const w = resolvedWidth.value;
    styles.maxWidth = is(w, 'number') ? `min(${w}px, 100vw)` : w;
    styles.width = '100%';
  }

  if (curHeight.value !== null) {
    styles.height = `${curHeight.value}px`;
    styles.maxHeight = '100dvh';
  } else if (props.height !== 'auto') {
    styles.height = is(props.height, 'number') ? `${props.height}px` : props.height;
    styles.maxHeight = '100dvh';
  }

  // Apply position if dragging
  if (posX.value !== null && posY.value !== null) {
    styles.position = 'absolute';
    styles.left = `${posX.value}px`;
    styles.top = `${posY.value}px`;
    styles.transform = 'none'; // Disable centered transform when absolute
    styles.margin = '0';
  }

  return styles;
});

// Dragging Logic
const startDrag = (e) => {
  if (!props.draggable || isMaximized.value) return;

  // Don't drag if clicking buttons inside header
  if (e.target.tagName === 'BUTTON' || e.target.closest('button')) return;

  isDragging.value = true;
  dragStartX = e.clientX;
  dragStartY = e.clientY;

  // If not dragged yet, get exact current position
  if (posX.value === null) {
    const rect = modalWindow.value.getBoundingClientRect();
    posX.value = rect.left;
    posY.value = rect.top;

    // Also lock dimensions so it doesn't jump
    if (curWidth.value === null) curWidth.value = rect.width;
    if (curHeight.value === null) curHeight.value = rect.height;
  }

  initialPosX = posX.value;
  initialPosY = posY.value;

  window.addEventListener('mousemove', onDrag);
  window.addEventListener('mouseup', stopDrag);
};

const onDrag = (e) => {
  if (!isDragging.value) return;

  const rawX = initialPosX + (e.clientX - dragStartX);
  const rawY = initialPosY + (e.clientY - dragStartY);

  // Modals allow flush docking to screen edges (MODAL_FLOATING_EDGE_MARGIN_PX = 0)
  const rect = modalWindow.value.getBoundingClientRect();
  const clamped = clampFloatingBox2D(
    { left: rawX, top: rawY, width: rect.width, height: rect.height },
    { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight },
    MODAL_FLOATING_EDGE_MARGIN_PX
  );

  posX.value = clamped.left;
  posY.value = clamped.top;
};

const stopDrag = () => {
  if (!isDragging.value) return;
  isDragging.value = false;
  window.removeEventListener('mousemove', onDrag);
  window.removeEventListener('mouseup', stopDrag);
  persistGeometry();
};

// Resizing Logic
const startResize = (e) => {
  if (!props.resizable || isMaximized.value) return;
  e.preventDefault();
  e.stopPropagation();

  isResizing.value = true;
  resizeStartX = e.clientX;
  resizeStartY = e.clientY;

  const rect = modalWindow.value.getBoundingClientRect();

  // Lock position and dimensions if not yet locked so a no-move click never saves null width/height
  if (posX.value === null) {
    posX.value = rect.left;
    posY.value = rect.top;
  }
  if (curWidth.value === null) curWidth.value = rect.width;
  if (curHeight.value === null) curHeight.value = rect.height;

  initialWidth = rect.width;
  initialHeight = rect.height;

  window.addEventListener('mousemove', onResize);
  window.addEventListener('mouseup', stopResize);
};

const onResize = (e) => {
  if (!isResizing.value) return;

  let newW = initialWidth + (e.clientX - resizeStartX);
  let newH = initialHeight + (e.clientY - resizeStartY);

  // Min bounds
  if (newW < props.minWidth) newW = props.minWidth;
  if (newH < props.minHeight) newH = props.minHeight;

  // Max bounds
  const maxW = window.innerWidth - posX.value;
  const maxH = window.innerHeight - posY.value;

  if (newW > maxW) newW = maxW;
  if (newH > maxH) newH = maxH;

  curWidth.value = newW;
  curHeight.value = newH;
};

const stopResize = () => {
  if (!isResizing.value) return;
  isResizing.value = false;
  window.removeEventListener('mousemove', onResize);
  window.removeEventListener('mouseup', stopResize);
  persistGeometry();
};

function clampScalarBox(box, measuredRect = null) {
  const vw =
    (is(globalThis.window, Object) && (window.visualViewport?.width || window.innerWidth)) || 1280;
  const vh =
    (is(globalThis.window, Object) && (window.visualViewport?.height || window.innerHeight)) || 800;
  const fallbackW =
    measuredRect && Number.isFinite(measuredRect.width) && measuredRect.width > 0
      ? Math.round(measuredRect.width)
      : resolvedWidth.value;
  const fallbackH =
    measuredRect && Number.isFinite(measuredRect.height) && measuredRect.height > 0
      ? Math.round(measuredRect.height)
      : props.height;
  return clampModalGeometryBox(box, {
    viewportWidth: Math.round(vw),
    viewportHeight: Math.round(vh),
    minWidth: props.minWidth,
    minHeight: props.minHeight,
    fallbackWidth: fallbackW,
    fallbackHeight: fallbackH,
  });
}

function applyClampedDisplayGeometry(sourceBox, measuredRect = null) {
  if (!sourceBox) return;
  const clamped = clampScalarBox(sourceBox, measuredRect);
  curWidth.value = clamped.width;
  curHeight.value = clamped.height;
  posX.value = clamped.x;
  posY.value = clamped.y;
}

function persistGeometry() {
  const key = baseStorageKey.value;
  const mode = resolvedStorageMode.value;
  const payload = {
    x: posX.value !== null ? Math.round(posX.value) : null,
    y: posY.value !== null ? Math.round(posY.value) : null,
    width: curWidth.value !== null ? Math.round(curWidth.value) : null,
    height: curHeight.value !== null ? Math.round(curHeight.value) : null,
    isMaximized: Boolean(isMaximized.value)
  };
  persistedGeometrySnapshot = { ...payload };
  emit('geometry-change', {
    ...payload,
    mode,
    storageKey: effectiveStorageKey.value,
  });
  if (!key || mode === 'none') return;
  nanoStorage.set(key, payload, {
    mode,
    appPrefix: props.appPrefix,
  });
}

function restoreGeometry() {
  const key = baseStorageKey.value;
  const mode = resolvedStorageMode.value;
  if (!key || mode === 'none') {
    persistedGeometrySnapshot = null;
    posX.value = null;
    posY.value = null;
    curWidth.value = null;
    curHeight.value = null;
    isMaximized.value = false;
    return;
  }
  const parsed = nanoStorage.get(key, null, {
    mode,
    appPrefix: props.appPrefix,
  });
  if (!parsed) {
    persistedGeometrySnapshot = null;
    posX.value = null;
    posY.value = null;
    curWidth.value = null;
    curHeight.value = null;
    isMaximized.value = false;
    return;
  }
  persistedGeometrySnapshot = { ...parsed };
  applyClampedDisplayGeometry(persistedGeometrySnapshot);
  isMaximized.value = Boolean(parsed?.isMaximized && props.resizable);
}

function handleHeaderDblClick(e) {
  if (!props.draggable && !props.resizable) return;
  if (e?.target?.tagName === 'BUTTON' || e?.target?.closest?.('button')) return;

  // For resizable windows: toggle between Fullscreen and saved storage geometry
  if (props.resizable) {
    const preKey = preFullscreenBaseKey.value;
    const mode = resolvedStorageMode.value;

    if (!isMaximized.value) {
      // 1. Not fullscreen -> dump current position & size scalars to active storage, then enter fullscreen
      const rect = modalWindow.value?.getBoundingClientRect?.();
      const snapshot = {
        x: posX.value !== null ? Math.round(posX.value) : (rect ? Math.round(rect.left) : null),
        y: posY.value !== null ? Math.round(posY.value) : (rect ? Math.round(rect.top) : null),
        width: curWidth.value !== null ? Math.round(curWidth.value) : (rect ? Math.round(rect.width) : null),
        height: curHeight.value !== null ? Math.round(curHeight.value) : (rect ? Math.round(rect.height) : null)
      };
      restoreSnapshot.value = snapshot;
      if (preKey && mode !== 'none') {
        nanoStorage.set(preKey, snapshot, {
          mode,
          appPrefix: props.appPrefix,
        });
      }
      isMaximized.value = true;
      persistGeometry();
    } else {
      // 2. Fullscreen -> restore size & position from active storage, then remove pre-fullscreen key
      let saved = restoreSnapshot.value;
      if (preKey && mode !== 'none') {
        const storedPre = nanoStorage.get(preKey, null, {
          mode,
          appPrefix: props.appPrefix,
        });
        if (storedPre) {
          saved = storedPre;
        }
        nanoStorage.remove(preKey, {
          mode,
          appPrefix: props.appPrefix,
        });
      }
      isMaximized.value = false;
      if (saved) {
        const clamped = clampScalarBox(saved);
        posX.value = clamped.x;
        posY.value = clamped.y;
        curWidth.value = clamped.width;
        curHeight.value = clamped.height;
      } else {
        posX.value = null;
        posY.value = null;
        curWidth.value = null;
        curHeight.value = null;
      }
      restoreSnapshot.value = null;
      persistGeometry();
    }
    return;
  }

  // Fallback for draggable-only (non-resizable) modals: recenter window
  posX.value = null;
  posY.value = null;
  curWidth.value = null;
  curHeight.value = null;
  if (baseStorageKey.value && resolvedStorageMode.value !== 'none') {
    nanoStorage.remove(baseStorageKey.value, {
      mode: resolvedStorageMode.value,
      appPrefix: props.appPrefix,
    });
  }
}

// Global ESC
const hasActiveInnerFullscreen = () =>
  Boolean(
    is(globalThis.document, Object) &&
      modalOverlay.value &&
      ((document.fullscreenElement && modalOverlay.value.contains(document.fullscreenElement)) ||
        modalOverlay.value.querySelector('.is-css-fullscreen'))
  );

const onGlobalKeyDown = (e) => {
  if (isVisible.value && e.key === 'Escape') {
    if (is(globalThis.document, Object) && modalOverlay.value) {
      if (
        (document.fullscreenElement && modalOverlay.value.contains(document.fullscreenElement)) ||
        modalOverlay.value.querySelector('.is-css-fullscreen')
      ) {
        return;
      }
      if (!isTopMostModal(modalStackId)) {
        return;
      }
      if (modalOverlay.value.querySelector('.nano-select-dropdown')) {
        return;
      }
    }
    e.preventDefault();
    e.stopPropagation();
    closeModal();
  }
};

watch(effectiveStorageKey, (nextKey, prevKey) => {
  if (isVisible.value && nextKey !== prevKey) {
    restoreGeometry();
  }
});

const modalResizeScheduler = createFloatingPositionScheduler(() => {
  if (!isVisible.value || isMaximized.value) return;
  const source = persistedGeometrySnapshot || {
    x: posX.value,
    y: posY.value,
    width: curWidth.value,
    height: curHeight.value,
  };
  if (source.x === null && source.y === null && source.width === null && source.height === null) {
    return;
  }
  const rect = modalWindow.value?.getBoundingClientRect?.() || null;
  applyClampedDisplayGeometry(source, rect);
});

const onModalWindowResize = () => {
  modalResizeScheduler.schedule();
};

watch(isVisible, async (newVal, oldVal) => {
  syncFullscreenHost();
  if (oldVal !== undefined && newVal !== oldVal) {
    playNanoUiSound(newVal ? 'modal-open' : 'modal-close', {
      propSound: props.sound,
      size: props.size,
      minIntervalMs: 40,
      throttleKey: 'nano-modal',
    });
  }
  if (newVal) {
    // Register in shared Z-index focus stack so simultaneous windows layer cleanly
    activeZIndex.value = registerModal(modalStackId);

    // Restore saved geometry from localStorage (clamped non-destructively in memory, never overwriting storage)
    restoreGeometry();

    if (props.backdrop !== false) {
      lockModalBackgroundScroll(modalScrollLockToken);
    }
    if (is(globalThis.window, Object)) {
      window.addEventListener('keydown', onGlobalKeyDown, { capture: true });
      window.addEventListener('resize', onModalWindowResize, { passive: true });
      window.visualViewport?.addEventListener?.('resize', onModalWindowResize, { passive: true });
    }
    await nextTick();
    // Re-clamp against real rendered DOM dimensions (fixes auto-height modals restored from larger screens)
    if (!isMaximized.value && persistedGeometrySnapshot && modalWindow.value) {
      applyClampedDisplayGeometry(
        persistedGeometrySnapshot,
        modalWindow.value.getBoundingClientRect()
      );
    }
    if (props.okVariant === 'danger' && props.showCancel && cancelBtnRef.value) {
      cancelBtnRef.value.focus();
    } else if (props.backdrop !== false && modalOverlay.value) {
      modalOverlay.value.focus();
    }
  } else {
    unregisterModal(modalStackId);
    modalResizeScheduler.cancel();
    unlockModalBackgroundScroll(modalScrollLockToken);
    if (is(globalThis.window, Object)) {
      window.removeEventListener('keydown', onGlobalKeyDown, { capture: true });
      window.removeEventListener('resize', onModalWindowResize);
      window.visualViewport?.removeEventListener?.('resize', onModalWindowResize);
    }
    stopDrag();
    stopResize();
  }
}, { immediate: true });

onUnmounted(() => {
  unregisterModal(modalStackId);
  modalResizeScheduler.cancel();
  unlockModalBackgroundScroll(modalScrollLockToken);
  if (is(globalThis.document, Object)) {
    document.removeEventListener('fullscreenchange', syncFullscreenHost);
  }
  if (is(globalThis.window, Object)) {
    window.removeEventListener('keydown', onGlobalKeyDown, { capture: true });
    window.removeEventListener('resize', onModalWindowResize);
    window.visualViewport?.removeEventListener?.('resize', onModalWindowResize);
  }
  stopDrag();
  stopResize();
});

const closeModal = () => {
  emit('update:modelValue', false);
  emit('update:visible', false);
  emit('update:show', false);
  emit('update:open', false);
  emit('close');
};
const openModal = () => {
  emit('update:modelValue', true);
  emit('update:visible', true);
  emit('update:show', true);
  emit('update:open', true);
};
const resetGeometry = () => {
  persistedGeometrySnapshot = null;
  posX.value = null;
  posY.value = null;
  curWidth.value = null;
  curHeight.value = null;
  isMaximized.value = false;
  if (baseStorageKey.value && resolvedStorageMode.value !== 'none') {
    nanoStorage.remove(baseStorageKey.value, {
      mode: resolvedStorageMode.value,
      appPrefix: props.appPrefix,
    });
  }
  emit('geometry-change', {
    x: null,
    y: null,
    width: null,
    height: null,
    isMaximized: false,
    mode: resolvedStorageMode.value,
    storageKey: effectiveStorageKey.value,
  });
};
const handleBackdropClick = () => { if (props.closeOnBackdrop) closeModal(); };
const handleOverlayEsc = () => { if (!hasActiveInnerFullscreen()) closeModal(); };
const handleOk = () => emit('ok');
const handleCancel = () => { emit('cancel'); closeModal(); };

defineExpose({
  open: openModal,
  close: closeModal,
  bringToFront,
  toggleMaximize: () => handleHeaderDblClick({}),
  resetGeometry,
  persistGeometry,
  restoreGeometry,
  effectiveStorageKey,
  resolvedStorageMode,
  resolvedTeleportTarget,
  normalizedProcess,
  isVisible,
  isMaximized,
  isDragging,
  isResizing,
});
</script>

<template>
  <Teleport v-if="isMounted" :to="resolvedTeleportTarget">
    <transition name="nano-modal-fade">
      <div
        v-if="isVisible"
        class="nano-modal-overlay"
        :class="{ 'nano-glass': glassmorphism && backdrop, 'is-modeless': !backdrop }"
        :style="{ zIndex: activeZIndex }"
        @click.self="backdrop && handleBackdropClick()"
        @keydown.esc.stop="handleOverlayEsc"
        tabindex="-1"
        ref="modalOverlay"
      >
        <div
          class="nano-modal-window"
          :class="{ 'is-dragging': isDragging, 'is-resizing': isResizing, 'is-maximized': isMaximized }"
          :style="computedWindowStyle"
          role="dialog"
          :aria-modal="backdrop ? 'true' : 'false'"
          :aria-labelledby="showHeader && title ? modalTitleId : undefined"
          :aria-label="(!showHeader || !title) && title ? title : undefined"
          ref="modalWindow"
          @mousedown.capture="bringToFront"
          @focusin="bringToFront"
        >

          <!-- HEADER -->
          <div
            v-if="showHeader"
            class="nano-modal-header"
            :class="{ 'is-draggable': draggable && !isMaximized, 'nano-glass-header': glassHeader }"
            @mousedown="startDrag"
            @dblclick="handleHeaderDblClick"
          >
            <div class="nano-modal-header-main">
              <slot name="header">
                <h2 :id="modalTitleId" class="nano-modal-title">{{ title }}</h2>
              </slot>
              <slot name="header-process" :process="normalizedProcess">
                <NanoProcessBadge
                  v-if="normalizedProcess.isActive"
                  class="nano-modal-process-badge"
                  :process="normalizedProcess"
                />
              </slot>
            </div>
            <button type="button" class="nano-modal-close-btn" @click.stop="closeModal" aria-label="Close" @mousedown.stop>
              <NanoIcon name="close" :size="20" />
            </button>
          </div>

          <!-- BODY -->
          <div v-if="showBody" class="nano-modal-body">
            <slot name="body">
              <slot></slot>
            </slot>
          </div>

          <!-- FOOTER -->
          <div v-if="computedShowFooter" class="nano-modal-footer" :class="{ 'nano-glass-footer': glassFooter }">
            <slot name="footer">
              <div class="nano-modal-actions">
                <button
                  v-if="showCancel"
                  ref="cancelBtnRef"
                  type="button"
                  class="nano-btn nano-btn-secondary"
                  @click="handleCancel"
                  v-ripple
                >
                  {{ cancelText }}
                </button>
                <button
                  v-if="showOk"
                  ref="okBtnRef"
                  type="button"
                  class="nano-btn"
                  :class="'nano-btn-' + okVariant"
                  @click="handleOk"
                  v-ripple
                >
                  {{ okText }}
                </button>
              </div>
            </slot>
          </div>

          <!-- RESIZER -->
          <div v-if="resizable && !isMaximized" class="nano-modal-resizer" @mousedown="startResize">
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M9 1V9H1" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                stroke-linejoin="round" />
            </svg>
          </div>

        </div>
      </div>
    </transition>
  </Teleport>
</template>

<style scoped>


.nano-modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  z-index: 99999;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--nano-modal-backdrop, rgba(15, 23, 42, 0.6));
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  padding: 20px;
  box-sizing: border-box;
  outline: none;
  overscroll-behavior: contain;
}

.nano-modal-overlay.nano-glass {
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}

.nano-modal-overlay.is-modeless {
  background: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  pointer-events: none;
}

.nano-modal-overlay.is-modeless .nano-modal-window {
  pointer-events: auto;
}

.nano-modal-window {
  background: var(--nano-modal-bg, #0d1522);
  border: 1px solid var(--nano-modal-border, #1e2d45);
  border-radius: var(--nano-modal-radius, 14px);
  box-shadow: var(--nano-modal-shadow, 0 24px 60px rgba(0, 0, 0, 0.55));
  display: flex;
  flex-direction: column;
  max-height: 90vh;
  color: var(--nano-modal-text, #f1f5f9);
  position: relative;
  overflow: hidden;
}

.nano-modal-window h1,
.nano-modal-window h2,
.nano-modal-window h3,
.nano-modal-window h4,
.nano-modal-window h5,
.nano-modal-window h6 {
  color: var(--nano-modal-text);
}

/* Important for draggable absolute positioning */
.nano-modal-window:not([style*="position: absolute"]) {
  margin: auto;
}

.nano-glass .nano-modal-window {
  background: var(--nano-modal-bg);
}

.nano-modal-header {
  padding: 16px 24px;
  border-bottom: 1px solid var(--nano-modal-border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  background: var(--nano-modal-header-bg);
  user-select: none;
  flex-shrink: 0;
}

.nano-modal-header-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.nano-modal-header.nano-glass-header {
  background: var(--nano-modal-glass-header-bg);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}

.nano-modal-header.is-draggable {
  cursor: grab;
}

.nano-modal-header.is-draggable:active {
  cursor: grabbing;
}

.nano-modal-title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 600;
  line-height: 1.4;
}

.nano-modal-close-btn {
  background: transparent;
  border: none;
  color: var(--nano-modal-text-muted);
  cursor: pointer;
  width: 32px;
  height: 32px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  outline: none;
  transition: color var(--nano-transition-interactive), background-color var(--nano-transition-interactive);
}

.nano-modal-close-btn:hover {
  color: var(--nano-modal-close-color, var(--nano-modal-text));
  background: var(--nano-modal-close-hover);
}

.nano-modal-body {
  padding: 24px;
  overflow-y: auto;
  overscroll-behavior: contain;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.nano-modal-footer {
  padding: 16px 24px;
  border-top: 1px solid var(--nano-modal-border);
  background: var(--nano-modal-footer-bg);
  display: flex;
  justify-content: flex-end;
  flex-shrink: 0;
}

.nano-modal-footer.nano-glass-footer {
  background: var(--nano-modal-glass-footer-bg);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}

.nano-modal-actions {
  display: flex;
  gap: 12px;
}

.nano-btn {
  padding: 8px 16px;
  border-radius: 6px;
  border: none;
  font-weight: 600;
  font-size: 0.95rem;
  cursor: pointer;
  color: white;
  transition: background-color var(--nano-transition-interactive), transform var(--nano-transition-interactive), box-shadow var(--nano-transition-interactive);
}

.nano-btn-primary {
  background: var(--nano-modal-btn-primary, var(--nano-accent-primary));
}

.nano-btn-primary:hover {
  filter: brightness(1.1);
}

.nano-btn-secondary {
  background: var(--nano-modal-btn-secondary, rgba(255, 255, 255, 0.1));
  color: var(--nano-modal-text);
}

.nano-btn-secondary:hover {
  filter: brightness(1.1);
}

.nano-btn-danger {
  background: var(--nano-modal-btn-danger, var(--nano-preset-danger, #ef4444));
}

.nano-btn-danger:hover {
  filter: brightness(1.1);
}

.nano-btn-success {
  background: var(--nano-modal-btn-success, var(--nano-preset-emerald, #16a34a));
}

.nano-btn-success:hover {
  filter: brightness(1.1);
}

/* Resizer Handle */
.nano-modal-resizer {
  position: absolute;
  bottom: 2px;
  right: 2px;
  width: 14px;
  height: 14px;
  cursor: se-resize;
  color: var(--nano-modal-text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color var(--nano-transition-interactive);
  z-index: 10;
}

.nano-modal-resizer:hover {
  color: var(--nano-modal-text);
}

.nano-modal-fade-enter-active,
.nano-modal-fade-leave-active {
  transition:
    opacity var(--nano-transition-modal-leave, 150ms ease-out),
    backdrop-filter var(--nano-transition-modal-leave, 150ms ease-out),
    -webkit-backdrop-filter var(--nano-transition-modal-leave, 150ms ease-out);
}

.nano-modal-fade-enter-active .nano-modal-window {
  transition: transform var(--nano-transition-modal-leave, 150ms ease-out);
}

.nano-modal-fade-leave-active .nano-modal-window {
  transition: none;
}

.nano-modal-fade-enter-from,
.nano-modal-fade-leave-to {
  opacity: 0;
  backdrop-filter: blur(0px);
  -webkit-backdrop-filter: blur(0px);
}

.nano-modal-fade-enter-from .nano-modal-window {
  transform: scale(0.96) translateY(4px);
}

.nano-modal-fade-leave-to .nano-modal-window {
  transform: none;
}
</style>
