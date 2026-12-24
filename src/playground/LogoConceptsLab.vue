<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import NanoSwitch from '../components/NanoSwitch.vue';
import NanoSlider from '../components/NanoSlider.vue';
import NanoCodeBlock from '../components/NanoCodeBlock.vue';
import {
  PHI,
  INV_PHI,
  INV_PHI2,
  INV_PHI3,
  BAUHAUS_PHI_2D_SPEC,
  NANO_UI_SONIC_LOGO_NSD,
  projectOrthographic3D,
  computeGoldenFlowAndCursorField,
  reanchorGoldenFlowAngle,
  computeStagePointerField,
  computeBauhausPhiScene3D,
  sampleMonteCarloNShadow,
} from '../utils/bauhausPhiLogo.js';
import { measureSafeStageBounds } from '../utils/selectPositioning.js';
import { fitTextDirective as vFitText } from '../utils/fitText.js';
import { getGlobalKeyController, stepWrappedIndex } from '../utils/key-controller.js';
import { t } from '../locales.js';
import {
  sharedBrandConcept,
  interactiveSoundEnabled,
  ambientMusicEnabled,
  liveAudioTelemetry,
  playConceptSonicLogo,
  updateInteractive3DAudio,
  stopInteractive3DAudio,
  setAmbientBackgroundMusic,
  stopAmbientBackgroundMusic,
} from './brandLogoState.js';

const silhouetteMode = ref(false);
const showGoldenGrid = ref(true);
const showLaserRays = ref(true);
const showMathArtifacts = ref(true);
const showMonteCarloOverlay = ref(false);
const monteCarloShotCount = ref(0);
const isMonteCarloShooting = ref(false);
const activePulseConcept = ref(null);
const activePulseStep = ref(0);

// Fullscreen Presentation & 3-Device Form Factor Mode ('desktop' | 'tablet' | 'mobile')
const isFullscreenPresentation = ref(false);
const isMountedClient = ref(false);
const deviceViewport = ref('desktop'); // 'desktop' | 'tablet' | 'mobile'

// 3D Orthographic Camera Angles + Calibration Perturbation + Holographic Phase
const anchorYawDeg = ref(13.9);
const anchorPitchDeg = ref(4.9);
const yawDeg = ref(13.9);
const pitchDeg = ref(4.9);
const calibrationPerturbation = ref(0.18);
const holoPhaseRad = ref(0);
const isAutoOrbiting = ref(false);
const isConverging = ref(false);
const convergenceProgress = ref(0);
const isPointerDragging = ref(false);
const hasUserInteractedAudio = ref(false);
const stage3DBoxRef = ref(null);
const stage3DSvgRef = ref(null);
const labSectionRef = ref(null);
const conceptsGridRef = ref(null);
const conceptCardRefs = ref([]);
const isConceptsFocused = ref(false);
let visibilityObserver = null;
let isLabIntersecting = true;
let shouldResumeAutoOrbit = false;

// Interactive Cursor Parallax & Holographic Field State (No Dragging Required!)
const cursorField = ref({
  normX: 0,
  normY: 0,
  energy: 0,
  presence: 0,
  x: 16,
  y: 16,
  rInner: 1.25,
  rPhi: 2.02,
  rPhi2: 3.27,
  cursorYawDelta: 0,
  cursorPitchDelta: 0,
});
const cursorTrail = ref([]);

let timers = [];
let transitionRafId = null;
let orbitRafId = null;
let orbitElapsedSec = 0;
let lastOrbitFrameNow = 0;
let dragStartX = 0;
let dragStartY = 0;
let dragBaseYaw = 0;
let dragBasePitch = 0;

const STAGE_OUTER_SAFE_BOUNDS = { minX: -24.2, maxX: 56.2, minY: -9.2, maxY: 41.2 };
const cachedSafeStageBounds = ref({ ...STAGE_OUTER_SAFE_BOUNDS });

const refreshSafeStageBounds = () => {
  cachedSafeStageBounds.value = measureSafeStageBounds(
    stage3DSvgRef.value || stage3DBoxRef.value,
    { minX: -26, minY: -11, width: 84, height: 54 },
    STAGE_OUTER_SAFE_BOUNDS
  );
};

const reanchorAtCurrentFlowTime = (targetYaw, targetPitch) => {
  const reanchored = reanchorGoldenFlowAngle({
    targetYawDeg: targetYaw,
    targetPitchDeg: targetPitch,
    timeSec: orbitElapsedSec,
    cursorNormX: smoothCursorX,
    cursorNormY: smoothCursorY,
    cursorEnergy: smoothCursorEnergy,
    cursorPresence: smoothCursorPresence,
  });
  anchorYawDeg.value = reanchored.anchorYawDeg;
  anchorPitchDeg.value = reanchored.anchorPitchDeg;
  yawDeg.value = reanchored.yawDeg;
  pitchDeg.value = reanchored.pitchDeg;
};

// Smooth spring-damped cursor tracking variables
let cursorTargetX = 0;
let cursorTargetY = 0;
let cursorTargetEnergy = 0;
let cursorTargetPresence = 0;
let smoothCursorX = 0;
let smoothCursorY = 0;
let smoothCursorEnergy = 0;
let smoothCursorPresence = 0;
let lastPointerNormX = 0;
let lastPointerNormY = 0;
let lastPointerClientX = Number.NaN;
let lastPointerClientY = Number.NaN;
let hasActiveStagePointer = false;
let activeDragPointerType = 'mouse';
let trailFrameTick = 0;

const clearTimers = () => {
  for (const id of timers) clearTimeout(id);
  timers = [];
};

const stopTransitionLoop = () => {
  if (transitionRafId && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(transitionRafId);
    transitionRafId = null;
  }
};

const stopOrbitAnimation = () => {
  isAutoOrbiting.value = false;
  if (orbitRafId && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(orbitRafId);
    orbitRafId = null;
  }
};

const syncBodyScrollLock = (locked) => {
  if (typeof document === 'undefined') return;
  document.body.style.overflow = locked ? 'hidden' : '';
};

/**
 * Launches Fullscreen Presentation (100dvh) with the canonical Dual-Stage (3D + 2D "N" Shadow)
 * view, activates all 5 visual/audio toggles (Artefakty 3D Math.*, Ambient Φ w Tle, Dźwięk 3D,
 * Siatka φ, Promienie π_XY, with Mono 100% OFF), starts the warm ambient music, and runs
 * the gentle autonomous floating flow + interactive cursor parallax effect!
 */
const toggleFullscreenPresentation = async () => {
  const next = !isFullscreenPresentation.value;
  isFullscreenPresentation.value = next;
  syncBodyScrollLock(next);

  if (next) {
    deviceViewport.value = 'desktop';
    showMathArtifacts.value = true;
    interactiveSoundEnabled.value = true;
    showGoldenGrid.value = true;
    showLaserRays.value = true;
    silhouetteMode.value = false;
    hasUserInteractedAudio.value = true;
    anchorYawDeg.value = 13.9;
    anchorPitchDeg.value = 4.9;
    setAmbientBackgroundMusic(true);
    startAutoOrbitLoop(true);
  }

  if (typeof document !== 'undefined') {
    try {
      if (next && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if (!next && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback to Teleported 100dvw x 100dvh fixed overlay
    }
  }
};

const onFullscreenChange = () => {
  if (typeof document !== 'undefined' && !document.fullscreenElement && isFullscreenPresentation.value) {
    // Keep overlay synced when user presses ESC in browser fullscreen
    isFullscreenPresentation.value = false;
    syncBodyScrollLock(false);
  }
};

const onGlobalKeydown = (e) => {
  if (e.key === 'Escape' && isFullscreenPresentation.value) {
    e.stopPropagation();
    isFullscreenPresentation.value = false;
    syncBodyScrollLock(false);
    if (typeof document !== 'undefined' && document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }
};

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const animateToAngles = (targetYaw, targetPitch, targetPert = 0, durationMs = 780) => {
  hasUserInteractedAudio.value = true;
  stopOrbitAnimation();
  stopTransitionLoop();
  isConverging.value = false;
  anchorYawDeg.value = targetYaw;
  anchorPitchDeg.value = targetPitch;

  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    yawDeg.value = targetYaw;
    pitchDeg.value = targetPitch;
    calibrationPerturbation.value = targetPert;
    return;
  }

  const startYaw = yawDeg.value;
  const startPitch = pitchDeg.value;
  const startPert = calibrationPerturbation.value;
  const startPhase = holoPhaseRad.value;
  const startTime = performance.now();

  const step = (now) => {
    const p = Math.min(1, Math.max(0, (now - startTime) / durationMs));
    const e = easeInOutCubic(p);

    const curYaw = startYaw + (targetYaw - startYaw) * e;
    const curPitch = startPitch + (targetPitch - startPitch) * e;
    const curPert = startPert + (targetPert - startPert) * e;

    yawDeg.value = Math.abs(curYaw) < 1e-6 ? 0 : Number(curYaw.toFixed(4));
    pitchDeg.value = Math.abs(curPitch) < 1e-6 ? 0 : Number(curPitch.toFixed(4));
    calibrationPerturbation.value = Math.abs(curPert) < 1e-6 ? 0 : Number(curPert.toFixed(5));
    holoPhaseRad.value = Number((startPhase + p * 2.2).toFixed(3));

    if (hasUserInteractedAudio.value) {
      updateInteractive3DAudio(yawDeg.value, pitchDeg.value, scene3D.value.perfection.scalar);
    }

    if (p < 1) {
      transitionRafId = window.requestAnimationFrame(step);
    } else {
      transitionRafId = null;
      yawDeg.value = targetYaw;
      pitchDeg.value = targetPitch;
      calibrationPerturbation.value = targetPert;
      if (targetYaw === 0 && targetPitch === 0 && targetPert === 0) {
        stopInteractive3DAudio();
      } else {
        reanchorAtCurrentFlowTime(targetYaw, targetPitch);
        startAutoOrbitLoop(false);
      }
    }
  };

  transitionRafId = window.requestAnimationFrame(step);
};

/**
 * Runs a rich 5.8-second damped golden-spiral convergence from L(Φ) = 1.0 down to <= 10^-9,
 * sweeping all Math.* candidate formulas and culminating in the 3-vector Golden Chord.
 */
const runConvergenceOptimization = () => {
  hasUserInteractedAudio.value = true;
  stopOrbitAnimation();
  stopTransitionLoop();
  isConverging.value = true;
  convergenceProgress.value = 0;

  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    yawDeg.value = 0;
    pitchDeg.value = 0;
    calibrationPerturbation.value = 0;
    isConverging.value = false;
    triggerConceptDemo('PHI');
    return;
  }

  const durationMs = 5800;
  const startTime = performance.now();
  const basePhase = holoPhaseRad.value;

  const stepConvergence = (now) => {
    if (!isConverging.value) return;
    const elapsed = now - startTime;
    const p = Math.min(1, Math.max(0, elapsed / durationMs));
    convergenceProgress.value = Number((p * 100).toFixed(0));

    if (p < 1) {
      // Smooth damped golden-spiral envelope: starts at (65°, 45°, pert=1) and spirals cleanly to (0°, 0°, 0)
      const env = Math.pow(1 - p, 2.25);
      const spiralAngle = p * Math.PI * 3.0;
      const curYaw = 65 * env * Math.cos(spiralAngle);
      const curPitch = 45 * env * Math.cos(spiralAngle * INV_PHI);
      const curPert = env;

      yawDeg.value = Math.abs(curYaw) < 1e-6 ? 0 : Number(curYaw.toFixed(5));
      pitchDeg.value = Math.abs(curPitch) < 1e-6 ? 0 : Number(curPitch.toFixed(5));
      calibrationPerturbation.value = Math.abs(curPert) < 1e-6 ? 0 : Number(curPert.toFixed(6));
      holoPhaseRad.value = Number((basePhase + p * 18.85).toFixed(3));

      if (hasUserInteractedAudio.value) {
        updateInteractive3DAudio(yawDeg.value, pitchDeg.value, scene3D.value.perfection.scalar);
      }
      transitionRafId = window.requestAnimationFrame(stepConvergence);
    } else {
      transitionRafId = null;
      anchorYawDeg.value = 0;
      anchorPitchDeg.value = 0;
      yawDeg.value = 0;
      pitchDeg.value = 0;
      calibrationPerturbation.value = 0;
      convergenceProgress.value = 100;
      isConverging.value = false;
      stopInteractive3DAudio();
      triggerConceptDemo('PHI');
    }
  };

  transitionRafId = window.requestAnimationFrame(stepConvergence);
};

/**
 * Gentle Autonomous Floating Animation + Smooth Spring-Damped Cursor Parallax Loop:
 * Continuously flows the 3D Bauhaus Φ scene around (anchorYawDeg, anchorPitchDeg)
 * while blending in the user's cursor movement without requiring any clicking or dragging.
 */
const startAutoOrbitLoop = (withAudioGesture = false) => {
  if (withAudioGesture) {
    hasUserInteractedAudio.value = true;
  }
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    isAutoOrbiting.value = true;
    return;
  }
  stopTransitionLoop();
  isConverging.value = false;
  if (isAutoOrbiting.value && orbitRafId) {
    return;
  }
  isAutoOrbiting.value = true;
  lastOrbitFrameNow = performance.now();

  const stepOrbit = (now) => {
    if (!isAutoOrbiting.value) return;
    const dtSec = Math.max(0, Math.min(0.1, (now - lastOrbitFrameNow) * 0.001));
    lastOrbitFrameNow = now;
    orbitElapsedSec += dtSec;

    // Exponential spring smoothing for liquid-smooth cursor parallax & kinetic energy decay
    smoothCursorX += (cursorTargetX - smoothCursorX) * 0.085;
    smoothCursorY += (cursorTargetY - smoothCursorY) * 0.085;
    cursorTargetEnergy *= 0.93;
    smoothCursorEnergy += (cursorTargetEnergy - smoothCursorEnergy) * 0.14;
    smoothCursorPresence += (cursorTargetPresence - smoothCursorPresence) * 0.08;

    const flow = computeGoldenFlowAndCursorField({
      timeSec: orbitElapsedSec,
      cursorNormX: smoothCursorX,
      cursorNormY: smoothCursorY,
      cursorEnergy: smoothCursorEnergy,
      cursorPresence: smoothCursorPresence,
      anchorYawDeg: anchorYawDeg.value,
      anchorPitchDeg: anchorPitchDeg.value,
    });

    if (!isPointerDragging.value) {
      yawDeg.value = flow.yawDeg;
      pitchDeg.value = flow.pitchDeg;
      calibrationPerturbation.value = flow.calibrationPerturbation;
    }
    holoPhaseRad.value = flow.holoPhaseRad;

    cursorField.value = {
      ...flow.cursorSvg,
      cursorYawDelta: flow.cursorYawDelta,
      cursorPitchDelta: flow.cursorPitchDelta,
    };

    trailFrameTick++;
    if (smoothCursorPresence > 0.04 && trailFrameTick % 2 === 0) {
      const nextTrail = [
        {
          id: trailFrameTick,
          x: flow.cursorSvg.x,
          y: flow.cursorSvg.y,
          r: Number((0.42 + smoothCursorEnergy * 0.35).toFixed(2)),
        },
        ...cursorTrail.value.slice(0, 6),
      ];
      cursorTrail.value = nextTrail;
    } else if (smoothCursorPresence <= 0.04 && cursorTrail.value.length > 0) {
      cursorTrail.value = cursorTrail.value.slice(0, -1);
    }

    if (
      (hasUserInteractedAudio.value || ambientMusicEnabled.value) &&
      smoothCursorEnergy > 0.015
    ) {
      updateInteractive3DAudio(flow.yawDeg, flow.pitchDeg, scene3D.value.perfection.scalar);
    }

    orbitRafId = window.requestAnimationFrame(stepOrbit);
  };

  orbitRafId = window.requestAnimationFrame(stepOrbit);
};

