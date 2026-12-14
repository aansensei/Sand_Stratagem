// Dynamic Enemy Army Composer (aiComposer.js).
// Drafts a budget-constrained Chu army roster from a chosen doctrine with ±15% variance
// so players can never memorize a single static counter-composition.

import { UNIT_STATS, UNIT_TYPES } from '../core/constants.js';

const BASE_DEFENDER_POOL = [
  UNIT_TYPES.INFANTRY,
  UNIT_TYPES.ARCHER,
  UNIT_TYPES.CAVALRY,
];

const EXPANDED_DEFENDER_POOL = [
  UNIT_TYPES.INFANTRY,
  UNIT_TYPES.SPEARMEN,
  UNIT_TYPES.HEAVY_SHIELD,
  UNIT_TYPES.SHOCK_SWORDS,
  UNIT_TYPES.ARCHER,
  UNIT_TYPES.CAVALRY,
  UNIT_TYPES.HORSE_ARCHER,
  UNIT_TYPES.GREAT_CROSSBOW,
  UNIT_TYPES.GENERAL,
];

// Generates an array of unit type strings representing the drafted Chu army.
// @param {number} enemyBudget - Total gold budget allocated to Chu for this stage.
// @param {object} doctrine - Doctrine object from aiDoctrine.js.
// @param {import('../core/rng.js').SeededRNG} rng - Seeded PRNG instance.
// @returns {{ roster: string[], spentGold: number, counts: Record<string, number> }}
export function composeEnemyArmy(enemyBudget, doctrine, rng) {
  const useExpanded = enemyBudget >= 900;
  const pool = useExpanded ? EXPANDED_DEFENDER_POOL : BASE_DEFENDER_POOL;
  const baseWeights = doctrine.composition;
  const variedWeights = {};
  let totalWeight = 0;

  const fallbackWeights = {
    [UNIT_TYPES.INFANTRY]: (baseWeights[UNIT_TYPES.INFANTRY] || 0.45) * 0.22,
    [UNIT_TYPES.SPEARMEN]: (baseWeights[UNIT_TYPES.INFANTRY] || 0.45) * 0.42,
    [UNIT_TYPES.HEAVY_SHIELD]: (baseWeights[UNIT_TYPES.INFANTRY] || 0.45) * 0.28,
    [UNIT_TYPES.SHOCK_SWORDS]: (baseWeights[UNIT_TYPES.INFANTRY] || 0.45) * 0.40,
    [UNIT_TYPES.ARCHER]: (baseWeights[UNIT_TYPES.ARCHER] || 0.3) * 0.85,
    [UNIT_TYPES.CAVALRY]: (baseWeights[UNIT_TYPES.CAVALRY] || 0.25) * 0.64,
    [UNIT_TYPES.HORSE_ARCHER]: (baseWeights[UNIT_TYPES.CAVALRY] || 0.25) * 0.36,
    [UNIT_TYPES.GREAT_CROSSBOW]: 0.08,
    [UNIT_TYPES.GENERAL]: enemyBudget >= 1400 ? 0.05 : 0,
  };

  const hasExplicitExpanded = UNIT_TYPES.SPEARMEN in baseWeights || UNIT_TYPES.SHOCK_SWORDS in baseWeights;
  for (const type of pool) {
    const base = (useExpanded && !hasExplicitExpanded)
      ? (fallbackWeights[type] ?? baseWeights[type] ?? 0.08)
      : (baseWeights[type] ?? fallbackWeights[type] ?? 0.08);
    const factor = 1 + rng.range(-0.15, 0.15);
    variedWeights[type] = base > 0 ? Math.max(0.03, base * factor) : 0;
    totalWeight += variedWeights[type];
  }

  for (const type of pool) {
    variedWeights[type] /= totalWeight || 1;
  }

  const roster = [];
  const counts = {};
  for (const type of Object.values(UNIT_TYPES)) {
    counts[type] = 0;
  }

  let remaining = enemyBudget;
  const minCost = Math.min(...pool.map((t) => UNIT_STATS[t].goldCost));

  // Guarantee at least 1 infantry and 1 archer so every garrison feels tactically coherent
  for (const coreType of [UNIT_TYPES.INFANTRY, UNIT_TYPES.ARCHER]) {
    const cost = UNIT_STATS[coreType].goldCost;
    if (remaining >= cost) {
      roster.push(coreType);
      counts[coreType]++;
      remaining -= cost;
    }
  }

  const maxCrossbow = enemyBudget >= 1500 ? 2 : 1;
  const maxGeneral = enemyBudget >= 1400 ? 1 : 0;

  // Budget constrained weighted draft
  let safety = 0;
  while (remaining >= minCost && safety < 120) {
    safety++;
    const affordable = pool.filter((t) => {
      if (UNIT_STATS[t].goldCost > remaining) return false;
      if (t === UNIT_TYPES.GREAT_CROSSBOW && counts[t] >= maxCrossbow) return false;
      if (t === UNIT_TYPES.GENERAL && counts[t] >= maxGeneral) return false;
      return variedWeights[t] > 0;
    });
    if (affordable.length === 0) break;

    const totalDrafted = roster.length || 1;
    const adjusted = affordable.map((type) => {
      const currentRatio = counts[type] / totalDrafted;
      const targetRatio = variedWeights[type];
      const deficitBoost = Math.max(0.15, targetRatio + (targetRatio - currentRatio) * 0.85);
      return { type, weight: deficitBoost };
    });

    const sumW = adjusted.reduce((acc, item) => acc + item.weight, 0);
    let roll = rng.next() * sumW;
    let picked = adjusted[adjusted.length - 1].type;
    for (const item of adjusted) {
      roll -= item.weight;
      if (roll <= 0) {
        picked = item.type;
        break;
      }
    }

    roster.push(picked);
    counts[picked]++;
    remaining -= UNIT_STATS[picked].goldCost;
  }

  // Sort placement priority: Archers and artillery claim walls/highground first, then foot, then cavalry
  const priority = {
    [UNIT_TYPES.ARCHER]: 0,
    [UNIT_TYPES.GREAT_CROSSBOW]: 1,
    [UNIT_TYPES.GENERAL]: 2,
    [UNIT_TYPES.HEAVY_SHIELD]: 3,
    [UNIT_TYPES.INFANTRY]: 4,
    [UNIT_TYPES.SPEARMEN]: 5,
    [UNIT_TYPES.SHOCK_SWORDS]: 6,
    [UNIT_TYPES.CAVALRY]: 7,
    [UNIT_TYPES.HORSE_ARCHER]: 8,
  };
  roster.sort((a, b) => (priority[a] ?? 9) - (priority[b] ?? 9));

  return {
    roster,
    spentGold: enemyBudget - remaining,
    counts,
  };
}
