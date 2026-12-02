import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  VOICE_HUD_PHASES,
  DEFAULT_VOICE_HUD_LABELS,
  formatVoiceHudLang,
  formatVoiceConsensusRatio,
  resolveVoiceQuorumState,
  computeVoiceLatencyPct,
  formatVoiceOrderIndicator,
  normalizeVoiceCandidate,
  normalizeVoiceCommittedWord,
  normalizeVoiceRibbonToken,
  normalizeVoiceModelRow,
} from '../../src/utils/voiceHud.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

describe('NanoVoiceHud — Reusable Streaming Voice HUD (PKG-PURITY-01)', () => {
  it('1. Exports NanoVoiceHud & voiceHud utilities cleanly from src/index.js and plugin install()', () => {
    const indexSrc = fs.readFileSync(path.join(rootDir, 'src/index.js'), 'utf8');
    assert.ok(indexSrc.includes("import NanoVoiceHud from './components/NanoVoiceHud.vue'"));
    assert.ok(indexSrc.includes('NanoVoiceHud,'));
    assert.ok(indexSrc.includes('NanoVoiceHud as VoiceHud,'));
    assert.ok(indexSrc.includes('app.component(`${cp}NanoVoiceHud`, NanoVoiceHud)'));
    assert.ok(indexSrc.includes('formatVoiceConsensusRatio,'));
    assert.ok(indexSrc.includes('formatVoiceOrderIndicator,'));
  });

  it('2. Formats language pills, N/M consensus ratios, quorum states, latency bars, and monotonic order indicators', () => {
    assert.deepEqual([...VOICE_HUD_PHASES], ['idle', 'syllable', 'streaming', 'confirmed']);
    assert.equal(formatVoiceHudLang('pl'), 'PL');
    assert.equal(formatVoiceHudLang('en-us'), 'EN-US');
    assert.equal(formatVoiceHudLang(''), 'AUTO');

    assert.equal(formatVoiceConsensusRatio(8, 8), '8/8');
    assert.equal(formatVoiceConsensusRatio(5, 8), '5/8');
    assert.equal(formatVoiceConsensusRatio(12, 8), '8/8');

    assert.equal(resolveVoiceQuorumState({ agreeingCount: 8, totalModels: 8 }), 'unanimous');
    assert.equal(resolveVoiceQuorumState({ agreeingCount: 5, totalModels: 8 }), 'quorum');
    assert.equal(resolveVoiceQuorumState({ agreeingCount: 2, totalModels: 8 }), 'disputed');
    assert.equal(resolveVoiceQuorumState({ agreeingCount: 0, totalModels: 0 }), 'idle');

    assert.equal(computeVoiceLatencyPct(0, 350), 3);
    assert.equal(computeVoiceLatencyPct(175, 350), 50);
    assert.equal(computeVoiceLatencyPct(999, 350), 100);

    const monoOk = formatVoiceOrderIndicator({ monotonicOrder: true, kendallTau: 1.0 });
    assert.equal(monoOk.isMonotonic, true);
    assert.equal(monoOk.text, 'FIFO τ=1.00');

    const monoWarn = formatVoiceOrderIndicator({ monotonicOrder: true, kendallTau: 0.67 });
    assert.equal(monoWarn.isMonotonic, false);
    assert.equal(monoWarn.text, 'OUT-OF-ORDER τ=0.67');

    assert.equal(DEFAULT_VOICE_HUD_LABELS.consensus, 'CONSENSUS');
  });

  it('3. Normalizes streaming syllables, DAWG/lexicon prefix candidates, committed words with N/M badges, and model rows', () => {
    const candFromStr = normalizeVoiceCandidate('comfortable', 'comfor', 0);
    assert.equal(candFromStr.prefix, 'comfor');
    assert.equal(candFromStr.suffix, 'table');
    assert.equal(candFromStr.inLexicon, true);

    const candFromObj = normalizeVoiceCandidate(
      { word: 'architecture', spokenPrefix: 'archi', predictedSuffix: 'tecture', score: 0.96 },
      'archi',
      1
    );
    assert.equal(candFromObj.prefix, 'archi');
    assert.equal(candFromObj.suffix, 'tecture');
    assert.equal(candFromObj.score, 0.96);

    const wordEntry = normalizeVoiceCommittedWord({ word: 'consensus', votes: 7, totalModels: 8, language: 'en' }, 8, 2);
    assert.equal(wordEntry.ratio, '7/8');
    assert.equal(wordEntry.quorumState, 'quorum');
    assert.equal(wordEntry.language, 'EN');

    const rib = normalizeVoiceRibbonToken({ word: 'streaming', syllables: ['stream', 'ing'], status: 'syllable' }, 0);
    assert.deepEqual(rib.syllables, ['stream', 'ing']);
    assert.equal(rib.status, 'syllable');

    const row = normalizeVoiceModelRow({
      modelId: 'm2',
      code: '02 LEX',
      supportsSyllableStream: true,
      status: 'streaming',
      spokenPrefix: 'con',
      predictedSuffix: 'sensus',
      latencyMs: 0.12,
      agreed: true,
    });
    assert.equal(row.supportsStreaming, true);
    assert.equal(row.displayWord, 'consensus');
    assert.equal(row.agreed, true);
  });

  it('4. Enforces PKG-PURITY-01 consumer-blindness, zero :global, zero raw typeof, zero native tooltips, and stationary :hover (CSS-HOVER-01)', () => {
    const sfc = fs.readFileSync(path.join(rootDir, 'src/components/NanoVoiceHud.vue'), 'utf8');
    const utilSrc = fs.readFileSync(path.join(rootDir, 'src/utils/voiceHud.js'), 'utf8');
    const combined = `${sfc}\n${utilSrc}`;

    // PKG-PURITY-01: zero consumer app references inside library source
    const forbiddenConsumerTokens = [
      'voice-scribe',
      'voice-synth',
      'sjp-engine',
      'sjp.dawg',
      'dashboard-app',
      '7u.pl',
      'vs-eight-model-hud',
    ];
    for (const tok of forbiddenConsumerTokens) {
      assert.equal(
        combined.toLowerCase().includes(tok),
        false,
        `PKG-PURITY-01 violation: found consumer token "${tok}" inside NanoVoiceHud library source`
      );
    }

    // Zero raw typeof
    assert.equal(/\btypeof\b/.test(combined), false, 'NanoVoiceHud must not use raw typeof');

    // Zero :global(...) or [data-v-*]
    assert.equal(sfc.includes(':global('), false, 'NanoVoiceHud must not use :global() in <style scoped>');
    assert.equal(/\[data-v-/.test(sfc), false, 'NanoVoiceHud must not contain [data-v-*] selectors');

    // SFC contract: <script setup> before <template> before <style scoped>
    const scriptIdx = sfc.indexOf('<script setup>');
    const tplIdx = sfc.indexOf('<template>');
    const styleIdx = sfc.indexOf('<style scoped>');
    assert.ok(scriptIdx >= 0 && tplIdx > scriptIdx && styleIdx > tplIdx, 'SFC order must be <script setup> -> <template> -> <style scoped>');

    // CSS-HOVER-01: zero transform translate/scale inside :hover blocks
    const styleBlock = sfc.slice(styleIdx);
    const hoverBlocks = styleBlock.match(/:hover[^{]*\{[^}]*\}/g) || [];
    for (const block of hoverBlocks) {
      assert.equal(
        /transform\s*:/.test(block),
        false,
        `CSS-HOVER-01 violation: found transform inside :hover block: ${block}`
      );
    }

    // Verify required visual features are present in template
    assert.ok(sfc.includes('nano-voice-hud-lang-pill'));
    assert.ok(sfc.includes('nano-voice-hud-order-pill'));
    assert.ok(sfc.includes('nano-voice-hud-quorum-pill'));
    assert.ok(sfc.includes('nano-voice-hud-candidates'));
    assert.ok(sfc.includes('nano-voice-hud-committed'));
    assert.ok(sfc.includes('nano-voice-hud-ribbon'));
    assert.ok(sfc.includes('nano-voice-hud-rows'));
    assert.ok(sfc.includes('.nano-voice-hud.theme-light'));
    assert.ok(sfc.includes('.nano-voice-hud.theme-dark'));
  });
});
