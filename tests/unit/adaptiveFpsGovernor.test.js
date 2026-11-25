import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LAG_DETECTOR_THRESHOLD_MS,
  createAdaptiveFpsGovernor,
  resolveHardwareQualitySeed,
  evaluateSmoothnessSamples,
  probeDeviceSmoothness,
} from '../../src/utils/adaptiveFpsGovernor.js';

describe('Adaptive 60-FPS Particle & FX Quality Governor (ADAPTIVE-60FPS-01)', () => {
  test('resolveHardwareQualitySeed honors prefers-reduced-motion and hardware concurrency/memory tiers', () => {
    assert.equal(
      resolveHardwareQualitySeed({
        minScale: 0.25,
        maxScale: 1.0,
        env: {
          navigator: { hardwareConcurrency: 12, deviceMemory: 16 },
          matchMedia: () => ({ matches: true }),
        },
      }),
      0.25
    );

    assert.equal(
      resolveHardwareQualitySeed({
        minScale: 0.25,
        maxScale: 1.0,
        env: {
          navigator: { hardwareConcurrency: 10, deviceMemory: 16 },
          matchMedia: () => ({ matches: false }),
        },
      }),
      1.0
    );

    assert.equal(
      resolveHardwareQualitySeed({
        minScale: 0.25,
        maxScale: 1.0,
        env: {
          navigator: { hardwareConcurrency: 2, deviceMemory: 2 },
          matchMedia: () => ({ matches: false }),
        },
      }),
      0.42
    );
  });

  test('steps down rapidly on sustained >18.7ms overload, ignores >125ms tab-switch spikes, and holds deadband steady', () => {
    const gov = createAdaptiveFpsGovernor({
      initialScale: 1.0,
      minScale: 0.25,
      maxScale: 1.0,
      overBudgetStreakRequired: 8,
      downCooldownMs: 100,
      upCooldownMs: 1200,
    });

    // Tab backgrounding spike (450 ms) must be ignored completely
    gov.sampleFrame(450, 1.2);
    assert.equal(gov.getScale(), 1.0);

    // Sustained 28ms frames (~35 FPS) trigger fast multiplicative relief
    for (let i = 0; i < 20; i++) {
      gov.sampleFrame(28, 13.5);
    }
    const reduced = gov.getScale();
    assert.ok(reduced < 1.0 && reduced >= 0.25, `Expected reduced scale < 1.0, got ${reduced}`);
    assert.ok(gov.scaleCount(120, 24) < 120);

    // Steady 16.6ms frames inside deadband hold scale strictly constant (zero oscillation)
    const heldScale = gov.getScale();
    for (let i = 0; i < 60; i++) {
      gov.sampleFrame(16.6, 3.0);
    }
    assert.equal(gov.getScale(), heldScale);

    // Sustained 12.0ms headroom for >1.2s gradually steps back up
    for (let i = 0; i < 140; i++) {
      gov.sampleFrame(12.0, 2.0);
    }
    assert.ok(gov.getScale() > heldScale, 'Expected cautious additive recovery on sustained headroom');
    assert.ok(gov.scaleDpr(2.0, 2.0, 1.0) >= 1.0);
  });

  test('evaluateSmoothnessSamples & probeDeviceSmoothness gate optional ambient FX on clean 60 FPS without event-loop stalls', async () => {
    assert.equal(DEFAULT_LAG_DETECTOR_THRESHOLD_MS, 17.67);

    // Clean 60Hz stream (16.5..17.0ms) -> passes
    const smoothDeltas = Array.from({ length: 60 }, (_, i) => 16.5 + (i % 3) * 0.2);
    const ok = evaluateSmoothnessSamples(smoothDeltas);
    assert.equal(ok.clean60fps, true);
    assert.equal(ok.reason, 'ok');
    assert.ok(ok.fpsEstimate >= 58);

    // Single severe event-loop block (48ms > 35ms) -> rejects immediately
    const stalled = [...smoothDeltas.slice(0, 30), 48.2, ...smoothDeltas.slice(31)];
    const badStall = evaluateSmoothnessSamples(stalled);
    assert.equal(badStall.clean60fps, false);
    assert.equal(badStall.reason, 'event-loop-stall');
    assert.equal(badStall.severeStalls, 1);

    // Reduced-motion short-circuits at 0ms without invoking rAF
    let rafCalls = 0;
    const reducedVerdict = await probeDeviceSmoothness({
      env: {
        navigator: { hardwareConcurrency: 12, deviceMemory: 16 },
        matchMedia: () => ({ matches: true }),
        requestAnimationFrame: () => {
          rafCalls += 1;
        },
      },
    });
    assert.equal(reducedVerdict.clean60fps, false);
    assert.equal(reducedVerdict.reason, 'reduced-motion');
    assert.equal(rafCalls, 0);

    // Clean 60Hz simulated rAF passes and caches verdict in sessionStorage
    const store = new Map();
    const mockStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, v),
    };
    let t = 1000;
    const probeEnv = {
      navigator: { hardwareConcurrency: 8, deviceMemory: 8 },
      matchMedia: () => ({ matches: false }),
      sessionStorage: mockStorage,
      requestAnimationFrame: (cb) => {
        t += 16.6;
        queueMicrotask(() => cb(t));
      },
    };
    const first = await probeDeviceSmoothness({ sampleFrames: 30, env: probeEnv });
    assert.equal(first.clean60fps, true);
    assert.equal(first.cached, false);

    const cached = await probeDeviceSmoothness({ sampleFrames: 30, env: probeEnv });
    assert.equal(cached.clean60fps, true);
    assert.equal(cached.cached, true);
  });
});
