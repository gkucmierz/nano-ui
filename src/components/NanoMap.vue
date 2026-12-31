<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import NanoIcon from './NanoIcon.vue';
import {
  DEFAULT_MAP_LAYERS,
  getMapLayerById,
  resolveEffectiveMapLayers,
  buildVisibleTileGrid,
  projectRetainedTilesToViewport,
  latLonToWorldPixel,
  latLonToViewportPoint,
  viewportPointToLatLon,
  projectCoordsToNormMercator,
  computeMapScaleBar,
  computePolylineDistanceKm,
  computeFitBoundsView,
  evaluatePolylineCursor,
  normalizeGeoPoint,
  normalizeMapPolygons,
  clampLatitude,
  normalizeLongitude,
  normalizeBearing,
  shortestAngleDelta
} from '../utils/map-engine.js';
import {
  resolveViewportStorageConfig,
  sanitizeMapViewportPayload,
  createViewportStorageManager,
  MAP_VIEWPORT_DEBOUNCE_MS
} from '../utils/viewport-storage.js';
import { is, isCallable } from '../utils/type.js';

const props = defineProps({
  center: {
    type: [Array, Object],
    default: () => [50.2991, 18.6749]
  },
  zoom: {
    type: Number,
    default: 13
  },
  minZoom: {
    type: Number,
    default: 2
  },
  maxZoom: {
    type: Number,
    default: 19
  },
  bearing: {
    type: Number,
    default: 0
  },
  height: {
    type: [Number, String],
    default: 360
  },
  layers: {
    type: Array,
    default: () => DEFAULT_MAP_LAYERS
  },
  layer: {
    type: String,
    default: 'osm-dark'
  },
  tracks: {
    type: Array,
    default: () => []
  },
  polygons: {
    type: Array,
    default: () => []
  },
  geojson: {
    type: [Object, Array],
    default: null
  },
  markers: {
    type: Array,
    default: () => []
  },
  /**
   * Reactive GPS position — supports any of:
   * 1) Array tuple: `[lat, lon]`
   * 2) Object: `{ lat, lon }` / `{ lat, lng }` / `{ latitude, longitude }`
   * 3) Separate props: `:gps-lat` and `:gps-lon` (or `:lat` and `:lon`)
   * If omitted/null, clicking the Locate button requests `navigator.geolocation.getCurrentPosition()`.
   */
  gps: {
    type: [Array, Object],
    default: null
  },
  activePoint: {
    type: [Array, Object],
    default: null
  },
  gpsLat: {
    type: Number,
    default: null
  },
  gpsLon: {
    type: Number,
    default: null
  },
  lat: {
    type: Number,
    default: null
  },
  lon: {
    type: Number,
    default: null
  },
  followGps: {
    type: Boolean,
    default: false
  },
  showLayerPicker: {
    type: Boolean,
    default: true
  },
  showZoomControls: {
    type: Boolean,
    default: true
  },
  showScaleBar: {
    type: Boolean,
    default: true
  },
  showCompass: {
    type: Boolean,
    default: true
  },
  showLocateControl: {
    type: Boolean,
    default: true
  },
  enableLayerHotkeys: {
    type: Boolean,
    default: false
  },
  /**
   * Explicit fitBounds override:
   * - `true`: force fitting tracks/polygons/markers on mount (skips restoring saved viewport)
   * - `false`: never auto-fit bounds on mount
   * - `undefined` (default): restore saved viewport if `storageKey` has one; otherwise auto-fit tracks
   */
  fitBounds: {
    type: Boolean,
    default: undefined
  },
  /**
   * Viewport storage backend when `storageKey` is provided (`'ls' | 'ss' | 'none' | Boolean`).
   */
  storage: {
    type: [String, Boolean],
    default: 'ls'
  },
  /**
   * Optional host application prefix (e.g. `'dashboard-app'` -> `'DA_NU_<storageKey>'`).
   */
  appPrefix: {
    type: String,
    default: ''
  },
  /**
   * Optional storage key persisting `{ center, zoom, bearing, layerId }` (debounced 150ms).
   */
  storageKey: {
    type: String,
    default: ''
  },
  /**
   * When `true` and `corsProxyUrl` is empty, filters out tile layers that lack open CORS headers.
   */
  corsOnly: {
    type: Boolean,
    default: false
  },
  /**
   * Optional CORS proxy endpoint (e.g. `https://proxy.example.com/?url={url}`).
   * Applied only to layers flagged with `requiresCorsProxy: true`.
   */
  corsProxyUrl: {
    type: String,
    default: ''
  },
  /**
   * When `true` and `corsProxyUrl` is set, routes all tile layers through `corsProxyUrl`.
   */
  forceCorsProxy: {
    type: Boolean,
    default: false
  }
});

const emit = defineEmits([
  'update:center',
  'update:zoom',
  'update:bearing',
  'update:layer',
  'update:gps',
  'update:followGps',
  'viewport-change',
  'marker-click',
  'polygon-click',
  'map-click',
  'locate',
  'locate-error'
]);

const viewportRef = ref(null);
const layerMenuRef = ref(null);
const viewportWidth = ref(640);
const viewportHeight = ref(is(props.height, 'number') ? props.height : 360);

const initialCenterNorm = normalizeGeoPoint(props.center) || { lat: 50.2991, lon: 18.6749 };
const internalCenter = ref([initialCenterNorm.lat, initialCenterNorm.lon]);
const internalZoom = ref(Number(props.zoom) || 13);
const internalBearing = ref(Number(props.bearing) || 0);
const activeLayerId = ref(props.layer || 'osm-dark');
const isFollowing = ref(Boolean(props.followGps));
const showLayerDropdown = ref(false);
const isDragging = ref(false);
const isLocatingDevice = ref(false);
const deviceGpsPoint = ref(null);

let resizeObserver = null;
let dragState = null;

// Resolve GPS point from any supported prop shape (`gps`, `activePoint`, `gpsLat`+`gpsLon`, `lat`+`lon`), or fallback to acquired device GPS
const resolvedPropGps = computed(() => {
  return (
    normalizeGeoPoint(
      props.gps ?? props.activePoint,
      props.gpsLat ?? props.lat,
      props.gpsLon ?? props.lon
    ) || null
  );
});

const effectiveGpsPoint = computed(() => {
  return resolvedPropGps.value || deviceGpsPoint.value || null;
});

watch(
  () => props.center,
  (val) => {
    const norm = normalizeGeoPoint(val);
    if (norm) {
      internalCenter.value = [norm.lat, norm.lon];
    }
  },
  { deep: true }
);

