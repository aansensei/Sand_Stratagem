// Tests for army counter math, watch custom counts, bilingual strings, and project rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { UNIT_ORDER, UNIT_STATS, UNIT_TYPES } from '../js/core/constants.js';
import { emptyUnitCounts, computeArmyTotals, plusBlockReason, clampUnitCount } from '../js/ui/armyCounterList.js';
import { SIMPLE_STRINGS } from '../js/data/simpleStrings.js';
import { buildWatchScenario } from '../js/ai/watchBattle.js';

test('Army counter totals, block reasons, and direct count clamping work accurately', () => {
  const counts = emptyUnitCounts();
  counts[UNIT_TYPES.INFANTRY] = 3;
  counts[UNIT_TYPES.ARCHER] = 2;

  const totals = computeArmyTotals(counts, { goldBudget: 500, foodBudget: 200, maxSquads: 48, foodEnabled: true });
  const expectedGold = 3 * UNIT_STATS.INFANTRY.goldCost + 2 * UNIT_STATS.ARCHER.goldCost;
  const expectedFood = 3 * UNIT_STATS.INFANTRY.provisionsCost + 2 * UNIT_STATS.ARCHER.provisionsCost;

  assert.equal(totals.spentGold, expectedGold);
  assert.equal(totals.goldLeft, 500 - expectedGold);
  assert.equal(totals.spentFood, expectedFood);
  assert.equal(totals.foodLeft, 200 - expectedFood);
  assert.equal(totals.totalSquads, 5);

  // Gold block reason
  assert.equal(plusBlockReason(UNIT_TYPES.CAVALRY, counts, { goldBudget: expectedGold + 10, foodBudget: 500, maxSquads: 48, foodEnabled: true }), 'army.reason.gold');

  // Squad cap block reason
  assert.equal(plusBlockReason(UNIT_TYPES.INFANTRY, counts, { goldBudget: 9999, foodBudget: 9999, maxSquads: 5, foodEnabled: true }), 'army.reason.cap');

  // Food block reason when food is enabled and remaining food is below cost
  assert.equal(plusBlockReason(UNIT_TYPES.CAVALRY, counts, { goldBudget: 9999, foodBudget: expectedFood + 5, maxSquads: 48, foodEnabled: true }), 'army.reason.food');
  assert.equal(plusBlockReason(UNIT_TYPES.CAVALRY, counts, { goldBudget: 9999, foodBudget: expectedFood + 5, maxSquads: 48, foodEnabled: false }), null);

  // Direct typed count clamping respects gold and squad cap
  const clamped = clampUnitCount(UNIT_TYPES.INFANTRY, 99, counts, { goldBudget: 500, foodBudget: 200, maxSquads: 10, foodEnabled: false });
  const maxByGold = Math.floor((500 - 2 * UNIT_STATS.ARCHER.goldCost) / UNIT_STATS.INFANTRY.goldCost);
  assert.equal(clamped, Math.min(maxByGold, 10 - 2));
});

test('Watch mode builds both sides from explicit per-unit counter counts', () => {
  const hanCounts = emptyUnitCounts();
  hanCounts[UNIT_TYPES.HEAVY_SHIELD] = 2;
  hanCounts[UNIT_TYPES.ARCHER] = 2;

  const chuCounts = emptyUnitCounts();
  chuCounts[UNIT_TYPES.SPEARMEN] = 2;
  chuCounts[UNIT_TYPES.CAVALRY] = 1;

  const scene = buildWatchScenario({
    preset: 'OPEN',
    playerGold: 1400,
    playerProvisions: 650,
    enemyBudget: 1300,
    hanCounts,
    chuCounts,
  }, 'CNT-WATCH-1');

  const hanDeployed = scene.hanDeployments.length;
  const hanReserves = scene.hanReserveGroups.reduce((s, g) => s + g.types.length, 0);
  assert.equal(hanDeployed + hanReserves, 4, 'Han total should match explicit hanCounts');

  const chuDeployed = scene.chuPlan.placements.length;
  assert.equal(chuDeployed, 3, 'Chu deployed total should match explicit chuCounts');
});

test('Bilingual strings have both EN and VI without punctuation dashes, and sim stays deterministic', () => {
  const enKeys = Object.keys(SIMPLE_STRINGS.en);
  const viKeys = Object.keys(SIMPLE_STRINGS.vi);
  assert.deepEqual(enKeys.sort(), viKeys.sort(), 'EN and VI must have identical keys');

  for (const lang of ['en', 'vi']) {
    for (const [k, v] of Object.entries(SIMPLE_STRINGS[lang])) {
      assert.equal(typeof v, 'string');
      assert.ok(v.length > 0, `Empty string for ${lang}.${k}`);
      assert.equal(v.includes('—') || v.includes('–') || v.includes(' - '), false, `Dash punctuation in ${lang}.${k}: ${v}`);
    }
  }

  // Deterministic sim: zero Math.random in js/sim/
  const simDir = path.resolve('js/sim');
  for (const file of fs.readdirSync(simDir)) {
    if (!file.endsWith('.js')) continue;
    const src = fs.readFileSync(path.join(simDir, file), 'utf8');
    assert.equal(src.includes('Math.random'), false, `Math.random found in js/sim/${file}`);
  }

  // New JS files use // comments only
  for (const rel of ['js/sim/formation.js', 'js/ui/armyCounterList.js', 'js/ui/simpleSetup.js', 'tests/movement_and_ai.test.js']) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.equal(src.includes('/' + '*'), false, `Block comment found in ${rel}`);
  }

  assert.ok(UNIT_ORDER.length >= 10);
});
