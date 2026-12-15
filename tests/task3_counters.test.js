import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import { Worker } from 'node:worker_threads';

import {
  FACTIONS,
  getCounterMultiplier,
  GRID_COLS,
  GRID_ROWS,
  HAN_DEPLOY_MAX_COL,
  TERRAIN,
  UNIT_COUNTERS,
  UNIT_ORDER,
  UNIT_STATS,
  UNIT_TYPES,
} from '../js/core/constants.js';
import { DICTIONARY } from '../js/core/i18n.js';
import { CAMPAIGN_STAGES } from '../js/data/campaign.js';
import { BattleEngine, isDeathGroundTile } from '../js/sim/battleEngine.js';
import { buildScenario, createEngine } from '../js/sim/scenario.js';
import { FxPool } from '../js/render/fxPool.js';

function makeDuelStage() {
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN));
  return {
    id: 't3_duel',
    nameKey: 'stage.baoxie.name',
    subtitleKey: 'stage.baoxie.subtitle',
    briefKey: 'stage.baoxie.brief',
    grid,
    gates: [],
    flagPos: { col: 22, row: 7 },
    campaign: { objective: { type: 'TAKE_TENT' } },
  };
}

function runEqualGoldDuel(typeA, typeB, { gold = 380, seeds = 5, spreadA = false, spreadB = false, packB = false, wallSplit = false } = {}) {
  const stage = makeDuelStage();
  if (wallSplit) {
    for (let r = 0; r < GRID_ROWS; r++) stage.grid[r][10] = TERRAIN.RIVER;
  }
  const countA = Math.max(1, Math.round(gold / UNIT_STATS[typeA].goldCost));
  const countB = Math.max(1, Math.round(gold / UNIT_STATS[typeB].goldCost));
  let wins = 0;

  for (let s = 0; s < seeds; s++) {
    const han = [];
    const chu = [];
    for (let i = 0; i < countA; i++) {
      const col = 2 + Math.floor(i / 6);
      const row = spreadA ? Math.min(GRID_ROWS - 1, 1 + i * 2) : 4 + (i % 6);
      han.push({ id: `a_${i}`, faction: FACTIONS.HAN, type: typeA, col, row });
    }
    for (let i = 0; i < countB; i++) {
      const col = packB ? 12 + Math.floor(i / 3) : spreadB ? 16 : 17 - Math.floor(i / 6);
      const row = packB ? 6 + (i % 3) : spreadB ? Math.min(GRID_ROWS - 1, 1 + Math.floor((i * (GRID_ROWS - 2)) / Math.max(1, countB - 1))) : 4 + (i % 6);
      chu.push({ id: `b_${i}`, faction: FACTIONS.CHU, type: typeB, col, row });
    }
    const engine = new BattleEngine({
      stage,
      hanDeployments: han,
      chuDeployments: chu,
      doctrine: { id: 'IRON_WALL' },
      seed: `T3-DUEL-${typeA}-${typeB}-${s}`,
    });
    if (engine.runToCompletion(2400).winner === FACTIONS.HAN) wins++;
  }
  return wins / seeds;
}

test('Task 3: all 13 unit types define visible beats/fears counters and FxPool marks counter blows', () => {
  for (const type of UNIT_ORDER) {
    const entry = UNIT_COUNTERS[type];
    assert.ok(entry && entry.beats.length > 0 && entry.fears.length > 0, `${type} must define beats and fears`);
  }
  assert.ok(getCounterMultiplier(UNIT_TYPES.SPEARMEN, UNIT_TYPES.CAVALRY) >= 1.45);
  assert.ok(getCounterMultiplier(UNIT_TYPES.CAVALRY, UNIT_TYPES.SPEARMEN) <= 0.7);
  assert.ok(DICTIONARY.en['counter.beats'] && DICTIONARY.vi['counter.beats']);
  assert.ok(DICTIONARY.en['deploy.scout_counters'] && DICTIONARY.vi['deploy.scout_counters']);

  const stage = makeDuelStage();
  let sawCounterHit = false;
  const engine = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.SHOCK_SWORDS, col: 6, row: 7 }],
    chuDeployments: [{ id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.HEAVY_SHIELD, col: 8, row: 7 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'T3-MARK',
    listeners: {
      hit: ({ isCounter }) => {
        if (isCounter) sawCounterHit = true;
      },
    },
  });
  for (let i = 0; i < 150 && !sawCounterHit; i++) engine.stepTick();
  assert.equal(sawCounterHit, true, 'Countering blow should emit isCounter on hit event');

  const fx = new FxPool();
  fx.spawnCounterMark(6.5, 7.5);
  assert.ok(fx.beams.some((b) => b.active && b.kind === 'counter'));
});