const toggleAutoOrbit = () => {
  if (isAutoOrbiting.value) {
    stopOrbitAnimation();
    stopInteractive3DAudio();
    return;
  }
  anchorYawDeg.value = 13.9;
  anchorPitchDeg.value = 4.9;
  startAutoOrbitLoop(true);
};

const releaseCursorPresence = () => {
  hasActiveStagePointer = false;
  cursorTargetX = 0;
  cursorTargetY = 0;
  cursorTargetPresence = 0;
  if (!isAutoOrbiting.value && !isPointerDragging.value && !isConverging.value) {
    cursorField.value = {
      ...cursorField.value,
      presence: 0,
      energy: 0,
    };
  }
};

/**
 * Updates normalized cursor coordinates & kinetic energy strictly relative to the 3D SVG canvas
 * (`stage3DSvgRef`), releasing presence when hovering headers/toolbars outside the 3D stage.
 */
const updateCursorFieldFromEvent = (e, referenceEl, { fromScroll = false } = {}) => {
  const el = stage3DSvgRef.value || referenceEl || stage3DBoxRef.value || e?.currentTarget;
  if (!el || !(el.getBoundingClientRect instanceof Function)) return;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  if (!fromScroll && Number.isFinite(e?.clientX) && Number.isFinite(e?.clientY)) {
    lastPointerClientX = e.clientX;
    lastPointerClientY = e.clientY;
  }

  const pointerField = computeStagePointerField({
    clientX: lastPointerClientX,
    clientY: lastPointerClientY,
    stageRect: rect,
    haloPx: 12,
    isDragging: isPointerDragging.value,
  });

  if (!pointerField.inside && !isPointerDragging.value) {
    releaseCursorPresence();
    return;
  }

  hasActiveStagePointer = true;
  const nx = pointerField.normX;
  const ny = pointerField.normY;
  const vel = fromScroll ? 0 : Math.hypot(nx - lastPointerNormX, ny - lastPointerNormY);
  lastPointerNormX = nx;
  lastPointerNormY = ny;

  cursorTargetX = nx;
  cursorTargetY = ny;
  if (!fromScroll) {
    cursorTargetEnergy = Math.min(1, cursorTargetEnergy + vel * 2.8);
  }
  cursorTargetPresence = 1;

  // If auto-orbit was paused (e.g. after a manual preset), still apply gentle cursor parallax around anchor!
  if (!isAutoOrbiting.value && !isPointerDragging.value && !isConverging.value) {
    smoothCursorX += (cursorTargetX - smoothCursorX) * 0.22;
    smoothCursorY += (cursorTargetY - smoothCursorY) * 0.22;
    smoothCursorEnergy = Math.min(1, cursorTargetEnergy);
    smoothCursorPresence = 1;
    const flow = computeGoldenFlowAndCursorField({
      timeSec: holoPhaseRad.value * 0.74,
      cursorNormX: smoothCursorX,
      cursorNormY: smoothCursorY,
      cursorEnergy: smoothCursorEnergy,
      cursorPresence: 1,
      anchorYawDeg: anchorYawDeg.value,
      anchorPitchDeg: anchorPitchDeg.value,
    });
    yawDeg.value = Number(
      Math.max(-65, Math.min(65, anchorYawDeg.value + flow.cursorYawDelta)).toFixed(2)
    );
    pitchDeg.value = Number(
      Math.max(-45, Math.min(45, anchorPitchDeg.value + flow.cursorPitchDelta)).toFixed(2)
    );
    if (!fromScroll) {
      holoPhaseRad.value = Number((holoPhaseRad.value + 0.035).toFixed(3));
    }
    cursorField.value = {
      ...flow.cursorSvg,
      cursorYawDelta: flow.cursorYawDelta,
      cursorPitchDelta: flow.cursorPitchDelta,
    };
    if (hasUserInteractedAudio.value || ambientMusicEnabled.value) {
      updateInteractive3DAudio(yawDeg.value, pitchDeg.value, scene3D.value.perfection.scalar);
    }
  }
};

const syncPointerFieldOnScroll = () => {
  refreshSafeStageBounds();
  if (!hasActiveStagePointer || isPointerDragging.value) return;
  updateCursorFieldFromEvent(null, stage3DSvgRef.value, { fromScroll: true });
};

const onDeckPointerMove = (e) => {
  if (!isFullscreenPresentation.value) return;
  updateCursorFieldFromEvent(e, stage3DSvgRef.value);
};

const onStagePointerLeave = () => {
  releaseCursorPresence();
};

const onStagePointerDown = (e) => {
  hasUserInteractedAudio.value = true;
  activeDragPointerType = e?.pointerType || 'mouse';
  isPointerDragging.value = true;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  dragBaseYaw = yawDeg.value;
  dragBasePitch = pitchDeg.value;
  if (
    activeDragPointerType !== 'touch' &&
    e.currentTarget &&
    e.currentTarget.setPointerCapture instanceof Function
  ) {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors in synthetic test environments
    }
  }
};

const onStagePointerMove = (e) => {
  updateCursorFieldFromEvent(e, stage3DSvgRef.value);
  if (!isPointerDragging.value) return;
  const dx = e.clientX - dragStartX;
  const dy = e.clientY - dragStartY;
  if (activeDragPointerType === 'touch') {
    // Allow natural vertical page scrolling on touch screens without launching pitchDeg to +45 deg
    if (Math.abs(dy) >= Math.abs(dx)) {
      return;
    }
    const nextYawTouch = Math.max(-65, Math.min(65, Number((dragBaseYaw + dx * 0.45).toFixed(3))));
    reanchorAtCurrentFlowTime(nextYawTouch, dragBasePitch);
    holoPhaseRad.value = Number((holoPhaseRad.value + 0.08).toFixed(3));
    updateInteractive3DAudio(nextYawTouch, dragBasePitch, scene3D.value.perfection.scalar);
    return;
  }
  const nextYaw = Math.max(-65, Math.min(65, Number((dragBaseYaw + dx * 0.45).toFixed(3))));
  const nextPitch = Math.max(-45, Math.min(45, Number((dragBasePitch - dy * 0.35).toFixed(3))));
  reanchorAtCurrentFlowTime(nextYaw, nextPitch);
  holoPhaseRad.value = Number((holoPhaseRad.value + 0.08).toFixed(3));
  updateInteractive3DAudio(nextYaw, nextPitch, scene3D.value.perfection.scalar);
};

const onStagePointerUp = () => {
  if (!isPointerDragging.value) return;
  isPointerDragging.value = false;
  if (Math.abs(yawDeg.value) < 3.5 && Math.abs(pitchDeg.value) < 3.5) {
    animateToAngles(0, 0, 0, 420);
    triggerConceptDemo('PHI');
  } else {
    reanchorAtCurrentFlowTime(yawDeg.value, pitchDeg.value);
    if (!isAutoOrbiting.value) {
      startAutoOrbitLoop(false);
    }
  }
};

const onSliderYaw = (v) => {
  hasUserInteractedAudio.value = true;
  stopTransitionLoop();
  isConverging.value = false;
  reanchorAtCurrentFlowTime(v, pitchDeg.value);
  if (!isAutoOrbiting.value) {
    startAutoOrbitLoop(false);
  }
  updateInteractive3DAudio(yawDeg.value, pitchDeg.value, scene3D.value.perfection.scalar);
};

const onSliderPitch = (v) => {
  hasUserInteractedAudio.value = true;
  stopTransitionLoop();
  isConverging.value = false;
  reanchorAtCurrentFlowTime(yawDeg.value, v);
  if (!isAutoOrbiting.value) {
    startAutoOrbitLoop(false);
  }
  updateInteractive3DAudio(yawDeg.value, pitchDeg.value, scene3D.value.perfection.scalar);
};

const scene3D = computed(() =>
  computeBauhausPhiScene3D(
    yawDeg.value,
    pitchDeg.value,
    calibrationPerturbation.value,
    holoPhaseRad.value,
    cursorField.value,
    cachedSafeStageBounds.value
  )
);

const monteCarloState = computed(() =>
  sampleMonteCarloNShadow(
    monteCarloShotCount.value > 0 ? monteCarloShotCount.value : 360,
    holoPhaseRad.value
  )
);

let mcTimer = null;

const stopMonteCarloShooter = () => {
  isMonteCarloShooting.value = false;
  if (mcTimer) {
    clearInterval(mcTimer);
    mcTimer = null;
  }
};

const runMonteCarloShootingDemo = () => {
  hasUserInteractedAudio.value = true;
  stopMonteCarloShooter();
  showMonteCarloOverlay.value = true;
  isMonteCarloShooting.value = true;
  monteCarloShotCount.value = 24;
  animateToAngles(0, 0, 0, 950);

  mcTimer = setInterval(() => {
    if (monteCarloShotCount.value < 520) {
      monteCarloShotCount.value += 28;
      holoPhaseRad.value = Number((holoPhaseRad.value + 0.04).toFixed(3));
    } else {
      monteCarloShotCount.value = 520;
      stopMonteCarloShooter();
      triggerConceptDemo('PHI');
    }
  }, 45);
};

/**
 * 3D Structural N-Bridge Beams & Perspective Floor Grid so the 3 Bauhaus primitives
 * clearly form a cohesive 3D sculptural Letter 'N' in space when rotated.
 */
const nSculpture3D = computed(() => {
  const y = yawDeg.value;
  const p = pitchDeg.value;
  const cx = cursorField.value.normX * cursorField.value.presence;
  const cy = cursorField.value.normY * cursorField.value.presence;

  // 3D structural N-bridge linking Pillar top-right (11.25, 8.2, zPillar) -> Wedge apex (13.25, 8.2, 0)
  // and Pillar mid-right (11.25, 16.0, zPillar) -> Wedge diagonal (19.1, 16.0, 0)
  const bridgeTopA = projectOrthographic3D(11.25, 8.2, -4 * INV_PHI, y, p);
  const bridgeTopB = projectOrthographic3D(13.8, 8.2, 0, y, p);
  const bridgeLowA = projectOrthographic3D(11.25, 22.8, -4 * INV_PHI, y, p);
  const bridgeLowB = projectOrthographic3D(23.5, 22.8, 0, y, p);
  const sphereAxisA = projectOrthographic3D(22.55, 9.45, 0, y, p);
  const sphereAxisB = projectOrthographic3D(22.55, 9.45, 4 * INV_PHI, y, p);

  // Subtle 3D architectural stage floor at y = 25.4 (base of N-legs), x ∈ [5.5, 26.5], z ∈ [-4.5, 4.5]
  const f1 = projectOrthographic3D(5.5, 25.4, -4.5, y, p);
  const f2 = projectOrthographic3D(26.5, 25.4, -4.5, y, p);
  const f3 = projectOrthographic3D(26.5, 25.4, 4.5, y, p);
  const f4 = projectOrthographic3D(5.5, 25.4, 4.5, y, p);

  // Dynamic specular highlight offset on the 3D sphere following both 3D angle and user cursor!
  const specCx = Number(Math.max(12, Math.min(78, 34 - y * 0.22 + cx * 14)).toFixed(1));
  const specCy = Number(Math.max(12, Math.min(78, 30 - p * 0.22 + cy * 14)).toFixed(1));

  return {
    bridgeTopA,
    bridgeTopB,
    bridgeLowA,
    bridgeLowB,
    sphereAxisA,
    sphereAxisB,
    floorPoints: `${f1.x},${f1.y} ${f2.x},${f2.y} ${f3.x},${f3.y} ${f4.x},${f4.y}`,
    specCx: `${specCx}%`,
    specCy: `${specCy}%`,
  };
});

