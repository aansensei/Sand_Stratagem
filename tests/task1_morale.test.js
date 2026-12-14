import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FACTIONS,
  GRID_COLS,
  GRID_ROWS,
  SIM_TICK_RATE,
  TERRAIN,
  UNIT_TYPES,
} from '../js/core/constants.js';
import { CAMPAIGN_STAGES } from '../js/data/campaign.js';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { CampaignEngine } from '../js/sim/campaignEngine.js';
import { buildScenario, createEngine } from '../js/sim/scenario.js';

function makeOpenStage() {
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN));
  return {
    id: 't1_open',
    nameKey: 'stage.baoxie.name',
    subtitleKey: 'stage.baoxie.subtitle',
    briefKey: 'stage.baoxie.brief',
    grid,
    gates: [],
    flagPos: { col: 21, row: 7 },
  };
}

test('Task 1: neighbour morale loss is capped over 5 seconds and healthy squads waver and recover instead of routing', () => {
  const stage = makeOpenStage();
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'h_healthy', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 5, row: 7 },
      { id: 'h_anchor', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 1, row: 1 },
    ],
    chuDeployments: [{ id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 20, row: 7 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'T1-CAP',
  });

  const healthy = engine.units.find((u) => u.id === 'h_healthy');
  const startMorale = healthy.morale;

  // Apply 8 neighbour shocks within 5 seconds; total loss must be capped at <= 20
  for (let i = 0; i < 8; i++) {
    engine.applyMoraleDamage(healthy, 12, 6, 7, { isNeighbour: true, reason: 'losses' });
  }
  assert.ok(startMorale - healthy.morale <= 20.001, `Expected <= 20 neighbour loss in 5s, got ${startMorale - healthy.morale}`);
  assert.equal(healthy.routed, false, 'Healthy squad must not rout from neighbour losses');

  // Push healthy squad to wavering with repeated neighbour shocks across separate 5s windows
  for (let w = 0; w < 6; w++) {
    for (let t = 0; t < 5 * SIM_TICK_RATE + 2; t++) engine.tick++;
    for (let k = 0; k < 4; k++) {
      engine.applyMoraleDamage(healthy, 12, 6, 7, { isNeighbour: true, reason: 'losses' });
    }
  }
  assert.equal(healthy.routed, false, 'Healthy squad (>60% HP) must never rout from neighbours alone');
  assert.equal(healthy.wavering, true, 'Healthy squad under heavy neighbour shock should enter wavering state');
  assert.ok(healthy.morale >= 16, 'Wavering healthy squad holds above wavering floor');

  // Recovery when left untouched
  for (let t = 0; t < 18 * SIM_TICK_RATE; t++) engine.stepTick();
  assert.equal(healthy.wavering, false, 'Wavering squad should recover morale when clear of hits');
});

test('Task 1: routed squad rallies when clear of enemies instead of leaving for good', () => {
  const stage = makeOpenStage();
  let rallied = false;
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'h_gen', faction: FACTIONS.HAN, type: UNIT_TYPES.GENERAL, col: 6, row: 7 },
      { id: 'h_line1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 7, row: 6 },
      { id: 'h_line2', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 7, row: 8 },
      { id: 'h_rout', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 11, row: 7 },
    ],
    chuDeployments: [
      { id: 'c_far', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 19, row: 7 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'T1-RALLY',
    listeners: {
      rally: ({ unit }) => {
        if (unit.id === 'h_rout') rallied = true;
      },
    },
  });

  const u = engine.units.find((x) => x.id === 'h_rout');
  u.hp = u.maxHp * 0.5;
  engine.applyMoraleDamage(u, 200, 14, 7, { isNeighbour: false, reason: 'flanked' });
  assert.equal(u.routed, true);
  assert.equal(u.routReason, 'flanked');

  for (let i = 0; i < 300 && !rallied; i++) engine.stepTick();
  assert.equal(rallied, true, 'Routed squad falling back into clear ground near general should rally');
  assert.equal(u.routed, false);
  assert.equal(u.fled, false);
});