test('Task 3: in equal gold duels the counter wins at least 80% of the time', () => {
  const pairs = [
    [UNIT_TYPES.SPEARMEN, UNIT_TYPES.CAVALRY],
    [UNIT_TYPES.SPEARMEN, UNIT_TYPES.HORSE_ARCHER],
    [UNIT_TYPES.CAVALRY, UNIT_TYPES.ARCHER],
    [UNIT_TYPES.CAVALRY, UNIT_TYPES.TREBUCHET],
    [UNIT_TYPES.CAVALRY, UNIT_TYPES.GREAT_CROSSBOW, { spreadA: true }],
    [UNIT_TYPES.CAVALRY, UNIT_TYPES.ENGINEER],
    [UNIT_TYPES.ARCHER, UNIT_TYPES.SPEARMEN],
    [UNIT_TYPES.ARCHER, UNIT_TYPES.SHOCK_SWORDS],
    [UNIT_TYPES.ARCHER, UNIT_TYPES.ENGINEER],
    [UNIT_TYPES.HEAVY_SHIELD, UNIT_TYPES.ARCHER],
    [UNIT_TYPES.HEAVY_SHIELD, UNIT_TYPES.GREAT_CROSSBOW],
    [UNIT_TYPES.SHOCK_SWORDS, UNIT_TYPES.HEAVY_SHIELD],
    [UNIT_TYPES.SHOCK_SWORDS, UNIT_TYPES.INFANTRY],
    [UNIT_TYPES.SHOCK_SWORDS, UNIT_TYPES.SPEARMEN],
    [UNIT_TYPES.HORSE_ARCHER, UNIT_TYPES.HEAVY_SHIELD],
    [UNIT_TYPES.HORSE_ARCHER, UNIT_TYPES.SHOCK_SWORDS],
    [UNIT_TYPES.HORSE_ARCHER, UNIT_TYPES.INFANTRY],
    [UNIT_TYPES.INFANTRY, UNIT_TYPES.ENGINEER],
    [UNIT_TYPES.INFANTRY, UNIT_TYPES.SIEGE_RAM],
    [UNIT_TYPES.ENGINEER, UNIT_TYPES.SIEGE_RAM],
    [UNIT_TYPES.ENGINEER, UNIT_TYPES.SIEGE_TOWER],
    [UNIT_TYPES.GENERAL, UNIT_TYPES.INFANTRY],
    [UNIT_TYPES.GENERAL, UNIT_TYPES.SHOCK_SWORDS],
    [UNIT_TYPES.TREBUCHET, UNIT_TYPES.HEAVY_SHIELD, { packB: true, wallSplit: true }],
    [UNIT_TYPES.GREAT_CROSSBOW, UNIT_TYPES.GENERAL],
    [UNIT_TYPES.GREAT_CROSSBOW, UNIT_TYPES.SIEGE_TOWER],
    [UNIT_TYPES.GREAT_CROSSBOW, UNIT_TYPES.CAVALRY, { packB: true }],
  ];

  for (const [atk, def, opts] of pairs) {
    const rate = runEqualGoldDuel(atk, def, opts);
    assert.ok(rate >= 0.8, `Expected ${atk} vs ${def} win rate >= 80%, got ${(rate * 100).toFixed(0)}%`);
  }
});

