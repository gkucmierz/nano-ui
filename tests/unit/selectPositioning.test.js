import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_FLOATING_EDGE_MARGIN_PX,
  MODAL_FLOATING_EDGE_MARGIN_PX,
  DEFAULT_FLOATING_REFRESH_MS,
  computeSelectDropdownLayout,
  computeFloatingPopoverLayout,
  computeTooltipViewportPlacement,
  resolveFloatingMountAnchor,
  createFloatingAnchorObserver,
  createFloatingPositionScheduler,
  findSafeSelectMount,
  getPositionedReferenceEl,
} from '../../src/utils/selectPositioning.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COMP_DIR = path.resolve(__dirname, '../../src/components');

describe('NanoSelect Smart Positioning (Options 2 + 3)', () => {
  test('computeSelectDropdownLayout selects "bottom" when plenty of screen space exists below', () => {
    const layout = computeSelectDropdownLayout({
      triggerRect: { top: 80, bottom: 116, left: 40, width: 240, height: 36 },
      screenRect: { top: 0, bottom: 768, left: 0, right: 1024 },
      searchable: true,
      optionsCount: 5,
      maxDropdownHeight: 260,
    });

    assert.equal(layout.placement, 'bottom');
    assert.equal(layout.optionsMaxHeight, 260);
    assert.equal(layout.top, 42); // 36px trigger height + 6px gap
  });

  test('computeSelectDropdownLayout flips to "top" when select is near the bottom of screen/modal', () => {
    const layout = computeSelectDropdownLayout({
      triggerRect: { top: 350, bottom: 386, left: 40, width: 240, height: 36 },
      screenRect: { top: 0, bottom: 420, left: 0, right: 800 },
      searchable: true,
      optionsCount: 5,
      maxDropdownHeight: 260,
    });

    assert.equal(layout.placement, 'top');
    assert.ok(layout.top < 0, 'Dropdown top should be negative (above trigger) when not teleported');
  });

  test('computeSelectDropdownLayout selects "overlap" (top + bottom simultaneously) with symmetrical top/bottom margins and clamps height to screen', () => {
    const layout = computeSelectDropdownLayout({
      triggerRect: { top: 90, bottom: 126, left: 30, width: 260, height: 36 },
      screenRect: { top: 0, bottom: 220, left: 0, right: 640 },
      mountRect: { top: 0, left: 0 },
      searchable: true,
      optionsCount: 8,
      maxDropdownHeight: 260,
      edgeMargin: 16,
    });

    assert.equal(layout.placement, 'overlap');
    // Visible safe screen height is 220 - 32 = 188px; optionsMaxHeight + chromeHeight equals 188px
    assert.ok(layout.optionsMaxHeight <= 156, `Expected clamped optionsMaxHeight <= 156, got ${layout.optionsMaxHeight}`);
    assert.equal(layout.top, 16, `Expected dropdown top === 16px screen margin, got ${layout.top}`);
    assert.equal(layout.topMarginPx, 16);
    assert.equal(layout.bottomMarginPx, 16);
    assert.equal(layout.topMarginPx, layout.bottomMarginPx, 'Top margin must strictly equal bottom margin in overlap mode');
    assert.ok(layout.top < 90, 'In overlap mode, dropdown starts above the trigger and extends below it simultaneously');
  });

  test('computeSelectDropdownLayout selects "bottom-clamped" when more room is below than above, but less than full ideal height', () => {
    const layout = computeSelectDropdownLayout({
      triggerRect: { top: 30, bottom: 66, left: 20, width: 220, height: 36 },
      screenRect: { top: 0, bottom: 270, left: 0, right: 640 },
      searchable: true,
      optionsCount: 8,
      maxDropdownHeight: 260,
    });

    assert.equal(layout.placement, 'bottom-clamped');
    assert.ok(layout.optionsMaxHeight < 260);
    assert.ok(layout.optionsMaxHeight >= 140);
  });

  test('computeSelectDropdownLayout expands optionsMaxHeight without scrollbar when autoHeight is enabled and viewport has room', () => {
    const layout = computeSelectDropdownLayout({
      triggerRect: { top: 80, bottom: 116, left: 40, width: 240, height: 36 },
      screenRect: { top: 0, bottom: 768, left: 0, right: 1024 },
      searchable: false,
      optionsCount: 8,
      maxDropdownHeight: 'auto',
      autoHeight: true,
    });

    assert.equal(layout.placement, 'bottom');
    assert.ok(layout.optionsMaxHeight >= 348, `Expected optionsMaxHeight >= 348 without scrollbar, got ${layout.optionsMaxHeight}`);
  });

  test('findSafeSelectMount walks up parentNode past tight overflow containers to [data-nano-viewport] or .nano-modal-overlay', () => {
    const origWindow = globalThis.window;
    const origDocument = globalThis.document;

    try {
      const fakeBody = { nodeType: 1 };
      const fakeDocEl = { nodeType: 1 };
      const viewportNode = {
        nodeType: 1,
        parentNode: fakeBody,
        hasAttribute: (attr) => attr === 'data-nano-viewport',
        classList: { contains: () => false },
        getBoundingClientRect: () => ({ top: 0, bottom: 420, left: 0, right: 800, height: 420 }),
      };
      const modalWindowNode = {
        nodeType: 1,
        parentNode: viewportNode,
        hasAttribute: () => false,
        classList: { contains: () => false },
        _style: { overflow: 'hidden', overflowY: 'hidden', overflowX: 'hidden' },
        getBoundingClientRect: () => ({ top: 60, bottom: 340, left: 100, right: 660, height: 280 }),
      };
      const modalBodyNode = {
        nodeType: 1,
        parentNode: modalWindowNode,
        hasAttribute: () => false,
        classList: { contains: () => false },
        scrollTop: 0,
        scrollHeight: 180,
        _style: { overflow: 'visible', overflowY: 'auto', overflowX: 'hidden' },
        getBoundingClientRect: () => ({ top: 110, bottom: 290, left: 100, right: 660, height: 180 }),
      };
      const selectRootNode = {
        nodeType: 1,
        parentNode: modalBodyNode,
        getBoundingClientRect: () => ({ top: 240, bottom: 276, left: 260, right: 620, height: 36 }),
      };

      globalThis.document = { body: fakeBody, documentElement: fakeDocEl };
      globalThis.window = {
        getComputedStyle: (el) => el._style || { overflow: 'visible', overflowY: 'visible', overflowX: 'visible' },
      };

      const res = findSafeSelectMount(selectRootNode, 240);
      assert.equal(res.mountEl, viewportNode);
      assert.equal(res.viewportEl, viewportNode);
      assert.equal(res.escapedScrollers, 2);
    } finally {
      globalThis.window = origWindow;
      globalThis.document = origDocument;
    }
  });

  test('resolveFloatingMountAnchor & computeFloatingPopoverLayout never double-count scrollY when positioned reference is document.documentElement', () => {
    const origWindow = globalThis.window;
    const origDocument = globalThis.document;

    try {
      const scrollY = 420;
      const scrollX = 40;
      const fakeDocEl = {
        nodeType: 1,
        scrollTop: scrollY,
        scrollLeft: scrollX,
        clientTop: 0,
        clientLeft: 0,
        getBoundingClientRect: () => ({ top: -scrollY, left: -scrollX, right: 1280 - scrollX, bottom: 2000 - scrollY }),
      };
      const fakeBody = {
        nodeType: 1,
        parentNode: fakeDocEl,
      };
      const pageWrap = {
        nodeType: 1,
        parentNode: fakeBody,
        hasAttribute: () => false,
        classList: { contains: () => false },
        _style: { position: 'static', overflow: 'visible', overflowY: 'visible', overflowX: 'visible' },
        getBoundingClientRect: () => ({ top: -scrollY, left: -scrollX, right: 1280 - scrollX, bottom: 2000 - scrollY, width: 1280, height: 2000 }),
      };
      const clippingCard = {
        nodeType: 1,
        parentNode: pageWrap,
        hasAttribute: () => false,
        classList: { contains: () => false },
        scrollTop: 0,
        scrollHeight: 220,
        _style: { position: 'static', overflow: 'hidden', overflowY: 'hidden', overflowX: 'hidden' },
        getBoundingClientRect: () => ({ top: 160, bottom: 380, left: 820, right: 1180, width: 360, height: 220 }),
      };
      const triggerEl = {
        nodeType: 1,
        parentNode: clippingCard,
        getBoundingClientRect: () => ({ top: 200, bottom: 236, left: 960, right: 1150, width: 190, height: 36 }),
      };

      globalThis.document = { body: fakeBody, documentElement: fakeDocEl };
      globalThis.window = {
        innerWidth: 1280,
        innerHeight: 800,
        getComputedStyle: (el) => el._style || { position: 'static', overflow: 'visible', overflowY: 'visible', overflowX: 'visible' },
      };

      // Anchor must treat documentElement scrollTop as 0 because getBoundingClientRect().top is already -scrollY
      const anchor = resolveFloatingMountAnchor(pageWrap, null, { fixedFallback: true });
      assert.equal(anchor.useAncestorMount, true);
      assert.equal(anchor.refEl, fakeDocEl);
      assert.equal(anchor.mountRect.top, -scrollY);
      assert.equal(anchor.mountScrollTop, 0);
      assert.equal(anchor.mountScrollLeft, 0);

      // Popover placed below trigger (screenTop = 236 + 6 = 242) -> document top MUST be 242 + 420 = 662 (NOT 662 + 420 = 1082!)
      const layout = computeFloatingPopoverLayout({
        triggerEl,
        desiredHeight: 368,
        actualHeight: 346,
        panelWidth: 348,
        gap: 6,
        edgeMargin: DEFAULT_FLOATING_EDGE_MARGIN_PX,
        fixedFallback: true,
      });

      assert.equal(layout.positionMode, 'absolute');
      assert.equal(layout.placement, 'bottom');
      assert.equal(layout.horizontalAlign, 'end');
      assert.equal(layout.top, 236 + 6 + scrollY);
      // Right-edge flip: trigger.left (960) + 348 = 1308 > 1272 -> align right edge flush with trigger.right (1150)
      // screenLeft = 1150 - 348 = 802; localLeft = 802 - (-40) = 842
      assert.equal(layout.left, 802 + scrollX);
      assert.equal(layout.panelWidth, 348);

      // Fixed fallback when no clipping ancestor is escaped
      const fixedAnchor = resolveFloatingMountAnchor(null, null, { fixedFallback: true });
      assert.equal(fixedAnchor.positionMode, 'fixed');
      assert.deepEqual(fixedAnchor.mountRect, { top: 0, left: 0 });
    } finally {
      globalThis.window = origWindow;
      globalThis.document = origDocument;
    }
  });

  test('createFloatingPositionScheduler paces updates at 17ms (~60fps) with leading + trailing flush and cancel()', () => {
    assert.equal(DEFAULT_FLOATING_REFRESH_MS, 17);
    assert.equal(DEFAULT_FLOATING_EDGE_MARGIN_PX, 8);
    assert.equal(MODAL_FLOATING_EDGE_MARGIN_PX, 0);

    let now = 100;
    let nextId = 1;
    const timers = new Map();
    const calls = [];

    const scheduler = createFloatingPositionScheduler(
      (val) => calls.push({ val, at: now }),
      {
        minIntervalMs: DEFAULT_FLOATING_REFRESH_MS,
        nowFn: () => now,
        setTimer: (cb, ms) => {
          const id = nextId++;
          timers.set(id, { cb, ms });
          return id;
        },
        clearTimer: (id) => timers.delete(id),
      }
    );

    // First call fires immediately (leading edge)
    scheduler.schedule('a');
    assert.deepEqual(calls, [{ val: 'a', at: 100 }]);
    assert.equal(timers.size, 0);

    // Burst calls within 17ms coalesce into a single trailing timer with latest payload
    now = 105;
    scheduler.schedule('b');
    now = 110;
    scheduler.schedule('c');
    assert.equal(calls.length, 1);
    assert.equal(timers.size, 1);
    const [[, pending]] = Array.from(timers.entries());
    assert.equal(pending.ms, 12); // ceil(17 - 5)

    // Trailing timer fires with latest argument ('c')
    now = 117;
    const [[firstId]] = Array.from(timers.entries());
    timers.delete(firstId);
    pending.cb();
    assert.deepEqual(calls, [
      { val: 'a', at: 100 },
      { val: 'c', at: 117 },
    ]);

    // Scheduling then cancelling suppresses trailing call
    now = 120;
    scheduler.schedule('d');
    assert.equal(timers.size, 1);
    scheduler.cancel();
    assert.equal(timers.size, 0);
  });

  test('computeTooltipViewportPlacement enforces 8px 1-unit margin, flips cleanly on top overflow, and clamps arrowX', () => {
    // Near top-left corner: flips below trigger and clamps left to 8px
    const topLeft = computeTooltipViewportPlacement({
      targetRect: { top: 4, bottom: 32, left: 6, width: 32, height: 28 },
      tooltipWidth: 200,
      tooltipHeight: 34,
      viewportWidth: 1024,
      viewportHeight: 768,
      gap: 10,
      edgeMargin: DEFAULT_FLOATING_EDGE_MARGIN_PX,
      arrowSafeInset: 16,
    });
    assert.equal(topLeft.isBottom, true);
    assert.equal(topLeft.x, 8);
    assert.equal(topLeft.y, 42); // 32 + 10
    assert.equal(topLeft.edgeMargin, 8);
    assert.ok(topLeft.arrowX >= -84 && topLeft.arrowX <= 84);

    // Near right edge: clamps to viewportWidth - tooltipWidth - 8
    const farRight = computeTooltipViewportPlacement({
      targetRect: { top: 300, bottom: 336, left: 990, width: 28, height: 36 },
      tooltipWidth: 180,
      tooltipHeight: 32,
      viewportWidth: 1024,
      viewportHeight: 768,
    });
    assert.equal(farRight.isBottom, false);
    assert.equal(farRight.x, 1024 - 180 - 8);
    assert.equal(farRight.y, 300 - 32 - 10);
  });

  test('all Nano UI floating overlays consume unified selectPositioning helpers and 17ms scheduler', () => {
    const oklchSrc = fs.readFileSync(path.join(COMP_DIR, 'NanoColorPickerOklch.vue'), 'utf8');
    const dateSrc = fs.readFileSync(path.join(COMP_DIR, 'NanoDatePicker.vue'), 'utf8');
    const selectSrc = fs.readFileSync(path.join(COMP_DIR, 'NanoSelect.vue'), 'utf8');
    const tooltipSrc = fs.readFileSync(path.join(COMP_DIR, 'GlobalTooltip.vue'), 'utf8');
    const langSrc = fs.readFileSync(path.join(COMP_DIR, 'NanoLangPicker.vue'), 'utf8');
    const modalSrc = fs.readFileSync(path.join(COMP_DIR, 'NanoModal.vue'), 'utf8');

    assert.match(oklchSrc, /computeFloatingPopoverLayout/);
    assert.match(oklchSrc, /createFloatingPositionScheduler/);
    assert.match(dateSrc, /computeFloatingPopoverLayout/);
    assert.match(dateSrc, /createFloatingPositionScheduler/);
    assert.match(selectSrc, /resolveFloatingMountAnchor/);
    assert.match(selectSrc, /createFloatingPositionScheduler/);
    assert.match(tooltipSrc, /computeTooltipViewportPlacement/);
    assert.match(tooltipSrc, /createFloatingPositionScheduler/);
    assert.match(langSrc, /createFloatingPositionScheduler/);
    assert.match(modalSrc, /MODAL_FLOATING_EDGE_MARGIN_PX/);
    assert.match(modalSrc, /createFloatingPositionScheduler/);
    assert.match(selectSrc, /actualDropdownWidth/);
    assert.match(selectSrc, /horizontalAlign/);
  });

  test('computeSelectDropdownLayout flips to horizontalAlign="end" (snapped flush to trigger.right) when wider dropdown overflows right viewport edge', () => {
    // Reproduces right-aligned <NanoSelect> trigger (w=260px at x=[900..1160] inside 1200px viewport)
    // whose actual rendered option list expands to 344px:
    // Left-aligned would extend to 900 + 344 = 1244 > 1192 (clipped off-screen!).
    // Must flip to horizontalAlign='end' with right edge snapped flush to trigger.right (1160):
    // screenLeft = 1160 - 344 = 816, localLeft relative to trigger = 816 - 900 = -84px.
    const layout = computeSelectDropdownLayout({
      triggerRect: { top: 220, bottom: 256, left: 900, right: 1160, width: 260, height: 36 },
      screenRect: { top: 0, bottom: 800, left: 0, right: 1200 },
      searchable: true,
      optionsCount: 8,
      actualDropdownWidth: 344,
      edgeMargin: 8,
    });

    assert.equal(layout.horizontalAlign, 'end');
    assert.equal(layout.panelWidth, 344);
    assert.equal(layout.left, -84);
    assert.equal(900 + layout.left + layout.panelWidth, 1160, 'Dropdown right edge must align flush with trigger.right');
    assert.ok(900 + layout.left >= 8, 'Dropdown left edge must stay within safe left margin');
  });

  test('computeSelectDropdownLayout stays horizontalAlign="start" when full actualDropdownWidth fits inside safeScreen.right', () => {
    const layout = computeSelectDropdownLayout({
      triggerRect: { top: 120, bottom: 156, left: 40, right: 300, width: 260, height: 36 },
      screenRect: { top: 0, bottom: 800, left: 0, right: 1200 },
      searchable: true,
      optionsCount: 8,
      actualDropdownWidth: 344,
      edgeMargin: 8,
    });

    assert.equal(layout.horizontalAlign, 'start');
    assert.equal(layout.left, 0);
    assert.equal(layout.panelWidth, 344);
  });

  test('computeSelectDropdownLayout clamps strictly inside safeScreen on both right-overhanging trigger and narrow mobile viewports', () => {
    // Trigger itself overhangs past safeScreen.right (1210 > 1192): clamp right edge to 1192 (edgeMargin=8)
    const overhang = computeSelectDropdownLayout({
      triggerRect: { top: 120, bottom: 156, left: 970, right: 1210, width: 240, height: 36 },
      screenRect: { top: 0, bottom: 800, left: 0, right: 1200 },
      mountRect: { top: 0, left: 0 },
      actualDropdownWidth: 340,
      edgeMargin: 8,
    });
    assert.equal(overhang.horizontalAlign, 'end');
    assert.equal(overhang.left, 1200 - 8 - 340);
    assert.equal(overhang.left + overhang.panelWidth, 1192);

    // Narrow mobile screen (360px wide, margin 8 -> screenWidth = 344px): never overflows left or right
    const mobile = computeSelectDropdownLayout({
      triggerRect: { top: 120, bottom: 156, left: 90, right: 350, width: 260, height: 36 },
      screenRect: { top: 0, bottom: 740, left: 0, right: 360 },
      mountRect: { top: 0, left: 0 },
      actualDropdownWidth: 360,
      edgeMargin: 8,
    });
    assert.equal(mobile.horizontalAlign, 'end');
    assert.equal(mobile.left, 8);
    assert.equal(mobile.panelWidth, 344);
    assert.equal(mobile.left + mobile.panelWidth, 352);
  });

  test('getPositionedReferenceEl detects transformed/filtered containing blocks and positioned document.body while guarding scrollingElement body', () => {
    const origWindow = globalThis.window;
    const origDocument = globalThis.document;

    try {
      const fakeDocEl = { nodeType: 1, scrollTop: 0, scrollLeft: 0 };
      const fakeBody = {
        nodeType: 1,
        parentNode: fakeDocEl,
        scrollTop: 260,
        scrollLeft: 0,
        clientTop: 0,
        clientLeft: 0,
        _style: { position: 'relative' },
        getBoundingClientRect: () => ({ top: -260, left: 0 }),
      };
      const staticMain = {
        nodeType: 1,
        parentNode: fakeBody,
        _style: { position: 'static', transform: 'none' },
      };
      const transformedSection = {
        nodeType: 1,
        parentNode: staticMain,
        _style: { position: 'static', transform: 'translateY(0px)' },
      };

      globalThis.document = { body: fakeBody, documentElement: fakeDocEl, scrollingElement: fakeBody };
      globalThis.window = {
        innerWidth: 1440,
        innerHeight: 900,
        getComputedStyle: (el) => el._style || { position: 'static' },
      };

      // Transformed static ancestor establishes CSS containing block
      assert.equal(getPositionedReferenceEl(transformedSection), transformedSection);
      // Positioned body is detected instead of skipped
      assert.equal(getPositionedReferenceEl(staticMain), fakeBody);
      // When body IS document.scrollingElement, resolveFloatingMountAnchor must NOT double-count body.scrollTop
      const bodyAnchor = resolveFloatingMountAnchor(staticMain, null, { fixedFallback: true });
      assert.equal(bodyAnchor.refEl, fakeBody);
      assert.equal(bodyAnchor.mountRect.top, -260);
      assert.equal(bodyAnchor.mountScrollTop, 0);
    } finally {
      globalThis.window = origWindow;
      globalThis.document = origDocument;
    }
  });

  test('createFloatingAnchorObserver deduplicates targets, skips initial burst, forwards subsequent resizes, and disconnects cleanly', () => {
    const observed = [];
    let disconnected = 0;
    let triggerResize = null;

    class MockResizeObserver {
      constructor(cb) {
        triggerResize = cb;
      }
      observe(el) {
        observed.push(el);
      }
      disconnect() {
        disconnected += 1;
      }
    }

    let changeCount = 0;
    const anchorObs = createFloatingAnchorObserver(() => {
      changeCount += 1;
    }, { ResizeObserverCtor: MockResizeObserver });

    const elA = { nodeType: 1 };
    const elB = { nodeType: 1 };
    assert.equal(anchorObs.observe([elA, elA, null, undefined, elB]), true);
    assert.equal(observed.length, 2);

    // Initial ResizeObserver mount burst is skipped; subsequent reflows trigger reposition
    triggerResize();
    assert.equal(changeCount, 0);
    triggerResize();
    assert.equal(changeCount, 1);

    anchorObs.disconnect();
    assert.equal(disconnected, 1);
  });

  test('NanoColorPickerOklch and NanoDatePicker wire createFloatingAnchorObserver and reposition on format/value reflow', () => {
    const colorPickerSrc = fs.readFileSync(path.join(COMP_DIR, 'NanoColorPickerOklch.vue'), 'utf8');
    const datePickerSrc = fs.readFileSync(path.join(COMP_DIR, 'NanoDatePicker.vue'), 'utf8');

    assert.match(colorPickerSrc, /createFloatingAnchorObserver/);
    assert.match(colorPickerSrc, /popoverAnchorObserver\.observe\(/);
    assert.match(colorPickerSrc, /popoverAnchorObserver\.disconnect\(/);
    assert.match(colorPickerSrc, /watch\(\(\) => \[activeFormat\.value, formattedValue\.value\]/);

    assert.match(datePickerSrc, /createFloatingAnchorObserver/);
    assert.match(datePickerSrc, /dateAnchorObserver\.observe\(/);
    assert.match(datePickerSrc, /dateAnchorObserver\.disconnect\(/);
  });
});
