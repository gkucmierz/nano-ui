import fs from 'node:fs';
import crypto from 'node:crypto';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { resolve } from 'path';
import { fileURLToPath } from 'url';
import { nanoUi } from './src/vite/index.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const pkg = JSON.parse(fs.readFileSync(resolve(__dirname, 'package.json'), 'utf8'));
const pkgVersion = pkg.version || '1.0.0';
const buildId = `${pkgVersion}-${Date.now()}`;

function computePublicAssetHash(relFile) {
  try {
    const buf = fs.readFileSync(resolve(__dirname, 'public', relFile));
    return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);
  } catch {
    return buildId;
  }
}

function createVersionPayload() {
  return JSON.stringify(
    {
      name: 'nano-ui',
      domain: 'nano-ui.7u.pl',
      version: pkgVersion,
      buildId,
      builtAt: new Date().toISOString(),
      assets: {
        'og-image.png': computePublicAssetHash('og-image.png'),
        'nano-ui-dark.svg': computePublicAssetHash('nano-ui-dark.svg'),
        'nano-ui-light.svg': computePublicAssetHash('nano-ui-light.svg'),
        'apple-touch-icon.png': computePublicAssetHash('apple-touch-icon.png'),
        'pwa-192x192.png': computePublicAssetHash('pwa-192x192.png'),
        'pwa-512x512.png': computePublicAssetHash('pwa-512x512.png'),
        'pwa-maskable-512x512.png': computePublicAssetHash('pwa-maskable-512x512.png'),
        'manifest.webmanifest': computePublicAssetHash('manifest.webmanifest'),
      },
    },
    null,
    2
  );
}