watch(
  () => props.zoom,
  (val) => {
    if (Number.isFinite(Number(val))) {
      internalZoom.value = Math.max(props.minZoom, Math.min(props.maxZoom, Number(val)));
    }
  }
);

watch(
  () => props.bearing,
  (val) => {
    if (Number.isFinite(Number(val))) {
      internalBearing.value = Number(val);
    }
  }
);

watch(
  () => props.layer,
  (val) => {
    if (val) activeLayerId.value = val;
  }
);

watch(
  () => props.followGps,
  (val) => {
    isFollowing.value = Boolean(val);
    if (isFollowing.value && effectiveGpsPoint.value) {
      syncFollowCamera(effectiveGpsPoint.value);
    }
  }
);

watch(
  resolvedPropGps,
  (pt) => {
    if (isFollowing.value && pt) {
      syncFollowCamera(pt);
    }
  },
  { deep: true }
);

const effectiveLayers = computed(() => {
  return resolveEffectiveMapLayers(props.layers, {
    corsOnly: props.corsOnly,
    corsProxyUrl: props.corsProxyUrl
  });
});

watch(
  effectiveLayers,
  (list) => {
    if (!Array.isArray(list) || list.length === 0) return;
    if (!list.some((l) => l.id === activeLayerId.value)) {
      activeLayerId.value = list[0].id;
      emit('update:layer', activeLayerId.value);
    }
  },
  { immediate: true }
);

const currentLayerObj = computed(() => {
  return getMapLayerById(activeLayerId.value, effectiveLayers.value);
});

const normalizedTracks = computed(() => {
  return (props.tracks || []).map((t, idx) => {
    const pts = Array.isArray(t.points) ? t.points : [];
    const dist = Number.isFinite(t.distanceKm) ? t.distanceKm : computePolylineDistanceKm(pts);
    return {
      id: t.id || `track-${idx + 1}`,
      name: t.name || `Track ${idx + 1}`,
      color: t.color || '#e6bd4c',
      secondaryColor: t.secondaryColor || null,
      width: Number(t.width) || 5,
      opacity: Number.isFinite(t.opacity) ? t.opacity : 0.88,
      dashed: Boolean(t.dashed),
      progress: Number.isFinite(t.progress) ? t.progress : null,
      points: pts,
      mercatorPts: projectCoordsToNormMercator(pts),
      distanceKm: dist
    };
  });
});

const tileGrid = computed(() => {
  return buildVisibleTileGrid({
    centerLat: internalCenter.value[0],
    centerLon: internalCenter.value[1],
    zoom: internalZoom.value,
    width: viewportWidth.value,
    height: viewportHeight.value,
    layer: currentLayerObj.value,
    buffer: 1,
    corsProxyUrl: props.corsProxyUrl,
    forceCorsProxy: props.forceCorsProxy
  });
});

const MAX_RETAINED_TILES = 96;
const loadedTileUrls = ref(new Set());
const retainedTilePool = ref([]);

function markTileLoaded(tile) {
  if (!tile || !tile.url) return;
  if (!loadedTileUrls.value.has(tile.url)) {
    const nextUrls = new Set(loadedTileUrls.value);
    if (nextUrls.size >= 384) {
      const oldest = nextUrls.values().next().value;
      if (oldest !== undefined) nextUrls.delete(oldest);
    }
    nextUrls.add(tile.url);
    loadedTileUrls.value = nextUrls;
  }

  const pool = retainedTilePool.value;
  const existingIdx = pool.findIndex((item) => item.key === tile.key);
  const entry = {
    key: tile.key,
    layerId: tile.layerId || currentLayerObj.value?.id || 'tile',
    z: tile.z,
    x: tile.x,
    rawTx: Number.isFinite(tile.rawTx) ? tile.rawTx : tile.x,
    y: tile.y,
    url: tile.url
  };
  if (existingIdx !== -1) {
    const nextPool = pool.slice();
    nextPool.splice(existingIdx, 1);
    nextPool.push(entry);
    retainedTilePool.value = nextPool;
  } else {
    const nextPool = pool.length >= MAX_RETAINED_TILES ? pool.slice(pool.length - MAX_RETAINED_TILES + 1) : pool.slice();
    nextPool.push(entry);
    retainedTilePool.value = nextPool;
  }
}

const hasPendingViewportTiles = computed(() => {
  const known = loadedTileUrls.value;
  return tileGrid.value.tiles.some((t) => !known.has(t.url));
});

const retainedBackdropTiles = computed(() => {
  if (!hasPendingViewportTiles.value || retainedTilePool.value.length === 0) return [];
  return projectRetainedTilesToViewport(retainedTilePool.value, {
    centerLat: internalCenter.value[0],
    centerLon: internalCenter.value[1],
    zoom: internalZoom.value,
    width: viewportWidth.value,
    height: viewportHeight.value,
    layerId: currentLayerObj.value?.id || null,
    activeTileZoom: tileGrid.value.tileZoom
  });
});

