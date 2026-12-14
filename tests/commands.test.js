import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { createWarPlan, ORDER_KINDS, validateWarPlan } from '../js/sim/commands.js';
import { DICTIONARY } from '../js/core/i18n.js';

function setup(steps = []) {
  const han = Array.from({ length: 6 }, (_, i) => ({ id: `h${i}`, type: 'INFANTRY', col: 2 + i % 2, row: 4 + Math.floor(i / 2) }));
  const plan = createWarPlan(han); plan.columns[0].steps = steps;
  const options = { stage: { id: 'plan_test', grid: Array.from({ length: 14 }, () => Array(24).fill('PLAIN')), gates: [], flagPos: { col: 22, row: 6 }, objective: { type: 'KILL_COMMANDER' } }, doctrine: { id: 'IRON_WALL' }, hanDeployments: han, chuDeployments: [{ id: 'commander', type: 'INFANTRY', col: 16, row: 6 }], warPlans: [plan], seed: 'PLAN-001' };
  return { engine: new BattleEngine(options), options, plan };
}

test('a complete battle is won by a written multi step plan without live orders', () => {
  const steps = [
    { target: { kind: 'TILE', x: 5.5, y: 5.5 }, stance: 'HOLD_FIRE', trigger: { kind: 'DELAY', seconds: 2 } },
    { target: { kind: 'COMMANDER', x: 16.5, y: 6.5 }, stance: 'STEADY', trigger: { kind: 'IMMEDIATE' } },
  ];
  const { engine, plan } = setup(steps);
  assert.equal(validateWarPlan(plan), true);
  for (let i = 0; i < 30; i++) engine.stepTick();
  assert.equal(engine.units[0].orderLabel, 'WAIT');
  const result = engine.runToCompletion();
  assert.equal(result.winner, 'HAN'); assert.equal(result.victoryReason, 'ROUT');
  assert.equal(engine.commandSystem.column(1).cursor, 1);
  assert.equal(engine.getInputLog().length, 0, 'Derived plan steps are not duplicated as live inputs');
});

test('column signals, tactical pause orders and manual overrides replay exactly', () => {
  const step = { target: { kind: 'TILE', x: 8.5, y: 6.5 }, stance: 'CAUTIOUS', trigger: { kind: 'SIGNAL' } };
  const { engine, options } = setup([step]);
  for (let i = 0; i < 60; i++) engine.stepTick();
  assert.equal(engine.commandSystem.column(1).started, false);
  assert.equal(engine.signalColumn(1), true);
  assert.equal(engine.issueOrder(['h0'], { kind: 'HOLD_FIRE' }), true);
  assert.equal(engine.tick, 60, 'Orders do not advance the clock during tactical pause');
  const replay = new BattleEngine({ ...options, scheduledInputs: engine.getInputLog() });
  for (let i = 0; i < 300; i++) engine.stepTick();
  for (let i = 0; i < 360; i++) replay.stepTick();
  assert.deepEqual(engine.units, replay.units);
  assert.equal(engine.units.find((u) => u.id === 'h0').holdFire, true);
  assert.equal(engine.issueOrder(['h0'], { kind: 'RESUME' }), true);
  assert.equal(engine.units.find((u) => u.id === 'h0').manualOverride, false);
});

test('all phone orders have two languages and invalid plans or missing climb routes are explained', () => {
  for (const kind of ORDER_KINDS) for (const lang of ['en', 'vi']) assert.ok(DICTIONARY[lang][`order.${kind}`]);
  const { engine, plan } = setup();
  const invalid = structuredClone(plan); invalid.columns[0].steps = Array(4).fill({}); assert.equal(validateWarPlan(invalid), false);
  engine.units[0].hasLadder = false;
  assert.equal(engine.issueOrder(['h0'], { kind: 'CLIMB', x: 12.5, y: 5.5 }), true);
  engine.commandSystem.target(engine.units[0]); assert.equal(engine.units[0].orderReason, 'order.reason.ladder');
  assert.equal(engine.issueOrder(['h0'], { kind: 'ATTACK_MOVE', x: NaN, y: 5 }), false);
});

test('fallback respects faction edges and rally stops a safe routed squad before resuming a plan', () => {
  const { engine } = setup();
  const chu = engine.units.find((u) => u.faction === 'CHU');
  assert.equal(engine.issueOrder([chu.id], { kind: 'FALL_BACK', faction: 'CHU' }), true);
  assert.ok(chu.playerOrder.x > chu.x);
  const han = engine.units[0]; han.routed = true; han.morale = 0; han.tacticalOrder = { kind: 'CHARGE', x: 10.5, y: 6.5 }; han.withdrawal = { x: .5, y: 4.5 };
  assert.equal(engine.issueOrder([han.id], { kind: 'RALLY' }), true);
  assert.equal(han.routed, false); assert.equal(han.tacticalOrder, null); assert.equal(han.withdrawal, null); assert.equal(han.playerOrder.kind, 'HOLD');
  assert.equal(engine.issueOrder([han.id], { kind: 'MOVE', x: Infinity, y: 3 }), false);
});
