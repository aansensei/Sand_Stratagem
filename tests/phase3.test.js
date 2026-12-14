import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FACTIONS,
  GRID_COLS,
  GRID_ROWS,
  TERRAIN,
  UNIT_STATS,
  UNIT_TYPES,
} from '../js/core/constants.js';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { buildScenario, createEngine } from '../js/sim/scenario.js';

function makeOpenStage() {
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN));
  return {
    id: 'p3_open',
    nameKey: 'stage.procedural.name',
    grid,
    gates: [],
    flagPos: { col: 21, row: 7 },
  };
}

function makeFortStage({ withMoat = false, withStairs = false } = {}) {
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN));
  for (let r = 0; r < GRID_ROWS; r++) {
    grid[r][13] = r === 7 ? TERRAIN.GATE : TERRAIN.WALL;
    if (withMoat) grid[r][11] = TERRAIN.MOAT;
    if (withStairs && (r === 6 || r === 8)) grid[r][14] = TERRAIN.STAIRS;
  }
  return {
    id: 'p3_fort',
    nameKey: 'stage.procedural.name',
    grid,
    gates: [{ col: 13, row: 7, maxHp: 420 }],
    flagPos: { col: 21, row: 7 },
  };
}

test('Phase 3 combat triangle: spearmen brace vs mounted, shock swords pierce heavy shields, horse archers kite', () => {
  // Braced Spearmen vs Cavalry
  const s1 = makeOpenStage();
  const e1 = new BattleEngine({
    stage: s1,
    hanDeployments: [{ id: 'han_spear', faction: FACTIONS.HAN, type: UNIT_TYPES.SPEARMEN, col: 6, row: 7 }],
    chuDeployments: [{ id: 'chu_cav', faction: FACTIONS.CHU, type: UNIT_TYPES.CAVALRY, col: 9, row: 7 }],
    doctrine: { id: 'XIANG_YU_VANGUARD' },
    seed: 'P3-SPEAR',
  });
  e1.runToCompletion(1200);
  const spear = e1.units.find((u) => u.id === 'han_spear');
  const cav = e1.units.find((u) => u.id === 'chu_cav');
  assert.ok(spear.alive && !cav.alive, 'Braced spearmen should defeat a frontal cavalry charge');

  // Shock Swords armor pierce vs Heavy Shield
  const s2 = makeOpenStage();
  const e2 = new BattleEngine({
    stage: s2,
    hanDeployments: [{ id: 'han_shock', faction: FACTIONS.HAN, type: UNIT_TYPES.SHOCK_SWORDS, col: 7, row: 7 }],
    chuDeployments: [{ id: 'chu_shield', faction: FACTIONS.CHU, type: UNIT_TYPES.HEAVY_SHIELD, col: 9, row: 7 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P3-SHOCK',
  });
  e2.runToCompletion(1200);
  const shock = e2.units.find((u) => u.id === 'han_shock');
  assert.ok(shock.alive && shock.hp > 0, 'Shock swordsmen should cut through Heavy Shield armor');

  // Horse Archer kiting away from approaching Infantry
  const s3 = makeOpenStage();
  const e3 = new BattleEngine({
    stage: s3,
    hanDeployments: [{ id: 'han_ha', faction: FACTIONS.HAN, type: UNIT_TYPES.HORSE_ARCHER, col: 7, row: 7 }],
    chuDeployments: [{ id: 'chu_inf', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 9, row: 7 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P3-HA',
  });
  const ha = e3.units.find((u) => u.id === 'han_ha');
  const startX = ha.x;
  let movedWest = false;
  for (let i = 0; i < 360; i++) {
    e3.stepTick();
    if (ha.x < startX - 0.5) movedWest = true;
  }
  assert.ok(movedWest, 'Horse archer should kite backward when enemy infantry closes inside 2.1 tiles');
});

test('Phase 3 General aura grants attack bonus, morale resistance, and triggers fall shock on death', () => {
  const stage = makeOpenStage();
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'han_gen', faction: FACTIONS.HAN, type: UNIT_TYPES.GENERAL, col: 5, row: 7 },
      { id: 'han_inf', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 6, row: 7 },
      { id: 'han_far', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 1, row: 1 },
    ],
    chuDeployments: [{ id: 'chu_inf', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 15, row: 7 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P3-GEN',
  });
  engine.stepTick();
  const nearInf = engine.units.find((u) => u.id === 'han_inf');
  const farInf = engine.units.find((u) => u.id === 'han_far');
  assert.equal(nearInf._generalAura, true);
  assert.equal(farInf._generalAura, false);

  const beforeNear = nearInf.morale;
  const beforeFar = farInf.morale;
  engine.applyMoraleDamage(nearInf, 20, 10, 7);
  engine.applyMoraleDamage(farInf, 20, 10, 7);
  const lossNear = beforeNear - nearInf.morale;
  const lossFar = beforeFar - farInf.morale;
  assert.ok(lossNear < lossFar * 0.65, 'General aura should sharply reduce morale loss');

  const gen = engine.units.find((u) => u.id === 'han_gen');
  const chu = engine.units.find((u) => u.id === 'chu_inf');
  const preFallMorale = nearInf.morale;
  gen.hp = 1;
  engine.resolveAttack(chu, { kind: 'UNIT', unit: gen, x: gen.x, y: gen.y, dist: 1.0 });
  assert.ok(nearInf.morale < preFallMorale - 10, 'Killing a General must shock nearby allies morale');
});

test('Phase 3 Engineer bridges moat and saps wall to rubble so cavalry can charge through', () => {
  const stage = makeFortStage({ withMoat: true });
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'han_eng1', faction: FACTIONS.HAN, type: UNIT_TYPES.ENGINEER, col: 8, row: 5 },
      { id: 'han_eng2', faction: FACTIONS.HAN, type: UNIT_TYPES.ENGINEER, col: 8, row: 6 },
      { id: 'han_cav', faction: FACTIONS.HAN, type: UNIT_TYPES.CAVALRY, col: 6, row: 5 },
    ],
    chuDeployments: [{ id: 'chu_arc', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 18, row: 5 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P3-ENG',
  });

  let moatBridged = false;
  let wallCollapsed = false;
  for (let i = 0; i < 1800 && !engine.finished; i++) {
    engine.stepTick();
    for (const m of engine.moats.values()) if (m.bridged) moatBridged = true;
    if (engine.walls.size < 13) wallCollapsed = true;
  }
  const cav = engine.units.find((u) => u.id === 'han_cav');
  assert.ok(moatBridged, 'Engineers should bridge unbridged moat tiles');
  assert.ok(wallCollapsed, 'Engineers should sap an outer wall section into passable rubble');
  assert.ok(cav.x > 13.5, 'Cavalry should ride through the collapsed wall rubble');
});

