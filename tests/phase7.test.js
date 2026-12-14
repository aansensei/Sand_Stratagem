import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GRID_COLS,
  GRID_ROWS,
  TERRAIN,
  UNIT_ORDER,
} from '../js/core/constants.js';
import { CAMPAIGN_STAGES } from '../js/data/campaign.js';
import {
  AI_DIFFICULTIES,
  buildCustomScenario,
  createBlankCustomGrid,
  decodeCustomShareCode,
  encodeCustomShareCode,
  validateCustomMap,
} from '../js/data/customBattle.js';
import { BattleEngine } from '../js/sim/battleEngine.js';

test('Phase 7 all 24 campaign stages use native 24x14 grids and progressively unlock units and stratagems', () => {
  assert.equal(CAMPAIGN_STAGES.length, 24);
  for (const s of CAMPAIGN_STAGES) {
    assert.equal(s.mapRows.length, GRID_ROWS, `${s.id} must have ${GRID_ROWS} rows`);
    assert.ok(s.mapRows.every((r) => r.length === GRID_COLS), `${s.id} rows must have width ${GRID_COLS}`);
  }
  const unlockedAt16 = CAMPAIGN_STAGES[15].campaign.unlocks.units;
  assert.equal(unlockedAt16.length, UNIT_ORDER.length, 'All 13 unit types unlock across campaign progression');
});

test('Phase 7 custom map editor validation catches blocked flag routes and approves breachable fortresses', () => {
  const { grid, flagPos } = createBlankCustomGrid();
  assert.equal(validateCustomMap(grid, flagPos).valid, true);

  // Walling off entire eastern sector with impassable RIVER blocks Flag reachability
  for (let r = 0; r < GRID_ROWS; r++) grid[r][16] = TERRAIN.RIVER;
  const blocked = validateCustomMap(grid, flagPos);
  assert.equal(blocked.valid, false);
  assert.equal(blocked.reasonKey, 'custom.err_unreachable');

  // Adding a Shallow Ford restores route validity
  grid[6][16] = TERRAIN.FORD;
  assert.equal(validateCustomMap(grid, flagPos).valid, true);
});

test('Phase 7 SS2 share codes encode, decode cleanly, reject invalid input, and drive AI difficulty scenarios', () => {
  const { grid, flagPos } = createBlankCustomGrid();
  grid[4][12] = TERRAIN.MOAT;
  const cfg = {
    source: 'EDITOR',
    seed: 'HAN-2026',
    stageId: 'baoxie',
    playerGold: 1500,
    playerProvisions: 700,
    enemyBudget: 1200,
    aiDiff: 'VETERAN',
    doctrineId: 'IRON_WALL',
    besiegeDays: 1,
    flagPos,
    grid,
  };

  const code = encodeCustomShareCode(cfg);
  assert.ok(code.startsWith('SS2-'));
  const decoded = decodeCustomShareCode(code);
  assert.ok(decoded);
  assert.equal(decoded.source, 'EDITOR');
  assert.equal(decoded.aiDiff, 'VETERAN');
  assert.equal(decoded.grid[4][12], TERRAIN.MOAT);

  // Safely rejects malformed / hostile / truncated share codes without throwing
  assert.equal(decodeCustomShareCode(''), null);
  assert.equal(decodeCustomShareCode('SS2-<script>alert(1)</script>'), null);
  assert.equal(decodeCustomShareCode('SS1-LEGACY'), null);

  const vetScen = buildCustomScenario(decoded);
  const recScen = buildCustomScenario({ ...decoded, aiDiff: 'RECRUIT' });
  assert.equal(vetScen.stage.enemyBudget, Math.round(1200 * AI_DIFFICULTIES.VETERAN.budgetMult));
  assert.equal(recScen.stage.enemyBudget, Math.round(1200 * AI_DIFFICULTIES.RECRUIT.budgetMult));

  const eng = new BattleEngine({
    stage: vetScen.stage,
    hanDeployments: [{ id: 'h1', faction: 'HAN', type: 'INFANTRY', col: 5, row: 4 }],
    chuDeployments: vetScen.chuPlan.placements,
    doctrine: vetScen.doctrine,
    seed: decoded.seed,
  });
  const sum = eng.runToCompletion(300);
  assert.ok(sum.ticks > 0);
});