/**
 * Computes 100% opaque RGB Lambertian fill for extruded 3D side walls (zero X-ray bleed-through).
 */
const getPillarSideFill = (shade) => {
  if (silhouetteMode.value) {
    const v = Math.round(140 + shade * 95);
    return `rgb(${v}, ${v}, ${v})`;
  }
  const r = Math.round(48 + shade * 58);
  const g = Math.round(44 + shade * 62);
  const b = Math.round(138 + shade * 108);
  return `rgb(${r}, ${g}, ${b})`;
};

const getWedgeSideFill = (shade) => {
  if (silhouetteMode.value) {
    const v = Math.round(135 + shade * 100);
    return `rgb(${v}, ${v}, ${v})`;
  }
  const r = Math.round(4 + shade * 24);
  const g = Math.round(98 + shade * 104);
  const b = Math.round(132 + shade * 106);
  return `rgb(${r}, ${g}, ${b})`;
};

const triggerConceptDemo = (conceptId) => {
  clearTimers();
  sharedBrandConcept.value = conceptId;
  activePulseConcept.value = conceptId;
  activePulseStep.value = 1;

  playConceptSonicLogo(conceptId);

  timers.push(
    setTimeout(() => {
      activePulseStep.value = 2;
    }, 65),
    setTimeout(() => {
      activePulseStep.value = 3;
    }, 130),
    setTimeout(() => {
      activePulseConcept.value = null;
      activePulseStep.value = 0;
    }, 520)
  );
};

let offKeyController = null;

const isConceptCardFocusActive = () => {
  if (isFullscreenPresentation.value) return false;
  if (isConceptsFocused.value) return true;
  if (typeof document !== 'undefined' && conceptsGridRef.value) {
    return conceptsGridRef.value.contains(document.activeElement);
  }
  return false;
};

const stepConceptByDelta = (delta) => {
  const list = concepts.value;
  const curIdx = Math.max(
    0,
    list.findIndex((c) => c.id === sharedBrandConcept.value)
  );
  const nextIdx = stepWrappedIndex(curIdx, delta, list.length);
  const nextItem = list[nextIdx];
  if (!nextItem) return;
  triggerConceptDemo(nextItem.id);
  const cardEl = conceptCardRefs.value?.[nextIdx];
  if (cardEl && typeof cardEl.focus === 'function') {
    cardEl.focus({ preventScroll: true });
  }
};

const onConceptCardClick = (item, idx, ev) => {
  isConceptsFocused.value = true;
  triggerConceptDemo(item.id);
  const el = ev?.currentTarget || conceptCardRefs.value?.[idx];
  if (el && typeof el.focus === 'function') {
    el.focus({ preventScroll: true });
  }
};

const onConceptsGridFocusOut = (ev) => {
  const nextTarget = ev?.relatedTarget;
  if (conceptsGridRef.value && nextTarget && conceptsGridRef.value.contains(nextTarget)) {
    return;
  }
  isConceptsFocused.value = false;
};

const syncAutoOrbitVisibility = () => {
  const docHidden = globalThis.document !== undefined && document.hidden === true;
  const effectiveVisible = !docHidden && (isFullscreenPresentation.value || isLabIntersecting);
  if (!effectiveVisible) {
    if (isAutoOrbiting.value) {
      shouldResumeAutoOrbit = true;
      stopOrbitAnimation();
      stopInteractive3DAudio();
    }
  } else if (shouldResumeAutoOrbit && !isAutoOrbiting.value && !isConverging.value) {
    shouldResumeAutoOrbit = false;
    startAutoOrbitLoop(false);
  }
};

onMounted(() => {
  isMountedClient.value = true;
  if (globalThis.window !== undefined) {
    window.addEventListener('keydown', onGlobalKeydown);
    window.addEventListener('resize', refreshSafeStageBounds);
    window.addEventListener('scroll', syncPointerFieldOnScroll, { passive: true, capture: true });
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('visibilitychange', syncAutoOrbitVisibility);
    if ('IntersectionObserver' in globalThis && labSectionRef.value) {
      visibilityObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          isLabIntersecting = entry.isIntersecting;
          syncAutoOrbitVisibility();
        },
        { threshold: 0.01 }
      );
      visibilityObserver.observe(labSectionRef.value);
    }
    refreshSafeStageBounds();
    const keys = getGlobalKeyController();
    offKeyController = keys.bindAll(
      {
        ArrowLeft: () => stepConceptByDelta(-1),
        ArrowRight: () => stepConceptByDelta(1),
      },
      {
        enabled: isConceptCardFocusActive,
      }
    );
  }
  // Start gentle 3D holographic orbit automatically on mount
  startAutoOrbitLoop(false);
});

onUnmounted(() => {
  clearTimers();
  stopOrbitAnimation();
  stopTransitionLoop();
  stopMonteCarloShooter();
  stopInteractive3DAudio();
  stopAmbientBackgroundMusic();
  syncBodyScrollLock(false);
  if (visibilityObserver) {
    visibilityObserver.disconnect();
    visibilityObserver = null;
  }
  if (offKeyController) {
    offKeyController();
    offKeyController = null;
  }
  if (globalThis.window !== undefined) {
    window.removeEventListener('keydown', onGlobalKeydown);
    window.removeEventListener('resize', refreshSafeStageBounds);
    window.removeEventListener('scroll', syncPointerFieldOnScroll, { capture: true });
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    document.removeEventListener('visibilitychange', syncAutoOrbitVisibility);
  }
});

const ARTIFACT_TAG_KEYS = Object.freeze({
  'art-phi': 'logoLab.artifactPhi',
  'art-pillar': 'logoLab.artifactPillar',
  'art-wedge': 'logoLab.artifactWedge',
  'art-sonic': 'logoLab.artifactSonic',
});

const getArtifactTag = (art) => {
  const key = ARTIFACT_TAG_KEYS[art?.id];
  return key ? t(key) : art?.tag || '';
};

const concepts = computed(() => [
  {
    id: 'PHI',
    badge: t('logoLab.conceptPhiBadge'),
    title: t('logoLab.conceptPhiTitle'),
    desc: t('logoLab.conceptPhiDesc'),
    nsd: NANO_UI_SONIC_LOGO_NSD,
  },
  {
    id: 'A',
    badge: t('logoLab.conceptABadge'),
    title: t('logoLab.conceptATitle'),
    desc: t('logoLab.conceptADesc'),
    nsd: `seq(
  0ms:   0.58 * tri(440Hz) * expDecay(210ms),
  65ms:  0.50 * tri(glide(554.37Hz, 659.25Hz, easeOutCubic, 110ms)) * expDecay(195ms),
  130ms: 0.65 * sin(880Hz) * expDecay(340ms) + 0.30 * sin(1318.5Hz) * expDecay(280ms)
)`,
  },
  {
    id: 'C',
    badge: t('logoLab.conceptCBadge'),
    title: t('logoLab.conceptCTitle'),
    desc: t('logoLab.conceptCDesc'),
    nsd: `seq(
  0ms:   0.52 * sin(523.25Hz) * expDecay(200ms),
  65ms:  0.48 * tri(glide(659.25Hz, 783.99Hz, easeOutCubic, 115ms)) * expDecay(190ms),
  130ms: 0.64 * sin(1567.98Hz) * expDecay(380ms) + 0.28 * sin(2093Hz) * expDecay(290ms)
)`,
  },
]);
</script>

