import { tracker } from '@gkucmierz/analytics';
import { is } from '../utils/type.js';
import { createAppInstance } from './app-factory.js';

const hasWindow = Boolean(globalThis.window);
const hasDocument = Boolean(globalThis.document);

if (hasWindow) {
  tracker.init('nano-ui', 'https://analytics.7u.pl');

  // Register strict zero-cache PWA Service Worker for standalone mobile verification loops
  const sw = globalThis.navigator?.serviceWorker;
  if (sw && is(sw.register, 'function')) {
    const registerZeroCacheSw = () => {
      sw.register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((reg) => {
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          if (hasDocument) {
            globalThis.document.addEventListener('visibilitychange', () => {
              if (globalThis.document.visibilityState === 'visible') {
                reg.update().catch(() => {});
              }
            });
          }
        })
        .catch(() => {});
    };

    if (hasDocument && globalThis.document.readyState === 'complete') {
      registerZeroCacheSw();
    } else {
      globalThis.window.addEventListener('load', registerZeroCacheSw, { once: true });
    }
  }
}

const hasSsrMarkup =
  hasDocument &&
  Boolean(globalThis.document.getElementById('app')?.firstElementChild);

const { app, router } = createAppInstance({
  isServer: false,
  hydrate: hasSsrMarkup,
});

router.isReady().then(() => {
  app.mount('#app');
});
