import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createKeyController } from '../../src/utils/key-controller.js';

describe('@gkucmierz/nano-ui key-controller onSequence()', () => {
  it('triggers /wire sequence while suppressing colliding W/R/E shortcuts and guarding text inputs', () => {
    let clock = 5000;
    const ctrl = createKeyController({ target: null, now: () => clock });
    const events = [];

    ctrl.on('w', () => events.push('w'));
    ctrl.on('r', () => events.push('r'));
    ctrl.on('e', () => events.push('e'));
    const off = ctrl.onSequence('/wire', () => events.push('wireframe-toggle'), { timeoutMs: 2000 });

    const press = (key, target = { tagName: 'CANVAS' }) => {
      clock += 80;
      ctrl.handleKeyDown({
        key,
        shiftKey: false,
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        target,
        preventDefault() {}
      });
    };

    for (const ch of ['/', 'w', 'i', 'r', 'e']) press(ch);
    assert.deepEqual(events, ['wireframe-toggle']);

    events.length = 0;
    for (const ch of ['/', 'w', 'i', 'r', 'e']) press(ch, { tagName: 'INPUT', type: 'text' });
    assert.deepEqual(events, []);

    events.length = 0;
    press('w');
    assert.deepEqual(events, ['w']);

    off();
    ctrl.destroy();
    assert.equal(ctrl.size, 0);
  });

  it('triggers Space / " " bindings when no interactive button has focus and yields to focused buttons', () => {
    const ctrl = createKeyController({ target: null });
    let rolls = 0;
    let prevented = 0;

    ctrl.on('Space', () => {
      rolls += 1;
    });

    const pressSpace = (target) => {
      ctrl.handleKeyDown({
        key: ' ',
        shiftKey: false,
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        target,
        preventDefault() {
          prevented += 1;
        }
      });
    };

    // Unfocused page / 3D canvas -> rolls dice
    pressSpace({ tagName: 'BODY' });
    pressSpace({ tagName: 'CANVAS' });
    assert.equal(rolls, 2);
    assert.equal(prevented, 2);

    // Focused button / role="button" / option / nested child inside button -> yields to native control
    pressSpace({ tagName: 'BUTTON' });
    pressSpace({ tagName: 'HEADER', getAttribute: (k) => (k === 'role' ? 'button' : null) });
    pressSpace({ tagName: 'LI', getAttribute: (k) => (k === 'role' ? 'option' : null) });
    pressSpace({ tagName: 'SPAN', closest: () => ({ tagName: 'BUTTON' }) });
    pressSpace({ tagName: 'INPUT', type: 'text' });
    assert.equal(rolls, 2);
    assert.equal(prevented, 2);

    ctrl.destroy();
  });
});