test('Task 3: mixed automatic armies outperform every single type under the easier campaign targets', async () => {
  const spamTypes = [
    UNIT_TYPES.INFANTRY,
    UNIT_TYPES.SPEARMEN,
    UNIT_TYPES.HEAVY_SHIELD,
    UNIT_TYPES.SHOCK_SWORDS,
    UNIT_TYPES.CAVALRY,
    UNIT_TYPES.HORSE_ARCHER,
    UNIT_TYPES.ARCHER,
  ];

  const workerCode = `
    import { parentPort, workerData } from 'node:worker_threads';
    import { UNIT_STATS, FACTIONS, GRID_ROWS, HAN_DEPLOY_MAX_COL, TERRAIN } from './js/core/constants.js';
    import { CAMPAIGN_STAGES } from './js/data/campaign.js';
    import { isDeathGroundTile } from './js/sim/battleEngine.js';
    import { buildScenario, createEngine } from './js/sim/scenario.js';
    import { StarterArmy } from './js/ai/armyDraft.js';

    const { type, seed } = workerData;
    let wins = 0;
    let total = 0;
    const st = UNIT_STATS[type];
    const midRow = (GRID_ROWS - 1) / 2;
    for (let idx = 4; idx < CAMPAIGN_STAGES.length; idx++) {
      const stg = CAMPAIGN_STAGES[idx];
      total++;
      const { stage, doctrine, chuPlan } = buildScenario(stg.id, seed);
      if (type === 'BALANCED') {
        const eng = createEngine({ stage, hanDeployments: new StarterArmy(stage).hanDeployments, chuDeployments: chuPlan.placements, doctrine, seed });
        if (eng.runToCompletion().winner === FACTIONS.HAN) wins++;
        continue;
      }
      const count = Math.min(48, Math.floor(stage.playerGold / st.goldCost));
      const han = [];
      const occ = new Set();
      for (let i = 0; i < count; i++) {
        let best = null;
        let bestScore = -Infinity;
        for (let r = 0; r < GRID_ROWS; r++) {
          for (let c = 0; c <= HAN_DEPLOY_MAX_COL; c++) {
            const t = stage.grid[r][c];
            if (t === TERRAIN.RIVER || t === TERRAIN.WALL || t === TERRAIN.GATE || t === TERRAIN.MOAT || occ.has(c + ',' + r)) continue;
            const dg = isDeathGroundTile(stage, c, r);
            const sc = st.isRanged
              ? (t === TERRAIN.HILL ? 4 : 0) + (HAN_DEPLOY_MAX_COL - c) * 0.5
              : c * 1.2 + (dg ? 2 : 0) - Math.abs(r - midRow) * 0.1;
            if (sc > bestScore) { bestScore = sc; best = { c, r }; }
          }
        }
        if (best) {
          occ.add(best.c + ',' + best.r);
          han.push({ id: 'h_' + i, faction: FACTIONS.HAN, type, col: best.c, row: best.r });
        }
      }
      const eng = createEngine({ stage, hanDeployments: han, chuDeployments: chuPlan.placements, doctrine, seed });
      if (eng.runToCompletion().winner === FACTIONS.HAN) wins++;
    }
    parentPort.postMessage({ type, wins, total });
  `;

  const maxWorkers = Math.max(2, Math.min(14, os.cpus().length - 1));
  const queue = [];
  for (const type of [...spamTypes, 'BALANCED']) {
    for (const seed of ['T3-S1', 'T3-S2']) queue.push({ type, seed });
  }
  const agg = new Map([...spamTypes, 'BALANCED'].map((t) => [t, { wins: 0, total: 0 }]));

  async function runNext() {
    while (queue.length > 0) {
      const job = queue.shift();
      const res = await new Promise((resolve, reject) => {
        const w = new Worker(workerCode, { eval: true, workerData: job });
        w.on('message', resolve);
        w.on('error', reject);
        w.on('exit', (code) => {
          if (code !== 0) reject(new Error(`Worker exited with code ${code}`));
        });
      });
      const entry = agg.get(res.type);
      entry.wins += res.wins;
      entry.total += res.total;
    }
  }

  await Promise.all(Array.from({ length: maxWorkers }, () => runNext()));
  for (const type of [...spamTypes, 'BALANCED']) {
    const { wins, total } = agg.get(type);
    console.log(`  mono ${type}: ${wins}/${total} (${((wins / total) * 100).toFixed(1)}%)`);
  }
  const balanced = agg.get('BALANCED');
  const balancedRate = balanced.wins / balanced.total;
  // Easier campaign targets replace the old absolute 30 percent ceiling.
  // A single type must still lose most battles and trail a paid mixed army by ten points.
  const maxMonoRate = Math.min(.5, balancedRate - .1);
  for (const type of spamTypes) {
    const { wins, total } = agg.get(type);
    const rate = wins / total;
    assert.ok(rate <= maxMonoRate, `Mono-unit ${type} won ${wins}/${total} (${(rate * 100).toFixed(1)}%), mixed baseline ${(balancedRate * 100).toFixed(1)}%, ceiling ${(maxMonoRate * 100).toFixed(1)}%`);
  }
});
