<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import NanoIcon from './NanoIcon.vue';
import {
  DEFAULT_MAP_LAYERS,
  getMapLayerById,
  resolveEffectiveMapLayers,
  isLayerCorsCompatible,
  applyCorsProxyUrl,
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
import { createMapTileWorkerClient } from '../utils/map-tile-worker.js';
import {
  resolveViewportStorageConfig,
  sanitizeMapViewportPayload,
  createViewportStorageManager,
  MAP_VIEWPORT_DEBOUNCE_MS
} from '../utils/viewport-storage.js';
import { is, isCallable } from '../utils/type.js';

const DARK_TILE_FILTER = 'invert(100%) hue-rotate(180deg) brightness(94%) contrast(90%) saturate(85%)';
const MAX_TILE_CACHE = 240;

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
  fitBounds: {
    type: Boolean,
    default: undefined
  },
  storage: {
    type: [String, Boolean],
    default: 'ls'
  },
  appPrefix: {
    type: String,
    default: ''
  },
  storageKey: {
    type: String,
    default: ''
  },
  /**
   * When `true` and `corsProxyUrl` is empty, hides tile layers that lack open CORS headers.
   */
  corsOnly: {
    type: Boolean,
    default: false
  },
  /**
   * Optional CORS proxy endpoint (e.g. `https://proxy.example.com/?url={url}`).
   * Used exclusively for layers flagged with `requiresCorsProxy: true`.
   */
  corsProxyUrl: {
    type: String,
    default: ''
  },
  /**
   * When `true` and `corsProxyUrl` is set, routes all tile layers through `corsProxyUrl`
   * (useful when upstream providers like OSM rate-limit or block localhost Referers).
   */
  forceCorsProxy: {
    type: Boolean,
    default: false
  },
  /**
   * Enables the dedicated single Web Worker (`fetch` + `createImageBitmap`) for CORS-compatible
   * and proxied layers. Falls back cleanly to main-thread `Image` when disabled or unavailable.
   */
  useWorker: {
    type: Boolean,
    default: true
  },
  /**
   * Optional diagnostic badge displaying active transport mode (`Worker` / `Proxy+Worker` / `Img`)
   * and last canvas frame render time in milliseconds.
   */
  showPerfBadge: {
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
const canvasRef = ref(null);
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
const lastRenderMs = ref(0);
const workerActiveState = ref(false);

let resizeObserver = null;
let dragState = null;
let workerClient = null;
let renderRafId = 0;
let pendingDragDx = 0;
let pendingDragDy = 0;
let dragRafId = 0;
let pendingWheelDelta = 0;
let pendingWheelAnchor = null;
let wheelRafId = 0;
let cameraAnimRafId = 0;
let cameraAnimTarget = null;
let suppressNextContextMenu = false;
const activePointers = new Map();
let pinchState = null;
let safariGestureState = null;
const proxiedFallbackKeys = new Set();

const COMPASS_ANIM_MS = 200;
const LOCATE_ANIM_MS = 220;
const WHEEL_ZOOM_SENSITIVITY = 0.0045;
const PINCH_WHEEL_ZOOM_SENSITIVITY = 0.011; // >2x stronger for trackpad pinch (ctrlKey wheel)
const TOUCH_PINCH_STRENGTH = 2.0; // 2x pinch scale factor on touchscreens & Safari gesturechange

// LRU decoded tile cache: key -> { key, layerId, z, x, rawTx, y, url, source }
const tileCache = new Map();
const pendingWorkerKeys = new Set();
const pendingImageKeys = new Set();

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

const activeTransportLabel = computed(() => {
  const layer = currentLayerObj.value;
  const openCors = isLayerCorsCompatible(layer);
  const hasProxy = /^https?:\/\//i.test(String(props.corsProxyUrl || '').trim());
  if (!props.useWorker || !workerActiveState.value) {
    return !openCors && hasProxy ? 'Canvas · Proxy Img' : 'Canvas · Main Img';
  }
  if (openCors) return 'Canvas · Worker';
  if (hasProxy) return 'Canvas · Proxy+Worker';
  return 'Canvas · Img Fallback';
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

const normalizedPolygons = computed(() => {
  return normalizeMapPolygons(props.polygons, props.geojson).map((poly) => ({
    ...poly,
    mercatorRings: poly.rings.map((ring) => projectCoordsToNormMercator(ring))
  }));
});

const normalizedMarkers = computed(() => {
  return (props.markers || [])
    .map((m, idx) => {
      const lat = Number(m?.lat ?? m?.[0]);
      const lon = Number(m?.lon ?? m?.lng ?? m?.[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
      return {
        ...m,
        id: m?.id || `marker-${idx + 1}`,
        lat,
        lon,
        color: m?.color || '#38bdf8',
        borderColor: m?.borderColor || '#0b0f19',
        radius: Number(m?.radius) || 6
      };
    })
    .filter(Boolean);
});

const scaleBar = computed(() => {
  return computeMapScaleBar({
    lat: internalCenter.value[0],
    zoom: internalZoom.value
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

function closeTileSource(source) {
  if (source && isCallable(source.close)) {
    try {
      source.close();
    } catch {
      // ignore closed ImageBitmap
    }
  }
}

function putCachedTile(entry) {
  if (tileCache.has(entry.key)) {
    const existing = tileCache.get(entry.key);
    if (existing && existing.source !== entry.source) {
      closeTileSource(existing.source);
    }
    tileCache.delete(entry.key);
  }
  tileCache.set(entry.key, entry);
  while (tileCache.size > MAX_TILE_CACHE) {
    const oldestKey = tileCache.keys().next().value;
    const oldest = tileCache.get(oldestKey);
    if (oldest) closeTileSource(oldest.source);
    tileCache.delete(oldestKey);
  }
}

function clearTileCache() {
  for (const entry of tileCache.values()) {
    closeTileSource(entry.source);
  }
  tileCache.clear();
  pendingWorkerKeys.clear();
  pendingImageKeys.clear();
}

function requestTileViaImage(tile) {
  if (!isCallable(globalThis.Image) || pendingImageKeys.has(tile.key)) return;
  pendingImageKeys.add(tile.key);
  const img = new globalThis.Image();
  img.decoding = 'async';
  img.onload = () => {
    pendingImageKeys.delete(tile.key);
    putCachedTile({
      key: tile.key,
      layerId: tile.layerId,
      z: tile.z,
      x: tile.x,
      rawTx: tile.rawTx,
      y: tile.y,
      url: tile.url,
      source: img
    });
    scheduleRender();
  };
  img.onerror = () => {
    pendingImageKeys.delete(tile.key);
  };
  img.src = tile.url;
}

function syncTileRequests(grid) {
  const activeKeySet = new Set();
  const hasProxy = /^https?:\/\//i.test(String(props.corsProxyUrl || '').trim());
  const canUseWorkerForLayer =
    Boolean(props.useWorker) &&
    Boolean(workerClient && workerClient.active) &&
    (isLayerCorsCompatible(currentLayerObj.value) || hasProxy);

  for (const tile of grid.tiles) {
    activeKeySet.add(tile.key);
    const cached = tileCache.get(tile.key);
    if (cached && cached.url === tile.url) {
      // Touch LRU position
      tileCache.delete(tile.key);
      tileCache.set(tile.key, cached);
      continue;
    }
    if (canUseWorkerForLayer) {
      if (!pendingWorkerKeys.has(tile.key)) {
        pendingWorkerKeys.add(tile.key);
        workerClient.requestTile(tile.key, tile.url);
      }
    } else {
      requestTileViaImage(tile);
    }
  }

  // Abort stale out-of-viewport Worker fetches immediately
  if (workerClient && workerClient.active && pendingWorkerKeys.size > 0) {
    const stale = [];
    for (const k of pendingWorkerKeys) {
      if (!activeKeySet.has(k)) stale.push(k);
    }
    if (stale.length > 0) {
      for (const k of stale) pendingWorkerKeys.delete(k);
      workerClient.cancelTiles(stale);
    }
  }
}

function strokeMercatorPolyline(ctx, buf, worldScale, offsetX, offsetY, minX, maxX, minY, maxY) {
  if (!buf || buf.length < 4) return false;
  ctx.beginPath();
  let penDown = false;
  let lastDrawnX = NaN;
  let lastDrawnY = NaN;
  let prevX = NaN;
  let prevY = NaN;
  let prevInside = false;
  let segmentCount = 0;

  for (let i = 0; i < buf.length; i += 2) {
    const x = buf[i] * worldScale + offsetX;
    const y = buf[i + 1] * worldScale + offsetY;
    const inside = x >= minX && x <= maxX && y >= minY && y <= maxY;

    if (inside || prevInside) {
      if (!penDown) {
        if (!prevInside && Number.isFinite(prevX)) {
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(x, y);
          segmentCount += 1;
        } else {
          ctx.moveTo(x, y);
        }
        penDown = true;
        lastDrawnX = x;
        lastDrawnY = y;
      } else if (Math.hypot(x - lastDrawnX, y - lastDrawnY) >= 0.75 || i === buf.length - 2) {
        ctx.lineTo(x, y);
        segmentCount += 1;
        lastDrawnX = x;
        lastDrawnY = y;
      }
    } else {
      penDown = false;
    }

    prevX = x;
    prevY = y;
    prevInside = inside;
  }
  return segmentCount > 0;
}

function renderFrame() {
  renderRafId = 0;
  const canvas = canvasRef.value;
  if (!canvas) return;

  const t0 = globalThis.performance ? globalThis.performance.now() : 0;
  const w = Math.max(1, viewportWidth.value);
  const h = Math.max(1, viewportHeight.value);
  const dpr = Math.min(2, Number(globalThis.devicePixelRatio) || 1);
  const backingW = Math.round(w * dpr);
  const backingH = Math.round(h * dpr);

  if (canvas.width !== backingW || canvas.height !== backingH) {
    canvas.width = backingW;
    canvas.height = backingH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const layer = currentLayerObj.value;
  const z = internalZoom.value;
  const centerLat = internalCenter.value[0];
  const centerLon = internalCenter.value[1];
  const bearingDeg = internalBearing.value;

  const grid = buildVisibleTileGrid({
    centerLat,
    centerLon,
    zoom: z,
    width: w,
    height: h,
    layer,
    buffer: 1,
    corsProxyUrl: props.corsProxyUrl,
    forceCorsProxy: props.forceCorsProxy
  });
  syncTileRequests(grid);

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, w, h);

  // Rotate world stage around viewport center (100% GPU canvas transform)
  if (Math.abs(bearingDeg) > 0.01) {
    ctx.translate(w / 2, h / 2);
    ctx.rotate((-bearingDeg * Math.PI) / 180);
    ctx.translate(-w / 2, -h / 2);
  }

  // 1. Tile Layer Pass (retained coarser/finer fallback + ready active tiles, zero 1px seams)
  const missingAnyActive = grid.tiles.some((t) => {
    const c = tileCache.get(t.key);
    return !c || c.url !== t.url;
  });

  ctx.save();
  if (layer.darkFilter) {
    ctx.filter = DARK_TILE_FILTER;
  }

  if (missingAnyActive && tileCache.size > 0) {
    const retainedPool = [];
    for (const entry of tileCache.values()) {
      if (entry.layerId === layer.id && entry.z !== grid.tileZoom) {
        retainedPool.push(entry);
      }
    }
    const projectedRetained = projectRetainedTilesToViewport(retainedPool, {
      centerLat,
      centerLon,
      zoom: z,
      width: w,
      height: h,
      layerId: layer.id,
      activeTileZoom: grid.tileZoom
    });
    for (const rt of projectedRetained) {
      const origKey = rt.key.replace(/^retained-/, '');
      const cached = tileCache.get(origKey);
      if (cached && cached.source) {
        try {
          ctx.drawImage(cached.source, rt.left, rt.top, rt.size, rt.size);
        } catch {
          // ignore transient bitmap errors
        }
      }
    }
  }

  for (const tile of grid.tiles) {
    const cached = tileCache.get(tile.key);
    if (cached && cached.url === tile.url && cached.source) {
      try {
        ctx.drawImage(cached.source, tile.left, tile.top, tile.size, tile.size);
      } catch {
        // ignore transient bitmap errors
      }
    }
  }
  ctx.restore();

  // Shared affine projection constants for vector overlays
  const worldScale = 256 * Math.pow(2, z);
  const centerWorld = latLonToWorldPixel(centerLat, centerLon, z, 256);
  const offsetX = w / 2 - centerWorld.x;
  const offsetY = h / 2 - centerWorld.y;
  const pad = Math.max(w, h) * 0.75 + 160;
  const minX = -pad;
  const maxX = w + pad;
  const minY = -pad;
  const maxY = h + pad;

  // 2. GeoJSON & Custom Polygons Pass
  for (const poly of normalizedPolygons.value) {
    if (!poly.mercatorRings || poly.mercatorRings.length === 0) continue;
    ctx.save();
    ctx.beginPath();
    for (const ring of poly.mercatorRings) {
      if (!ring || ring.length < 6) continue;
      ctx.moveTo(ring[0] * worldScale + offsetX, ring[1] * worldScale + offsetY);
      for (let i = 2; i < ring.length; i += 2) {
        ctx.lineTo(ring[i] * worldScale + offsetX, ring[i + 1] * worldScale + offsetY);
      }
      ctx.closePath();
    }
    ctx.fillStyle = poly.fillColor;
    ctx.globalAlpha = poly.fillOpacity;
    ctx.fill('evenodd');

    ctx.strokeStyle = poly.color;
    ctx.globalAlpha = poly.strokeOpacity;
    ctx.lineWidth = poly.strokeWidth;
    ctx.lineJoin = 'round';
    if (poly.dashed) ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Route Tracks Pass
  for (const track of normalizedTracks.value) {
    const buf = track.mercatorPts;
    if (!buf || buf.length < 4) continue;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const hasVisible = strokeMercatorPolyline(
      ctx,
      buf,
      worldScale,
      offsetX,
      offsetY,
      minX,
      maxX,
      minY,
      maxY
    );
    if (hasVisible) {
      // Dark casing
      ctx.strokeStyle = 'rgba(9, 13, 22, 0.55)';
      ctx.lineWidth = track.width + 3;
      ctx.stroke();

      // Primary colored stroke
      ctx.strokeStyle = track.color;
      ctx.globalAlpha = track.progress !== null ? track.opacity * 0.48 : track.opacity;
      ctx.lineWidth = track.width;
      if (track.dashed) ctx.setLineDash([8, 8]);
      ctx.stroke();

      if (track.secondaryColor) {
        ctx.strokeStyle = track.secondaryColor;
        ctx.globalAlpha = 0.92;
        ctx.lineWidth = Math.max(2.5, track.width - 1.5);
        ctx.setLineDash([8, 10]);
        ctx.stroke();
      }
    }

    // Optional progress highlight prefix
    if (track.progress !== null && track.points.length > 1) {
      const evalState = evaluatePolylineCursor(track.points, track.progress);
      const prefixBuf = projectCoordsToNormMercator(evalState.prefixPoints);
      if (
        strokeMercatorPolyline(
          ctx,
          prefixBuf,
          worldScale,
          offsetX,
          offsetY,
          minX,
          maxX,
          minY,
          maxY
        )
      ) {
        ctx.setLineDash([]);
        ctx.strokeStyle = track.color;
        ctx.globalAlpha = 1;
        ctx.lineWidth = track.width;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 4. Waypoint Markers Pass
  for (const m of normalizedMarkers.value) {
    const worldPt = latLonToWorldPixel(m.lat, m.lon, z, 256);
    const mx = worldPt.x + offsetX;
    const my = worldPt.y + offsetY;
    if (mx < minX || mx > maxX || my < minY || my > maxY) continue;
    ctx.save();
    ctx.beginPath();
    ctx.arc(mx, my, m.radius, 0, Math.PI * 2);
    ctx.fillStyle = m.color;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = m.borderColor;
    ctx.stroke();
    ctx.restore();
  }

  // 5. Active GPS Cursor Pass
  const gpsPt = effectiveGpsPoint.value;
  if (gpsPt) {
    const worldPt = latLonToWorldPixel(gpsPt.lat, gpsPt.lon, z, 256);
    const gx = worldPt.x + offsetX;
    const gy = worldPt.y + offsetY;
    ctx.save();
    ctx.beginPath();
    ctx.arc(gx, gy, gpsPt.radius + 5.5, 0, Math.PI * 2);
    ctx.fillStyle = gpsPt.color;
    ctx.globalAlpha = 0.24;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(gx, gy, gpsPt.radius, 0, Math.PI * 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = gpsPt.color;
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#0b0f19';
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();

  if (globalThis.performance) {
    lastRenderMs.value = Number((globalThis.performance.now() - t0).toFixed(2));
  }
}

function scheduleRender() {
  if (renderRafId) return;
  if (isCallable(globalThis.requestAnimationFrame)) {
    renderRafId = globalThis.requestAnimationFrame(renderFrame);
  } else {
    renderFrame();
  }
}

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

  cameraAnimTarget = {
    center: targetCenter,
    zoom: targetZoom,
    bearing: targetBearing
  };

  const nowFn = () => (globalThis.performance ? globalThis.performance.now() : Date.now());
  const startTime = nowFn();

  const step = () => {
    const elapsed = nowFn() - startTime;
    const t = Math.max(0, Math.min(1, elapsed / durationMs));
    // Cubic ease-out for crisp kinetic deceleration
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

    scheduleRender();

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
  scheduleRender();
}

function setBearing(deg) {
  internalBearing.value = normalizeBearing(deg);
  emit('update:bearing', internalBearing.value);
  scheduleViewportSave();
  scheduleRender();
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
  for (const m of normalizedMarkers.value) {
    allPts.push([m.lat, m.lon]);
  }
  if (allPts.length === 0) return;

  const fit = computeFitBoundsView(allPts, {
    width: viewportWidth.value,
    height: viewportHeight.value,
    padding: 44,
    minZoom: props.minZoom,
    maxZoom: Math.min(props.maxZoom, currentLayerObj.value?.maxZoom || 19)
  });
  setCenterAndZoom(fit.center, fit.zoom);
}

function zoomIn() {
  setCenterAndZoom(internalCenter.value, internalZoom.value + 1);
}

function zoomOut() {
  setCenterAndZoom(internalCenter.value, internalZoom.value - 1);
}

function selectLayer(id) {
  activeLayerId.value = id;
  showLayerDropdown.value = false;
  emit('update:layer', id);
  const nextMax = Math.min(props.maxZoom, getMapLayerById(id, effectiveLayers.value).maxZoom || 19);
  if (internalZoom.value > nextMax) {
    setCenterAndZoom(internalCenter.value, nextMax);
  } else {
    scheduleViewportSave();
    scheduleRender();
  }
}

function handleCompassClick() {
  const referenceBearing = cameraAnimTarget ? cameraAnimTarget.bearing : internalBearing.value;
  let nextBearing;
  if (Math.abs(referenceBearing) > 0.5) {
    nextBearing = 0;
  } else if (effectiveGpsPoint.value && Number.isFinite(effectiveGpsPoint.value.heading)) {
    nextBearing = effectiveGpsPoint.value.heading;
  } else {
    nextBearing = referenceBearing + 45;
  }
  animateCameraTo({ bearing: nextBearing, durationMs: COMPASS_ANIM_MS });
}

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

function isPointInRing(px, py, ringCoords) {
  let inside = false;
  for (let i = 0, j = ringCoords.length - 1; i < ringCoords.length; j = i++) {
    const xi = ringCoords[i][0];
    const yi = ringCoords[i][1];
    const xj = ringCoords[j][0];
    const yj = ringCoords[j][1];
    const intersects = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function hitTestCanvasClick(vx, vy) {
  const projOpts = {
    centerLat: internalCenter.value[0],
    centerLon: internalCenter.value[1],
    zoom: internalZoom.value,
    width: viewportWidth.value,
    height: viewportHeight.value,
    bearing: internalBearing.value
  };

  for (let i = normalizedMarkers.value.length - 1; i >= 0; i -= 1) {
    const m = normalizedMarkers.value[i];
    const p = latLonToViewportPoint(m.lat, m.lon, projOpts);
    if (Math.hypot(vx - p.x, vy - p.y) <= m.radius + 6) {
      emit('marker-click', { ...m, x: p.x, y: p.y });
      return true;
    }
  }

  const coords = viewportPointToLatLon(vx, vy, projOpts);
  for (let i = normalizedPolygons.value.length - 1; i >= 0; i -= 1) {
    const poly = normalizedPolygons.value[i];
    if (!Array.isArray(poly.rings) || poly.rings.length === 0) continue;
    const outer = poly.rings[0];
    if (outer.length >= 3 && isPointInRing(coords.lat, coords.lon, outer)) {
      emit('polygon-click', poly);
      return true;
    }
  }

  emit('map-click', coords);
  return false;
}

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
  const step = Math.max(-1.5, Math.min(1.5, pendingWheelDelta));
  const anchor = pendingWheelAnchor;
  pendingWheelDelta = 0;
  pendingWheelAnchor = null;
  if (Math.abs(step) < 0.004) return;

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

function getTwoPointerMetrics() {
  const pts = Array.from(activePointers.values());
  if (pts.length < 2) return null;
  const a = pts[0];
  const b = pts[1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    dist: Math.max(1, Math.hypot(dx, dy)),
    angle: Math.atan2(dy, dx),
    midX: (a.x + b.x) / 2,
    midY: (a.y + b.y) / 2
  };
}

function onPointerDown(e) {
  const isMouse = e.pointerType === 'mouse';
  const isRotateButton = isMouse && (e.button === 2 || (e.button === 0 && e.shiftKey));
  if (isMouse && e.button !== 0 && e.button !== 2) return;
  if (e.target.closest('.nano-map-hud-control')) return;

  cancelCameraAnimation();
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 2) {
    // Enter 2-finger multi-touch pinch + twist rotation mode
    dragState = null;
    isDragging.value = true;
    const m = getTwoPointerMetrics();
    pinchState = {
      startDist: m.dist,
      lastDist: m.dist,
      lastAngle: m.angle,
      lastMidX: m.midX,
      lastMidY: m.midY
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    return;
  }

  isDragging.value = true;
  dragState = {
    pointerId: e.pointerId,
    mode: isRotateButton ? 'rotate' : 'pan',
    isRightClick: isMouse && e.button === 2,
    startX: e.clientX,
    startY: e.clientY,
    lastX: e.clientX,
    lastY: e.clientY,
    moved: false
  };
  e.currentTarget.setPointerCapture?.(e.pointerId);
}

function onPointerMove(e) {
  if (activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  if (pinchState && activePointers.size >= 2) {
    const m = getTwoPointerMetrics();
    if (!m) return;
    if (isFollowing.value) {
      isFollowing.value = false;
      emit('update:followGps', false);
    }

    const scaleRatio = m.dist / Math.max(1, pinchState.lastDist);
    const zoomDelta = Math.log2(Math.max(0.2, Math.min(5, scaleRatio))) * TOUCH_PINCH_STRENGTH;
    const angleDeltaDeg = ((m.angle - pinchState.lastAngle) * 180) / Math.PI;
    const panDx = m.midX - pinchState.lastMidX;
    const panDy = m.midY - pinchState.lastMidY;

    pinchState.lastDist = m.dist;
    pinchState.lastAngle = m.angle;
    pinchState.lastMidX = m.midX;
    pinchState.lastMidY = m.midY;

    if (Math.abs(angleDeltaDeg) > 0.05 && Math.abs(angleDeltaDeg) < 90) {
      setBearing(internalBearing.value - angleDeltaDeg);
    }
    if (Math.abs(panDx) > 0.05 || Math.abs(panDy) > 0.05) {
      const shifted = viewportPointToLatLon(
        viewportWidth.value / 2 - panDx,
        viewportHeight.value / 2 - panDy,
        {
          centerLat: internalCenter.value[0],
          centerLon: internalCenter.value[1],
          zoom: internalZoom.value,
          width: viewportWidth.value,
          height: viewportHeight.value,
          bearing: internalBearing.value
        }
      );
      internalCenter.value = [clampLatitude(shifted.lat), normalizeLongitude(shifted.lon)];
    }
    if (Math.abs(zoomDelta) > 0.002) {
      setCenterAndZoom(internalCenter.value, internalZoom.value + zoomDelta);
    } else {
      scheduleRender();
    }
    return;
  }

  if (!dragState || e.pointerId !== dragState.pointerId) return;
  const dx = e.clientX - dragState.lastX;
  const dy = e.clientY - dragState.lastY;
  if (Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) > 3) {
    dragState.moved = true;
    if (dragState.mode === 'pan' && isFollowing.value) {
      isFollowing.value = false;
      emit('update:followGps', false);
    }
  }
  dragState.lastX = e.clientX;
  dragState.lastY = e.clientY;

  if (dragState.mode === 'rotate') {
    if (Math.abs(dx) > 0.05) {
      setBearing(internalBearing.value + dx * 0.45);
    }
    return;
  }

  pendingDragDx += dx;
  pendingDragDy += dy;
  if (!dragRafId && isCallable(globalThis.requestAnimationFrame)) {
    dragRafId = globalThis.requestAnimationFrame(flushPendingDrag);
  } else if (!isCallable(globalThis.requestAnimationFrame)) {
    flushPendingDrag();
  }
}

function onPointerUp(e) {
  activePointers.delete(e.pointerId);
  if (pinchState) {
    if (activePointers.size < 2) {
      pinchState = null;
      isDragging.value = false;
    }
    return;
  }

  if (!dragState || e.pointerId !== dragState.pointerId) return;
  if (dragRafId && isCallable(globalThis.cancelAnimationFrame)) {
    globalThis.cancelAnimationFrame(dragRafId);
    dragRafId = 0;
  }
  if (dragState.mode === 'pan') {
    flushPendingDrag();
  }
  const wasMoved = dragState.moved;
  const wasRightRotate = dragState.isRightClick && wasMoved;
  const wasRotateMode = dragState.mode === 'rotate';
  dragState = null;
  isDragging.value = false;

  if (wasRightRotate) {
    suppressNextContextMenu = true;
  }

  if (!wasMoved && !wasRotateMode && viewportRef.value) {
    const rect = viewportRef.value.getBoundingClientRect();
    hitTestCanvasClick(e.clientX - rect.left, e.clientY - rect.top);
  }
}

function onContextMenu(e) {
  if (suppressNextContextMenu) {
    e.preventDefault();
    suppressNextContextMenu = false;
  }
}

function onWheel(e) {
  e.preventDefault();
  cancelCameraAnimation();
  const isPinch = Boolean(e.ctrlKey);
  const sensitivity = isPinch ? PINCH_WHEEL_ZOOM_SENSITIVITY : WHEEL_ZOOM_SENSITIVITY;
  const maxStep = isPinch ? 0.85 : 0.55;
  const rawDelta = -e.deltaY * sensitivity;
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

function onSafariGestureStart(e) {
  e.preventDefault();
  cancelCameraAnimation();
  safariGestureState = {
    startZoom: internalZoom.value,
    startBearing: internalBearing.value
  };
}

function onSafariGestureChange(e) {
  if (!safariGestureState) return;
  e.preventDefault();
  if (Number.isFinite(e.rotation)) {
    setBearing(safariGestureState.startBearing + e.rotation);
  }
  if (Number.isFinite(e.scale) && e.scale > 0) {
    const nextZ = safariGestureState.startZoom + Math.log2(e.scale) * TOUCH_PINCH_STRENGTH;
    setCenterAndZoom(internalCenter.value, nextZ);
  }
}

function onSafariGestureEnd(e) {
  if (safariGestureState) {
    e.preventDefault();
    safariGestureState = null;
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
  let changed = false;
  if (w > 0 && w !== viewportWidth.value) {
    viewportWidth.value = w;
    changed = true;
  }
  if (h > 0 && h !== viewportHeight.value) {
    viewportHeight.value = h;
    changed = true;
  }
  if (changed) scheduleRender();
}

watch(
  () => props.center,
  (val) => {
    const norm = normalizeGeoPoint(val);
    if (norm) {
      internalCenter.value = [norm.lat, norm.lon];
      scheduleRender();
    }
  },
  { deep: true }
);

watch(
  () => props.zoom,
  (val) => {
    if (Number.isFinite(Number(val))) {
      internalZoom.value = Math.max(props.minZoom, Math.min(props.maxZoom, Number(val)));
      scheduleRender();
    }
  }
);

watch(
  () => props.bearing,
  (val) => {
    if (Number.isFinite(Number(val))) {
      internalBearing.value = Number(val);
      scheduleRender();
    }
  }
);

watch(
  () => props.layer,
  (val) => {
    if (val) {
      activeLayerId.value = val;
      scheduleRender();
    }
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
    } else {
      scheduleRender();
    }
  },
  { deep: true }
);

watch([normalizedTracks, normalizedPolygons, normalizedMarkers, () => props.corsProxyUrl, () => props.useWorker], () => {
  scheduleRender();
});

watch(
  () => [props.storageKey, props.storage, props.appPrefix],
  () => {
    if (hasMountedViewport && props.fitBounds !== true) {
      loadViewportState();
      scheduleRender();
    }
  }
);

onMounted(() => {
  workerClient = createMapTileWorkerClient({
    onLoaded: ({ key, url, bitmap }) => {
      pendingWorkerKeys.delete(key);
      // Extract tile metadata from key (`<layerId>-<z>-<rawTx>-<y>`)
      const parts = String(key).match(/^(.*)-(\d+)-(-?\d+)-(\d+)$/);
      if (!parts) {
        closeTileSource(bitmap);
        return;
      }
      const layerId = parts[1];
      const z = Number(parts[2]);
      const rawTx = Number(parts[3]);
      const y = Number(parts[4]);
      const numTiles = Math.pow(2, z);
      const x = ((rawTx % numTiles) + numTiles) % numTiles;
      putCachedTile({
        key,
        layerId,
        z,
        x,
        rawTx,
        y,
        url,
        source: bitmap
      });
      scheduleRender();
    },
    onError: ({ key, url, message }) => {
      if (key) pendingWorkerKeys.delete(key);
      // Automatic CORS-proxy retry when an open layer (e.g. OSM on localhost) returns HTTP 403/429
      const proxy = String(props.corsProxyUrl || '').trim();
      if (
        key &&
        url &&
        proxy &&
        workerClient &&
        workerClient.active &&
        !proxiedFallbackKeys.has(key) &&
        !url.startsWith(proxy) &&
        /HTTP (403|429)/i.test(String(message || ''))
      ) {
        proxiedFallbackKeys.add(key);
        pendingWorkerKeys.add(key);
        workerClient.requestTile(key, applyCorsProxyUrl(url, proxy));
      }
    }
  });
  workerActiveState.value = workerClient.active;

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
  scheduleRender();

  if (viewportRef.value) {
    viewportRef.value.addEventListener('gesturestart', onSafariGestureStart, { passive: false });
    viewportRef.value.addEventListener('gesturechange', onSafariGestureChange, { passive: false });
    viewportRef.value.addEventListener('gestureend', onSafariGestureEnd, { passive: false });
  }
  if (globalThis.document) {
    document.addEventListener('pointerdown', handleDocumentClick);
    window.addEventListener('keydown', handleKeydown);
  }
});

onBeforeUnmount(() => {
  cancelCameraAnimation();
  if (renderRafId && isCallable(globalThis.cancelAnimationFrame)) {
    globalThis.cancelAnimationFrame(renderRafId);
    renderRafId = 0;
  }
  if (dragRafId && isCallable(globalThis.cancelAnimationFrame)) {
    globalThis.cancelAnimationFrame(dragRafId);
    dragRafId = 0;
  }
  if (wheelRafId && isCallable(globalThis.cancelAnimationFrame)) {
    globalThis.cancelAnimationFrame(wheelRafId);
    wheelRafId = 0;
  }
  if (viewportRef.value) {
    viewportRef.value.removeEventListener('gesturestart', onSafariGestureStart);
    viewportRef.value.removeEventListener('gesturechange', onSafariGestureChange);
    viewportRef.value.removeEventListener('gestureend', onSafariGestureEnd);
  }
  viewportStorageManager.cancelPending();
  if (workerClient) {
    workerClient.dispose();
    workerClient = null;
  }
  clearTileCache();
  proxiedFallbackKeys.clear();
  activePointers.clear();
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
  resetViewportState,
  activeTransportLabel,
  lastRenderMs
});
</script>

<template>
  <div class="nano-map nano-map-canvas-host">
    <div
      ref="viewportRef"
      class="nano-map-viewport"
      :class="{ 'is-dragging': isDragging }"
      :style="{ height: stageHeightStyle }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @contextmenu="onContextMenu"
      @wheel="onWheel"
      @dblclick="zoomIn"
    >
      <canvas ref="canvasRef" class="nano-map-canvas-el" aria-label="Interactive Canvas Map" />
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
      :class="{ 'is-open': showLayerDropdown }"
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
          <span class="nano-map-layer-right">
            <span
              v-if="l.requiresCorsProxy"
              class="nano-map-cors-tag"
              :class="{ 'is-proxied': l.useCorsProxy }"
            >
              {{ l.useCorsProxy ? 'PROXY' : 'NO-CORS' }}
            </span>
            <NanoIcon
              v-if="activeLayerId === l.id"
              name="check"
              :size="14"
              class="nano-map-layer-check"
            />
          </span>
        </button>
      </div>
    </div>

    <!-- Bottom-Right HUD Stack: Compass + Locate -->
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

    <!-- Bottom-Left HUD: Dynamic Metric Scale Bar + Optional Perf Badge -->
    <div
      v-if="showScaleBar || showPerfBadge"
      class="nano-map-hud-control nano-map-bottom-left-stack"
    >
      <div v-if="showScaleBar" class="nano-map-scale-pill" aria-label="Map Scale">
        <span class="nano-map-scale-label">{{ scaleBar.label }}</span>
        <span
          class="nano-map-scale-bracket"
          :style="{ width: `${scaleBar.pixelWidth}px` }"
        />
      </div>
      <div v-if="showPerfBadge" class="nano-map-perf-pill">
        <span>{{ activeTransportLabel }}</span>
        <span class="nano-map-perf-ms">{{ lastRenderMs.toFixed(1) }} ms</span>
      </div>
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

.nano-map-canvas-el {
  display: block;
  width: 100%;
  height: 100%;
}

.nano-map-hud-control {
  position: absolute;
  z-index: 6;
}

.nano-map-hud-zoom {
  top: 12px;
  left: 12px;
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  overflow: hidden;
  background: rgba(10, 15, 28, 0.84);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid rgba(148, 163, 184, 0.24);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.42);
}

.nano-map-zoom-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 32px;
  border: 0;
  background: transparent;
  color: #f1f5f9;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}

.nano-map-zoom-btn + .nano-map-zoom-btn {
  border-top: 1px solid rgba(148, 163, 184, 0.18);
}

.nano-map-zoom-btn:hover {
  background: rgba(56, 189, 248, 0.2);
  color: #38bdf8;
}

.nano-map-floating-layer-picker {
  top: 12px;
  right: 12px;
  z-index: 30;
}

.nano-map-floating-layer-picker.is-open {
  z-index: 60;
}

.nano-map-layer-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border-radius: 9px;
  border: 1px solid rgba(148, 163, 184, 0.26);
  background: rgba(10, 15, 28, 0.84);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: #f1f5f9;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.42);
  transition: border-color 0.14s ease, background 0.14s ease;
}

.nano-map-layer-trigger:hover,
.nano-map-layer-trigger.active {
  border-color: rgba(56, 189, 248, 0.65);
  background: rgba(15, 23, 42, 0.94);
}

.nano-map-layer-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  min-width: 276px;
  padding: 6px;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: rgba(10, 15, 28, 0.96);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 16px 36px rgba(0, 0, 0, 0.55);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.nano-map-layer-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 9px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #e2e8f0;
  font-size: 12px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s ease;
}

.nano-map-layer-item:hover {
  background: rgba(148, 163, 184, 0.14);
}

.nano-map-layer-item.selected {
  background: rgba(56, 189, 248, 0.18);
  color: #7dd3fc;
  font-weight: 600;
}

.nano-map-layer-left,
.nano-map-layer-right {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.nano-map-layer-right {
  flex-shrink: 0;
  white-space: nowrap;
}

.nano-map-layer-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(148, 163, 184, 0.16);
  color: #94a3b8;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  font-weight: 700;
}

.nano-map-cors-tag {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 9px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  white-space: nowrap;
  flex-shrink: 0;
  background: rgba(245, 158, 11, 0.18);
  border: 1px solid rgba(245, 158, 11, 0.4);
  color: #fbbf24;
}

.nano-map-cors-tag.is-proxied {
  background: rgba(16, 185, 129, 0.18);
  border-color: rgba(16, 185, 129, 0.4);
  color: #34d399;
}

.nano-map-layer-check {
  color: #38bdf8;
}

.nano-map-hud-right-stack {
  right: 12px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.nano-map-circle-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid rgba(148, 163, 184, 0.26);
  background: rgba(10, 15, 28, 0.84);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: #e2e8f0;
  cursor: pointer;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.42);
  transition: border-color 0.14s ease, color 0.14s ease, background 0.14s ease;
}

.nano-map-circle-btn:hover,
.nano-map-circle-btn.active {
  border-color: rgba(56, 189, 248, 0.72);
  color: #38bdf8;
  background: rgba(15, 23, 42, 0.94);
}

.nano-map-compass-rotor {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.nano-map-bottom-left-stack {
  left: 12px;
  bottom: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.nano-map-scale-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: rgba(10, 15, 28, 0.82);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  color: #e2e8f0;
  font-size: 11px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.nano-map-scale-bracket {
  display: inline-block;
  height: 6px;
  border-left: 2px solid #38bdf8;
  border-right: 2px solid #38bdf8;
  border-bottom: 2px solid #38bdf8;
}

.nano-map-perf-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid rgba(16, 185, 129, 0.35);
  background: rgba(10, 15, 28, 0.86);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  color: #6ee7b7;
  font-size: 11px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.nano-map-perf-ms {
  color: #f8fafc;
}
</style>