test('Phase 3 Siege Tower docks wall and ladders plant while defenders push ladders down', () => {
  const stage = makeFortStage({ withStairs: true });
  let towerDocked = false;
  let ladderPlanted = false;
  let ladderPushed = false;
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'han_tower', faction: FACTIONS.HAN, type: UNIT_TYPES.SIEGE_TOWER, col: 8, row: 5 },
      { id: 'han_inf', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 7, row: 5, hasLadder: false },
      { id: 'han_lad', faction: FACTIONS.HAN, type: UNIT_TYPES.SPEARMEN, col: 8, row: 10, hasLadder: true },
    ],
    chuDeployments: [
      { id: 'chu_arc1', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 13, row: 10 },
      { id: 'chu_arc2', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 13, row: 4 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P3-TOWER-LADDER',
    listeners: {
      towerDocked: () => { towerDocked = true; },
      ladderPlanted: () => { ladderPlanted = true; },
      ladderPushed: () => { ladderPushed = true; },
    },
  });

  let infOnWall = false;
  for (let i = 0; i < 900 && !engine.finished; i++) {
    engine.stepTick();
    const inf = engine.units.find((u) => u.id === 'han_inf');
    if (inf.alive && engine.isOnWall(inf)) infOnWall = true;
  }

  assert.ok(towerDocked, 'Siege Tower should dock against outer wall');
  assert.ok(ladderPlanted, 'Ladder carrier should plant a ladder against the wall');
  assert.ok(infOnWall, 'Infantry should climb onto the parapet via docked Siege Tower');
  assert.ok(ladderPushed || engine.ladders.every((l) => l.pushProgress > 0), 'Wall defenders should push planted ladders');
});

