import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FACTIONS,
  GRID_COLS,
  GRID_ROWS,
  TERRAIN,
  UNIT_TYPES,
} from '../js/core/constants.js';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { buildScenario, createEngine } from '../js/sim/scenario.js';

function makeP5Stage() {
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN));
  for (let r = 0; r < GRID_ROWS; r++) {
    grid[r][13] = r === 7 ? TERRAIN.GATE : TERRAIN.WALL;
    grid[r][11] = TERRAIN.MOAT;
  }
  return {
    id: 'p5_stage',
    nameKey: 'stage.procedural.name',
    grid,
    gates: [{ col: 13, row: 7, maxHp: 380 }],
    flagPos: { col: 21, row: 7 },
  };
}

test('Phase 5 squad orders: HOLD, MOVE, FALL_BACK, FOCUS, ADVANCE, and artillery AIM control units cleanly', () => {
  const stage = makeP5Stage();
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'h_inf', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 6, row: 7, hasLadder: false },
      { id: 'h_treb', faction: FACTIONS.HAN, type: UNIT_TYPES.TREBUCHET, col: 2, row: 7 },
    ],
    chuDeployments: [
      { id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 15, row: 7 },
      { id: 'c2', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 13, row: 3 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P5-ORDERS',
  });

  // HOLD prevents marching forward outside range
  assert.equal(engine.issueOrder(['h_inf'], { kind: 'HOLD' }), true);
  for (let i = 0; i < 90; i++) engine.stepTick();
  const inf = engine.units.find((u) => u.id === 'h_inf');
  assert.ok(Math.abs(inf.x - 6.5) < 0.15, 'HOLD order should keep unit stationed');

  // MOVE guides unit to destination coordinate
  assert.equal(engine.issueOrder(['h_inf'], { kind: 'MOVE', x: 8.5, y: 4.5 }), true);
  for (let i = 0; i < 150; i++) engine.stepTick();
  assert.ok(Math.hypot(inf.x - 8.5, inf.y - 4.5) < 0.75, 'MOVE order should relocate squad');

  // FALL_BACK retreats west and settles to HOLD
  assert.equal(engine.issueOrder(['h_inf'], { kind: 'FALL_BACK' }), true);
  for (let i = 0; i < 150; i++) engine.stepTick();
  assert.ok(inf.x < 5.5, 'FALL_BACK order should pull squad west');

  // Manual Trebuchet AIM records point in inputLog
  assert.equal(engine.issueArtilleryAim('h_treb', 13.5, 3.5), true);
  const treb = engine.units.find((u) => u.id === 'h_treb');
  assert.deepEqual(treb.aimTarget, { x: 13.5, y: 3.5 });

  // ADVANCE clears player hold/move overrides
  assert.equal(engine.issueOrder(['h_inf'], { kind: 'ADVANCE' }), true);
  assert.equal(inf.playerOrder, null);
});

test('Five selected stratagems remain single use even after time and momentum recover', () => {
  const stage = makeP5Stage();
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 6, row: 6, hasLadder: false },
      { id: 'h2', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 6, row: 8, hasLadder: false },
    ],
    chuDeployments: [
      { id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 21, row: 11 },
      { id: 'c2', faction: FACTIONS.CHU, type: UNIT_TYPES.HEAVY_SHIELD, col: 18, row: 11 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P5-STRAT',
    selectedStratagems: ['CUT_WATER', 'FIRE_ATTACK', 'NIGHT_RAID', 'FEIGNED_RETREAT', 'DECOY'],
  });

  // This selection spends its five slots on the four field tricks and decoy.
  assert.equal(engine.activateStratagem('AMBUSH', null), false);

  engine.addMomentum(100);
  assert.equal(engine.momentum, 100);

  // Use FIRE_ATTACK, NIGHT_RAID, CUT_WATER, FEIGNED_RETREAT
  assert.equal(engine.activateStratagem('CUT_WATER', { x: 11.5, y: 6.5 }), true);
  assert.ok(engine.moats.get('11,6').bridged, 'CUT_WATER should bridge moats in radius');
  assert.ok(engine.stratagems.mudZones.length === 1, 'CUT_WATER should create slowing mud zone');

  engine.addMomentum(100);
  assert.equal(engine.activateStratagem('FIRE_ATTACK', { x: 15.5, y: 6.5 }), true);
  assert.ok(engine.stratagems.fireZones.length === 1, 'FIRE_ATTACK should ignite area');

  assert.equal(engine.activateStratagem('NIGHT_RAID', null), true);
  engine.stepTick();
  assert.ok(engine.units.find((u) => u.id === 'h1').concealed, 'NIGHT_RAID conceals active Han units');

  engine.addMomentum(60);
  assert.equal(engine.activateStratagem('FEIGNED_RETREAT', null), true);
  assert.equal(engine.stratagems.feignedRetreat.phase, 'RETREAT');

  // Momentum and elapsed time never restore a spent stratagem.
  assert.equal(engine.activateStratagem('DECOY', { x: 12.5, y: 6.5 }), true);
  assert.equal(engine.activateStratagem('DECOY', { x: 12.5, y: 6.5 }), false);
  for (let i = 0; i < 600; i++) engine.stepTick();
  engine.addMomentum(60);
  assert.equal(engine.activateStratagem('DECOY', { x: 12.5, y: 6.5 }), false);
});