const projectedTracks = computed(() => {
  const z = internalZoom.value;
  const w = viewportWidth.value;
  const h = viewportHeight.value;
  const halfW = w / 2;
  const halfH = h / 2;
  const worldScale = 256 * Math.pow(2, z);
  const centerWorld = latLonToWorldPixel(internalCenter.value[0], internalCenter.value[1], z, 256);
  const offsetX = halfW - centerWorld.x;
  const offsetY = halfH - centerWorld.y;
  const pad = Math.max(w, h) * 0.75 + 160;
  const minX = -pad;
  const maxX = w + pad;
  const minY = -pad;
  const maxY = h + pad;

  const projOpts = {
    centerLat: internalCenter.value[0],
    centerLon: internalCenter.value[1],
    zoom: z,
    width: w,
    height: h,
    bearing: 0
  };

  return normalizedTracks.value.map((track) => {
    const buf = track.mercatorPts;
    const screenPts = [];
    if (buf && buf.length >= 2) {
      let prevX = NaN;
      let prevY = NaN;
      let prevInside = false;
      for (let i = 0; i < buf.length; i += 2) {
        const x = buf[i] * worldScale + offsetX;
        const y = buf[i + 1] * worldScale + offsetY;
        const inside = x >= minX && x <= maxX && y >= minY && y <= maxY;
        if (inside || prevInside) {
          if (!prevInside && Number.isFinite(prevX)) {
            screenPts.push(`${prevX.toFixed(1)},${prevY.toFixed(1)}`);
          }
          if (!screenPts.length || Math.hypot(x - prevX, y - prevY) >= 0.75 || i === buf.length - 2) {
            screenPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
          }
        }
        prevX = x;
        prevY = y;
        prevInside = inside;
      }
    }

    let progressPointsStr = '';
    if (track.progress !== null && track.points.length > 1) {
      const evalState = evaluatePolylineCursor(track.points, track.progress);
      progressPointsStr = evalState.prefixPoints
        .map(([lat, lon]) => {
          const p = latLonToViewportPoint(lat, lon, projOpts);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' ');
    }

    return {
      ...track,
      pointsStr: screenPts.join(' '),
      progressPointsStr
    };
  });
});

const normalizedPolygons = computed(() => {
  return normalizeMapPolygons(props.polygons, props.geojson).map((poly) => ({
    ...poly,
    mercatorRings: poly.rings.map((ring) => projectCoordsToNormMercator(ring))
  }));
});

const projectedPolygons = computed(() => {
  const z = internalZoom.value;
  const w = viewportWidth.value;
  const h = viewportHeight.value;
  const worldScale = 256 * Math.pow(2, z);
  const centerWorld = latLonToWorldPixel(internalCenter.value[0], internalCenter.value[1], z, 256);
  const offsetX = w / 2 - centerWorld.x;
  const offsetY = h / 2 - centerWorld.y;

  return normalizedPolygons.value
    .map((poly) => {
      const pathParts = poly.mercatorRings
        .map((buf) => {
          if (!buf || buf.length < 6) return '';
          const pts = [];
          for (let i = 0; i < buf.length; i += 2) {
            const x = buf[i] * worldScale + offsetX;
            const y = buf[i + 1] * worldScale + offsetY;
            pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
          }
          return `M ${pts.join(' L ')} Z`;
        })
        .filter(Boolean);

      if (pathParts.length === 0) return null;
      return {
        ...poly,
        pathD: pathParts.join(' ')
      };
    })
    .filter(Boolean);
});

const projectedMarkers = computed(() => {
  const projOpts = {
    centerLat: internalCenter.value[0],
    centerLon: internalCenter.value[1],
    zoom: internalZoom.value,
    width: viewportWidth.value,
    height: viewportHeight.value,
    bearing: 0
  };

  return (props.markers || [])
    .map((m, idx) => {
      const norm = normalizeGeoPoint(m);
      if (!norm) return null;
      const p = latLonToViewportPoint(norm.lat, norm.lon, projOpts);
      return {
        ...m,
        id: m.id ?? `marker-${idx}`,
        x: Number(p.x.toFixed(2)),
        y: Number(p.y.toFixed(2)),
        color: m.color || '#e6bd4c',
        borderColor: m.borderColor || '#0b0f19',
        radius: Number(m.radius) || 4.5,
        label: m.label || m.title || ''
      };
    })
    .filter(Boolean);
});

const projectedGpsPoint = computed(() => {
  const pt = effectiveGpsPoint.value;
  if (!pt) return null;
  const p = latLonToViewportPoint(pt.lat, pt.lon, {
    centerLat: internalCenter.value[0],
    centerLon: internalCenter.value[1],
    zoom: internalZoom.value,
    width: viewportWidth.value,
    height: viewportHeight.value,
    bearing: 0
  });
  return {
    ...pt,
    x: Number(p.x.toFixed(2)),
    y: Number(p.y.toFixed(2)),
    color: pt.color || '#38bdf8',
    radius: Number(pt.radius) || 7.5
  };
});

const scaleBar = computed(() => {
  return computeMapScaleBar({
    lat: internalCenter.value[0],
    zoom: internalZoom.value,
    maxPixelWidth: 94,
    minPixelWidth: 44
  });
});

const stageHeightStyle = computed(() => {
  return is(props.height, 'number') ? `${props.height}px` : String(props.height);
});

const viewportStorageConfig = computed(() =>
  resolveViewportStorageConfig({
    storage: props.storage,
    storageKey: props.storageKey,
    appPrefix: props.appPrefix
  })
);

const resolvedStorageKey = computed(() => viewportStorageConfig.value.resolvedKey);
const resolvedStorageMode = computed(() => viewportStorageConfig.value.mode);

let hasMountedViewport = false;

const viewportStorageManager = createViewportStorageManager({
  getConfig: () => viewportStorageConfig.value,
  debounceMs: MAP_VIEWPORT_DEBOUNCE_MS
});

function buildViewportSnapshot() {
  return {
    center: [
      Number(internalCenter.value[0].toFixed(6)),
      Number(internalCenter.value[1].toFixed(6))
    ],
    zoom: Number(internalZoom.value.toFixed(2)),
    bearing: Number(internalBearing.value.toFixed(1)),
    layerId: activeLayerId.value
  };
}

function scheduleViewportSave() {
  if (!hasMountedViewport || !viewportStorageConfig.value.enabled) return;
  const snapshot = buildViewportSnapshot();
  viewportStorageManager.scheduleSave(snapshot);
  emit('viewport-change', {
    ...snapshot,
    mode: resolvedStorageMode.value,
    storageKey: resolvedStorageKey.value
  });
}

function saveViewportState() {
  if (!viewportStorageConfig.value.enabled) return false;
  return viewportStorageManager.writeNow(buildViewportSnapshot());
}

function loadViewportState() {
  if (!viewportStorageConfig.value.enabled) return false;
  const rawSaved = viewportStorageManager.readSaved();
  const validLayerIds = effectiveLayers.value.map((l) => l.id);
  const sanitized = sanitizeMapViewportPayload(rawSaved, {
    minZoom: props.minZoom,
    maxZoom: props.maxZoom,
    validLayerIds
  });
  if (!sanitized) return false;

  internalCenter.value = [...sanitized.center];
  emit('update:center', [...sanitized.center]);

  internalZoom.value = sanitized.zoom;
  emit('update:zoom', sanitized.zoom);

  internalBearing.value = sanitized.bearing;
  emit('update:bearing', sanitized.bearing);

  if (sanitized.layerId && sanitized.layerId !== activeLayerId.value) {
    activeLayerId.value = sanitized.layerId;
    emit('update:layer', sanitized.layerId);
  }
  return true;
}

function loadSavedLayerOnly() {
  if (!viewportStorageConfig.value.enabled) return false;
  const rawSaved = viewportStorageManager.readSaved();
  const validLayerIds = effectiveLayers.value.map((l) => l.id);
  const sanitized = sanitizeMapViewportPayload(rawSaved, {
    minZoom: props.minZoom,
    maxZoom: props.maxZoom,
    validLayerIds
  });
  if (!sanitized || !sanitized.layerId) return false;
  if (sanitized.layerId !== activeLayerId.value) {
    activeLayerId.value = sanitized.layerId;
    emit('update:layer', sanitized.layerId);
  }
  return true;
}

function resetViewportState() {
  return viewportStorageManager.clearSaved();
}

let cameraAnimRafId = 0;
let cameraAnimTarget = null;
const COMPASS_ANIM_MS = 200;
const LOCATE_ANIM_MS = 220;

function cancelCameraAnimation() {
  if (cameraAnimRafId && isCallable(globalThis.cancelAnimationFrame)) {
    globalThis.cancelAnimationFrame(cameraAnimRafId);
  }
  cameraAnimRafId = 0;
  cameraAnimTarget = null;
}

function prefersReducedMotion() {
  try {
    return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch {
    return false;
  }
}

function animateCameraTo({ center = null, zoom = null, bearing = null, durationMs = COMPASS_ANIM_MS } = {}) {
  const maxAllowed = Math.min(props.maxZoom, currentLayerObj.value?.maxZoom || 19);
  const targetCenter = Array.isArray(center) && center.length >= 2
    ? [clampLatitude(center[0]), normalizeLongitude(center[1])]
    : [...internalCenter.value];
  const targetZoom = Number.isFinite(zoom)
    ? Math.max(props.minZoom, Math.min(maxAllowed, Number(zoom.toFixed(2))))
    : internalZoom.value;
  const targetBearing = Number.isFinite(bearing)
    ? normalizeBearing(bearing)
    : internalBearing.value;

  const startCenter = [...internalCenter.value];
  const startZoom = internalZoom.value;
  const startBearing = internalBearing.value;
  const deltaLat = targetCenter[0] - startCenter[0];
  const deltaLon = shortestAngleDelta(startCenter[1], targetCenter[1]);
  const deltaZoom = targetZoom - startZoom;
  const deltaBearing = shortestAngleDelta(startBearing, targetBearing);

  const hasCenterDelta = Math.abs(deltaLat) > 1e-6 || Math.abs(deltaLon) > 1e-6;
  const hasZoomDelta = Math.abs(deltaZoom) > 1e-3;
  const hasBearingDelta = Math.abs(deltaBearing) > 0.05;

  cancelCameraAnimation();

  if (
    (!hasCenterDelta && !hasZoomDelta && !hasBearingDelta) ||
    durationMs <= 0 ||
    !isCallable(globalThis.requestAnimationFrame) ||
    prefersReducedMotion()
  ) {
    if (center !== null || zoom !== null) {
      setCenterAndZoom(center !== null ? targetCenter : internalCenter.value, zoom !== null ? targetZoom : internalZoom.value);
    }
    if (bearing !== null) {
      setBearing(targetBearing);
    }
    return;
  }

  cameraAnimTarget = { center: targetCenter, zoom: targetZoom, bearing: targetBearing };
  const nowFn = () => (globalThis.performance ? globalThis.performance.now() : Date.now());
  const startTime = nowFn();

  const step = () => {
    const elapsed = nowFn() - startTime;
    const t = Math.max(0, Math.min(1, elapsed / durationMs));
    const eased = 1 - Math.pow(1 - t, 3);
    if (hasCenterDelta || hasZoomDelta) {
      internalCenter.value = [
        clampLatitude(startCenter[0] + deltaLat * eased),
        normalizeLongitude(startCenter[1] + deltaLon * eased)
      ];
      internalZoom.value = Math.max(props.minZoom, Math.min(maxAllowed, startZoom + deltaZoom * eased));
    }
    if (hasBearingDelta) {
      internalBearing.value = normalizeBearing(startBearing + deltaBearing * eased);
    }
    if (t < 1) {
      cameraAnimRafId = globalThis.requestAnimationFrame(step);
    } else {
      cameraAnimRafId = 0;
      cameraAnimTarget = null;
      if (hasCenterDelta || hasZoomDelta) {
        setCenterAndZoom(targetCenter, targetZoom);
      }
      if (hasBearingDelta) {
        setBearing(targetBearing);
      }
    }
  };
  cameraAnimRafId = globalThis.requestAnimationFrame(step);
}

function setCenterAndZoom(newCenter, newZoom) {
  if (Array.isArray(newCenter) && newCenter.length >= 2) {
    internalCenter.value = [clampLatitude(newCenter[0]), normalizeLongitude(newCenter[1])];
    emit('update:center', [...internalCenter.value]);
  }
  if (Number.isFinite(newZoom)) {
    const maxAllowed = Math.min(props.maxZoom, currentLayerObj.value?.maxZoom || 19);
    const clampedZ = Math.max(props.minZoom, Math.min(maxAllowed, Number(newZoom.toFixed(2))));
    internalZoom.value = clampedZ;
    emit('update:zoom', clampedZ);
  }
  scheduleViewportSave();
}

function setBearing(deg) {
  internalBearing.value = normalizeBearing(deg);
  emit('update:bearing', internalBearing.value);
  scheduleViewportSave();
}

function syncFollowCamera(pt = effectiveGpsPoint.value, { animate = false } = {}) {
  if (!pt) return;
  const targetZ = Math.max(internalZoom.value, 14.5);
  if (animate) {
    animateCameraTo({ center: [pt.lat, pt.lon], zoom: targetZ, durationMs: LOCATE_ANIM_MS });
  } else {
    cancelCameraAnimation();
    setCenterAndZoom([pt.lat, pt.lon], targetZ);
  }
}

function fitBoundsToTracks() {
  const allPts = [];
  for (const t of normalizedTracks.value) {
    if (Array.isArray(t.points)) {
      allPts.push(...t.points);
    }
  }
  for (const poly of normalizedPolygons.value) {
    for (const ring of poly.rings || []) {
      allPts.push(...ring);
    }
  }
  if (allPts.length === 0 && props.markers?.length) {
    allPts.push(...props.markers);
  }
  if (allPts.length === 0) return;

  const fitted = computeFitBoundsView(allPts, {
    width: viewportWidth.value || 640,
    height: viewportHeight.value || 360,
    padding: 36,
    minZoom: props.minZoom,
    maxZoom: Math.min(props.maxZoom, 17)
  });
  setCenterAndZoom(fitted.center, fitted.zoom);
}

function selectLayer(layerId) {
  activeLayerId.value = layerId;
  showLayerDropdown.value = false;
  emit('update:layer', layerId);
  scheduleViewportSave();
}

function zoomIn() {
  setCenterAndZoom(internalCenter.value, Math.round((internalZoom.value + 1) * 2) / 2);
}

function zoomOut() {
  setCenterAndZoom(internalCenter.value, Math.round((internalZoom.value - 1) * 2) / 2);
}

function handleCompassClick() {
  const referenceBearing = cameraAnimTarget ? cameraAnimTarget.bearing : internalBearing.value;
  let nextBearing;
  if (Math.abs(referenceBearing) > 0.5) {
    nextBearing = 0;
  } else {
    const heading = Number(effectiveGpsPoint.value?.heading);
    nextBearing = Number.isFinite(heading) && heading !== 0 ? heading : -35;
  }
  animateCameraTo({ bearing: nextBearing, durationMs: COMPASS_ANIM_MS });
}

/**
 * Locate button handler:
 * - If a reactive GPS coordinate was provided via props (`gps`, `activePoint`, `gpsLat`+`gpsLon`, `lat`+`lon`),
 *   immediately centers and follows that coordinate.
 * - Otherwise requests real device geolocation via `navigator.geolocation.getCurrentPosition()`.
 */
function handleLocateClick() {
  if (resolvedPropGps.value) {
    isFollowing.value = true;
    emit('update:followGps', true);
    syncFollowCamera(resolvedPropGps.value, { animate: true });
    emit('locate', {
      lat: resolvedPropGps.value.lat,
      lon: resolvedPropGps.value.lon,
      source: 'prop'
    });
    return;
  }

  if (globalThis.navigator && globalThis.navigator.geolocation) {
    isLocatingDevice.value = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        isLocatingDevice.value = false;
        const point = {
          lat: clampLatitude(pos.coords.latitude),
          lon: normalizeLongitude(pos.coords.longitude),
          accuracy: pos.coords.accuracy || null,
          heading: Number.isFinite(pos.coords.heading) ? pos.coords.heading : null,
          color: '#38bdf8',
          radius: 7.5,
          source: 'device'
        };
        deviceGpsPoint.value = point;
        isFollowing.value = true;
        emit('update:gps', [point.lat, point.lon]);
        emit('update:followGps', true);
        animateCameraTo({
          center: [point.lat, point.lon],
          zoom: Math.max(internalZoom.value, 15),
          durationMs: LOCATE_ANIM_MS
        });
        emit('locate', point);
      },
      (err) => {
        isLocatingDevice.value = false;
        emit('locate-error', err);
        if (deviceGpsPoint.value) {
          syncFollowCamera(deviceGpsPoint.value, { animate: true });
        } else {
          fitBoundsToTracks();
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 30000
      }
    );
    return;
  }

  fitBoundsToTracks();
}

function onPointerDown(e) {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  if (e.target.closest('.nano-map-hud-control') || e.target.closest('.nano-map-marker-hit')) return;

  cancelCameraAnimation();
  isDragging.value = true;
  dragState = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    lastX: e.clientX,
    lastY: e.clientY,
    moved: false
  };
  e.currentTarget.setPointerCapture?.(e.pointerId);
}