function nanoUiPwaPlugin(isApp) {
  const attachNoStoreMiddleware = (server) => {
    server.middlewares.use((req, res, next) => {
      const pathname = (req.url || '/').split('?')[0];
      // Prevent browser / Skyhook / CDN proxy caching during live dev & preview loops
      // so Vite pre-bundled dep hashes (?v=...) never mix stale and fresh Vue instances.
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      if (pathname === '/version.json') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
        });
        res.end(createVersionPayload());
        return;
      }
      if (pathname === '/manifest.webmanifest') {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      }
      next();
    });
  };

  return {
    name: 'nano-ui-zero-cache-pwa',
    enforce: 'post',
    configureServer: attachNoStoreMiddleware,
    configurePreviewServer: attachNoStoreMiddleware,
    transformIndexHtml(html) {
      const darkSvgHash = computePublicAssetHash('nano-ui-dark.svg');
      const lightSvgHash = computePublicAssetHash('nano-ui-light.svg');
      const appleHash = computePublicAssetHash('apple-touch-icon.png');
      const pwa192Hash = computePublicAssetHash('pwa-192x192.png');
      const pwa512Hash = computePublicAssetHash('pwa-512x512.png');
      const manifestHash = computePublicAssetHash('manifest.webmanifest');
      const ogHash = computePublicAssetHash('og-image.png');
      return html
        .replace(/\/nano-ui-dark\.svg(\?v=[a-zA-Z0-9_-]+)?/g, `/nano-ui-dark.svg?v=${darkSvgHash}`)
        .replace(/\/nano-ui-light\.svg(\?v=[a-zA-Z0-9_-]+)?/g, `/nano-ui-light.svg?v=${lightSvgHash}`)
        .replace(/\/apple-touch-icon\.png(\?v=[a-zA-Z0-9_-]+)?/g, `/apple-touch-icon.png?v=${appleHash}`)
        .replace(/\/pwa-192x192\.png(\?v=[a-zA-Z0-9_-]+)?/g, `/pwa-192x192.png?v=${pwa192Hash}`)
        .replace(/\/pwa-512x512\.png(\?v=[a-zA-Z0-9_-]+)?/g, `/pwa-512x512.png?v=${pwa512Hash}`)
        .replace(/\/manifest\.webmanifest(\?v=[a-zA-Z0-9_-]+)?/g, `/manifest.webmanifest?v=${manifestHash}`)
        .replace(/\/og-image\.png(\?v=[a-zA-Z0-9_-]+)?/g, `/og-image.png?v=${ogHash}`);
    },
    generateBundle() {
      if (!isApp) return;
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: createVersionPayload(),
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const isApp = mode === 'app' || mode === 'ssg';
  const outDir = mode === 'ssg' ? 'dist-ssg' : isApp ? 'dist-app' : 'dist';

  return {
    resolve: {
      dedupe: ['vue', 'vue-router'],
    },
    define: {
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'true',
      __APP_VERSION__: JSON.stringify(pkgVersion),
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    plugins: [
      vue({
        template: {
          compilerOptions: {
            isPreTag: tag => tag === 'pre' || tag === 'NanoCodeBlock' || tag === 'nano-code-block',
          },
        },
      }),
      nanoUi(),
      nanoUiPwaPlugin(isApp),
      {
        name: 'preview-clean-url-redirect',
        configurePreviewServer(server) {
          server.middlewares.use((req, res, next) => {
            const [pathname, query] = (req.url || '').split('?');
            if (pathname !== '/' && pathname.endsWith('/')) {
              const safePath = '/' + pathname.replace(/^\/+/, '').replace(/\/+$/, '');
              const cleanPath = safePath + (query ? `?${query}` : '');
              res.writeHead(301, { Location: cleanPath });
              return res.end();
            }
            next();
          });
        },
      },
    ],
    server: {
      host: true,
      allowedHosts: true,
      port: 33164,
      strictPort: true,
    },
    preview: {
      host: true,
      allowedHosts: true,
      port: 33164,
      strictPort: true,
    },
    build: isApp
      ? {
        outDir,
        emptyOutDir: true,
      }
      : {
        lib: {
          entry: {
            'nano-ui': resolve(__dirname, 'src/index.js'),
            'vite': resolve(__dirname, 'src/vite/index.js'),
            'parsers/index': resolve(__dirname, 'src/parsers/index.js'),
            'parsers/javascript': resolve(__dirname, 'src/parsers/javascript.js'),
            'parsers/typescript': resolve(__dirname, 'src/parsers/typescript.js'),
            'parsers/vue': resolve(__dirname, 'src/parsers/vue.js'),
            'parsers/css': resolve(__dirname, 'src/parsers/css.js'),
            'parsers/json': resolve(__dirname, 'src/parsers/json.js'),
            'parsers/bash': resolve(__dirname, 'src/parsers/bash.js'),
            'parsers/markdown': resolve(__dirname, 'src/parsers/markdown.js'),
            'parsers/rust': resolve(__dirname, 'src/parsers/rust.js'),
            'parsers/python': resolve(__dirname, 'src/parsers/python.js'),
            'parsers/sql': resolve(__dirname, 'src/parsers/sql.js'),
            'parsers/yaml': resolve(__dirname, 'src/parsers/yaml.js'),
            'parsers/go': resolve(__dirname, 'src/parsers/go.js'),
            'parsers/kotlin': resolve(__dirname, 'src/parsers/kotlin.js'),
            'parsers/dockerfile': resolve(__dirname, 'src/parsers/dockerfile.js'),
            'parsers/diff': resolve(__dirname, 'src/parsers/diff.js'),
            'parsers/api': resolve(__dirname, 'src/parsers/api.js'),
            'parsers/nanosound': resolve(__dirname, 'src/parsers/nanosound.js'),
            'parsers/glsl': resolve(__dirname, 'src/parsers/glsl.js'),
            'parsers/blender': resolve(__dirname, 'src/parsers/blender.js'),
            'parsers/glb': resolve(__dirname, 'src/parsers/glb.js'),
            'parsers/logo': resolve(__dirname, 'src/parsers/logo.js'),
          },
          formats: ['es'],
          fileName: (format, entryName) => `${entryName}.js`,
        },
        rollupOptions: {
          external: ['vue', 'vite', /^node:/],
        },
      },
  };
});
