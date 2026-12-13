/**
 * Dynamic Enemy Army Composer (aiComposer.js).
 * Drafts a budget-constrained Chu army roster from a chosen doctrine with ±15% variance
 * so players can never memorize a single static counter-composition.
 */

import { UNIT_STATS, UNIT_TYPES } from '../core/constants.js';

const DEFENDER_UNIT_POOL = [
  UNIT_TYPES.INFANTRY,
  UNIT_TYPES.ARCHER,
  UNIT_TYPES.CAVALRY,
];

/**
 * Generates an array of unit type strings representing the drafted Chu army.
 * @param {number} enemyBudget - Total gold budget allocated to Chu for this stage.
 * @param {object} doctrine - Doctrine object from aiDoctrine.js.
 * @param {import('../core/rng.js').SeededRNG} rng - Seeded PRNG instance.
 * @returns {{ roster: string[], spentGold: number, counts: Record<string, number> }}
 */
export function composeEnemyArmy(enemyBudget, doctrine, rng) {
  const baseWeights = doctrine.composition;
  const variedWeights = {};
  let totalWeight = 0;

  // Apply ±15% controlled variance to each unit archetype weight
  for (const type of DEFENDER_UNIT_POOL) {
    const base = baseWeights[type] || 0.1;
    const factor = 1 + rng.range(-0.15, 0.15);
    variedWeights[type] = Math.max(0.05, base * factor);
    totalWeight += variedWeights[type];
  }

  for (const type of DEFENDER_UNIT_POOL) {
    variedWeights[type] /= totalWeight;
  }

  const roster = [];
  const counts = {
    [UNIT_TYPES.INFANTRY]: 0,
    [UNIT_TYPES.ARCHER]: 0,
    [UNIT_TYPES.CAVALRY]: 0,
  };

  let remaining = enemyBudget;
  const minCost = Math.min(
    ...DEFENDER_UNIT_POOL.map((t) => UNIT_STATS[t].goldCost)
  );

  // Guarantee at least 1 infantry and 1 archer so every garrison feels tactically coherent
  for (const coreType of [UNIT_TYPES.INFANTRY, UNIT_TYPES.ARCHER]) {
    const cost = UNIT_STATS[coreType].goldCost;
    if (remaining >= cost) {
      roster.push(coreType);
      counts[coreType]++;
      remaining -= cost;
    }
  }

  // Budget-constrained weighted draft
  let safety = 0;
  while (remaining >= minCost && safety < 40) {
    safety++;
    const affordable = DEFENDER_UNIT_POOL.filter(
      (t) => UNIT_STATS[t].goldCost <= remaining
    );
    if (affordable.length === 0) break;

    // Slight deficit correction toward target composition ratios
    const totalDrafted = roster.length || 1;
    const adjusted = affordable.map((type) => {
      const currentRatio = counts[type] / totalDrafted;
      const targetRatio = variedWeights[type];
      const deficitBoost = Math.max(0.25, targetRatio + (targetRatio - currentRatio) * 0.85);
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

  // Sort placement priority: Archers claim walls/hills first, then Infantry seal chokes, then Cavalry claim flanks
  const priority = {
    [UNIT_TYPES.ARCHER]: 0,
    [UNIT_TYPES.INFANTRY]: 1,
    [UNIT_TYPES.CAVALRY]: 2,
  };
  roster.sort((a, b) => priority[a] - priority[b]);

  return {
    roster,
    spentGold: enemyBudget - remaining,
    counts,
  };
}
