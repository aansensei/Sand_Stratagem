import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardView } from '../js/ui/boardView.js';

function fixture() {
  const listeners = {};
  const calls = { tap: 0, double: 0, grab: 0, drop: 0 };
  const board = Object.assign(Object.create(BoardView.prototype), {
    canvas: { addEventListener: (k, fn) => { listeners[k] = fn; }, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    proj: { width: 100, height: 100, cellAt: (x, y) => ({ col: Math.floor(x / 10), row: Math.floor(y / 10) }), toGrid: (x, y) => ({ x: x / 10, y: y / 10 }) },
    handlers: { onTap: () => calls.tap++, onDoubleTap: () => calls.double++, onGrab: () => { calls.grab++; return false; }, onDrop: () => calls.drop++ },
    pointers: new Map(), zoom: 2, tx: -30, ty: -30, suppress: false,
  });
  board._bind();
  const send = (type, props = {}) => listeners[type]({ button: 0, pointerType: 'mouse', pointerId: 1, clientX: 20, clientY: 20, preventDefault() {}, stopPropagation() {}, ...props });
  return { board, calls, send };
}

test('right drag pans without grabbing or navigating, double tap still acts', () => {
  const { board, calls, send } = fixture();
  send('pointerdown', { button: 2 });
  send('pointermove', { button: 2, clientX: 40 });
  send('pointerup', { button: 2, clientX: 40 });
  send('contextmenu', { button: 2 });
  assert.equal(board.tx, -10);
  assert.equal(calls.grab, 0);
  assert.equal(calls.tap, 0);
  send('pointerdown'); send('pointerup');
  send('pointerdown'); send('pointerup');
  assert.equal(calls.tap, 1);
  assert.equal(calls.double, 1);
});

test('board pinch changes game zoom and never places a squad', () => {
  const { board, calls, send } = fixture();
  send('pointerdown', { pointerType: 'touch' });
  send('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 60 });
  send('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 80 });
  assert.equal(board.zoom, 3);
  send('pointerup', { pointerId: 2, pointerType: 'touch', clientX: 80 });
  send('pointerup', { pointerType: 'touch' });
  assert.equal(calls.tap, 0);
});

test('box and paint gestures dispatch selection instead of moving the map or placing squads', () => {
  const { board, calls, send } = fixture();
  let box = null; const painted = [];
  board.handlers.isBoxMode = () => true;
  board.handlers.onBoxSelect = (a, b) => { box = { a, b }; };
  send('pointerdown'); send('pointermove', { clientX: 60 }); send('pointerup', { clientX: 60 });
  assert.deepEqual(box, { a: { x: 2.5, y: 2.5 }, b: { x: 4.5, y: 2.5 } });
  board.handlers.isBoxMode = () => false; board.handlers.isPaintMode = () => true;
  board.handlers.onPaintSelect = (a, b) => painted.push([a, b]);
  send('pointerdown'); send('pointermove', { clientX: 60 }); send('pointerup', { clientX: 60 });
  assert.equal(painted.length, 2); assert.equal(calls.tap, 0); assert.equal(board.tx, -30);
});