test('Task 1: planned withdrawals set withdrawal destination and emit banner events', () => {
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN));
  for (let r = 0; r < GRID_ROWS; r++) {
    grid[r][13] = r === 3 || r === 10 ? TERRAIN.GATE : TERRAIN.WALL;
    if (r >= 4 && r <= 9) grid[r][19] = r === 6 ? TERRAIN.GATE : TERRAIN.WALL;
  }
  const stage = {
    id: 't1_keep',
    nameKey: 'stage.lishan_citadel.name',
    subtitleKey: 'stage.lishan_citadel.subtitle',
    briefKey: 'stage.lishan_citadel.brief',
    grid,
    gates: [
      { col: 13, row: 3, maxHp: 360, hp: 360, breached: false },
      { col: 13, row: 10, maxHp: 360, hp: 360, breached: false },
      { col: 19, row: 6, maxHp: 420, hp: 420, breached: false },
    ],
    flagPos: { col: 21, row: 6 },
    campaign: {
      order: 5,
      aiProfile: { commanderStyle: 'ZANG_TU_CITADEL', sallyDelaySec: 4, reserveGateHpPct: 0.7 },
      mechanics: [],
    },
  };

  const banners = [];
  const engine = new CampaignEngine({
    stage,
    hanDeployments: [{ id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 6 }],
    chuDeployments: [
      { id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 14, row: 4 },
      { id: 'c2', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 13, row: 5 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'T1-BANNER',
    listeners: {
      banner: (b) => banners.push(b),
    },
  });

  engine.stage.gates[0].breached = true;
  engine.stage.gates[1].breached = true;
  engine.stepTick();
  engine.stepTick();

  const c1 = engine.units.find((u) => u.id === 'c1');
  assert.ok(c1.withdrawal && c1.withdrawal.kind === 'KEEP_FALLBACK', 'Keep fallback should mark unit withdrawal destination');
  assert.ok(banners.some((b) => b.key === 'banner.withdraw_keep'), 'Keep fallback should emit banner announcement');
});

test('Task 1 invariant: <= 15% of army breaks in any 3s and no >60% HP squad routs without being attacked itself', () => {
  const sampleStages = [
    CAMPAIGN_STAGES[0],
    CAMPAIGN_STAGES[4],
    CAMPAIGN_STAGES[10],
    CAMPAIGN_STAGES[19],
    CAMPAIGN_STAGES[23],
  ];

  for (const stg of sampleStages) {
    for (const seed of ['T1-A', 'T1-B', 'T1-C']) {
      const { stage, doctrine, chuPlan } = buildScenario(stg.id, seed);
      const han = [];
      for (let i = 0; i < 30; i++) {
        const col = 1 + (i % 6);
        const row = (i * 3) % GRID_ROWS;
        const t = stage.grid[row][col];
        if (t === TERRAIN.RIVER || t === TERRAIN.WALL || t === TERRAIN.GATE || t === TERRAIN.MOAT) continue;
        if (han.some((u) => u.col === col && u.row === row)) continue;
        const type = i % 4 === 0 ? UNIT_TYPES.ARCHER : i % 5 === 0 ? UNIT_TYPES.CAVALRY : UNIT_TYPES.INFANTRY;
        han.push({ id: `h_${i}`, faction: FACTIONS.HAN, type, col, row });
      }

      const routTicksHan = [];
      const routTicksChu = [];
      const badHealthyRouts = [];

      const engine = createEngine({
        stage,
        hanDeployments: han,
        chuDeployments: chuPlan.placements,
        doctrine,
        seed,
        listeners: {
          rout: ({ unit }) => {
            if (unit.hp > unit.maxHp * 0.6 && !unit._attackedSelf) {
              badHealthyRouts.push({ id: unit.id, hp: unit.hp, maxHp: unit.maxHp });
            }
            if (unit.faction === FACTIONS.HAN) routTicksHan.push(engine.tick);
            else routTicksChu.push(engine.tick);
          },
        },
      });
      const summary = engine.runToCompletion();

      assert.equal(badHealthyRouts.length, 0, `${stg.id}/${seed}: healthy squad routed without being attacked`);

      const maxIn3s = (ticks, total) => {
        let best = 0;
        for (let i = 0; i < ticks.length; i++) {
          let c = 0;
          for (let j = i; j < ticks.length && ticks[j] - ticks[i] <= 3 * SIM_TICK_RATE; j++) c++;
          if (c > best) best = c;
        }
        return total >= 7 ? best / total : 0;
      };

      const hanPeak = maxIn3s(routTicksHan, summary.hanTotal);
      const chuPeak = maxIn3s(routTicksChu, summary.chuTotal);
      assert.ok(hanPeak <= 0.15 + 1e-9, `${stg.id}/${seed}: Han 3s rout peak ${(hanPeak * 100).toFixed(1)}% > 15%`);
      assert.ok(chuPeak <= 0.15 + 1e-9, `${stg.id}/${seed}: Chu 3s rout peak ${(chuPeak * 100).toFixed(1)}% > 15%`);
    }
  }
});