<template>
  <Teleport to="body" :disabled="!isFullscreenPresentation || !isMountedClient">
    <section
      ref="labSectionRef"
      class="logo-lab-card"
      :class="[
        `is-device-${deviceViewport}`,
        { 'is-fullscreen-deck': isFullscreenPresentation }
      ]"
      @pointermove="onDeckPointerMove"
      @pointerleave="onStagePointerLeave"
    >
      <div class="logo-lab-header" :class="{ 'is-fullscreen-header': isFullscreenPresentation }">
        <div v-if="!isFullscreenPresentation">
          <span class="lab-kicker">{{ t('logoLab.kicker') }}</span>
          <h3 class="lab-title">{{ t('logoLab.title') }}</h3>
          <p class="lab-sub">
            {{ t('logoLab.subPrefix') }} <strong>{{ t('logoLab.subDesktop') }}</strong>, <strong>{{ t('logoLab.subTablet') }}</strong> {{ t('logoLab.subAnd') }} <strong>{{ t('logoLab.subMobile') }}</strong>
            {{ t('logoLab.subOrLaunch') }} <strong>{{ t('logoLab.subFullscreen') }}</strong> {{ t('logoLab.subSuffix') }}
          </p>
        </div>

        <!-- Device Switcher + Fullscreen Presentation Button + Feature Toggles -->
        <div class="header-actions-col" :class="{ 'is-fullscreen-bar': isFullscreenPresentation }">
          <div class="device-switcher-bar" role="group" :aria-label="t('logoLab.deviceSwitcherAria')">
            <button
              type="button"
              class="device-pill"
              :class="{ 'is-active': deviceViewport === 'desktop' }"
              @click="deviceViewport = 'desktop'"
            >
              🖥️ Desktop
            </button>
            <button
              type="button"
              class="device-pill"
              :class="{ 'is-active': deviceViewport === 'tablet' }"
              @click="deviceViewport = 'tablet'"
            >
              📱 Tablet
            </button>
            <button
              type="button"
              class="device-pill"
              :class="{ 'is-active': deviceViewport === 'mobile' }"
              @click="deviceViewport = 'mobile'"
            >
              📲 Mobile
            </button>
            <button
              type="button"
              class="device-pill is-fullscreen-btn"
              :class="{ 'is-active': isFullscreenPresentation }"
              @click="toggleFullscreenPresentation()"
            >
              {{ isFullscreenPresentation ? t('logoLab.exitFullscreen') : t('logoLab.enterFullscreen') }}
            </button>
          </div>

          <div class="lab-toggles">
            <label class="silhouette-toggle">
              <NanoSwitch v-model="showMathArtifacts" color="violet" />
              <span>{{ t('logoLab.toggleMathArtifacts') }}</span>
            </label>
            <label class="silhouette-toggle">
              <NanoSwitch
                :model-value="ambientMusicEnabled"
                color="emerald"
                @update:model-value="setAmbientBackgroundMusic"
              />
              <span>{{ t('logoLab.toggleAmbient') }}</span>
            </label>
            <label class="silhouette-toggle">
              <NanoSwitch v-model="interactiveSoundEnabled" color="indigo" />
              <span>{{ t('logoLab.toggleSound3d') }}</span>
            </label>
            <label class="silhouette-toggle">
              <NanoSwitch v-model="showGoldenGrid" color="amber" />
              <span>{{ t('logoLab.toggleGoldenGrid') }}</span>
            </label>
            <label class="silhouette-toggle">
              <NanoSwitch v-model="showLaserRays" color="emerald" />
              <span>{{ t('logoLab.toggleLaserRaysPrefix') }}<sub>XY</sub></span>
            </label>
            <label class="silhouette-toggle">
              <NanoSwitch v-model="silhouetteMode" color="cyan" />
              <span>{{ t('logoLab.toggleMono') }}</span>
            </label>
          </div>
        </div>
      </div>

      <!-- Device Frame Container (Adapts width for Desktop / Tablet 780px / Mobile 390px) -->
      <div class="device-viewport-frame" :class="`frame-${deviceViewport}`">
        <!-- Live Mathematical Perfection Scalar HUD: L(Φ): 1 -> 0 (<= 10^-9) -->
        <div class="perfection-hud" :class="{ 'is-converged': scene3D.perfection.isConverged }">
          <div class="hud-main">
            <span class="hud-label">{{ t('logoLab.hudLabel') }}</span>
            <span class="hud-value mono">
              {{ scene3D.perfection.fixed12 }} ({{ scene3D.perfection.formatted }})
            </span>
            <span class="hud-badge" :class="{ 'is-ok': scene3D.perfection.isConverged }">
              {{
                scene3D.perfection.isConverged
                  ? t('logoLab.hudConverged')
                  : isConverging
                    ? t('logoLab.hudConverging', { progress: convergenceProgress })
                    : t('logoLab.hudSweeping')
              }}
            </span>
          </div>
          <div class="hud-submetrics mono">
            <span>ε_πXY: {{ scene3D.perfection.components.projectionLoss.toFixed(5) }}</span>
            <span>ε_φ: {{ scene3D.perfection.components.phiLoss.toFixed(5) }}</span>
            <span>ε_sym: {{ scene3D.perfection.components.symLoss.toFixed(5) }}</span>
            <span>ε_audio: {{ scene3D.perfection.components.acousticLoss.toFixed(5) }}</span>
          </div>
        </div>

        <!-- Interactive 3D Sculpture + Floating Math.* Artifacts -> 2D Shadow Projection Stage -->
        <div class="projection-stage">
          <div class="stage-visuals">
            <!-- Left / Top: 3D Rotatable Manifold with Orbiting Math.* Formula Sweepers & Nano-Charts -->
            <div
              ref="stage3DBoxRef"
              class="stage-box stage-box-wide is-interactive-3d"
              :class="{ 'is-exact-match': scene3D.isOrthographicLock, 'is-dragging': isPointerDragging }"
              @pointerdown="onStagePointerDown"
              @pointermove="onStagePointerMove"
              @pointerup="onStagePointerUp"
              @pointercancel="onStagePointerUp"
              @pointerleave="onStagePointerLeave"
            >
              <div class="stage-box-head">
                <span class="stage-tag">
                  {{
                    scene3D.isOrthographicLock
                      ? t('logoLab.stage3dLocked')
                      : t('logoLab.stage3dFlow')
                  }}
                </span>
                <span class="stage-coords mono">ψ={{ yawDeg.toFixed(1) }}° | θ={{ pitchDeg.toFixed(1) }}°</span>
              </div>

              <div class="stage-3d-canvas-wrap">
                <svg
                  ref="stage3DSvgRef"
                  overflow="hidden"
                  :viewBox="deviceViewport === 'mobile' ? '-2 -2 36 36' : '-26 -11 84 54'"
                  :width="deviceViewport === 'mobile' ? 320 : 480"
                  :height="deviceViewport === 'mobile' ? 320 : 308"
                  class="stage-svg"
                >
                  <defs>
                    <!-- Volumetric 3D Quantum Sphere Shader (Crisp in Light & Dark Modes) -->
                    <radialGradient
                      id="labSphere3D"
                      :cx="nSculpture3D.specCx"
                      :cy="nSculpture3D.specCy"
                      r="68%"
                    >
                      <stop offset="0%" stop-color="#ffffff" />
                      <stop offset="26%" stop-color="#67e8f9" />
                      <stop offset="62%" stop-color="#06b6d4" />
                      <stop offset="88%" stop-color="#0284c7" />
                      <stop offset="100%" stop-color="#0369a1" />
                    </radialGradient>

                    <!-- Crisp 2D Sphere Shader for Flat Logo & Multi-Scale Cards -->
                    <radialGradient id="labSphere2D" cx="34%" cy="30%" r="68%">
                      <stop offset="0%" stop-color="#a5f3fc" />
                      <stop offset="38%" stop-color="#22d3ee" />
                      <stop offset="78%" stop-color="#06b6d4" />
                      <stop offset="100%" stop-color="#0284c7" />
                    </radialGradient>

                    <!-- Anodized 3D Pillar Front Gradient -->
                    <linearGradient id="pillarFront3D" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stop-color="#818cf8" />
                      <stop offset="48%" stop-color="#6366f1" />
                      <stop offset="100%" stop-color="#4f46e5" />
                    </linearGradient>

                    <!-- Anodized 3D Wedge Front Gradient -->
                    <linearGradient id="wedgeFront3D" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stop-color="#22d3ee" />
                      <stop offset="52%" stop-color="#06b6d4" />
                      <stop offset="100%" stop-color="#0284c7" />
                    </linearGradient>

                    <!-- Theme-Reactive Ambient Radial Glows (Styled via CSS stop-color / stop-opacity for Safari + Chrome SVG) -->
                    <radialGradient id="stageGlowIndigo" cx="26%" cy="28%" r="58%">
                      <stop offset="0%" class="lab-stop-glow-indigo-start" />
                      <stop offset="58%" class="lab-stop-glow-indigo-mid" />
                      <stop offset="100%" class="lab-stop-glow-indigo-end" />
                    </radialGradient>

                    <radialGradient id="stageGlowCyan" cx="74%" cy="70%" r="58%">
                      <stop offset="0%" class="lab-stop-glow-cyan-start" />
                      <stop offset="58%" class="lab-stop-glow-cyan-mid" />
                      <stop offset="100%" class="lab-stop-glow-cyan-end" />
                    </radialGradient>

                    <radialGradient id="cursorHoloGlow" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" class="lab-stop-cursor-glow-start" />
                      <stop offset="55%" class="lab-stop-cursor-glow-mid" />
                      <stop offset="100%" class="lab-stop-cursor-glow-end" />
                    </radialGradient>

                    <!-- Continuous 3D Depth-Luminance Gradient across the Planetoid Orbital Ring (sin α = -1 back -> 0 tips -> +1 front) -->
                    <linearGradient
                      id="sphereOrbitRingGrad"
                      gradientUnits="userSpaceOnUse"
                      :x1="scene3D.sphere.ringGrad.x1"
                      :y1="scene3D.sphere.ringGrad.y1"
                      :x2="scene3D.sphere.ringGrad.x2"
                      :y2="scene3D.sphere.ringGrad.y2"
                    >
                      <stop offset="0%" class="lab-stop-orbit-0" />
                      <stop offset="30%" class="lab-stop-orbit-1" />
                      <stop offset="50%" class="lab-stop-orbit-2" />
                      <stop offset="75%" class="lab-stop-orbit-3" />
                      <stop offset="100%" class="lab-stop-orbit-4" />
                    </linearGradient>
                  </defs>

                  <!-- Outer Holographic / Architectural Blueprint Stage Backdrop -->
                  <rect
                    :x="deviceViewport === 'mobile' ? -1.2 : -25.2"
                    :y="deviceViewport === 'mobile' ? -1.2 : -10.2"
                    :width="deviceViewport === 'mobile' ? 34.4 : 82.4"
                    :height="deviceViewport === 'mobile' ? 34.4 : 52.4"
                    rx="4.5"
                    :fill="silhouetteMode ? '#09090b' : 'var(--nano-lab-stage-bg)'"
                    :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-stage-border)'"
                    stroke-width="0.35"
                  />
                  <g v-if="!silhouetteMode" pointer-events="none">
                    <ellipse cx="6" cy="9" rx="31" ry="22" fill="url(#stageGlowIndigo)" />
                    <ellipse cx="26" cy="23" rx="31" ry="22" fill="url(#stageGlowCyan)" />
                  </g>

                  <!-- Subtle Architectural Drafting Grid Axes on Stage -->
                  <g
                    v-if="showGoldenGrid && !silhouetteMode"
                    stroke="var(--nano-lab-grid-stroke)"
                    stroke-width="0.16"
                    stroke-dasharray="0.7 0.7"
                    pointer-events="none"
                  >
                    <line
                      :x1="deviceViewport === 'mobile' ? -0.5 : -24.2"
                      y1="16"
                      :x2="deviceViewport === 'mobile' ? 32.5 : 56.2"
                      y2="16"
                    />
                    <line
                      x1="16"
                      :y1="deviceViewport === 'mobile' ? -0.5 : -9.2"
                      x2="16"
                      :y2="deviceViewport === 'mobile' ? 32.5 : 41.2"
                    />
                  </g>

                  <!-- 3D Orbital Halo Ring around (16, 16, 0) -->
                  <polyline
                    v-if="showMathArtifacts"
                    :points="scene3D.orbitRingPoints"
                    fill="none"
                    :stroke="silhouetteMode ? 'rgba(255, 255, 255, 0.35)' : 'var(--nano-lab-orbit-ring-stroke)'"
                    stroke-width="0.24"
                    stroke-dasharray="0.8 0.55"
                  />

                  <!-- 3D Orbiting Math.* Formula Micro-Satellites (Behind Z < 0) -->
                  <g v-if="showMathArtifacts">
                    <g
                      v-for="tok in scene3D.orbitTokens.filter((t) => t.z < 0)"
                      :key="tok.id"
                      :transform="`translate(${tok.x}, ${tok.y}) scale(${tok.scale})`"
                      :opacity="tok.opacity"
                    >
                      <polygon
                        :points="tok.polygonPoints"
                        :fill="silhouetteMode ? '#ffffff' : tok.color"
                        :stroke="silhouetteMode ? '#09090b' : 'var(--nano-lab-token-stroke)'"
                        stroke-width="0.08"
                        stroke-linejoin="round"
                      />
                      <text
                        v-if="deviceViewport !== 'mobile'"
                        x="0.7"
                        y="0.35"
                        :fill="silhouetteMode ? '#ffffff' : tok.color"
                        font-size="1.25"
                        font-weight="700"
                        font-family="ui-monospace, SFMono-Regular, monospace"
                      >
                        {{ tok.text }}
                      </text>
                    </g>
                  </g>

                  <!-- LAYER 1 (BACK Z < 0): FLOATING 3D MATH.* CARDS OCCLUDED BEHIND SOLIDS -->
                  <g v-if="showMathArtifacts && deviceViewport !== 'mobile'">
                    <g
                      v-for="art in scene3D.backArtifacts"
                      :key="art.id"
                      :opacity="art.opacity"
                    >
                      <line
                        :x1="art.x"
                        :y1="art.y"
                        :x2="art.anchorX"
                        :y2="art.anchorY"
                        :stroke="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                        stroke-width="0.2"
                        stroke-dasharray="0.45 0.45"
                        opacity="0.65"
                      />
                      <g :transform="`translate(${art.x}, ${art.y}) scale(${art.scale * 0.34})`">
                        <rect
                          x="-29"
                          y="-12.5"
                          width="58"
                          height="25"
                          rx="2.8"
                          :fill="silhouetteMode ? '#09090b' : art.isLocked ? 'var(--nano-lab-card-bg-locked)' : 'var(--nano-lab-card-bg-back)'"
                          :stroke="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                          stroke-width="0.75"
                        />
                        <text
                          x="-26"
                          y="-7.2"
                          :fill="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                          font-size="3.1"
                          font-weight="800"
                          font-family="ui-monospace, SFMono-Regular, monospace"
                        >
                          {{ getArtifactTag(art) }}
                        </text>
                        <g
                          :fill="silhouetteMode ? '#d4d4d8' : art.isLocked ? 'var(--nano-lab-accent-locked)' : 'var(--nano-lab-card-text-muted)'"
                          font-size="2.7"
                          font-weight="700"
                          font-family="ui-monospace, SFMono-Regular, monospace"
                        >
                          <text :x="art.deltaParts.leftX" y="-7.2" text-anchor="end">
                            {{ art.deltaParts.left }}
                          </text>
                          <text :x="art.deltaParts.eqX" y="-7.2" text-anchor="middle">
                            {{ art.deltaParts.eq }}
                          </text>
                          <text :x="art.deltaParts.rightX" y="-7.2" text-anchor="start">
                            {{ art.deltaParts.right }}
                          </text>
                        </g>
                        <text
                          x="-26"
                          y="-2.4"
                          :fill="silhouetteMode ? '#ffffff' : 'var(--nano-lab-card-text-expr)'"
                          :font-size="art.exprFontSize || 2.7"
                          v-fit-text="{ maxWidth: 51.2, minSize: 1.5, maxSize: 2.7, step: 0.05 }"
                          font-weight="700"
                          font-family="ui-monospace, SFMono-Regular, monospace"
                        >
                          {{ art.expr }}
                        </text>
                        <g transform="translate(-26, 0.2)">
                          <rect
                            x="0"
                            y="0"
                            width="32"
                            height="10"
                            rx="1.2"
                            :fill="silhouetteMode ? '#09090b' : 'var(--nano-lab-minichart-bg)'"
                            :stroke="silhouetteMode ? 'rgba(255, 255, 255, 0.35)' : 'var(--nano-lab-minichart-border)'"
                            stroke-width="0.35"
                          />
                          <g transform="scale(0.71, 0.74)">
                            <polygon
                              :points="art.areaPoints"
                              :fill="silhouetteMode ? 'rgba(255, 255, 255, 0.14)' : art.isLocked ? 'var(--nano-lab-minichart-area-locked)' : 'var(--nano-lab-minichart-area)'"
                            />
                            <rect
                              v-for="(bar, bIdx) in art.bars"
                              :key="`b-back-${bIdx}`"
                              :x="bar.x"
                              :y="bar.y"
                              :width="bar.w"
                              :height="bar.h"
                              rx="0.6"
                              :fill="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                              opacity="0.28"
                            />
                            <polyline
                              :points="art.secondaryPoints"
                              fill="none"
                              :stroke="silhouetteMode ? 'rgba(255, 255, 255, 0.45)' : 'var(--nano-lab-wave-secondary)'"
                              stroke-width="0.7"
                              stroke-dasharray="1.2 1.2"
                            />
                            <polyline
                              :points="art.sparklinePoints"
                              fill="none"
                              :stroke="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                              stroke-width="1.2"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            />
                            <circle
                              :cx="art.cursorPoint.x"
                              :cy="art.cursorPoint.y"
                              r="1.45"
                              :fill="silhouetteMode ? '#09090b' : 'var(--nano-lab-point-fill)'"
                              :stroke="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                              stroke-width="0.8"
                            />
                          </g>
                        </g>
                        <g
                          :fill="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : 'var(--nano-lab-card-text-primary)'"
                          font-size="2.7"
                          font-weight="800"
                          font-family="ui-monospace, SFMono-Regular, monospace"
                        >
                          <text :x="art.readoutParts.leftX" y="6.8" text-anchor="end">
                            {{ art.readoutParts.left }}
                          </text>
                          <text :x="art.readoutParts.eqX" y="6.8" text-anchor="middle">
                            {{ art.readoutParts.eq }}
                          </text>
                          <text :x="art.readoutParts.rightX" y="6.8" text-anchor="start">
                            {{ art.readoutParts.right }}
                          </text>
                        </g>
                      </g>
                    </g>
                  </g>

                  <!-- LAYER 2 (MIDDLE): Central 32x32 Bauhaus Tile Frame & Solid 3D N-Sculpture -->
                  <rect
                    x="0.8"
                    y="0.8"
                    width="30.4"
                    height="30.4"
                    rx="7.2"
                    :fill="silhouetteMode ? '#09090b' : 'var(--nano-lab-tile-fill)'"
                    :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-tile-stroke)'"
                    stroke-width="0.45"
                  />

                  <!-- Orthographic Laser Rays from 3D Solids to 2D Shadow Plane + N-Bridge Axis -->
                  <g
                    v-if="showLaserRays && !scene3D.isOrthographicLock"
                    :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-accent-emerald)'"
                    stroke-width="0.24"
                    stroke-dasharray="0.55 0.55"
                    opacity="0.72"
                  >
                    <!-- 3D Structural N-Struts connecting [□ Pillar] <-> [△ Wedge] <-> [○ Sphere] -->
                    <line
                      :x1="nSculpture3D.bridgeTopA.x"
                      :y1="nSculpture3D.bridgeTopA.y"
                      :x2="nSculpture3D.bridgeTopB.x"
                      :y2="nSculpture3D.bridgeTopB.y"
                      :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-accent-indigo)'"
                    />
                    <line
                      :x1="nSculpture3D.bridgeLowA.x"
                      :y1="nSculpture3D.bridgeLowA.y"
                      :x2="nSculpture3D.bridgeLowB.x"
                      :y2="nSculpture3D.bridgeLowB.y"
                      :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-accent-sky)'"
                    />
                    <line
                      :x1="nSculpture3D.sphereAxisA.x"
                      :y1="nSculpture3D.sphereAxisA.y"
                      :x2="nSculpture3D.sphereAxisB.x"
                      :y2="nSculpture3D.sphereAxisB.y"
                    />
                  </g>

                  <!-- D3-3D Unified Scene-Graph Painter's Algorithm: Depth-Sorted [Floor, ○ Sphere, △ Wedge, □ Pillar] -->
                  <template v-for="primId in scene3D.sceneRenderOrder" :key="primId">
                    <!-- 0. [Floor] 3D Architectural Stage Platform Floor (Underneath for θ <= 0°, On Top of N-legs for θ > 0°) -->
                    <polygon
                      v-if="primId === 'floor' && !scene3D.isOrthographicLock"
                      :points="nSculpture3D.floorPoints"
                      :fill="
                        silhouetteMode
                          ? 'rgba(9, 9, 11, 0.82)'
                          : scene3D.floorOccludesSolids
                            ? 'var(--nano-lab-floor-fill-occluding)'
                            : 'var(--nano-lab-floor-fill)'
                      "
                      :stroke="
                        silhouetteMode
                          ? 'rgba(255, 255, 255, 0.45)'
                          : scene3D.floorOccludesSolids
                            ? 'var(--nano-lab-floor-stroke-occluding)'
                            : 'var(--nano-lab-floor-stroke)'
                      "
                      :stroke-width="scene3D.floorOccludesSolids ? '0.28' : '0.22'"
                      stroke-dasharray="0.6 0.4"
                    />

                    <!-- 1. [□] Solid Watertight 3D Golden Pillar (z = -4*phi^-1, Backface-Culled Opaque Sides) -->
                    <g
                      v-else-if="primId === 'pillar'"
                      :class="{ 'vec-pulse': activePulseConcept === 'PHI' && activePulseStep === 1 }"
                    >
                      <polygon
                        v-for="(s, idx) in scene3D.prismBox.visibleSides"
                        :key="`p-vis-${idx}`"
                        :points="s.points"
                        :fill="getPillarSideFill(s.shade)"
                        :stroke="getPillarSideFill(Math.min(0.95, s.shade + 0.12))"
                        stroke-width="0.18"
                        stroke-linejoin="round"
                      />
                      <polygon
                        :points="scene3D.prismBox.frontPoints"
                        :fill="silhouetteMode ? '#ffffff' : 'url(#pillarFront3D)'"
                        :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-pillar-rim)'"
                        stroke-width="0.22"
                        stroke-linejoin="round"
                      />
                    </g>

                    <!-- 2. [△] Solid Watertight 3D Golden Wedge Triangle (z = 0, Backface-Culled Opaque Sides) -->
                    <g
                      v-else-if="primId === 'wedge'"
                      :class="{ 'vec-pulse': activePulseConcept === 'PHI' && activePulseStep === 2 }"
                    >
                      <polygon
                        v-for="(s, idx) in scene3D.wedgeTri.visibleSides"
                        :key="`t-vis-${idx}`"
                        :points="s.points"
                        :fill="getWedgeSideFill(s.shade)"
                        :stroke="getWedgeSideFill(Math.min(0.95, s.shade + 0.12))"
                        stroke-width="0.18"
                        stroke-linejoin="round"
                      />
                      <polygon
                        :points="scene3D.wedgeTri.frontPoints"
                        :fill="silhouetteMode ? '#ffffff' : 'url(#wedgeFront3D)'"
                        :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-wedge-rim)'"
                        stroke-width="0.22"
                        stroke-linejoin="round"
                      />
                    </g>

                    <!-- 3. [○] 3D Volumetric Quantum Sphere (z = +4*phi^-1) with Depth-Split Orbital Ring & Rotating Polygon Planetoids -->
                    <g
                      v-else-if="primId === 'sphere'"
                      :class="{ 'vec-pulse': activePulseConcept === 'PHI' && activePulseStep === 3 }"
                    >
                      <!-- 3a. BACK ARC OF ORBITAL RING (z < sphere.z — Occluded behind the upper half of the Sphere, smooth C1 gradient) -->
                      <polyline
                        v-if="!scene3D.isOrthographicLock"
                        :points="scene3D.sphere.backRingPoints"
                        fill="none"
                        :stroke="silhouetteMode ? 'rgba(255, 255, 255, 0.45)' : 'url(#sphereOrbitRingGrad)'"
                        stroke-width="0.22"
                        stroke-linecap="butt"
                        stroke-linejoin="round"
                      />

                      <!-- 3b. BACK PLANETOIDS (z < sphere.z — Irregular rotating polygons passing behind the Sphere) -->
                      <template v-if="!scene3D.isOrthographicLock">
                        <g
                          v-for="pl in scene3D.sphere.backPlanetoids"
                          :key="pl.id"
                          :opacity="pl.opacity"
                        >
                          <polygon
                            :points="pl.outerPoints"
                            :fill="silhouetteMode ? '#d4d4d8' : pl.color"
                            :stroke="silhouetteMode ? pl.rimStroke : 'var(--nano-lab-planetoid-rim)'"
                            stroke-width="0.08"
                            stroke-linejoin="round"
                          />
                          <polygon
                            :points="pl.facetPoints"
                            :fill="silhouetteMode ? '#ffffff' : pl.highlight"
                            :opacity="pl.facetOpacity"
                          />
                        </g>
                      </template>

                      <!-- 3c. THE QUANTUM SPHERE BODY (z = sphere.z) -->
                      <circle
                        :cx="scene3D.sphere.x"
                        :cy="scene3D.sphere.y"
                        :r="scene3D.sphere.r"
                        :fill="silhouetteMode ? '#ffffff' : 'url(#labSphere3D)'"
                        :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-sphere-rim)'"
                        stroke-width="0.2"
                      />

                      <!-- 3d. FRONT/LOWER ARC OF ORBITAL RING (z >= sphere.z — Wraps IN FRONT OF the Sphere, seamless C1 gradient join) -->
                      <polyline
                        v-if="!scene3D.isOrthographicLock"
                        :points="scene3D.sphere.frontRingPoints"
                        fill="none"
                        :stroke="silhouetteMode ? 'rgba(255, 255, 255, 0.72)' : 'url(#sphereOrbitRingGrad)'"
                        stroke-width="0.22"
                        stroke-linecap="butt"
                        stroke-linejoin="round"
                      />

                      <!-- 3e. FRONT PLANETOIDS (z >= sphere.z — Irregular rotating polygons transiting IN FRONT OF the Sphere!) -->
                      <template v-if="!scene3D.isOrthographicLock">
                        <g
                          v-for="pl in scene3D.sphere.frontPlanetoids"
                          :key="pl.id"
                          :opacity="pl.opacity"
                        >
                          <polygon
                            :points="pl.outerPoints"
                            :fill="silhouetteMode ? '#ffffff' : pl.color"
                            :stroke="silhouetteMode ? pl.rimStroke : 'var(--nano-lab-planetoid-rim)'"
                            stroke-width="0.08"
                            stroke-linejoin="round"
                          />
                          <polygon
                            :points="pl.facetPoints"
                            :fill="silhouetteMode ? '#f4f4f5' : pl.highlight"
                            :opacity="pl.facetOpacity"
                          />
                        </g>
                      </template>
                    </g>
                  </template>

                  <!-- INTERACTIVE CURSOR HOLOGRAPHIC FIELD (No Dragging Needed — Responds to Mouse Hover/Move!) -->
                  <g
                    v-if="cursorField.presence > 0.02"
                    class="cursor-holo-field"
                    :opacity="Math.min(1, cursorField.presence * 1.15)"
                  >
                    <!-- Magnetic Field Filaments linking Cursor -> [□ Pillar], [△ Wedge], [○ Sphere] -->
                    <line
                      :x1="cursorField.x"
                      :y1="cursorField.y"
                      :x2="scene3D.primitiveCenters.pillar.x"
                      :y2="scene3D.primitiveCenters.pillar.y"
                      :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-accent-indigo)'"
                      stroke-width="0.2"
                      stroke-dasharray="0.55 0.45"
                      opacity="0.68"
                    />
                    <line
                      :x1="cursorField.x"
                      :y1="cursorField.y"
                      :x2="scene3D.primitiveCenters.wedge.x"
                      :y2="scene3D.primitiveCenters.wedge.y"
                      :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-accent-sky)'"
                      stroke-width="0.2"
                      stroke-dasharray="0.55 0.45"
                      opacity="0.68"
                    />
                    <line
                      :x1="cursorField.x"
                      :y1="cursorField.y"
                      :x2="scene3D.primitiveCenters.sphere.x"
                      :y2="scene3D.primitiveCenters.sphere.y"
                      :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-accent-emerald)'"
                      stroke-width="0.2"
                      stroke-dasharray="0.55 0.45"
                      opacity="0.68"
                    />

                    <!-- Golden Stardust Wave Trail -->
                    <circle
                      v-for="(pt, tIdx) in cursorTrail"
                      :key="`ct-${pt.id}`"
                      :cx="pt.x"
                      :cy="pt.y"
                      :r="Math.max(0.18, pt.r * (1 - tIdx * 0.13))"
                      :fill="
                        silhouetteMode
                          ? '#ffffff'
                          : tIdx % 2 === 0
                            ? 'var(--nano-lab-accent-sky)'
                            : 'var(--nano-lab-accent-violet)'
                      "
                      :opacity="Math.max(0.12, 0.62 - tIdx * 0.08)"
                    />

                    <!-- Concentric Golden-Ratio Phase Rings (r, r·φ, r·φ²) -->
                    <circle
                      v-if="!silhouetteMode"
                      :cx="cursorField.x"
                      :cy="cursorField.y"
                      :r="cursorField.rPhi2 * 1.45"
                      fill="url(#cursorHoloGlow)"
                    />
                    <circle
                      :cx="cursorField.x"
                      :cy="cursorField.y"
                      :r="cursorField.rPhi2"
                      fill="none"
                      :stroke="silhouetteMode ? 'rgba(255, 255, 255, 0.45)' : 'var(--nano-lab-cursor-ring-outer)'"
                      stroke-width="0.18"
                      stroke-dasharray="0.65 0.45"
                    />
                    <circle
                      :cx="cursorField.x"
                      :cy="cursorField.y"
                      :r="cursorField.rPhi"
                      fill="none"
                      :stroke="silhouetteMode ? 'rgba(255, 255, 255, 0.72)' : 'var(--nano-lab-cursor-ring-mid)'"
                      stroke-width="0.22"
                    />
                    <circle
                      :cx="cursorField.x"
                      :cy="cursorField.y"
                      :r="cursorField.rInner"
                      :fill="silhouetteMode ? 'rgba(255, 255, 255, 0.14)' : 'var(--nano-lab-cursor-ring-fill)'"
                      :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-accent-sky)'"
                      stroke-width="0.26"
                    />
                    <circle
                      :cx="cursorField.x"
                      :cy="cursorField.y"
                      r="0.36"
                      :fill="silhouetteMode ? '#ffffff' : 'var(--nano-lab-point-fill)'"
                    />
                    <text
                      v-if="deviceViewport !== 'mobile'"
                      :x="cursorField.x"
                      :y="cursorField.y - cursorField.rPhi2 - 0.75"
                      text-anchor="middle"
                      :fill="silhouetteMode ? '#ffffff' : 'var(--nano-lab-accent-sky)'"
                      font-size="1.22"
                      font-weight="800"
                      font-family="ui-monospace, SFMono-Regular, monospace"
                    >
                      Δψ={{ cursorField.cursorYawDelta >= 0 ? `+${cursorField.cursorYawDelta.toFixed(1)}` : cursorField.cursorYawDelta.toFixed(1) }}° · Δθ={{ cursorField.cursorPitchDelta >= 0 ? `+${cursorField.cursorPitchDelta.toFixed(1)}` : cursorField.cursorPitchDelta.toFixed(1) }}°
                    </text>
                  </g>

                  <!-- LAYER 3 (FRONT Z >= 0): FLOATING 3D HOLOGRAPHIC MATH.* CARDS & SATELLITES IN FOREGROUND -->
                  <g v-if="showMathArtifacts">
                    <g
                      v-for="tok in scene3D.orbitTokens.filter((t) => t.z >= 0)"
                      :key="tok.id"
                      :transform="`translate(${tok.x}, ${tok.y}) scale(${tok.scale})`"
                      :opacity="tok.opacity"
                    >
                      <polygon
                        :points="tok.polygonPoints"
                        :fill="silhouetteMode ? '#ffffff' : tok.color"
                        :stroke="silhouetteMode ? '#09090b' : 'var(--nano-lab-token-stroke)'"
                        stroke-width="0.09"
                        stroke-linejoin="round"
                      />
                      <text
                        v-if="deviceViewport !== 'mobile'"
                        x="0.75"
                        y="0.38"
                        :fill="silhouetteMode ? '#ffffff' : tok.color"
                        font-size="1.3"
                        font-weight="800"
                        font-family="ui-monospace, SFMono-Regular, monospace"
                      >
                        {{ tok.text }}
                      </text>
                    </g>

                    <g v-if="deviceViewport !== 'mobile'">
                      <g
                        v-for="art in scene3D.frontArtifacts"
                        :key="art.id"
                        :opacity="art.opacity"
                      >
                        <line
                          :x1="art.x"
                          :y1="art.y"
                          :x2="art.anchorX"
                          :y2="art.anchorY"
                          :stroke="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                          stroke-width="0.22"
                          stroke-dasharray="0.45 0.45"
                          opacity="0.85"
                        />
                        <circle
                          :cx="art.anchorX"
                          :cy="art.anchorY"
                          r="0.45"
                          :fill="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                        />

                        <g :transform="`translate(${art.x}, ${art.y}) scale(${art.scale * 0.34})`">
                          <rect
                            x="-29"
                            y="-12.5"
                            width="58"
                            height="25"
                            rx="2.8"
                            :fill="silhouetteMode ? '#09090b' : art.isLocked ? 'var(--nano-lab-card-bg-locked)' : 'var(--nano-lab-card-bg-front)'"
                            :stroke="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                            stroke-width="0.88"
                          />
                          <text
                            x="-26"
                            y="-7.2"
                            :fill="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                            font-size="3.1"
                            font-weight="800"
                            font-family="ui-monospace, SFMono-Regular, monospace"
                          >
                            {{ getArtifactTag(art) }}
                          </text>
                          <g
                            :fill="silhouetteMode ? '#d4d4d8' : art.isLocked ? 'var(--nano-lab-accent-locked)' : 'var(--nano-lab-card-text-muted)'"
                            font-size="2.7"
                            font-weight="700"
                            font-family="ui-monospace, SFMono-Regular, monospace"
                          >
                            <text :x="art.deltaParts.leftX" y="-7.2" text-anchor="end">
                              {{ art.deltaParts.left }}
                            </text>
                            <text :x="art.deltaParts.eqX" y="-7.2" text-anchor="middle">
                              {{ art.deltaParts.eq }}
                            </text>
                            <text :x="art.deltaParts.rightX" y="-7.2" text-anchor="start">
                              {{ art.deltaParts.right }}
                            </text>
                          </g>
                          <text
                            x="-26"
                            y="-2.4"
                            :fill="silhouetteMode ? '#ffffff' : 'var(--nano-lab-card-text-expr)'"
                            :font-size="art.exprFontSize || 2.75"
                            v-fit-text="{ maxWidth: 51.2, minSize: 1.5, maxSize: 2.75, step: 0.05 }"
                            font-weight="700"
                            font-family="ui-monospace, SFMono-Regular, monospace"
                          >
                            {{ art.expr }}
                          </text>

                          <g transform="translate(-26, 0.2)">
                            <rect
                              x="0"
                              y="0"
                              width="32"
                              height="10"
                              rx="1.2"
                              :fill="silhouetteMode ? '#09090b' : 'var(--nano-lab-minichart-bg)'"
                              :stroke="silhouetteMode ? 'rgba(255, 255, 255, 0.35)' : 'var(--nano-lab-minichart-border)'"
                              stroke-width="0.35"
                            />
                            <g transform="scale(0.71, 0.74)">
                              <polygon
                                :points="art.areaPoints"
                                :fill="silhouetteMode ? 'rgba(255, 255, 255, 0.14)' : art.isLocked ? 'var(--nano-lab-minichart-area-locked)' : 'var(--nano-lab-minichart-area)'"
                              />
                              <rect
                                v-for="(bar, bIdx) in art.bars"
                                :key="`b-front-${bIdx}`"
                                :x="bar.x"
                                :y="bar.y"
                                :width="bar.w"
                                :height="bar.h"
                                rx="0.6"
                                :fill="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                                opacity="0.32"
                              />
                              <polyline
                                :points="art.secondaryPoints"
                                fill="none"
                                :stroke="silhouetteMode ? 'rgba(255, 255, 255, 0.45)' : 'var(--nano-lab-wave-secondary)'"
                                stroke-width="0.7"
                                stroke-dasharray="1.2 1.2"
                              />
                              <polyline
                                :points="art.sparklinePoints"
                                fill="none"
                                :stroke="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                                stroke-width="1.25"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                              />
                              <circle
                                :cx="art.cursorPoint.x"
                                :cy="art.cursorPoint.y"
                                r="1.5"
                                :fill="silhouetteMode ? '#09090b' : 'var(--nano-lab-point-fill)'"
                                :stroke="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                                stroke-width="0.85"
                              />
                            </g>
                          </g>

                          <g
                            :fill="silhouetteMode ? '#ffffff' : art.isLocked ? 'var(--nano-lab-accent-locked)' : 'var(--nano-lab-card-text-primary)'"
                            font-size="2.7"
                            font-weight="800"
                            font-family="ui-monospace, SFMono-Regular, monospace"
                          >
                            <text :x="art.readoutParts.leftX" y="6.8" text-anchor="end">
                              {{ art.readoutParts.left }}
                            </text>
                            <text :x="art.readoutParts.eqX" y="6.8" text-anchor="middle">
                              {{ art.readoutParts.eq }}
                            </text>
                            <text :x="art.readoutParts.rightX" y="6.8" text-anchor="start">
                              {{ art.readoutParts.right }}
                            </text>
                          </g>
                        </g>
                      </g>
                    </g>
                  </g>
                </svg>

                <!-- Mobile Picture-in-Picture (PiP) 2D Flat Shadow Overlay -->
                <div
                  v-if="deviceViewport === 'mobile'"
                  class="mobile-pip-shadow"
                  :class="{ 'is-locked': scene3D.isOrthographicLock, 'is-mono': silhouetteMode }"
                  @click.stop="animateToAngles(0, 0); triggerConceptDemo('PHI')"
                >
                  <svg viewBox="0 0 32 32" width="44" height="44">
                    <rect
                      x="1"
                      y="1"
                      width="30"
                      height="30"
                      rx="7"
                      :fill="silhouetteMode ? '#09090b' : 'var(--nano-lab-tile-fill)'"
                      :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-tile-stroke)'"
                      stroke-width="1"
                    />
                    <rect x="7" y="7" width="4.25" height="18" rx="0.9" :fill="silhouetteMode ? '#ffffff' : '#6366f1'" />
                    <polygon :points="BAUHAUS_PHI_2D_SPEC.triangle.svgPoints" :fill="silhouetteMode ? '#ffffff' : '#06b6d4'" />
                    <circle cx="22.55" cy="9.45" r="2.45" :fill="silhouetteMode ? '#ffffff' : 'url(#labSphere2D)'" :stroke="silhouetteMode ? 'none' : '#0284c7'" stroke-width="0.3" />
                  </svg>
                  <span class="pip-caption mono">2D 1:1</span>
                </div>
              </div>
            </div>

            <div v-if="deviceViewport !== 'mobile'" class="projection-arrow">
              <span class="arrow-math mono">π_XY(x,y,z) = (x,y)</span>
              <span class="arrow-glyph">⟶</span>
              <span class="arrow-caption">{{ t('logoLab.orthoShadowCaption') }}</span>
            </div>

            <!-- Right / Split: Exact 2D Shadow (The Official Flat Logo + Monte Carlo N-Field!) -->
            <div v-if="deviceViewport !== 'mobile'" class="stage-box" :class="{ 'is-exact-match': scene3D.isOrthographicLock }">
              <div class="stage-box-head">
                <span class="stage-tag">{{ t('logoLab.stage2dTag') }}</span>
                <span class="stage-coords mono">
                  {{
                    showMonteCarloOverlay
                      ? `MC: ${monteCarloState.totalHits}/${monteCarloState.totalShots} • N-Score=${(monteCarloState.nLegibilityScore * 100).toFixed(2)}%`
                      : `φ=${PHI.toFixed(3)} | φ⁻¹=${INV_PHI.toFixed(3)} | φ⁻²=${INV_PHI2.toFixed(3)} | φ⁻³=${INV_PHI3.toFixed(3)}`
                  }}
                </span>
              </div>

              <div class="stage-2d-canvas-wrap">
                <svg viewBox="0 0 32 32" width="216" height="216" class="stage-svg">
                <rect
                  x="1"
                  y="1"
                  width="30"
                  height="30"
                  rx="7.2"
                  :fill="silhouetteMode ? '#09090b' : 'var(--nano-lab-tile-fill)'"
                  :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-tile-stroke)'"
                  stroke-width="1"
                />

                <!-- Golden Ratio & Right-Stem N-Continuity Construction Guides -->
                <g
                  v-if="showGoldenGrid"
                  class="phi-guides"
                  :stroke="silhouetteMode ? 'rgba(255, 255, 255, 0.5)' : 'var(--nano-lab-accent-amber)'"
                  stroke-width="0.26"
                  stroke-dasharray="0.7 0.7"
                  opacity="0.72"
                >
                  <rect x="7" y="7" width="18" height="18" fill="none" />
                  <rect
                    x="20.75"
                    y="7"
                    width="4.25"
                    height="18"
                    :fill="silhouetteMode ? 'rgba(255, 255, 255, 0.06)' : 'var(--nano-lab-grid-corridor-fill)'"
                    :stroke="silhouetteMode ? 'rgba(255, 255, 255, 0.4)' : 'var(--nano-lab-accent-sky)'"
                    stroke-width="0.22"
                  />
                  <line x1="5" y1="13.875" x2="27" y2="13.875" />
                  <line x1="11.25" y1="5" x2="11.25" y2="27" />
                  <circle cx="22.55" cy="9.45" r="3.25" fill="none" />
                </g>

                <!-- 1. □ SQUARE/RECTANGLE PILLAR (<rect>) — Left Stem of 'N' -->
                <rect
                  x="7"
                  y="7"
                  width="4.25"
                  height="18"
                  rx="0.9"
                  :fill="silhouetteMode ? '#ffffff' : '#6366f1'"
                  :class="{ 'vec-pulse': activePulseConcept === 'PHI' && activePulseStep === 1 }"
                />

                <!-- 2. △ GOLDEN RIGHT TRIANGLE (<polygon>) — Diagonal + Lower-Right Foot of 'N' -->
                <polygon
                  :points="BAUHAUS_PHI_2D_SPEC.triangle.svgPoints"
                  :fill="silhouetteMode ? '#ffffff' : '#06b6d4'"
                  :class="{ 'vec-pulse': activePulseConcept === 'PHI' && activePulseStep === 2 }"
                />

                <!-- 3. ○ GOLDEN CIRCLE (<circle>) — Upper-Right Crown of 'N' -->
                <circle
                  cx="22.55"
                  cy="9.45"
                  r="2.45"
                  :fill="silhouetteMode ? '#ffffff' : 'url(#labSphere2D)'"
                  :stroke="silhouetteMode ? 'none' : 'rgba(2, 132, 199, 0.45)'"
                  stroke-width="0.28"
                  :class="{ 'vec-pulse': activePulseConcept === 'PHI' && activePulseStep === 3 }"
                />

                <!-- Monte Carlo Weyl-R2 Point-Shooting Overlay on the 2D 'N' Shadow -->
                <g v-if="showMonteCarloOverlay">
                  <circle
                    v-for="pt in monteCarloState.samples"
                    :key="`mc-${pt.id}`"
                    :cx="pt.x"
                    :cy="pt.y"
                    :r="pt.r"
                    :fill="silhouetteMode ? '#ffffff' : pt.color"
                  />
                </g>

                <!-- 2D Orthographic Cursor Shadow Ripple π_XY(x,y,z) -> (x,y) -->
                <g
                  v-if="cursorField.presence > 0.02"
                  :opacity="Math.min(0.9, cursorField.presence)"
                >
                  <circle
                    :cx="16 + cursorField.normX * 9.5"
                    :cy="16 + cursorField.normY * 9.5"
                    :r="1.15 + cursorField.energy * 0.65"
                    fill="none"
                    :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-accent-sky)'"
                    stroke-width="0.28"
                    stroke-dasharray="0.5 0.4"
                  />
                  <circle
                    :cx="16 + cursorField.normX * 9.5"
                    :cy="16 + cursorField.normY * 9.5"
                    r="0.35"
                    :fill="silhouetteMode ? '#ffffff' : 'var(--nano-lab-accent-sky)'"
                  />
                </g>
              </svg>
              </div>
            </div>
          </div>

          <!-- Mobile & Tablet Math.* Telemetry + Multi-Layer Nano-Charts Ribbon -->
          <div v-if="deviceViewport !== 'desktop'" class="mobile-math-ribbon">
            <div
              v-for="art in scene3D.floatingArtifacts"
              :key="`mob-${art.id}`"
              class="mobile-math-pill"
              :class="{ 'is-locked': art.isLocked }"
            >
              <div class="mob-pill-top">
                <span class="mob-pill-tag" :style="{ color: art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color }">{{ getArtifactTag(art) }}</span>
                <span class="mob-pill-delta mono">{{ art.delta }}</span>
              </div>
              <div class="mob-pill-expr mono">{{ art.expr }}</div>
              <svg viewBox="0 0 44 13" width="100%" height="26" class="mob-pill-chart">
                <polygon
                  :points="art.areaPoints"
                  :fill="art.isLocked ? 'var(--nano-lab-minichart-area-locked)' : 'var(--nano-lab-minichart-area)'"
                />
                <rect
                  v-for="(bar, bIdx) in art.bars"
                  :key="`mob-bar-${bIdx}`"
                  :x="bar.x"
                  :y="bar.y"
                  :width="bar.w"
                  :height="bar.h"
                  rx="0.6"
                  :fill="art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                  opacity="0.3"
                />
                <polyline
                  :points="art.secondaryPoints"
                  fill="none"
                  stroke="var(--nano-lab-wave-secondary)"
                  stroke-width="0.7"
                  stroke-dasharray="1.2 1.2"
                />
                <polyline
                  :points="art.sparklinePoints"
                  fill="none"
                  :stroke="art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                  stroke-width="1.2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
                <circle
                  :cx="art.cursorPoint.x"
                  :cy="art.cursorPoint.y"
                  r="1.4"
                  fill="var(--nano-lab-point-fill)"
                  :stroke="art.isLocked ? 'var(--nano-lab-accent-locked)' : art.color"
                  stroke-width="0.9"
                />
              </svg>
              <div class="mob-pill-readout mono">{{ art.readout }}</div>
            </div>
          </div>

          <!-- 3D Camera Controls + Monte Carlo Shooter + Live Warm Ambient Audio Telemetry -->
          <div class="stage-controls">
            <div class="Preset-btns">
              <button
                type="button"
                class="stage-btn is-primary"
                :class="{ 'is-converging-live': isConverging }"
                @click="runConvergenceOptimization()"
              >
                {{
                  isConverging
                    ? t('logoLab.btnConverging', { progress: convergenceProgress })
                    : t('logoLab.btnConverge')
                }}
              </button>
              <button
                type="button"
                class="stage-btn"
                :class="{ 'is-active-orbit': showMonteCarloOverlay }"
                @click="runMonteCarloShootingDemo()"
              >
                {{
                  isMonteCarloShooting
                    ? t('logoLab.btnMcShooting', { shots: monteCarloState.totalShots })
                    : t('logoLab.btnMcStart')
                }}
              </button>
              <button type="button" class="stage-btn" :class="{ 'is-active-orbit': isAutoOrbiting }" @click="toggleAutoOrbit()">
                {{ isAutoOrbiting ? t('logoLab.btnFlowActive') : t('logoLab.btnFlowResume') }}
              </button>
              <button type="button" class="stage-btn" @click="animateToAngles(0, 0); triggerConceptDemo('PHI')">
                {{ t('logoLab.btnShadow2d') }}
              </button>
              <button type="button" class="stage-btn" @click="animateToAngles(34, 22)">
                {{ t('logoLab.btnIso3d') }}
              </button>
              <button type="button" class="stage-btn" @click="animateToAngles(-42, 18)">
                {{ t('logoLab.btnParallaxZ') }}
              </button>
            </div>

            <!-- Live Warm Ambient Audio Telemetry Bar (Responds to Gentle Flow & Cursor Movement!) -->
            <div class="audio-telemetry-strip mono">
              <span>{{ t('logoLab.audioNote') }} <strong>{{ liveAudioTelemetry.noteName }}</strong></span>
              <span>{{ t('logoLab.audioPan') }} <strong>{{ liveAudioTelemetry.pan >= 0 ? `R +${liveAudioTelemetry.pan}` : `L ${liveAudioTelemetry.pan}` }}</strong></span>
              <span>{{ t('logoLab.audioLpf') }} <strong>{{ liveAudioTelemetry.cutoffHz }} Hz</strong></span>
              <span>{{ t('logoLab.audioAmbientChord') }} <strong>216 + 270 + 324 Hz (Just Maj9)</strong></span>
            </div>

            <div class="sliders-row">
              <div class="slider-item">
                <span class="mono">{{ t('logoLab.sliderYaw') }} {{ yawDeg.toFixed(1) }}°</span>
                <NanoSlider :model-value="yawDeg" :min="-65" :max="65" :step="0.1" size="sm" @update:model-value="onSliderYaw" />
              </div>
              <div class="slider-item">
                <span class="mono">{{ t('logoLab.sliderPitch') }} {{ pitchDeg.toFixed(1) }}°</span>
                <NanoSlider :model-value="pitchDeg" :min="-45" :max="45" :step="0.1" size="sm" @update:model-value="onSliderPitch" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Multi-Scale Preview + Alternatives (Hidden in Fullscreen Presentation for 100dvh Zero-Scroll) -->
      <div
        v-if="!isFullscreenPresentation"
        ref="conceptsGridRef"
        class="concepts-grid"
        role="radiogroup"
        :aria-label="t('logoLab.conceptsAria')"
        @focusin="isConceptsFocused = true"
        @focusout="onConceptsGridFocusOut"
      >
        <div
          v-for="(item, idx) in concepts"
          :key="item.id"
          :ref="(el) => { if (el) conceptCardRefs[idx] = el; }"
          tabindex="0"
          role="radio"
          :aria-checked="sharedBrandConcept === item.id"
          class="concept-card"
          :class="{
            'is-selected': sharedBrandConcept === item.id,
            'is-mono': silhouetteMode
          }"
          @focus="isConceptsFocused = true"
          @click="onConceptCardClick(item, idx, $event)"
        >
          <div class="concept-top">
            <span class="concept-badge">{{ item.badge }}</span>
            <span v-if="sharedBrandConcept === item.id" class="active-pill">{{ t('logoLab.activeInSidebar') }}</span>
          </div>

          <h4 class="concept-name">{{ item.title }}</h4>
          <p class="concept-desc">{{ item.desc }}</p>

          <div class="scales-row">
            <div
              v-for="sz in [
                { px: 84, label: '84×84 Hero' },
                { px: 40, label: '40×40 Sidebar' },
                { px: 16, label: '16×16 Favicon' }
              ]"
              :key="sz.px"
              class="scale-item"
            >
              <!-- CONCEPT PHI: □ + △ + ○ (Uniform inset border: zero corner thickening!) -->
              <svg
                v-if="item.id === 'PHI'"
                :width="sz.px"
                :height="sz.px"
                viewBox="0 0 32 32"
                fill="none"
                class="concept-svg"
              >
                <rect
                  x="1"
                  y="1"
                  width="30"
                  height="30"
                  rx="7.2"
                  :fill="silhouetteMode ? '#09090b' : 'var(--nano-lab-tile-fill)'"
                  :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-tile-stroke)'"
                  stroke-width="1"
                />
                <rect
                  x="7"
                  y="7"
                  width="4.25"
                  height="18"
                  rx="0.9"
                  :fill="silhouetteMode ? '#ffffff' : '#6366f1'"
                  :class="{ 'vec-pulse': activePulseConcept === 'PHI' && activePulseStep === 1 }"
                />
                <polygon
                  :points="BAUHAUS_PHI_2D_SPEC.triangle.svgPoints"
                  :fill="silhouetteMode ? '#ffffff' : '#06b6d4'"
                  :class="{ 'vec-pulse': activePulseConcept === 'PHI' && activePulseStep === 2 }"
                />
                <circle
                  cx="22.55"
                  cy="9.45"
                  r="2.45"
                  :fill="silhouetteMode ? '#ffffff' : 'url(#labSphere2D)'"
                  :stroke="silhouetteMode ? 'none' : 'rgba(2, 132, 199, 0.45)'"
                  stroke-width="0.28"
                  :class="{ 'vec-pulse': activePulseConcept === 'PHI' && activePulseStep === 3 }"
                />
              </svg>

              <!-- CONCEPT A: ISOMETRIC N-PRISM -->
              <svg
                v-else-if="item.id === 'A'"
                :width="sz.px"
                :height="sz.px"
                viewBox="0 0 32 32"
                fill="none"
                class="concept-svg"
              >
                <rect
                  x="1"
                  y="1"
                  width="30"
                  height="30"
                  rx="7.2"
                  :fill="silhouetteMode ? '#09090b' : 'var(--nano-lab-tile-fill)'"
                  :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-tile-stroke)'"
                  stroke-width="1"
                />
                <path
                  d="M6.5 9.8 L11.5 6.8 L11.5 22.8 L6.5 25.8 Z"
                  :fill="silhouetteMode ? '#ffffff' : '#6366f1'"
                  :class="{ 'vec-pulse': activePulseConcept === 'A' && activePulseStep === 1 }"
                />
                <path
                  d="M13.3 7.2 L18.7 16.6 L18.7 24.8 L13.3 15.4 Z"
                  :fill="silhouetteMode ? '#ffffff' : '#06b6d4'"
                  :class="{ 'vec-pulse': activePulseConcept === 'A' && activePulseStep === 2 }"
                />
                <path
                  d="M20.5 6.8 L25.5 9.8 L25.5 21.8 L20.5 18.8 Z"
                  :fill="silhouetteMode ? '#ffffff' : '#0284c7'"
                  :class="{ 'vec-pulse': activePulseConcept === 'A' && activePulseStep === 3 }"
                />
              </svg>

              <!-- CONCEPT C: DETACHED QUANTUM NODE -->
              <svg
                v-else
                :width="sz.px"
                :height="sz.px"
                viewBox="0 0 32 32"
                fill="none"
                class="concept-svg"
              >
                <rect
                  x="1"
                  y="1"
                  width="30"
                  height="30"
                  rx="7.2"
                  :fill="silhouetteMode ? '#09090b' : 'var(--nano-lab-tile-fill)'"
                  :stroke="silhouetteMode ? '#ffffff' : 'var(--nano-lab-tile-stroke)'"
                  stroke-width="1"
                />
                <rect
                  x="7"
                  y="7.2"
                  width="4.8"
                  height="17.6"
                  rx="2.4"
                  :fill="silhouetteMode ? '#ffffff' : '#6366f1'"
                  :class="{ 'vec-pulse': activePulseConcept === 'C' && activePulseStep === 1 }"
                />
                <path
                  d="M10.5 9.2 L22.2 22.8 V16.2"
                  :stroke="silhouetteMode ? '#ffffff' : '#06b6d4'"
                  stroke-width="4.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  :class="{ 'vec-pulse': activePulseConcept === 'C' && activePulseStep === 2 }"
                />
                <circle
                  cx="22.2"
                  cy="9.4"
                  r="3.1"
                  :fill="silhouetteMode ? '#ffffff' : 'url(#labSphere2D)'"
                  :stroke="silhouetteMode ? 'none' : 'rgba(2, 132, 199, 0.45)'"
                  stroke-width="0.28"
                  :class="{ 'vec-pulse': activePulseConcept === 'C' && activePulseStep === 3 }"
                />
              </svg>

              <span class="scale-label">{{ sz.label }}</span>
            </div>
          </div>

          <NanoCodeBlock :title="`nano-ui-${item.id.toLowerCase()}.nsd`" lang="nanosound" :code="item.nsd" />
        </div>
      </div>
    </section>
  </Teleport>