let pendingDragDx = 0;
let pendingDragDy = 0;
let dragRafId = 0;
let pendingWheelDelta = 0;
let pendingWheelAnchor = null;
let wheelRafId = 0;

function flushPendingDrag() {
  dragRafId = 0;
  if (pendingDragDx === 0 && pendingDragDy === 0) return;
  const dx = pendingDragDx;
  const dy = pendingDragDy;
  pendingDragDx = 0;
  pendingDragDy = 0;

  const newCenter = viewportPointToLatLon(
    viewportWidth.value / 2 - dx,
    viewportHeight.value / 2 - dy,
    {
      centerLat: internalCenter.value[0],
      centerLon: internalCenter.value[1],
      zoom: internalZoom.value,
      width: viewportWidth.value,
      height: viewportHeight.value,
      bearing: internalBearing.value
    }
  );
  setCenterAndZoom([newCenter.lat, newCenter.lon], internalZoom.value);
}

function flushPendingWheel() {
  wheelRafId = 0;
  const step = Math.max(-1.0, Math.min(1.0, pendingWheelDelta));
  const anchor = pendingWheelAnchor;
  pendingWheelDelta = 0;
  pendingWheelAnchor = null;
  if (Math.abs(step) < 0.015) return;

  const maxAllowed = Math.min(props.maxZoom, currentLayerObj.value?.maxZoom || 19);
  const nextZoom = Math.max(props.minZoom, Math.min(maxAllowed, Number((internalZoom.value + step).toFixed(2))));
  if (nextZoom === internalZoom.value) return;

  if (anchor && viewportRef.value) {
    const geoBefore = viewportPointToLatLon(anchor.vx, anchor.vy, {
      centerLat: internalCenter.value[0],
      centerLon: internalCenter.value[1],
      zoom: internalZoom.value,
      width: viewportWidth.value,
      height: viewportHeight.value,
      bearing: internalBearing.value
    });
    const afterCenterOffset = latLonToViewportPoint(geoBefore.lat, geoBefore.lon, {
      centerLat: internalCenter.value[0],
      centerLon: internalCenter.value[1],
      zoom: nextZoom,
      width: viewportWidth.value,
      height: viewportHeight.value,
      bearing: internalBearing.value
    });
    const shiftX = afterCenterOffset.x - anchor.vx;
    const shiftY = afterCenterOffset.y - anchor.vy;
    const nextCenter = viewportPointToLatLon(
      viewportWidth.value / 2 + shiftX,
      viewportHeight.value / 2 + shiftY,
      {
        centerLat: internalCenter.value[0],
        centerLon: internalCenter.value[1],
        zoom: nextZoom,
        width: viewportWidth.value,
        height: viewportHeight.value,
        bearing: internalBearing.value
      }
    );
    setCenterAndZoom([nextCenter.lat, nextCenter.lon], nextZoom);
  } else {
    setCenterAndZoom(internalCenter.value, nextZoom);
  }
}

