import test from 'node:test';
import assert from 'node:assert/strict';
import { FACTIONS, UNIT_TYPES } from '../js/core/constants.js';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { buildScenario, createEngine, runBattleScenario } from '../js/sim/scenario.js';
import { TERRAIN } from '../js/core/constants.js';

const HAN_FORCE = [
  { id: 'han_1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 4 },
  { id: 'han_2', faction: FACTIONS.HAN, type: UNIT_TYPES.CAVALRY, col: 2, row: 1 },
  { id: 'han_3', faction: FACTIONS.HAN, type: UNIT_TYPES.ARCHER, col: 3, row: 4 },
  { id: 'han_4', faction: FACTIONS.HAN, type: UNIT_TYPES.SIEGE_RAM, col: 5, row: 4 },
];

test('live stratagem activations are logged by tick and replay identically', () => {
  const { stage, doctrine, chuPlan } = buildScenario('gaixia', 'CHU-9012');
  const liveEngine = createEngine({
    stage,
    hanDeployments: HAN_FORCE,
    chuDeployments: chuPlan.placements,
    doctrine,
    besiegeDays: 2,
    seed: 'CHU-9012',
  });

  for (let i = 0; i < 35; i++) liveEngine.stepTick();
  assert.equal(liveEngine.activateStratagem('AMBUSH', null), true);

  for (let i = 0; i < 40; i++) liveEngine.stepTick();
  assert.equal(liveEngine.activateStratagem('DECOY', { x: 8.5, y: 2.5 }), true);

  for (let i = 0; i < 45; i++) liveEngine.stepTick();
  assert.equal(liveEngine.activateStratagem('CHU_SONGS', { x: 9.5, y: 4.5 }), true);

  const liveSummary = liveEngine.runToCompletion();
  const loggedInputs = liveEngine.getInputLog();

  assert.deepEqual(loggedInputs, [
    { tick: 35, id: 'AMBUSH', target: null },
    { tick: 75, id: 'DECOY', target: { x: 8.5, y: 2.5 } },
    { tick: 120, id: 'CHU_SONGS', target: { x: 9.5, y: 4.5 } },
  ]);

  const replay = runBattleScenario({
    stageId: 'gaixia',
    seed: 'CHU-9012',
    hanDeployments: HAN_FORCE,
    besiegeDays: 2,
    stratagemInputs: loggedInputs,
  });

  assert.deepEqual(replay.summary, liveSummary);
  assert.deepEqual(
    replay.engine.units.map((u) => [u.id, u.x, u.y, u.hp, u.morale, u.alive, u.routed]),
    liveEngine.units.map((u) => [u.id, u.x, u.y, u.hp, u.morale, u.alive, u.routed])
  );
});

test('stratagems cannot bypass recharge or activate after battle completion', () => {
  const { stage, doctrine, chuPlan } = buildScenario('chencang', 'CHU-5555');
  const engine = new BattleEngine({
    stage,
    hanDeployments: HAN_FORCE,
    chuDeployments: chuPlan.placements,
    doctrine,
    seed: 'CHU-5555',
  });

  assert.equal(engine.activateStratagem('AMBUSH', null), true);
  assert.equal(engine.activateStratagem('AMBUSH', null), false);
  assert.equal(engine.activateStratagem('DECOY', null), false);
  assert.equal(engine.getInputLog().length, 1);

  engine.runToCompletion();
  assert.equal(engine.activateStratagem('CHU_SONGS', { x: 8.5, y: 4.5 }), false);
  assert.equal(engine.getInputLog().length, 1);
});

test('DECOY taunts nearby Chu units and CHU_SONGS drains morale with besiege bonus', () => {
  const { stage, doctrine, chuPlan } = buildScenario('chencang', 'CHU-2026');
  const engine = new BattleEngine({
    stage,
    hanDeployments: HAN_FORCE,
    chuDeployments: chuPlan.placements,
    doctrine,
    besiegeDays: 2,
    seed: 'CHU-2026',
  });

  const chuUnit = engine.units.find((u) => u.faction === FACTIONS.CHU);
  const startMorale = chuUnit.morale;

  assert.equal(engine.activateStratagem('DECOY', { x: chuUnit.x, y: chuUnit.y }), true);
  const target = engine.selectTarget(chuUnit);
  assert.equal(target.kind, 'DECOY');

  assert.equal(engine.activateStratagem('CHU_SONGS', { x: chuUnit.x, y: chuUnit.y }), true);
  // Base 25 + 6 * 2 besiege days = 37 morale drain
  assert.equal(chuUnit.morale, Math.max(0, startMorale - 37));
});

test('multiple casts of the same skill recharge and replay on the exact same ticks', () => {
  const stage = { id: 'recharge', grid: Array.from({ length: 14 }, () => Array(24).fill(TERRAIN.PLAIN)), gates: [], flagPos: { col: 23, row: 13 } };
  const options = { stage, seed: 'RECHARGE', doctrine: { id: 'IRON_WALL' },
    hanDeployments: [{ id: 'han', type: 'HEAVY_SHIELD', col: 1, row: 1 }],
    chuDeployments: [{ id: 'chu', type: 'HEAVY_SHIELD', col: 22, row: 12 }] };
  const live = new BattleEngine(options);
  assert.ok(live.activateStratagem('DECOY', { x: 1.5, y: 1.5 }));
  while (live.tick < 541) live.stepTick();
  assert.equal(live.finished, false);
  assert.ok(live.activateStratagem('DECOY', { x: 2.5, y: 2.5 }));
  const result = live.runToCompletion();
  const replay = new BattleEngine({ ...options, scheduledInputs: live.getInputLog() });
  assert.deepEqual(replay.runToCompletion(), result);
  assert.equal(replay.stratagems.usedCount.DECOY, 2);
});
