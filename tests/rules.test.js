import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPTURE,
  FACTIONS,
  SIEGE_CONSTANTS,
  TERRAIN_CONFIG,
  TERRAIN,
  UNIT_STATS,
  UNIT_TYPES,
} from '../js/core/constants.js';
import { BattleEngine, isDeathGroundTile } from '../js/sim/battleEngine.js';
import { buildScenario } from '../js/sim/scenario.js';

test('Death Ground triggers directly east of a river and prevents routing', () => {
  const { stage, doctrine, chuPlan } = buildScenario('jingxing', 'CHU-1111');

  // Column 0 is RIVER in Jingxing, so col 1 PLAIN is Death Ground
  assert.equal(isDeathGroundTile(stage, 1, 4), true);
  assert.equal(isDeathGroundTile(stage, 0, 4), false);
  assert.equal(isDeathGroundTile(stage, 2, 4), false);

  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'han_dg', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 1, row: 4 },
      { id: 'han_normal', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 2, row: 4 },
    ],
    chuDeployments: chuPlan.placements,
    doctrine,
    starving: true,
    seed: 'CHU-1111',
  });

  const dgUnit = engine.units.find((u) => u.id === 'han_dg');
  const normalUnit = engine.units.find((u) => u.id === 'han_normal');

  assert.equal(dgUnit.deathGround, true);
  assert.equal(normalUnit.deathGround, false);
  assert.equal(dgUnit.morale, UNIT_STATS.INFANTRY.morale);
  assert.equal(
    normalUnit.morale,
    UNIT_STATS.INFANTRY.morale - SIEGE_CONSTANTS.STARVATION_MORALE_PENALTY
  );

  engine.applyMoraleDamage(dgUnit, 500, 5, 4);
  assert.equal(dgUnit.routed, false);
  assert.equal(dgUnit.morale, 20);
});

test('besiege days weaken gate HP and Chu starting morale', () => {
  const { stage, doctrine, chuPlan } = buildScenario('chencang', 'CHU-3333');
  const days = 3;
  const engine = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'han_1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 3, row: 4 }],
    chuDeployments: chuPlan.placements,
    doctrine,
    besiegeDays: days,
    seed: 'CHU-3333',
  });

  const expectedGateHp = Math.round(
    TERRAIN_CONFIG[TERRAIN.GATE].baseHp * (1 - days * SIEGE_CONSTANTS.GATE_HP_REDUCTION_PER_DAY)
  );
  assert.equal(engine.stage.gates[0].hp, expectedGateHp);

  const chuInfantry = engine.units.find(
    (u) => u.faction === FACTIONS.CHU && u.type === UNIT_TYPES.INFANTRY
  );
  if (chuInfantry) {
    assert.equal(
      chuInfantry.morale,
      UNIT_STATS.INFANTRY.morale - days * SIEGE_CONSTANTS.ENEMY_MORALE_REDUCTION_PER_DAY
    );
  }
});

test('Han unit standing on the Chu Command Flag wins by FLAG capture', () => {
  const { stage, doctrine } = buildScenario('chencang', 'CHU-4444');
  // Breach the gate and place Han directly at the flag with a distant Chu unit
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'han_cap', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: stage.flagPos.col, row: stage.flagPos.row },
    ],
    chuDeployments: [
      { id: 'chu_far', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 7, row: 0 },
    ],
    doctrine,
    seed: 'CHU-4444',
  });
  engine.stage.gates[0].breached = true;
  engine.stage.gates[0].hp = 0;

  const summary = engine.runToCompletion(600);
  assert.equal(summary.winner, FACTIONS.HAN);
  assert.equal(summary.victoryReason, 'FLAG');
  // One squad alone needs the full hold time.
  assert.ok(Math.abs(summary.ticks - CAPTURE.SECONDS * 30) <= 1, `took ${summary.ticks} ticks`);
});

test('a defender inside the circle freezes the capture', () => {
  const { stage, doctrine } = buildScenario('chencang', 'CHU-4444');
  const at = (id, faction, type) => ({ id, faction, type, col: stage.flagPos.col, row: stage.flagPos.row });
  const engine = new BattleEngine({
    stage,
    hanDeployments: [at('han_cap', FACTIONS.HAN, UNIT_TYPES.INFANTRY)],
    chuDeployments: [at('chu_hold', FACTIONS.CHU, UNIT_TYPES.INFANTRY)],
    doctrine,
    seed: 'CHU-4444',
  });
  for (let i = 0; i < 30; i++) engine.stepTick();
  assert.equal(engine.captureState, 'CONTESTED');
  assert.equal(engine.flagCaptureProgress, 0);
  assert.equal(engine.finished, false);
});
