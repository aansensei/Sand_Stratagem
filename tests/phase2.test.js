import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FACTIONS,
  GRID_COLS,
  GRID_ROWS,
  HAN_DEPLOY_MAX_COL,
  TERRAIN,
  UNIT_TYPES,
  UNIT_STATS,
} from '../js/core/constants.js';
import { CAMPAIGN_STAGES } from '../js/data/campaign.js';
import { buildScenario, createEngine } from '../js/sim/scenario.js';

test('Phase 2 grid and fortress scale: 24x14 table with outer wall, inner keep, and multiple gates', () => {
  assert.equal(GRID_COLS, 24);
  assert.equal(GRID_ROWS, 14);
  assert.equal(HAN_DEPLOY_MAX_COL, 8);

  const { stage, chuPlan } = buildScenario('skirmish', 'P2-FORT-7492');
  assert.equal(stage.grid.length, 14);
  assert.equal(stage.grid[0].length, 24);
  assert.ok(stage.gates.length >= 3, `Expected outer + inner gates, got ${stage.gates.length}`);

  const wallCols = new Set();
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      if (stage.grid[r][c] === TERRAIN.WALL) wallCols.add(c);
    }
  }
  assert.ok(wallCols.size >= 3, 'Expected multi-layer outer wall, corner bastions, and inner keep');
  assert.ok(chuPlan.placements.length >= 25 && chuPlan.placements.length <= 45, `Skirmish squad count: ${chuPlan.placements.length}`);
});

test('Phase 2 paid armies follow the measured campaign budgets rather than a fixed squad quota', () => {
  for (const def of CAMPAIGN_STAGES) {
    const { stage, chuPlan } = buildScenario(def.id, `P2-BUDGET-${def.id}`);
    assert.ok(chuPlan.placements.length > 0);
    const spent = chuPlan.placements.reduce((n, unit) => n + UNIT_STATS[unit.type].goldCost, 0);
    assert.ok(spent <= stage.enemyBudget, `${def.id} deployed more than its paid budget`);
    assert.equal(new Set(chuPlan.placements.map((unit) => `${unit.col},${unit.row}`)).size, chuPlan.placements.length);
    assert.ok(chuPlan.spentGold <= stage.enemyBudget);
  }
});

test('Phase 2 performance: 120 squads (60 vs 60) tick time stays fast and maintains Phase 1 invariants', () => {
  const { stage, doctrine, chuPlan } = buildScenario('gaixia', 'P2-PERF-120');
  const han = [];
  const walkable = [];
  for (let c = HAN_DEPLOY_MAX_COL; c >= 1; c--) {
    for (let r = 0; r < GRID_ROWS; r++) {
      const t = stage.grid[r][c];
      if (t !== TERRAIN.RIVER && t !== TERRAIN.WALL && t !== TERRAIN.GATE) {
        walkable.push([c, r]);
      }
    }
  }
  const types = [
    UNIT_TYPES.INFANTRY,
    UNIT_TYPES.INFANTRY,
    UNIT_TYPES.ARCHER,
    UNIT_TYPES.CAVALRY,
    UNIT_TYPES.SIEGE_RAM,
  ];
  for (let i = 0; i < 60 && i < walkable.length; i++) {
    const [col, row] = walkable[i];
    const type = i < 4 ? UNIT_TYPES.SIEGE_RAM : types[i % 4];
    han.push({ id: `han_p2_${i}`, faction: FACTIONS.HAN, type, col, row });
  }

  let wallHits = 0;
  let blockedMelee = 0;
  const engine = createEngine({
    stage,
    hanDeployments: han,
    chuDeployments: chuPlan.placements,
    doctrine,
    seed: 'P2-PERF-120',
    listeners: {
      hit: ({ attacker, defender, isRanged }) => {
        if (isRanged) return;
        if (engine.getTerrainAt(defender.x, defender.y) === TERRAIN.WALL) wallHits++;
        if (engine.isMeleeBlocked(attacker, defender)) blockedMelee++;
      },
    },
  });

  // Warm up JIT for 20 ticks, then measure 150 battle ticks
  for (let i = 0; i < 20; i++) engine.stepTick();
  const times = [];
  for (let i = 0; i < 150 && !engine.finished; i++) {
    const t0 = performance.now();
    engine.stepTick();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const avgMs = times.reduce((s, v) => s + v, 0) / times.length;
  const p99Ms = times[Math.min(times.length - 1, Math.floor(times.length * 0.99))];

  assert.equal(wallHits, 0);
  assert.equal(blockedMelee, 0);
  assert.ok(avgMs < 5.0, `Expected 120-squad avg tick < 5.0 ms, got ${avgMs.toFixed(3)} ms (p99=${p99Ms.toFixed(3)} ms)`);
  console.log(`Phase 2 120-squad benchmark: avg=${avgMs.toFixed(3)}ms, p99=${p99Ms.toFixed(3)}ms, han=${han.length}, chu=${chuPlan.placements.length}`);
});
