import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODAL_BASE_Z_INDEX,
  registerModal,
  bringModalToFront,
  unregisterModal,
  isTopMostModal,
  getModalStackOrder,
} from '../../src/utils/modalStack.js';

describe('@gkucmierz/nano-ui modalStack multi-window Z-index focus manager', () => {
  it('promotes focused modeless windows to top Z-index and closes top-most first on ESC', () => {
    const winA = Symbol('history');
    const winB = Symbol('range');

    const zA1 = registerModal(winA);
    const zB1 = registerModal(winB);

    assert.ok(zB1 > zA1);
    assert.ok(zA1 > MODAL_BASE_Z_INDEX);
    assert.equal(isTopMostModal(winB), true);
    assert.equal(isTopMostModal(winA), false);

    // Focus switches back to winA -> winA jumps above winB
    const zA2 = bringModalToFront(winA);
    assert.ok(zA2 > zB1);
    assert.equal(isTopMostModal(winA), true);
    assert.equal(isTopMostModal(winB), false);
    assert.deepEqual(getModalStackOrder(), [winB, winA]);

    // Calling bringModalToFront again on already-top window is idempotent
    assert.equal(bringModalToFront(winA), zA2);

    // Closing top-most winA exposes winB as top-most
    unregisterModal(winA);
    assert.equal(isTopMostModal(winB), true);

    unregisterModal(winB);
    assert.deepEqual(getModalStackOrder(), []);
  });
});