</template>

<style scoped>
/* SVG Gradient <stop> CSS Custom Property Bindings (Safari + Chromium Compatible) */
.lab-stop-glow-indigo-start {
  stop-color: var(--nano-lab-glow-indigo);
  stop-opacity: var(--nano-lab-glow-indigo-opacity);
}

.lab-stop-glow-indigo-mid {
  stop-color: var(--nano-lab-glow-indigo);
  stop-opacity: var(--nano-lab-glow-indigo-mid-opacity);
}

.lab-stop-glow-indigo-end {
  stop-color: var(--nano-lab-glow-indigo);
  stop-opacity: 0;
}

.lab-stop-glow-cyan-start {
  stop-color: var(--nano-lab-glow-cyan);
  stop-opacity: var(--nano-lab-glow-cyan-opacity);
}

.lab-stop-glow-cyan-mid {
  stop-color: var(--nano-lab-glow-cyan);
  stop-opacity: var(--nano-lab-glow-cyan-mid-opacity);
}

.lab-stop-glow-cyan-end {
  stop-color: var(--nano-lab-glow-cyan);
  stop-opacity: 0;
}

.lab-stop-cursor-glow-start {
  stop-color: var(--nano-lab-cursor-glow-inner);
  stop-opacity: var(--nano-lab-cursor-glow-inner-opacity);
}

