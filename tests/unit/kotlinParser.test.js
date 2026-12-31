import test from 'node:test';
import assert from 'node:assert/strict';
import { kotlinParser } from '../../src/parsers/kotlin.js';
import { PARSER_MAP } from '../../src/parsers/index.js';
import { detectLangFromPath } from '../../src/utils/git-diff.js';
import { registerParser, highlightCode } from '../../src/utils/syntax-highlighter.js';

test('kotlinParser registers cleanly and detects .kt / .kts paths', () => {
  assert.equal(kotlinParser.id, 'kotlin');
  assert.equal(PARSER_MAP.kotlin, kotlinParser);
  assert.equal(PARSER_MAP.kt, kotlinParser);
  assert.equal(PARSER_MAP.kts, kotlinParser);

  assert.equal(detectLangFromPath('src/main/kotlin/MobileDesktopBridgeHost.kt'), 'kotlin');
  assert.equal(detectLangFromPath('android/app/build.gradle.kts'), 'kotlin');

  registerParser(kotlinParser);
  const html = highlightCode('data class Pairing(val room: String = "ab12")\nfun start(): Boolean = true', 'kotlin');
  assert.match(html, /hljs-keyword/);
  assert.match(html, /hljs-string/);
});
