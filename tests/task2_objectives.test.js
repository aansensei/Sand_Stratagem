import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FACTIONS,
  GRID_COLS,
  GRID_ROWS,
  OBJECTIVE_TYPES,
  TERRAIN,
  UNIT_TYPES,
} from '../js/core/constants.js';
import { DICTIONARY } from '../js/core/i18n.js';
import { CAMPAIGN_STAGES } from '../js/data/campaign.js';
import { BattleEngine } from '../js/sim/battleEngine.js';

function makeGridStage(objective, gates = [], extraFn = null) {
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN));
  for (const g of gates) {
    for (let r = 0; r < GRID_ROWS; r++) grid[r][g.col] = TERRAIN.WALL;
    grid[g.row][g.col] = TERRAIN.GATE;
  }
  if (extraFn) extraFn(grid);
  return {
    id: 't2_test',
    nameKey: 'stage.chencang.name',
    subtitleKey: 'stage.chencang.subtitle',
    briefKey: 'stage.chencang.brief',
    grid,
    gates: gates.map((g) => ({ col: g.col, row: g.row, maxHp: g.maxHp || 380, hp: g.maxHp || 380, breached: false })),
    flagPos: { col: 21, row: 7 },
    campaign: {
      order: 6,
      aiProfile: { commanderStyle: 'IRON_WALL', sallyDelaySec: 999 },
      mechanics: [],
      objective,
    },
  };
}

test('Task 2: all 24 stages declare one of the 6 primary objectives with EN and VI text', () => {
  const types = new Set();
  for (const s of CAMPAIGN_STAGES) {
    const type = s.campaign.objective?.type;
    assert.ok(OBJECTIVE_TYPES[type], `${s.id} must declare valid objective type`);
    types.add(type);
    for (const key of [`objective.${type}.title`, `objective.${type}.desc`, `objective.${type}.progress`]) {
      assert.ok(DICTIONARY.en[key] && DICTIONARY.vi[key], `Missing i18n for ${key}`);
    }
  }
  assert.equal(types.size, 6, 'All 6 objective types should be spread across the 24 campaign stages');
  for (const reason of ['FLAG', 'ROUT', 'COMMANDER', 'GRANARIES', 'HOLD_POINT', 'SIEGE_TRAIN', 'RELIEF', 'TRAIN_LOST', 'DEFEAT', 'TIMEOUT']) {
    const key = `result.reason.${reason}`;
    assert.ok(DICTIONARY.en[key] && DICTIONARY.vi[key], `Missing result reason ${key}`);
  }
});

test('Task 2: KILL_COMMANDER marks Chu commander and wins immediately when slain', () => {
  const stage = makeGridStage({ type: OBJECTIVE_TYPES.KILL_COMMANDER });
  const engine = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.SHOCK_SWORDS, col: 7, row: 7 }],
    chuDeployments: [
      { id: 'c_gen', faction: FACTIONS.CHU, type: UNIT_TYPES.GENERAL, col: 9, row: 7 },
      { id: 'c_far', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 20, row: 1 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'T2-CMDR',
  });
  const cmdr = engine.units.find((u) => u.id === 'c_gen');
  assert.equal(cmdr.isCommander, true);
  cmdr.hp = 1;
  cmdr.alive = false;
  engine.stepTick();
  assert.equal(engine.finished, true);
  assert.equal(engine.winner, FACTIONS.HAN);
  assert.equal(engine.victoryReason, 'COMMANDER');
});

test('Task 2: BURN_GRANARIES wins when all granaries burn (including via Fire Attack)', () => {
  const stage = makeGridStage({
    type: OBJECTIVE_TYPES.BURN_GRANARIES,
    granaries: [{ col: 10, row: 7, hp: 60 }, { col: 15, row: 7, hp: 60 }],
  });
  const engine = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 8, row: 7 }],
    chuDeployments: [{ id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 20, row: 1 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'T2-GRAN',
  });
  engine.addMomentum(100);
  assert.equal(engine.activateStratagem('FIRE_ATTACK', { x: 10.5, y: 7.5 }), true);
  for (let i = 0; i < 120 && !engine.granaries[0].burned; i++) engine.stepTick();
  assert.equal(engine.granaries[0].burned, true, 'Fire Attack should burn down granary in radius');

  engine.granaries[1].hp = 1;
  engine.granaries[1].burned = true;
  engine.stepTick();
  assert.equal(engine.winner, FACTIONS.HAN);
  assert.equal(engine.victoryReason, 'GRANARIES');
});