.lab-stop-cursor-glow-mid {
  stop-color: var(--nano-lab-cursor-glow-mid);
  stop-opacity: var(--nano-lab-cursor-glow-mid-opacity);
}

.lab-stop-cursor-glow-end {
  stop-color: var(--nano-lab-cursor-glow-mid);
  stop-opacity: 0;
}

.lab-stop-orbit-0 {
  stop-color: var(--nano-lab-sphere-ring-0);
  stop-opacity: 0.22;
}

.lab-stop-orbit-1 {
  stop-color: var(--nano-lab-sphere-ring-1);
  stop-opacity: 0.38;
}

.lab-stop-orbit-2 {
  stop-color: var(--nano-lab-sphere-ring-2);
  stop-opacity: 0.56;
}

.lab-stop-orbit-3 {
  stop-color: var(--nano-lab-sphere-ring-3);
  stop-opacity: 0.72;
}

.lab-stop-orbit-4 {
  stop-color: var(--nano-lab-sphere-ring-4);
  stop-opacity: 0.88;
}

.logo-lab-card {
  background: var(--nano-bg-card);
  border: 1px solid var(--nano-border-card);
  border-radius: 16px;
  padding: 1.75rem;
  margin-top: 1.5rem;
  margin-bottom: 2.75rem;
  box-shadow: var(--nano-shadow-card);
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
}