function onPointerMove(e) {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  const dx = e.clientX - dragState.lastX;
  const dy = e.clientY - dragState.lastY;
  if (Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) > 3) {
    dragState.moved = true;
    if (isFollowing.value) {
      isFollowing.value = false;
      emit('update:followGps', false);
    }
  }
  dragState.lastX = e.clientX;
  dragState.lastY = e.clientY;
  pendingDragDx += dx;
  pendingDragDy += dy;
  if (!dragRafId && isCallable(globalThis.requestAnimationFrame)) {
    dragRafId = globalThis.requestAnimationFrame(flushPendingDrag);
  } else if (!isCallable(globalThis.requestAnimationFrame)) {
    flushPendingDrag();
  }
}

function onPointerUp(e) {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  if (dragRafId && isCallable(globalThis.cancelAnimationFrame)) {
    globalThis.cancelAnimationFrame(dragRafId);
    dragRafId = 0;
  }
  flushPendingDrag();
  const wasMoved = dragState.moved;
  dragState = null;
  isDragging.value = false;

  if (!wasMoved && viewportRef.value) {
    const rect = viewportRef.value.getBoundingClientRect();
    const vx = e.clientX - rect.left;
    const vy = e.clientY - rect.top;
    const coords = viewportPointToLatLon(vx, vy, {
      centerLat: internalCenter.value[0],
      centerLon: internalCenter.value[1],
      zoom: internalZoom.value,
      width: viewportWidth.value,
      height: viewportHeight.value,
      bearing: internalBearing.value
    });
    emit('map-click', coords);
  }
}

