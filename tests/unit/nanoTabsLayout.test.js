import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const tabsSfc = readFileSync(resolve(__dirname, '../../src/components/NanoTabs.vue'), 'utf8');
const primitivesCss = readFileSync(resolve(__dirname, '../../src/assets/primitives.css'), 'utf8');

describe('NanoTabs Flex-Column Layout Invariant (No 100% Height Cascade Leak)', () => {
  it('locks .nano-tabs in NanoTabs.vue to height: auto and flex-shrink: 0 so vertical sidebars never stretch the tab strip', () => {
    const tabsRuleMatch = tabsSfc.match(/\.nano-tabs\s*\{([^}]+)\}/);
    assert.ok(tabsRuleMatch, 'Expected .nano-tabs root rule in NanoTabs.vue');
    const ruleBody = tabsRuleMatch[1];
    assert.match(ruleBody, /height:\s*auto;/, 'NanoTabs .nano-tabs must explicitly reset height: auto');
    assert.match(ruleBody, /flex-shrink:\s*0;/, 'NanoTabs .nano-tabs must set flex-shrink: 0');
  });

  it('prevents legacy primitives.css .nano-tabs { height: 100% } from colliding with docked or segmented NanoTabs components', () => {
    assert.equal(
      /^\.nano-tabs\s*\{[^}]*height:\s*100%/m.test(primitivesCss),
      false,
      'primitives.css must not apply unscoped .nano-tabs { height: 100% } to NanoTabs component roots'
    );
    assert.ok(
      primitivesCss.includes('.nano-tabs:not(.nano-tabs--docked):not(.nano-tabs--segmented)'),
      'primitives.css legacy toolbar tab rule must exclude NanoTabs component variants'
    );
  });
});