.logo-lab-card.is-fullscreen-deck {
  position: fixed !important;
  inset: 0 !important;
  z-index: 99999 !important;
  margin: 0 !important;
  border-radius: 0 !important;
  border: none !important;
  box-sizing: border-box !important;
  width: 100vw !important;
  max-width: 100vw !important;
  height: 100dvh !important;
  max-height: 100dvh !important;
  padding: 12px 18px !important;
  overflow: hidden !important;
  display: flex;
  flex-direction: column;
  justify-content: stretch;
  align-items: stretch;
  background: var(--nano-bg-app);
}

.logo-lab-card.is-fullscreen-deck .device-viewport-frame {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  margin-bottom: 0;
}

.logo-lab-card.is-fullscreen-deck .device-viewport-frame.frame-desktop {
  width: 100% !important;
  max-width: none !important;
}

.logo-lab-card.is-fullscreen-deck .perfection-hud {
  flex-shrink: 0;
  margin-bottom: 8px;
}

.logo-lab-card.is-fullscreen-deck .projection-stage {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 16px;
}

.logo-lab-card.is-fullscreen-deck .stage-visuals {
  flex: 1;
  min-height: 0;
  width: 100%;
  flex-wrap: nowrap;
  align-items: stretch;
}

.logo-lab-card.is-fullscreen-deck .stage-box {
  flex: 1;
  min-height: 0;
  height: 100%;
}