function onWheel(e) {
  e.preventDefault();
  cancelCameraAnimation();
  const isPinch = Boolean(e.ctrlKey);
  const rawDelta = -e.deltaY * (isPinch ? 0.011 : 0.0045);
  const maxStep = isPinch ? 0.85 : 0.55;
  const step = Math.max(-maxStep, Math.min(maxStep, rawDelta));
  if (Math.abs(step) < 0.004) return;
  pendingWheelDelta += step;
  if (viewportRef.value) {
    const rect = viewportRef.value.getBoundingClientRect();
    pendingWheelAnchor = {
      vx: e.clientX - rect.left,
      vy: e.clientY - rect.top
    };
  }
  if (!wheelRafId && isCallable(globalThis.requestAnimationFrame)) {
    wheelRafId = globalThis.requestAnimationFrame(flushPendingWheel);
  } else if (!isCallable(globalThis.requestAnimationFrame)) {
    flushPendingWheel();
  }
}

function handleDocumentClick(e) {
  if (showLayerDropdown.value && layerMenuRef.value && !layerMenuRef.value.contains(e.target)) {
    showLayerDropdown.value = false;
  }
}

function handleKeydown(e) {
  if (!props.enableLayerHotkeys) return;
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
  if (/^[1-9]$/.test(e.key)) {
    const idx = Number(e.key) - 1;
    const target = effectiveLayers.value[idx];
    if (target) {
      e.preventDefault();
      selectLayer(target.id);
    }
  } else if (e.key === 'Escape' && showLayerDropdown.value) {
    showLayerDropdown.value = false;
  }
}

function updateDimensions() {
  if (!viewportRef.value) return;
  const w = viewportRef.value.clientWidth;
  const h = viewportRef.value.clientHeight;
  if (w > 0) viewportWidth.value = w;
  if (h > 0) viewportHeight.value = h;
}

watch(
  () => [props.storageKey, props.storage, props.appPrefix],
  () => {
    if (hasMountedViewport && props.fitBounds !== true) {
      loadViewportState();
    }
  }
);

onMounted(() => {
  updateDimensions();
  if (isCallable(globalThis.ResizeObserver) && viewportRef.value) {
    resizeObserver = new ResizeObserver(() => updateDimensions());
    resizeObserver.observe(viewportRef.value);
  }
  if (props.fitBounds === true) {
    loadSavedLayerOnly();
    fitBoundsToTracks();
  } else {
    const restored = loadViewportState();
    if (!restored && !props.followGps && normalizedTracks.value.length > 0 && props.fitBounds !== false) {
      fitBoundsToTracks();
    }
  }
  hasMountedViewport = true;
  if (globalThis.document) {
    document.addEventListener('pointerdown', handleDocumentClick);
    window.addEventListener('keydown', handleKeydown);
  }
});

onBeforeUnmount(() => {
  cancelCameraAnimation();
  if (dragRafId && isCallable(globalThis.cancelAnimationFrame)) {
    globalThis.cancelAnimationFrame(dragRafId);
    dragRafId = 0;
  }
  if (wheelRafId && isCallable(globalThis.cancelAnimationFrame)) {
    globalThis.cancelAnimationFrame(wheelRafId);
    wheelRafId = 0;
  }
  viewportStorageManager.cancelPending();
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  if (globalThis.document) {
    document.removeEventListener('pointerdown', handleDocumentClick);
    window.removeEventListener('keydown', handleKeydown);
  }
});

defineExpose({
  zoomIn,
  zoomOut,
  setBearing,
  selectLayer,
  fitBoundsToTracks,
  handleLocateClick,
  resolvedStorageKey,
  resolvedStorageMode,
  saveViewportState,
  loadViewportState,
  resetViewportState
});
</script>