test('Phase 3 Trebuchet respects ammo and minRange, impacts Splash/Wall, and Great Crossbow pierces', () => {
  const stage = makeFortStage();
  let stoneLaunches = 0;
  let impacts = 0;
  let boltPeaks = 0;
  const hitUnitsByBolt = new Set();

  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'han_treb', faction: FACTIONS.HAN, type: UNIT_TYPES.TREBUCHET, col: 4, row: 7 },
      { id: 'han_xbow', faction: FACTIONS.HAN, type: UNIT_TYPES.GREAT_CROSSBOW, col: 8, row: 3 },
    ],
    chuDeployments: [
      { id: 'chu_line1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 14, row: 3 },
      { id: 'chu_line2', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 15, row: 3 },
      { id: 'chu_line3', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 16, row: 3 },
      { id: 'chu_gate', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 14, row: 7 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P3-ART',
    listeners: {
      stoneLaunch: () => { stoneLaunches++; },
      artilleryImpact: () => { impacts++; },
      greatBolt: () => { boltPeaks++; },
      hit: ({ attacker, defender }) => {
        if (attacker?.type === UNIT_TYPES.GREAT_CROSSBOW) hitUnitsByBolt.add(defender.id);
      },
    },
  });

  const treb = engine.units.find((u) => u.id === 'han_treb');
  const startAmmo = treb.ammo;
  assert.equal(startAmmo, UNIT_STATS.TREBUCHET.ammo);

  for (let i = 0; i < 650 && !engine.finished; i++) engine.stepTick();

  assert.ok(stoneLaunches >= 2, 'Trebuchet should launch projectiles');
  assert.ok(impacts >= 2, 'Trebuchet projectiles should land impacts');
  assert.equal(treb.ammo, startAmmo - stoneLaunches, 'Trebuchet ammo must decrement deterministically per shot');
  assert.ok(boltPeaks >= 1 && hitUnitsByBolt.size >= 2, 'Great Crossbow bolt should pierce multiple aligned defenders');

  // Min range check: target inside minRange cannot be shot
  const preAmmo = treb.ammo;
  treb.aimTarget = { x: treb.x + 1.5, y: treb.y };
  treb.attackTimer = 0;
  for (let i = 0; i < 150; i++) engine.stepTick();
  assert.equal(treb.ammo, preAmmo, 'Trebuchet must not fire inside its minimum range');
});

test('Phase 3 Skirmish battle with all 13 unit types runs cleanly and deterministically', () => {
  const scenA = buildScenario('skirmish', 'SKIRMISH-P3-TEST');
  const scenB = buildScenario('skirmish', 'SKIRMISH-P3-TEST');

  const makeHan = () => [
    { id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.HEAVY_SHIELD, col: 7, row: 6 },
    { id: 'h2', faction: FACTIONS.HAN, type: UNIT_TYPES.SPEARMEN, col: 7, row: 7 },
    { id: 'h3', faction: FACTIONS.HAN, type: UNIT_TYPES.SHOCK_SWORDS, col: 7, row: 5 },
    { id: 'h4', faction: FACTIONS.HAN, type: UNIT_TYPES.ENGINEER, col: 7, row: 8 },
    { id: 'h5', faction: FACTIONS.HAN, type: UNIT_TYPES.SIEGE_TOWER, col: 6, row: 4 },
    { id: 'h6', faction: FACTIONS.HAN, type: UNIT_TYPES.SIEGE_RAM, col: 6, row: 7 },
    { id: 'h7', faction: FACTIONS.HAN, type: UNIT_TYPES.GENERAL, col: 5, row: 6 },
    { id: 'h8', faction: FACTIONS.HAN, type: UNIT_TYPES.GREAT_CROSSBOW, col: 4, row: 6 },
    { id: 'h9', faction: FACTIONS.HAN, type: UNIT_TYPES.TREBUCHET, col: 2, row: 7 },
    { id: 'h10', faction: FACTIONS.HAN, type: UNIT_TYPES.HORSE_ARCHER, col: 5, row: 1 },
  ];

  const eA = createEngine({
    stage: scenA.stage,
    hanDeployments: makeHan(),
    chuDeployments: scenA.chuPlan.placements,
    doctrine: scenA.doctrine,
    seed: 'SKIRMISH-P3-TEST',
  });
  const eB = createEngine({
    stage: scenB.stage,
    hanDeployments: makeHan(),
    chuDeployments: scenB.chuPlan.placements,
    doctrine: scenB.doctrine,
    seed: 'SKIRMISH-P3-TEST',
  });

  const sumA = eA.runToCompletion();
  const sumB = eB.runToCompletion();
  assert.deepEqual(sumA, sumB, 'Phase 3 full siege battle must remain bit-exact deterministic');
});
