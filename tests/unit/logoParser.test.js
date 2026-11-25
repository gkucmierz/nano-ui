import test from 'node:test';
import assert from 'node:assert/strict';
import {
  highlightCode,
  highlightLogo,
  isParserRegistered,
} from '../../src/utils/syntax-highlighter.js';
import { detectLangFromPath } from '../../src/utils/git-diff.js';
import { logoParser, LOGO_COMPLETIONS } from '../../src/parsers/logo.js';

test('logoParser registers under canonical id "logo" and aliases, and detects .logo/.lgo paths', () => {
  assert.equal(logoParser.id, 'logo');
  for (const id of ['logo', 'logomocja', 'imagine-logo', 'lgo', 'lgm', 'ucblogo']) {
    assert.equal(isParserRegistered(id), true, `Expected parser alias "${id}" to be registered`);
  }
  assert.equal(detectLangFromPath('mandelbrot.logo'), 'logo');
  assert.equal(detectLangFromPath('fraktal.lgo'), 'logo');
  assert.equal(detectLangFromPath('mandelbrot-showoff.lgm'), 'logo');
  assert.equal(detectLangFromPath('scena.logomocja'), 'logo');
  assert.ok(Array.isArray(LOGO_COMPLETIONS) && LOGO_COMPLETIONS.length >= 20);
});

test('highlightLogo highlights Polish Imagine Logo / Logomocja syntax including Polish diacritics', () => {
  const sample = [
    '; Fraktal testowy w Imagine Logo',
    'oto drzewo :długość :głębokość',
    '  jeśli :głębokość = 0 [stop]',
    '  lokalna "kąt',
    '  niech "kąt 25',
    '  ustalkp [56 189 248]',
    '  ukp [251 191 36] ugp 2 ustalPoz [-240 180]',
    '  powtórz 2 [',
    '    np :długość',
    '    pw :kąt',
    '    drzewo :długość * 0.72 :głębokość - 1',
    '    lw :kąt * 2',
    '  ]',
    '  wynik nrpowt',
    'już',
  ].join('\n');

  const html = highlightLogo(sample);

  assert.match(html, /<span class="hljs-comment">; Fraktal testowy w Imagine Logo<\/span>/);
  assert.match(html, /<span class="hljs-keyword">oto<\/span>/);
  assert.match(html, /<span class="hljs-title function_">drzewo<\/span>/);
  assert.match(html, /<span class="hljs-variable">:długość<\/span>/);
  assert.match(html, /<span class="hljs-variable">:głębokość<\/span>/);
  assert.match(html, /<span class="hljs-keyword">jeśli<\/span>/);
  assert.match(html, /<span class="hljs-keyword">powtórz<\/span>/);
  assert.match(html, /<span class="hljs-keyword">już<\/span>/);
  assert.match(html, /<span class="hljs-string">&quot;kąt<\/span>/);
  assert.match(html, /<span class="hljs-built_in">ustalkp<\/span>/);
  assert.match(html, /<span class="hljs-built_in">ukp<\/span>/);
  assert.match(html, /<span class="hljs-built_in">ugp<\/span>/);
  assert.match(html, /<span class="hljs-built_in">ustalPoz<\/span>/);
  assert.match(html, /<span class="hljs-built_in">np<\/span>/);
  assert.match(html, /<span class="hljs-literal">nrpowt<\/span>/);
  assert.match(html, /<span class="hljs-number">0\.72<\/span>/);
});

test('highlightCode supports classic English UCBLogo dialect via alias "logomocja" and "logo"', () => {
  const enSample = [
    '; Classic UCBLogo square',
    'to square :size',
    '  repeat 4 [fd :size rt 90]',
    'end',
  ].join('\n');

  const html = highlightCode(enSample, 'logomocja');
  assert.match(html, /<span class="hljs-keyword">to<\/span>/);
  assert.match(html, /<span class="hljs-title function_">square<\/span>/);
  assert.match(html, /<span class="hljs-keyword">repeat<\/span>/);
  assert.match(html, /<span class="hljs-built_in">fd<\/span>/);
  assert.match(html, /<span class="hljs-built_in">rt<\/span>/);
  assert.match(html, /<span class="hljs-keyword">end<\/span>/);
});