<template>
  <div
    class="nano-map"
    :class="{ 'is-dark-filtered-tiles': currentLayerObj.darkFilter }"
  >
    <div
      ref="viewportRef"
      class="nano-map-viewport"
      :class="{ 'is-dragging': isDragging }"
      :style="{ height: stageHeightStyle }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @wheel="onWheel"
      @dblclick="zoomIn"
    >
      <!-- Rotatable World Stage (Tiles + Vector SVG) -->
      <div
        class="nano-map-rotatable-stage"
        :style="{
          transform: internalBearing
            ? `rotate(${-internalBearing}deg)`
            : 'none'
        }"
      >
        <!-- Slippy Tile Layer (Retained LRU Backdrop + Incoming Decoded Gate = Zero Tab/Zoom Flicker) -->
        <div class="nano-map-tile-pane">
          <img
            v-for="rt in retainedBackdropTiles"
            :key="rt.key"
            :src="rt.url"
            alt=""
            aria-hidden="true"
            draggable="false"
            decoding="async"
            referrerpolicy="strict-origin-when-cross-origin"
            class="nano-map-tile nano-map-tile-retained is-loaded"
            :style="{
              transform: `translate3d(${rt.left.toFixed(2)}px, ${rt.top.toFixed(2)}px, 0)`,
              width: `${rt.size.toFixed(2)}px`,
              height: `${rt.size.toFixed(2)}px`
            }"
          />
          <img
            v-for="tile in tileGrid.tiles"
            :key="tile.key"
            :src="tile.url"
            alt=""
            draggable="false"
            decoding="async"
            referrerpolicy="strict-origin-when-cross-origin"
            class="nano-map-tile"
            :class="{ 'is-loaded': loadedTileUrls.has(tile.url) }"
            :style="{
              transform: `translate3d(${tile.left.toFixed(2)}px, ${tile.top.toFixed(2)}px, 0)`,
              width: `${tile.size.toFixed(2)}px`,
              height: `${tile.size.toFixed(2)}px`
            }"
            @load="markTileLoaded(tile)"
          />
        </div>

        <!-- SVG Vector Layer (GeoJSON Polygons, Polylines, Waypoint Markers, Active GPS Cursor) -->
        <svg
          class="nano-map-vector-svg"
          :viewBox="`0 0 ${viewportWidth} ${viewportHeight}`"
          aria-hidden="true"
        >
          <!-- GeoJSON / Shaded Area Polygons (RFC 7946) -->
          <g class="nano-map-polygons-group">
            <path
              v-for="poly in projectedPolygons"
              :key="poly.id"
              :d="poly.pathD"
              fill-rule="evenodd"
              :fill="poly.fillColor"
              :fill-opacity="poly.fillOpacity"
              :stroke="poly.color"
              :stroke-width="poly.strokeWidth"
              :stroke-opacity="poly.strokeOpacity"
              :stroke-dasharray="poly.dashed ? '6 6' : undefined"
              stroke-linejoin="round"
              class="nano-map-polygon-hit"
              v-tooltip="poly.name || undefined"
              @click.stop="emit('polygon-click', poly)"
            />
          </g>

          <!-- Route Tracks -->
          <g v-for="track in projectedTracks" :key="track.id">
            <polyline
              v-if="track.pointsStr"
              :points="track.pointsStr"
              fill="none"
              stroke="rgba(9, 13, 22, 0.55)"
              :stroke-width="track.width + 3"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            <polyline
              v-if="track.pointsStr"
              :points="track.pointsStr"
              fill="none"
              :stroke="track.color"
              :stroke-width="track.width"
              :stroke-opacity="track.progress !== null ? track.opacity * 0.48 : track.opacity"
              :stroke-dasharray="track.dashed ? '8 8' : undefined"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            <polyline
              v-if="track.secondaryColor && track.pointsStr"
              :points="track.pointsStr"
              fill="none"
              :stroke="track.secondaryColor"
              :stroke-width="Math.max(2.5, track.width - 1.5)"
              stroke-opacity="0.92"
              stroke-dasharray="8 10"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            <polyline
              v-if="track.progressPointsStr"
              :points="track.progressPointsStr"
              fill="none"
              :stroke="track.color"
              :stroke-width="track.width"
              stroke-opacity="1"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </g>

          <!-- Waypoint Markers -->
          <g class="nano-map-markers-group">
            <circle
              v-for="m in projectedMarkers"
              :key="m.id"
              :cx="m.x"
              :cy="m.y"
              :r="m.radius"
              :fill="m.color"
              :stroke="m.borderColor"
              stroke-width="1.8"
              class="nano-map-marker-hit"
              v-tooltip="m.label || undefined"
              @click.stop="emit('marker-click', m)"
            />
          </g>

          <!-- Active GPS Point Cursor (Blue/Custom Dot with Glow Halo) -->
          <g v-if="projectedGpsPoint" class="nano-map-active-cursor">
            <circle
              :cx="projectedGpsPoint.x"
              :cy="projectedGpsPoint.y"
              :r="projectedGpsPoint.radius + 5.5"
              :fill="projectedGpsPoint.color"
              fill-opacity="0.24"
            />
            <circle
              :cx="projectedGpsPoint.x"
              :cy="projectedGpsPoint.y"
              :r="projectedGpsPoint.radius"
              :fill="projectedGpsPoint.color"
              stroke="#0b0f19"
              stroke-width="2.4"
            />
          </g>
        </svg>
      </div>
    </div>

    <!-- Top-Left HUD: + / - Zoom Controls -->
    <div
      v-if="showZoomControls"
      class="nano-map-hud-control nano-map-hud-zoom"
      role="group"
      aria-label="Zoom Controls"
    >
      <button
        type="button"
        class="nano-map-zoom-btn"
        aria-label="Zoom in"
        v-tooltip="'Zoom in (+)'"
        @click.stop="zoomIn"
      >
        <NanoIcon name="plus" :size="15" :stroke-width="2.5" />
      </button>
      <button
        type="button"
        class="nano-map-zoom-btn"
        aria-label="Zoom out"
        v-tooltip="'Zoom out (−)'"
        @click.stop="zoomOut"
      >
        <NanoIcon name="minus" :size="15" :stroke-width="2.5" />
      </button>
    </div>

    <!-- Top-Right HUD: Layer Picker Dropdown -->
    <div
      v-if="showLayerPicker"
      ref="layerMenuRef"
      class="nano-map-hud-control nano-map-floating-layer-picker"
    >
      <button
        type="button"
        class="nano-map-layer-trigger"
        :class="{ active: showLayerDropdown }"
        aria-haspopup="listbox"
        :aria-expanded="showLayerDropdown"
        @click.stop="showLayerDropdown = !showLayerDropdown"
      >
        <NanoIcon name="layers" :size="13" />
        <span>{{ currentLayerObj.name }}</span>
        <NanoIcon name="chevron-down" :size="13" />
      </button>
      <div v-if="showLayerDropdown" class="nano-map-layer-menu" role="listbox">
        <button
          v-for="(l, idx) in effectiveLayers"
          :key="l.id"
          type="button"
          role="option"
          :aria-selected="activeLayerId === l.id"
          class="nano-map-layer-item"
          :class="{ selected: activeLayerId === l.id }"
          @click.stop="selectLayer(l.id)"
        >
          <span class="nano-map-layer-left">
            <kbd class="nano-map-layer-kbd">{{ idx + 1 }}</kbd>
            <span>{{ l.name }}</span>
          </span>
          <NanoIcon
            v-if="activeLayerId === l.id"
            name="check"
            :size="14"
            class="nano-map-layer-check"
          />
        </button>
      </div>
    </div>

    <!-- Bottom-Right HUD Stack: Compass (<NanoIcon name="compass" />) + Locate (<NanoIcon name="locate-fixed" />) -->
    <div
      v-if="showCompass || showLocateControl"
      class="nano-map-hud-control nano-map-hud-right-stack"
    >
      <button
        v-if="showCompass"
        type="button"
        class="nano-map-circle-btn"
        :class="{ active: Math.abs(internalBearing) > 0.5 }"
        :aria-label="`Compass (${internalBearing}°)`"
        v-tooltip="
          internalBearing !== 0
            ? `Reset North (${internalBearing}°)`
            : 'Rotate / Align Compass'
        "
        @click.stop="handleCompassClick"
      >
        <span
          class="nano-map-compass-rotor"
          :style="{ transform: `rotate(${-internalBearing}deg)` }"
        >
          <NanoIcon name="compass" :size="17" :stroke-width="2" />
        </span>
      </button>

      <button
        v-if="showLocateControl"
        type="button"
        class="nano-map-circle-btn"
        :class="{ active: isFollowing, 'is-locating': isLocatingDevice }"
        aria-label="Locate GPS position"
        v-tooltip="
          resolvedPropGps
            ? 'Center on GPS position'
            : 'Request device GPS position'
        "
        @click.stop="handleLocateClick"
      >
        <NanoIcon name="locate-fixed" :size="16" :stroke-width="2.1" />
      </button>
    </div>

    <!-- Bottom-Left HUD: Dynamic Metric Scale Bar -->
    <div
      v-if="showScaleBar"
      class="nano-map-hud-control nano-map-scale-pill"
      aria-label="Map Scale"
    >
      <span class="nano-map-scale-label">{{ scaleBar.label }}</span>
      <span
        class="nano-map-scale-bracket"
        :style="{ width: `${scaleBar.pixelWidth}px` }"
      />
    </div>

    <slot name="overlay" />
  </div>
