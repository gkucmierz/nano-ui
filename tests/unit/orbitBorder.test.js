import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveOrbitBorderClasses,
  resolveOrbitBorderStyle,
} from '../../src/utils/coupledSelection.js';
import OrbitBorder, {
  ORBIT_BORDER_CLASS,
  ORBIT_BORDER_ACTIVE_CLASS,
  ORBIT_BORDER_PAUSED_CLASS,
  ORBIT_BORDER_DEFAULTS,
  resolveOrbitBorderOptions,
  computeOrbitBorderArcs,
  buildOrbitBorderStyleVars,
} from '../../src/directives/orbitBorder.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('Standalone Orbiting Border (.nano-orbit-border) & Dual-Stack Local Dev Config', async (t) => {
  await t.test('resolveOrbitBorderClasses & resolveOrbitBorderStyle return deterministic bindings', () => {
    assert.deepEqual(resolveOrbitBorderClasses(false), {
      'nano-orbit-border': true,
      'is-orbit-active': false,
    });
    assert.deepEqual(resolveOrbitBorderClasses(true), {
      'nano-orbit-border': true,
      'is-orbit-active': true,
    });
    assert.deepEqual(resolveOrbitBorderStyle(null), {});
    assert.deepEqual(resolveOrbitBorderStyle('  #38bdf8 '), {
      '--nano-orbit-color': '#38bdf8',
    });
  });

  await t.test('primitives.css defines .nano-orbit-border for both Dark and Light themes and protects .nano-tri-border-card from interior conic bleed', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src/assets/primitives.css'), 'utf8');
    assert.ok(css.includes('.nano-orbit-border.is-orbit-active'));
    assert.ok(css.includes('[data-theme="light"] .nano-orbit-border.is-orbit-active'));
    assert.ok(css.includes('.nano-tri-border-card.is-selected:not(.is-hover-active)::before'));
    assert.ok(css.includes('.nano-tri-border-card.is-hover-active::before'));
    assert.equal(
      css.includes('--nano-tri-bg: var(--bg-panel, var(--nano-bg-card'),
      false,
      '.nano-tri-border-card must never fall back to translucent --nano-bg-card (causes conic-gradient interior bleed)'
    );
  });

  await t.test('vite.config.js & index.html enable dual-stack IPv4/IPv6 host binding and HMR WebSocket CSP', () => {
    const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8');
    assert.match(viteCfg, /server:\s*\{[\s\S]*?host:\s*true/);
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.ok(html.includes('ws: wss:'));
    assert.ok(html.includes("worker-src 'self' blob:"));
  });

  await t.test('v-orbit-border resolves boolean, color string, 2-color tuple, and full config options deterministically', () => {
    assert.equal(resolveOrbitBorderOptions(false).active, false);
    assert.equal(resolveOrbitBorderOptions(null).active, false);

    const defOpts = resolveOrbitBorderOptions(true);
    assert.equal(defOpts.active, true);
    assert.deepEqual(defOpts.colors, [...ORBIT_BORDER_DEFAULTS.colors]);
    assert.equal(defOpts.ratio, 0.5);
    assert.equal(defOpts.fill, 1);

    const single = resolveOrbitBorderOptions('#10b981');
    assert.equal(single.active, true);
    assert.deepEqual(single.colors, ['#10b981']);
    assert.equal(single.ratio, 1);

    const tuple = resolveOrbitBorderOptions(['#f59e0b', '#38bdf8']);
    assert.equal(tuple.active, true);
    assert.deepEqual(tuple.colors, ['#f59e0b', '#38bdf8']);
    assert.equal(tuple.ratio, 0.5);

    const cfg = resolveOrbitBorderOptions({
      colors: ['#f59e0b', '#38bdf8'],
      ratio: 33,
      fill: 68,
      stepPct: 10,
      width: 2,
      duration: 2.5,
      direction: 'ccw',
      paused: true,
      glow: 0.8,
      trackAlpha: 0.2,
    });
    assert.equal(cfg.active, true);
    assert.equal(cfg.ratio, 0.3);
    assert.equal(cfg.fill, 0.7);
    assert.equal(cfg.width, 2);
    assert.equal(cfg.duration, 2.5);
    assert.equal(cfg.direction, 'ccw');
    assert.equal(cfg.paused, true);
    assert.equal(cfg.glow, 0.8);
    assert.equal(cfg.trackAlpha, 0.2);

    // Sanitizes unsafe CSS injection tokens
    const unsafe = resolveOrbitBorderOptions({ colors: ['#f59e0b; background:red', 'oklch(0.72 0.16 230)'] });
    assert.deepEqual(unsafe.colors, ['oklch(0.72 0.16 230)']);

    // Direct weighted array: [{ color, weight }] normalizes total weight (1 + 2.3 = 3.3) to sum = 1
    const weighted = resolveOrbitBorderOptions([
      { color: '#000', weight: 1 },
      { color: '#fff', weight: 2.3 },
    ]);
    assert.equal(weighted.active, true);
    assert.equal(weighted.totalWeight, 3.3);
    assert.equal(weighted.segments.length, 2);
    assert.ok(Math.abs(weighted.segments[0].share - 1 / 3.3) < 1e-4);
    assert.ok(Math.abs(weighted.segments[1].share - 2.3 / 3.3) < 1e-4);
    const wArcs = computeOrbitBorderArcs(weighted);
    assert.equal(wArcs.fillDeg, 360);
    assert.equal(wArcs.segments[0].startDeg, 0);
    assert.equal(wArcs.segments[0].endDeg, 109);
    assert.equal(wArcs.segments[1].startDeg, 109);
    assert.equal(wArcs.segments[1].endDeg, 360);
    assert.equal(wArcs.segments[0].deg + wArcs.segments[1].deg, 360);

    // Zero-weight filtering & N=3 multi-color weighted segments + negative inset for bordered pills
    const multi = resolveOrbitBorderOptions({
      segments: [
        { color: '#f59e0b', weight: 1 },
        { color: '#000000', weight: 0 },
        { color: '#38bdf8', weight: 2 },
        { color: '#10b981', weight: 1 },
      ],
      fill: 0.8,
      inset: -1,
    });
    assert.equal(multi.segments.length, 3);
    assert.equal(multi.totalWeight, 4);
    assert.equal(multi.inset, -1);
    const mArcs = computeOrbitBorderArcs(multi);
    assert.equal(mArcs.fillDeg, 288);
    assert.equal(mArcs.segments.reduce((s, x) => s + x.deg, 0), 288);
    const mVars = buildOrbitBorderStyleVars(multi);
    assert.equal(mVars['--nano-ob-inset'], '-1px');
    assert.equal(mVars['--nano-ob-stops'].includes('var(--nano-border-angle'), false, '--nano-ob-stops must NEVER embed var(--nano-border-angle) so ::before animates live');
    assert.ok(mVars['--nano-ob-stops'].includes('#f59e0b 7.2deg'));
    assert.ok(mVars['--nano-ob-stops'].includes('68.4deg, #38bdf8 75.6deg'));
    assert.ok(mVars['--nano-ob-stops'].includes('212.4deg, #10b981 219.6deg'));
  });

  await t.test('computeOrbitBorderArcs & buildOrbitBorderStyleVars generate smooth 2% blended seams and crisp blend: 0 mode in oklab', () => {
    // 1. Default blend: 0.02 (2% of 360deg = 7.2deg -> +/-3.6deg across junction + 7.2deg leading ramp)
    const partialDual = resolveOrbitBorderOptions({
      colors: ['#f59e0b', '#38bdf8'],
      ratio: 0.4,
      fill: 0.5,
      width: 2,
      duration: 4,
      direction: 'ccw',
      glow: 0.6,
    });
    assert.equal(partialDual.blend, 0.02);
    const arcs = computeOrbitBorderArcs(partialDual);
    assert.equal(arcs.fillDeg, 180);
    assert.equal(arcs.primaryDeg, 72);
    assert.equal(arcs.secondaryDeg, 108);
    assert.equal(arcs.isDual, true);

    const vars = buildOrbitBorderStyleVars(partialDual);
    assert.equal(vars['--nano-ob-stops'].includes('var(--nano-border-angle'), false);
    assert.ok(vars['--nano-ob-stops'].startsWith('color-mix(in oklab, #f59e0b 15%, transparent) 0deg, #f59e0b 7.2deg'));
    assert.ok(vars['--nano-ob-stops'].includes('68.4deg, #38bdf8 75.6deg'));
    assert.ok(vars['--nano-ob-stops'].includes('180deg'));
    assert.equal(vars['--nano-ob-width'], '2px');
    assert.equal(vars['--nano-ob-duration'], '4s');
    assert.equal(vars['--nano-ob-direction'], 'reverse');
    assert.ok(vars['--nano-ob-shadow'].includes('color-mix(in oklab, #f59e0b'));
    assert.ok(vars['--nano-ob-shadow'].includes('color-mix(in oklab, #38bdf8'));

    // 2. Full 360deg cyclic ring with blend: 0.02 wraps seamlessly across 360deg -> 0deg via oklab 50/50 midpoint
    const fullCyclic = resolveOrbitBorderOptions({
      segments: [
        { color: '#f59e0b', weight: 1 },
        { color: '#38bdf8', weight: 2.3 },
      ],
      blend: 0.02,
    });
    const cyclicVars = buildOrbitBorderStyleVars(fullCyclic);
    assert.ok(cyclicVars['--nano-ob-stops'].includes('color-mix(in oklab,'));
    assert.ok(cyclicVars['--nano-ob-stops'].includes('#f59e0b 3.6deg'));
    assert.ok(cyclicVars['--nano-ob-stops'].includes('105.4deg, #38bdf8 112.6deg'));
    assert.ok(cyclicVars['--nano-ob-stops'].includes('356.4deg'));
    assert.ok(cyclicVars['--nano-ob-stops'].endsWith('360deg'));

    // 3. Explicit blend: 0 produces hard razor stops
    const crisp = resolveOrbitBorderOptions({ colors: ['#f59e0b', '#38bdf8'], ratio: 0.4, fill: 0.5, blend: 0 });
    const crispVars = buildOrbitBorderStyleVars(crisp);
    assert.ok(crispVars['--nano-ob-stops'].startsWith('#f59e0b 0deg'));
    assert.ok(crispVars['--nano-ob-stops'].includes('72deg, #38bdf8 72deg'));

    const noGlowSingle = resolveOrbitBorderOptions({ color: '#10b981', fill: 0.6, glow: false });
    const singleVars = buildOrbitBorderStyleVars(noGlowSingle);
    assert.equal(singleVars['--nano-ob-shadow'], 'none');
    assert.ok(singleVars['--nano-ob-stops'].includes('216deg'));
  });

  await t.test('OrbitBorder directive lifecycle mounts, updates, pauses, deactivates, and cleans up DOM/expando completely on unmount', () => {
    const classes = new Set();
    const cssVars = new Map();
    const mockEl = {
      nodeType: 1,
      style: {
        position: '',
        setProperty: (k, v) => cssVars.set(k, v),
        removeProperty: (k) => cssVars.delete(k),
      },
      classList: {
        add: (...names) => names.forEach((n) => classes.add(n)),
        remove: (...names) => names.forEach((n) => classes.delete(n)),
      },
    };

    OrbitBorder.mounted(mockEl, { value: { colors: ['#f59e0b', '#38bdf8'], ratio: 0.3, fill: 0.7 } });
    assert.equal(classes.has(ORBIT_BORDER_CLASS), true);
    assert.equal(classes.has(ORBIT_BORDER_ACTIVE_CLASS), true);
    assert.equal(classes.has(ORBIT_BORDER_PAUSED_CLASS), false);
    assert.equal(mockEl.style.position, 'relative');
    assert.equal(cssVars.size, 6);

    OrbitBorder.updated(mockEl, { value: { colors: ['#f59e0b', '#38bdf8'], paused: true } });
    assert.equal(classes.has(ORBIT_BORDER_PAUSED_CLASS), true);

    OrbitBorder.updated(mockEl, { value: false });
    assert.equal(classes.has(ORBIT_BORDER_ACTIVE_CLASS), false);
    assert.equal(classes.has(ORBIT_BORDER_PAUSED_CLASS), false);
    assert.equal(cssVars.size, 0);
    assert.equal(mockEl.style.position, '');

    OrbitBorder.updated(mockEl, { value: '#10b981' });
    assert.equal(classes.has(ORBIT_BORDER_ACTIVE_CLASS), true);
    assert.equal(mockEl.style.position, 'relative');

    OrbitBorder.unmounted(mockEl);
    assert.equal(classes.size, 0);
    assert.equal(cssVars.size, 0);
    assert.equal(mockEl.style.position, '');
    assert.equal('_orbitBorderState' in mockEl, false);
  });

  await t.test('primitives.css, src/index.js, and orbitBorder.js obey CSS/TS/no-typeof invariants', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src/assets/primitives.css'), 'utf8');
    assert.ok(css.includes('.nano-v-orbit-border.is-nano-orbit-active::before'));
    assert.ok(css.includes('from var(--nano-border-angle, 0deg) var(--nano-in-oklab)'));
    assert.ok(css.includes('var(--nano-ob-stops'));
    assert.ok(css.includes('mask-composite: exclude'));
    assert.ok(css.includes('@media (prefers-reduced-motion: no-preference)'));
    assert.ok(css.includes('.is-nano-orbit-paused::before'));

    const indexSrc = fs.readFileSync(path.join(ROOT, 'src/index.js'), 'utf8');
    assert.ok(indexSrc.includes('app.directive(`${dp}orbit-border`, OrbitBorder)'));
    assert.ok(indexSrc.includes('OrbitBorder as vOrbitBorder'));

    const dirSrc = fs.readFileSync(path.join(ROOT, 'src/directives/orbitBorder.js'), 'utf8');
    assert.equal(/\btypeof\b/.test(dirSrc), false, 'orbitBorder.js must use @gkucmierz/utils type helpers instead of raw typeof');
  });
});