.logo-lab-card.is-fullscreen-deck .stage-box-wide {
  flex: 1.75;
  min-height: 0;
  height: 100%;
}

.logo-lab-card.is-fullscreen-deck .stage-3d-canvas-wrap,
.logo-lab-card.is-fullscreen-deck .stage-2d-canvas-wrap {
  flex: 1;
  min-height: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.logo-lab-card.is-fullscreen-deck .stage-svg {
  width: 100% !important;
  height: 100% !important;
  max-width: 100% !important;
  max-height: 100% !important;
}

.logo-lab-card.is-fullscreen-deck .stage-controls {
  flex-shrink: 0;
  gap: 8px;
  padding-top: 8px;
}

.logo-lab-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 1.25rem;
}

.logo-lab-header.is-fullscreen-header {
  width: 100%;
  max-width: none !important;
  margin: 0 0 8px 0;
  flex-shrink: 0;
}

.header-actions-col {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.header-actions-col.is-fullscreen-bar {
  width: 100%;
  flex-direction: row-reverse;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.device-switcher-bar {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
  background: var(--nano-bg-muted);
  padding: 4px;
  border-radius: 10px;
  border: 1px solid var(--nano-border-card);
}

.device-pill {
  padding: 6px 11px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--nano-text-muted);
  font-size: 0.76rem;
  font-weight: 800;
  cursor: pointer;
}

.device-pill.is-active {
  background: var(--nano-bg-card-elevated);
  color: var(--nano-text-main);
  border-color: var(--nano-accent-primary, #6366f1);
}

.device-pill.is-fullscreen-btn {
  color: var(--nano-lab-accent-emerald);
  border-color: var(--nano-status-success-border);
  background: var(--nano-status-success-bg);
}

.device-pill.is-fullscreen-btn:hover {
  border-color: var(--nano-lab-accent-emerald);
}

.device-viewport-frame {
  width: 100%;
  margin: 0 auto 1.75rem auto;
  transition: max-width 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}

.device-viewport-frame.frame-tablet {
  max-width: 780px;
  border: 1.5px solid var(--nano-border-card);
  border-radius: 20px;
  padding: 16px;
  background: var(--nano-bg-muted);
  box-shadow: var(--nano-shadow-card);
}

.device-viewport-frame.frame-mobile {
  max-width: 400px;
  border: 2px solid var(--nano-border-card);
  border-radius: 28px;
  padding: 14px;
  background: var(--nano-bg-muted);
  box-shadow: var(--nano-shadow-card);
}

.lab-kicker {
  display: inline-block;
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--nano-state-active, #0284c7);
  margin-bottom: 4px;
}

.lab-title {
  margin: 0 0 6px 0;
  font-size: 1.25rem;
  font-weight: 800;
  color: var(--nano-text-main);
}

.lab-sub {
  margin: 0;
  font-size: 0.9rem;
  color: var(--nano-text-muted);
  max-width: 720px;
  line-height: 1.55;
}

.lab-toggles {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.silhouette-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 10px;
  background: var(--nano-bg-muted);
  border: 1px solid var(--nano-border-card);
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--nano-text-main);
  cursor: pointer;
  user-select: none;
}

.perfection-hud {
  background: var(--nano-bg-card-elevated);
  border: 1px solid var(--nano-border-card);
  border-radius: 12px;
  padding: 10px 14px;
  margin-bottom: 0.85rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  transition: border-color 0.2s ease, background-color 0.2s ease;
}

.perfection-hud.is-converged {
  border-color: var(--nano-lab-accent-emerald);
  background: var(--nano-status-success-bg);
}

.hud-main {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.hud-label {
  font-size: 0.74rem;
  font-weight: 800;
  color: var(--nano-text-main);
}

.hud-value {
  font-size: 0.82rem;
  font-weight: 800;
  color: var(--nano-state-active, #0284c7);
}

.perfection-hud.is-converged .hud-value {
  color: var(--nano-lab-accent-emerald);
}

.hud-badge {
  font-size: 0.7rem;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--nano-bg-muted);
  border: 1px solid var(--nano-border-card);
  color: var(--nano-text-muted);
}

.hud-badge.is-ok {
  background: var(--nano-status-success-bg);
  border-color: var(--nano-status-success-border);
  color: var(--nano-lab-accent-emerald);
}

.hud-submetrics {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 0.69rem;
  color: var(--nano-text-muted);
}

.projection-stage {
  background: var(--nano-bg-card-elevated);
  border: 1px solid var(--nano-border-card);
  border-radius: 14px;
  padding: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.stage-visuals {
  display: flex;
  align-items: stretch;
  justify-content: center;
  gap: 1.15rem;
  flex-wrap: wrap;
}

.stage-box {
  flex: 1;
  min-width: 220px;
  background: var(--nano-bg-muted);
  border: 1px solid var(--nano-border-subtle);
  border-radius: 12px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  overflow: visible;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.stage-box-wide {
  flex: 1.65;
  min-width: 280px;
}

.stage-3d-canvas-wrap,
.stage-2d-canvas-wrap {
  position: relative;
  z-index: 30;
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  overflow: visible !important;
}

.mobile-pip-shadow {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 35;
  background: var(--nano-lab-pip-bg);
  border: 1.5px solid var(--nano-lab-pip-border);
  border-radius: 10px;
  padding: 4px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  cursor: pointer;
  box-shadow: var(--nano-lab-pip-shadow);
}

.mobile-pip-shadow.is-locked {
  border-color: var(--nano-lab-accent-emerald);
}

.mobile-pip-shadow.is-mono {
  background: #09090b;
  border-color: #ffffff;
}

.pip-caption {
  font-size: 0.58rem;
  font-weight: 800;
  color: var(--nano-lab-accent-sky);
}

.mobile-pip-shadow.is-mono .pip-caption {
  color: #ffffff;
}

.mobile-math-ribbon {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.is-device-tablet .mobile-math-ribbon {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.mobile-math-pill {
  background: var(--nano-bg-muted);
  border: 1px solid var(--nano-border-card);
  border-radius: 10px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.mobile-math-pill.is-locked {
  border-color: var(--nano-lab-accent-emerald);
}

.mob-pill-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 4px;
  font-size: 0.66rem;
  font-weight: 800;
  white-space: nowrap;
}

.mob-pill-tag {
  overflow: hidden;
  text-overflow: ellipsis;
}

.mob-pill-delta {
  color: var(--nano-text-muted);
  flex-shrink: 0;
}

.mob-pill-expr {
  font-size: 0.65rem;
  color: var(--nano-text-main);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mob-pill-readout {
  font-size: 0.68rem;
  font-weight: 800;
  color: var(--nano-text-secondary);
  white-space: nowrap;
}

.stage-box.is-interactive-3d {
  cursor: grab;
  user-select: none;
  touch-action: pan-y;
}

.stage-box.is-interactive-3d.is-dragging {
  cursor: grabbing;
}

.stage-box.is-exact-match {
  border-color: var(--nano-lab-accent-emerald);
  box-shadow: 0 0 0 2px var(--nano-status-success-border);
}

.stage-box-head {
  position: relative;
  z-index: 1;
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.stage-tag {
  font-size: 0.7rem;
  font-weight: 800;
  color: var(--nano-text-main);
}

.stage-coords {
  font-size: 0.68rem;
  color: var(--nano-text-muted);
}

.projection-arrow {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  color: var(--nano-state-active, #0284c7);
}

.arrow-math {
  font-size: 0.7rem;
  font-weight: 700;
}

.arrow-glyph {
  font-size: 1.8rem;
  line-height: 1;
}

.arrow-caption {
  font-size: 0.68rem;
  color: var(--nano-text-muted);
}

.stage-controls {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--nano-border-subtle);
}

.Preset-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.is-device-mobile .Preset-btns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.is-device-mobile .Preset-btns .stage-btn.is-primary {
  grid-column: 1 / -1;
}

.stage-btn {
  padding: 8px 12px;
  border-radius: 9px;
  border: 1px solid var(--nano-border-card);
  background: var(--nano-bg-muted);
  color: var(--nano-text-main);
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
  text-align: center;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.stage-btn:hover {
  border-color: var(--nano-border-hover);
  background: var(--nano-bg-hover);
}

.stage-btn.is-primary {
  border-color: var(--nano-status-success-border);
  color: var(--nano-lab-accent-emerald);
  background: var(--nano-status-success-bg);
}

.stage-btn.is-primary:hover {
  border-color: var(--nano-lab-accent-emerald);
}

.stage-btn.is-primary.is-converging-live {
  border-color: var(--nano-lab-accent-emerald);
  background: var(--nano-status-success-bg);
  box-shadow: 0 0 0 2px var(--nano-status-success-border);
}

.stage-btn.is-active-orbit {
  border-color: var(--nano-accent-primary, #6366f1);
  color: var(--nano-accent-primary, #6366f1);
}

.audio-telemetry-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 9px;
  background: var(--nano-bg-muted);
  border: 1px solid var(--nano-border-subtle);
  font-size: 0.71rem;
  color: var(--nano-text-muted);
}

.audio-telemetry-strip strong {
  color: var(--nano-state-active, #0284c7);
}

.sliders-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 14px;
}

.slider-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 0.75rem;
  color: var(--nano-text-muted);
}

.concepts-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 1.35rem;
  padding-top: 0.25rem;
}

.concept-card {
  background: var(--nano-bg-card-elevated);
  border: 1px solid var(--nano-border-card);
  border-radius: 14px;
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.concept-card:focus-visible {
  outline: none;
  border-color: var(--nano-accent-primary, #6366f1);
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.34);
}

.concept-card.is-selected {
  border-color: var(--nano-accent-primary, #6366f1);
  box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.22);
}

.concept-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.concept-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  line-height: 1.25;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--nano-bg-muted);
  border: 1px solid var(--nano-border-card);
  color: var(--nano-text-secondary);
}

.active-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  line-height: 1.25;
  font-size: 0.7rem;
  font-weight: 700;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--nano-status-success-bg);
  color: var(--nano-lab-accent-emerald);
  border: 1px solid var(--nano-status-success-border);
}

.concept-name {
  margin: 0;
  font-size: 1.02rem;
  font-weight: 800;
  color: var(--nano-text-main);
}

.concept-desc {
  margin: 0;
  font-size: 0.81rem;
  line-height: 1.5;
  color: var(--nano-text-muted);
}

.scales-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-around;
  gap: 12px;
  padding: 14px 10px;
  border-radius: 10px;
  background: var(--nano-bg-muted);
  border: 1px solid var(--nano-border-subtle);
}

.scale-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.scale-label {
  font-size: 0.68rem;
  font-family: ui-monospace, SFMono-Regular, monospace;
  color: var(--nano-text-muted);
}

.concept-svg {
  display: block;
}

.stage-svg {
  position: relative;
  z-index: 30;
  max-width: 100%;
  height: auto;
  overflow: hidden;
  border-radius: 10px;
}

.stage-3d-canvas-wrap .stage-svg {
  box-shadow: var(--nano-lab-stage-shadow);
}

.mono {
  font-family: ui-monospace, SFMono-Regular, monospace;
}

.vec-pulse {
  filter: drop-shadow(0 0 5px var(--nano-lab-pulse-glow));
  transition: filter 0.08s ease;
}

@media (max-width: 767px) {
  .header-actions-col {
    align-items: flex-start;
  }
  .projection-arrow {
    display: none;
  }
}
</style>
