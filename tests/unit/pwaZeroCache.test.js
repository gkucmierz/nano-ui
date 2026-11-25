import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');

test('PWA manifest declares explicit id, standalone mode, and separate any/maskable icons', () => {
  const manifestPath = path.join(root, 'public', 'manifest.webmanifest');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');

  const icons = manifest.icons || [];
  const any512 = icons.find((i) => i.sizes === '512x512' && i.purpose === 'any');
  const maskable512 = icons.find((i) => i.sizes === '512x512' && i.purpose === 'maskable');
  assert.ok(any512, 'Missing 512x512 purpose=any icon');
  assert.ok(maskable512, 'Missing 512x512 purpose=maskable icon');
  assert.notEqual(any512.src.split('?')[0], maskable512.src.split('?')[0]);
  assert.ok(icons.every((i) => i.purpose !== 'any maskable'), 'Must not combine any maskable');
});

test('Zero-Cache Service Worker never writes to CacheStorage and passes requests with cache: no-store', () => {
  const swSource = fs.readFileSync(path.join(root, 'public', 'sw.js'), 'utf8');

  assert.match(swSource, /self\.skipWaiting\(\)/);
  assert.match(swSource, /self\.clients\.claim\(\)/);
  assert.match(swSource, /caches\.delete/);
  assert.match(swSource, /fetch\(request,\s*\{\s*cache:\s*'no-store'\s*\}\)/);
  assert.doesNotMatch(swSource, /caches\.open\(/);
  assert.doesNotMatch(swSource, /\.put\(/);
  assert.doesNotMatch(swSource, /\.addAll\(/);
});

test('vite.config.js permits Skyhook hosts and nginx.conf disables cache on PWA entrypoints', () => {
  const viteCfg = fs.readFileSync(path.join(root, 'vite.config.js'), 'utf8');
  assert.match(viteCfg, /allowedHosts:\s*true/);

  const nginxCfg = fs.readFileSync(path.join(root, 'nginx.conf'), 'utf8');
  for (const ep of ['location = / {', 'location = /index.html', 'location = /sw.js', 'location = /version.json', 'location = /manifest.webmanifest']) {
    assert.ok(nginxCfg.includes(ep), `nginx.conf missing no-store block for ${ep}`);
  }
});
