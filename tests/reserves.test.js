import test from 'node:test';
import assert from 'node:assert/strict';
import { CAMPAIGN_STAGES } from '../js/data/campaign.js';
import { buildScenario, createEngine } from '../js/sim/scenario.js';
import { FACTIONS } from '../js/core/constants.js';

function setup(id = 'gaixia', groups = []) {
  const { stage, doctrine, chuPlan } = buildScenario(id, 'RESERVES-24');
  const opts = { stage, doctrine, chuDeployments: chuPlan.placements, seed: 'RESERVES-24', hanDeployments: [{ id: 'han', type: 'INFANTRY', faction: FACTIONS.HAN, col: 3, row: 6 }], hanReserveGroups: groups };
  return { opts, engine: createEngine(opts), chuPlan };
}

test('all 24 stages use only paid garrison squads, with no off board reserves in battles 1 to 15', () => {
  for (const [index, stage] of CAMPAIGN_STAGES.entries()) {
    const { engine, chuPlan } = setup(stage.id);
    const held = engine.reserves.chu.flatMap((g) => g.units);
    const field = engine.units.filter((u) => u.faction === FACTIONS.CHU);
    assert.equal(field.length + held.length, chuPlan.placements.length, stage.id);
    assert.equal(new Set([...field, ...held].map((u) => u.id)).size, chuPlan.placements.length);
    assert.equal(engine.reserves.chu.length, index < 15 ? 0 : 2, stage.id);
  }
});

test('a defeated front does not advance the clock and waves can be blocked at the keep or stopped at camp', () => {
  const { engine } = setup(); const wave = engine.reserves.chu[0];
  for (const u of engine.units) if (u.faction === FACTIONS.CHU) u.alive = false;
  engine._checkWinLoss(); assert.equal(engine.finished, false);
  assert.equal(engine._triggerNextReserveWave('WIPED'), false);
  const gate = engine.stage.gates.slice().sort((a, b) => b.col - a.col)[0];
  const han = engine.units.find((u) => u.faction === FACTIONS.HAN); han.x = gate.col + .5; han.y = gate.row + .5;
  engine.tick = wave.tick;
  engine.reserves.step(); assert.equal(wave.released, undefined); assert.equal(wave.delayed, true);
  han.x = 3.5; han.y = 6.5; engine.tick = wave.tick;
  engine.reserves.step(); assert.equal(wave.released, true);
  const second = engine.reserves.chu[1]; second.camp.hp = 0; engine.reserves.step(); assert.equal(second.cancelled, true);
});

test('Han reserves are called once at a chosen western row and logged replay stays exact', () => {
  const groups = [{ types: ['INFANTRY', 'ARCHER', 'CAVALRY'] }];
  const { opts, engine } = setup('gaixia', groups);
  assert.equal(engine.reserves.han[0].units.length, 3);
  assert.equal(engine.callReserve(0, 4), true); assert.equal(engine.callReserve(0, 8), false);
  const replay = createEngine({ ...opts, scheduledInputs: engine.getInputLog() });
  for (let i = 0; i < 300; i++) { engine.stepTick(); replay.stepTick(); }
  assert.equal(engine.reserves.han[0].released, true);
  assert.deepEqual(engine.units, replay.units);
  assert.deepEqual(engine.getSummary(), replay.getSummary());
  assert.equal(setup('chencang', groups).engine.reserves.han.length, 0);
});
