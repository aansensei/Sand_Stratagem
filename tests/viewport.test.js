import test from 'node:test';
import assert from 'node:assert/strict';
import { installViewportGuards } from '../js/ui/viewport.js';

test('native pinch is blocked outside the board without swallowing taps, scrolling or selection in fields', () => {
  const handlers = new Map();
  installViewportGuards({ addEventListener: (name, fn, options) => handlers.set(name, { fn, options }) });
  const dispatch = (name, touches = 1, matches = '') => {
    let prevented = false;
    handlers.get(name).fn({ touches: Array(touches), target: { closest: (selector) => matches && selector.includes(matches) }, preventDefault: () => { prevented = true; } });
    return prevented;
  };
  assert.equal(dispatch('gesturestart'), true);
  assert.equal(dispatch('gesturechange'), true);
  assert.equal(handlers.get('gesturestart').options.passive, false);
  assert.equal(dispatch('touchmove', 2), true);
  assert.equal(dispatch('touchmove', 2, '#war-canvas'), false);
  assert.equal(dispatch('touchmove', 1), false);
  assert.equal(dispatch('selectstart'), true);
  assert.equal(dispatch('selectstart', 1, 'input'), false);
  assert.equal(handlers.has('touchend'), false);
});
