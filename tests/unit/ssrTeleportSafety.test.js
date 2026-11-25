import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const componentsDir = path.resolve(__dirname, '../../src/components');

describe('SSR Teleport Hydration Safety (SSR-TELEPORT-01)', () => {
  it('every <Teleport> in src/components/*.vue must be guarded by v-if="isMounted..." to prevent SSR body hydration mismatch on #app', () => {
    const files = fs.readdirSync(componentsDir).filter((f) => f.endsWith('.vue')).sort();
    const violations = [];

    for (const file of files) {
      const src = fs.readFileSync(path.join(componentsDir, file), 'utf8');
      const teleportMatches = src.matchAll(/<Teleport\b[^>]*>/gi);
      for (const match of teleportMatches) {
        const tag = match[0];
        const hasMountedGuard = /\bv-if="[^"]*\bisMounted\b[^"]*"/.test(tag);
        if (!hasMountedGuard) {
          violations.push(`${file}: ${tag}`);
        }
      }
    }

    assert.deepEqual(
      violations,
      [],
      `Unguarded <Teleport> tags cause SSR hydration mismatch (rendered: <div id="app">, expected: Symbol(v-cmt)):\n${violations.join('\n')}`
    );
  });
});
