import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createKeyController, isKeyAcceptedByEditableTarget } from '../../src/utils/key-controller.js';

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

  it('bubbles disallowed keys (Space, shortcuts) out of numeric and format-restricted inputs', () => {
    const ctrl = createKeyController({ target: null });
    const hits = [];
    ctrl.on('Space', () => hits.push('space'));
    ctrl.on('l', () => hits.push('lang'));

    const fire = (key, target) =>
      ctrl.handleKeyDown({
        key,
        shiftKey: false,
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        target,
        preventDefault() {}
      });

    const numInput = { tagName: 'INPUT', type: 'number' };
    const maskedDigits = {
      tagName: 'INPUT',
      type: 'text',
      getAttribute: (k) => (k === 'data-key-accept' ? '^(?:[0-9]|-)$' : null)
    };
    const textInput = { tagName: 'INPUT', type: 'text' };

    assert.equal(isKeyAcceptedByEditableTarget(numInput, ' '), false);
    assert.equal(isKeyAcceptedByEditableTarget(numInput, '5'), true);
    assert.equal(isKeyAcceptedByEditableTarget(maskedDigits, ' '), false);
    assert.equal(isKeyAcceptedByEditableTarget(maskedDigits, '-'), true);

    fire(' ', numInput);
    fire('l', numInput);
    fire(' ', maskedDigits);
    fire(' ', textInput);
    fire('l', textInput);

    assert.deepEqual(hits, ['space', 'lang', 'space']);
    ctrl.destroy();
  });

  it('bubbles ignored Space from custom <input> when value and selection stay unchanged after tick', async () => {
    const ctrl = createKeyController({ target: null });
    let rolls = 0;
    ctrl.on('Space', () => {
      rolls += 1;
    });

    const ignoredInput = { tagName: 'INPUT', type: 'text', value: '4', selectionStart: 1, selectionEnd: 1 };
    const acceptedInput = { tagName: 'INPUT', type: 'text', value: '2d6', selectionStart: 3, selectionEnd: 3 };

    ctrl.handleKeyDown({ key: ' ', target: ignoredInput, preventDefault() {} });
    ctrl.handleKeyDown({ key: ' ', target: acceptedInput, preventDefault() {} });
    acceptedInput.value = '2d6 ';
    acceptedInput.selectionStart = 4;
    acceptedInput.selectionEnd = 4;

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(rolls, 1);
    ctrl.destroy();
  });
});
