/**
 * @file src/utils/map-tile-worker.js
 * @description Zero-bundling-friction inline Web Worker client for off-main-thread
 * slippy-tile ImageBitmap decoding with Referer-preserving main-thread network fetch.
 *
 * CRITICAL (OSM Tile Usage Policy):
 * Calling `fetch()` inside a `blob:` Web Worker strips the page `Referer` header per the
 * Fetch specification, causing `tile.openstreetmap.org` to respond with `403 Access blocked`
 * tiles. Fetching asynchronously on the main thread preserves `Referer` (`strict-origin-when-cross-origin`)
 * with zero main-thread blocking (network I/O runs in the browser network process), then transfers
 * the raw `ArrayBuffer` zero-copy into the dedicated Worker for off-thread `createImageBitmap()`
 * decoding before transferring the decoded `ImageBitmap` back.
 */

import { isCallable } from './type.js';

export const MAP_TILE_WORKER_SOURCE = `
self.onmessage = async (event) => {
  const msg = event && event.data;
  if (!msg || !msg.type) return;

  if (msg.type === 'decode' && msg.key && msg.buffer) {
    const key = msg.key;
    const url = msg.url || '';
    const mimeType = msg.mimeType || 'image/png';
    try {
      const blob = new Blob([msg.buffer], { type: mimeType });
      const bitmap = await createImageBitmap(blob);
      self.postMessage({ type: 'loaded', key, url, bitmap }, [bitmap]);
    } catch (err) {
      self.postMessage({
        type: 'error',
        key,
        url,
        message: err && err.message ? String(err.message) : 'Tile decode failed'
      });
    }
  }
};
`;

/**
 * Checks whether the current runtime supports Blob Web Workers + ImageBitmap decoding.
 */
export function isMapTileWorkerSupported() {
  return (
    isCallable(globalThis.Worker) &&
    isCallable(globalThis.Blob) &&
    isCallable(globalThis.createImageBitmap) &&
    isCallable(globalThis.fetch) &&
    Boolean(globalThis.URL) &&
    isCallable(globalThis.URL.createObjectURL)
  );
}

/**
 * Creates a single dedicated Web Worker tile decoder client.
 * Returns `{ active, requestTile, cancelTiles, clear, dispose }`.
 */
export function createMapTileWorkerClient({ onLoaded, onError } = {}) {
  let worker = null;
  let blobUrl = '';
  let disposed = false;
  const inFlight = new Map();
  const canceledKeys = new Set();

  if (isMapTileWorkerSupported()) {
    try {
      const blob = new Blob([MAP_TILE_WORKER_SOURCE], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      worker = new Worker(blobUrl);
      worker.onmessage = (event) => {
        if (disposed) return;
        const msg = event?.data;
        if (!msg) return;
        const key = msg.key || '';
        if (msg.type === 'loaded' && msg.bitmap) {
          if (canceledKeys.has(key)) {
            canceledKeys.delete(key);
            if (isCallable(msg.bitmap.close)) msg.bitmap.close();
            return;
          }
          if (isCallable(onLoaded)) {
            onLoaded(msg);
          } else if (isCallable(msg.bitmap.close)) {
            msg.bitmap.close();
          }
        } else if (msg.type === 'error') {
          if (canceledKeys.has(key)) {
            canceledKeys.delete(key);
            return;
          }
          if (isCallable(onError)) {
            onError(msg);
          }
        }
      };
      worker.onerror = (err) => {
        if (disposed) return;
        if (isCallable(onError)) {
          onError({ key: '', url: '', message: err?.message || 'Worker error' });
        }
      };
    } catch {
      if (blobUrl && globalThis.URL && isCallable(globalThis.URL.revokeObjectURL)) {
        URL.revokeObjectURL(blobUrl);
      }
      blobUrl = '';
      worker = null;
    }
  }

  function abortAll() {
    for (const [k, ctrl] of inFlight.entries()) {
      canceledKeys.add(k);
      if (ctrl && isCallable(ctrl.abort)) ctrl.abort();
    }
    inFlight.clear();
  }

  return {
    get active() {
      return Boolean(worker) && !disposed;
    },
    requestTile(key, url) {
      if (!worker || disposed || !key || !url) return false;
      if (inFlight.has(key)) return true;
      canceledKeys.delete(key);

      const ctrl = isCallable(globalThis.AbortController) ? new globalThis.AbortController() : null;
      inFlight.set(key, ctrl);

      globalThis
        .fetch(url, {
          mode: 'cors',
          credentials: 'omit',
          referrerPolicy: 'strict-origin-when-cross-origin',
          signal: ctrl ? ctrl.signal : undefined
        })
        .then(async (res) => {
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const mimeType = res.headers?.get?.('content-type') || 'image/png';
          const buffer = await res.arrayBuffer();
          inFlight.delete(key);
          if (disposed || canceledKeys.has(key) || (ctrl && ctrl.signal.aborted)) {
            canceledKeys.delete(key);
            return;
          }
          if (!worker) return;
          worker.postMessage({ type: 'decode', key, url, buffer, mimeType }, [buffer]);
        })
        .catch((err) => {
          inFlight.delete(key);
          if (disposed || canceledKeys.has(key) || err?.name === 'AbortError') {
            canceledKeys.delete(key);
            return;
          }
          if (isCallable(onError)) {
            onError({
              key,
              url,
              message: err?.message ? String(err.message) : 'Tile fetch failed'
            });
          }
        });

      return true;
    },
    cancelTiles(keys) {
      if (disposed || !Array.isArray(keys) || keys.length === 0) return;
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        canceledKeys.add(k);
        const ctrl = inFlight.get(k);
        if (ctrl && isCallable(ctrl.abort)) {
          ctrl.abort();
        }
        inFlight.delete(k);
      }
    },
    clear() {
      if (disposed) return;
      abortAll();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      abortAll();
      canceledKeys.clear();
      if (worker) {
        try {
          worker.terminate();
        } catch {
          // ignore
        }
        worker = null;
      }
      if (blobUrl && globalThis.URL && isCallable(globalThis.URL.revokeObjectURL)) {
        URL.revokeObjectURL(blobUrl);
        blobUrl = '';
      }
    }
  };
}