test('Task 2: HOLD_POINT contests and wins when held for required seconds', () => {
  const stage = makeGridStage({
    type: OBJECTIVE_TYPES.HOLD_POINT,
    point: { col: 11, row: 7, radius: 1.75, seconds: 5, kind: 'FORD' },
  });
  const engine = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 11, row: 7 }],
    chuDeployments: [{ id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 20, row: 1 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'T2-HOLD',
  });
  engine.issueOrder(['h1'], { kind: 'HOLD' });
  for (let i = 0; i < 200 && !engine.finished; i++) engine.stepTick();
  assert.equal(engine.winner, FACTIONS.HAN);
  assert.equal(engine.victoryReason, 'HOLD_POINT');
});

test('Task 2: ESCORT_TRAIN spawns train wagons, wins on breakthrough, and loses if train destroyed', () => {
  const stage = makeGridStage({
    type: OBJECTIVE_TYPES.ESCORT_TRAIN,
    targetPos: { col: 18, row: 7, radius: 1.8 },
  });
  const engine = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 7 }],
    chuDeployments: [{ id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 21, row: 1 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'T2-TRAIN',
  });
  const trains = engine.units.filter((u) => u.isSiegeTrain);
  assert.equal(trains.length, 2, 'Should spawn 2 siege train wagons');
  trains[0].x = 18.2;
  trains[0].y = 7.5;
  engine.stepTick();
  assert.equal(engine.winner, FACTIONS.HAN);
  assert.equal(engine.victoryReason, 'SIEGE_TRAIN');

  const engineLoss = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 7 }],
    chuDeployments: [{ id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 21, row: 1 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'T2-TRAIN-LOSS',
  });
  for (const tr of engineLoss.units.filter((u) => u.isSiegeTrain)) tr.alive = false;
  engineLoss.stepTick();
  assert.equal(engineLoss.winner, FACTIONS.CHU);
  assert.equal(engineLoss.victoryReason, 'TRAIN_LOST');
});

test('Task 2: SURVIVE_RELIEF wins when timer reaches surviveSeconds', () => {
  const stage = makeGridStage({ type: OBJECTIVE_TYPES.SURVIVE_RELIEF, surviveSeconds: 10 });
  const engine = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.HEAVY_SHIELD, col: 4, row: 7 }],
    chuDeployments: [{ id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 21, row: 7 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'T2-RELIEF',
  });
  const summary = engine.runToCompletion(450);
  assert.equal(summary.winner, FACTIONS.HAN);
  assert.equal(summary.victoryReason, 'RELIEF');
});

test('Task 2: secondary gatehouse strongpoint opens gate and signal tower reveals hidden enemies', () => {
  const stage = makeGridStage({ type: OBJECTIVE_TYPES.TAKE_TENT }, [{ col: 13, row: 7 }], (grid) => {
    grid[3][10] = TERRAIN.HILL;
    grid[2][18] = TERRAIN.FOREST;
  });
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'h_gate', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 12, row: 7, hasLadder: false },
      { id: 'h_sig', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 10, row: 3, hasLadder: false },
    ],
    chuDeployments: [
      { id: 'c_hid', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 18, row: 2 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'T2-SEC',
  });

  const gatePt = engine.secondaryPoints.find((p) => p.kind === 'GATEHOUSE');
  const sigPt = engine.secondaryPoints.find((p) => p.kind === 'SIGNAL_TOWER');
  assert.ok(gatePt && sigPt, 'Stage should create secondary gatehouse and signal tower points');

  // The gate squad outlasts the archer's fire, so the test measures the hold itself
  const gateSquad = engine.units.find((u) => u.id === 'h_gate');
  gateSquad.hp = gateSquad.maxHp = 5000;

  engine.issueOrder(['h_gate'], { kind: 'HOLD' });
  engine.issueOrder(['h_sig'], { kind: 'HOLD' });
  // Place h_sig right on signal tower if chosen at a different col/row
  engine.units.find((u) => u.id === 'h_sig').x = sigPt.x;
  engine.units.find((u) => u.id === 'h_sig').y = sigPt.y;

  for (let i = 0; i < 600 && (!engine.stage.gates[0].breached || !engine.signalRevealed); i++) {
    engine.stepTick();
  }
  assert.equal(engine.stage.gates[0].breached, true, 'Holding gatehouse strongpoint should open the gate');
  assert.equal(engine.signalRevealed, true, 'Holding signal tower should reveal enemies');
  assert.equal(engine.units.find((u) => u.id === 'c_hid').concealed, false);
});
