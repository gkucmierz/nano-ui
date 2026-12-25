import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { highlightCode } from '../../src/utils/syntax-highlighter.js';

describe('JavaScript & TypeScript Parser — Unicode Object Keys (UTF-8 IdentifierName)', () => {
  test('highlights unquoted Polish/UTF-8 object keys as one unbroken hljs-attr token in JS', () => {
    const code = [
      'const map = {',
      "  bitcoinów: 'Bitkojnów',",
      "  łódź: 'Łódź',",
      "  giteą: 'Gi-teą',",
      "  new: 'keyword-ok',",
      '};',
    ].join('\n');

    const html = highlightCode(code, 'javascript');
    assert.ok(html.includes('<span class="hljs-attr">bitcoinów</span>:'), `Expected full attr token for bitcoinów, got:\n${html}`);
    assert.ok(html.includes('<span class="hljs-attr">łódź</span>:'), `Expected full attr token for łódź, got:\n${html}`);
    assert.ok(html.includes('<span class="hljs-attr">giteą</span>:'), `Expected full attr token for giteą, got:\n${html}`);
    assert.ok(html.includes('<span class="hljs-attr">new</span>:'), `Expected full attr token for reserved keyword key new, got:\n${html}`);
  });

  test('highlights unquoted Polish/UTF-8 object keys in TypeScript as well', () => {
    const html = highlightCode("const cfg: Record<string, string> = { żółć: 'ok' };", 'typescript');
    assert.ok(html.includes('<span class="hljs-attr">żółć</span>:'), `Expected full attr token for żółć in TS, got:\n${html}`);
  });
});