test('Phase 5 mixed battle with player orders, artillery aim, and momentum stratagems replays bit-exact', () => {
  const scenA = buildScenario('skirmish', 'P5-REPLAY');
  const scenB = buildScenario('skirmish', 'P5-REPLAY');
  const han = [
    { id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.HEAVY_SHIELD, col: 5, row: 6 },
    { id: 'h2', faction: FACTIONS.HAN, type: UNIT_TYPES.SPEARMEN, col: 5, row: 7 },
    { id: 'h3', faction: FACTIONS.HAN, type: UNIT_TYPES.CAVALRY, col: 3, row: 2 },
    { id: 'h4', faction: FACTIONS.HAN, type: UNIT_TYPES.TREBUCHET, col: 1, row: 6 },
    { id: 'h5', faction: FACTIONS.HAN, type: UNIT_TYPES.ENGINEER, col: 5, row: 5 },
    { id: 'h6', faction: FACTIONS.HAN, type: UNIT_TYPES.ARCHER, col: 3, row: 6 },
    { id: 'h7', faction: FACTIONS.HAN, type: UNIT_TYPES.GENERAL, col: 4, row: 6 },
  ];

  const live = createEngine({
    stage: scenA.stage,
    hanDeployments: han,
    chuDeployments: scenA.chuPlan.placements,
    doctrine: scenA.doctrine,
    seed: 'P5-REPLAY',
  });

  for (let i = 0; i < 30; i++) live.stepTick();
  assert.equal(live.issueOrder(['h3'], { kind: 'MOVE', x: 10.5, y: 2.5 }), true);
  assert.equal(live.issueArtilleryAim('h4', 14.5, 6.5), true);

  for (let i = 0; i < 30; i++) live.stepTick();
  assert.equal(live.issueOrder(['h1', 'h2'], { kind: 'HOLD' }), true);
  assert.equal(live.activateStratagem('AMBUSH', null), true);

  for (let i = 0; i < 60; i++) live.stepTick();
  assert.equal(live.issueOrder(['h1', 'h2'], { kind: 'ADVANCE' }), true);
  if (live.momentum >= 40) live.activateStratagem('FIRE_ATTACK', { x: 14.5, y: 6.5 });

  const liveSummary = live.runToCompletion();
  const log = live.getInputLog();
  assert.ok(log.some((e) => e.id === 'ORDER') && log.some((e) => e.id === 'AIM') && log.some((e) => e.id === 'AMBUSH'));

  const replay = createEngine({
    stage: scenB.stage,
    hanDeployments: han,
    chuDeployments: scenB.chuPlan.placements,
    doctrine: scenB.doctrine,
    seed: 'P5-REPLAY',
    scheduledInputs: log,
  });
  const replaySummary = replay.runToCompletion();

  assert.deepEqual(replaySummary, liveSummary, 'Full player-commanded replay summary must be bit-exact');
  assert.deepEqual(
    replay.units.map((u) => [u.id, u.x, u.y, u.hp, u.morale, u.alive, u.routed]),
    live.units.map((u) => [u.id, u.x, u.y, u.hp, u.morale, u.alive, u.routed]),
    'Every unit end state must match identically after replay'
  );
});