</template>

<style scoped>
.nano-map {
  position: relative;
  isolation: isolate;
  width: 100%;
  border-radius: 12px;
  border: 1px solid var(--nano-border, rgba(148, 163, 184, 0.2));
  background: #070b14;
  box-shadow: var(--nano-shadow-sm, 0 10px 30px rgba(0, 0, 0, 0.35));
  user-select: none;
  -webkit-user-select: none;
}

.nano-map-viewport {
  position: relative;
  width: 100%;
  border-radius: 11px;
  overflow: hidden;
  background: #070b14;
  cursor: grab;
  touch-action: none;
}

.nano-map-viewport.is-dragging {
  cursor: grabbing;
}

.nano-map-rotatable-stage {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  transform-origin: 50% 50%;
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
}

.nano-map-tile-pane {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 1;
}

.is-dark-filtered-tiles .nano-map-tile-pane {
  filter: invert(100%) hue-rotate(180deg) brightness(94%) contrast(90%) saturate(85%);
  background: #f2efe9;
}

.nano-map-tile {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 1;
  display: block;
  pointer-events: none;
  user-select: none;
  -webkit-user-drag: none;
  backface-visibility: hidden;
  will-change: transform;
  opacity: 0;
  transition: opacity 0.12s ease-out;
}

.nano-map-tile.is-loaded {
  opacity: 1;
}

.nano-map-tile-retained {
  z-index: 0;
  transition: none;
}

.nano-map-vector-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 2;
  pointer-events: none;
}

.nano-map-polygon-hit {
  pointer-events: auto;
  cursor: pointer;
  transition: fill-opacity 0.18s ease, stroke-width 0.18s ease;
}

.nano-map-polygon-hit:hover {
  fill-opacity: 0.36;
}

.nano-map-marker-hit {
  pointer-events: auto;
  cursor: pointer;
  transition: r 0.15s ease;
}

.nano-map-marker-hit:hover {
  filter: brightness(1.2);
}

/* Top-Left + / - Zoom Controls */
.nano-map-hud-zoom {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.nano-map-zoom-btn {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: rgba(15, 20, 30, 0.84);
  backdrop-filter: blur(10px);
  color: #e2e8f0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
  padding: 0;
}

.nano-map-zoom-btn:hover {
  color: #4ce6a3;
  border-color: rgba(76, 230, 163, 0.65);
  background: rgba(15, 23, 42, 0.95);
}

/* Top-Right Floating Layer Picker */
.nano-map-floating-layer-picker {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 40;
}

.nano-map-layer-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.73rem;
  font-weight: 600;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(15, 20, 30, 0.86);
  backdrop-filter: blur(10px);
  color: #e2e8f0;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
}

.nano-map-layer-trigger:hover,
.nano-map-layer-trigger.active {
  color: #4ce6a3;
  border-color: rgba(76, 230, 163, 0.65);
  background: rgba(15, 23, 42, 0.95);
}

.nano-map-layer-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 999;
  min-width: 228px;
  padding: 6px;
  border-radius: 12px;
  background: rgba(11, 17, 29, 0.96);
  border: 1px solid rgba(16, 185, 129, 0.42);
  box-shadow: 0 16px 38px rgba(0, 0, 0, 0.68);
  display: flex;
  flex-direction: column;
  gap: 2px;
  backdrop-filter: blur(18px);
}

.nano-map-layer-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 6px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #94a3b8;
  font-size: 0.74rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.nano-map-layer-item:hover {
  background: rgba(148, 163, 184, 0.14);
  color: #f8fafc;
}

.nano-map-layer-item.selected {
  background: rgba(16, 185, 129, 0.16);
  color: #4ce6a3;
  font-weight: 700;
}

.nano-map-layer-left {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.nano-map-layer-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 19px;
  height: 19px;
  border-radius: 5px;
  background: rgba(148, 163, 184, 0.14);
  border: 1px solid rgba(148, 163, 184, 0.28);
  color: #94a3b8;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.66rem;
  font-weight: 700;
  line-height: 1;
}

.nano-map-layer-item.selected .nano-map-layer-kbd {
  border-color: rgba(76, 230, 163, 0.55);
  color: #4ce6a3;
  background: rgba(16, 185, 129, 0.2);
}

.nano-map-layer-check {
  color: #4ce6a3;
}

/* Bottom-Right HUD Stack: Compass + Locate Crosshair */
.nano-map-hud-right-stack {
  position: absolute;
  bottom: 12px;
  right: 12px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.nano-map-circle-btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 1px solid rgba(148, 163, 184, 0.26);
  background: rgba(15, 20, 30, 0.86);
  backdrop-filter: blur(10px);
  color: #cbd5e1;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.55);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
}

.nano-map-circle-btn:hover,
.nano-map-circle-btn.active {
  color: #4ce6a3;
  border-color: rgba(76, 230, 163, 0.65);
  background: rgba(15, 23, 42, 0.96);
}

.nano-map-circle-btn.is-locating {
  color: #38bdf8;
  border-color: rgba(56, 189, 248, 0.75);
}

.nano-map-compass-rotor {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

/* Bottom-Left Metric Scale Bar Pill (e.g. 500 m |_______|) */
.nano-map-scale-pill {
  position: absolute;
  bottom: 10px;
  left: 10px;
  z-index: 20;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 11px;
  border-radius: 8px;
  background: rgba(15, 30, 46, 0.88);
  border: 1px solid rgba(148, 163, 184, 0.24);
  backdrop-filter: blur(8px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.42);
  pointer-events: none;
}

.nano-map-scale-label {
  font-size: 0.72rem;
  font-weight: 600;
  color: #f8fafc;
  white-space: nowrap;
  line-height: 1;
}

.nano-map-scale-bracket {
  display: inline-block;
  height: 6px;
  border-bottom: 2px solid #ffffff;
  border-left: 2px solid #ffffff;
  border-right: 2px solid #ffffff;
  box-sizing: border-box;
  transition: width 0.15s ease;
}
</style>
