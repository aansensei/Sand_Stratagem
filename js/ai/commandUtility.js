// Scores public battlefield information without changing combat statistics.
import { getCounterMultiplier, UNIT_STATS, UNIT_ORDER } from '../core/constants.js';
import { hashSeedString } from '../core/rng.js';

const counterScores = Object.fromEntries(UNIT_ORDER.map((a) => [a, Object.fromEntries(UNIT_ORDER.map((b) => [b, Math.max(-2, Math.min(4, (getCounterMultiplier(a, b) - 1) * 2.5))]))]));
const dangerScores = Object.fromEntries(UNIT_ORDER.map((type) => [type, Math.min(2, (UNIT_STATS[type].atk / UNIT_STATS[type].attackCooldown) / 35)]));

export function targetUtility(unit, enemy, distance) {
  const counter = counterScores[unit.type][enemy.type];
  const danger = dangerScores[enemy.type] / (1 + distance * 0.12);
  const finish = Math.max(0, 1 - enemy.hp / enemy.maxHp);
  return counter + danger + finish;
}

export function chooseDefenderPlan(style, { exposed = 0, pressure = 0, breached = false, flagThreat = false, reserves = 0, flankGates = 0 }) {
  const temper = (hashSeedString(style || 'IRON_WALL') % 101) / 100;
  const scores = {
    HOLD: 3.5 + (1 - temper) * 2 + pressure * 0.1,
    SALLY: 1 + temper * 2 + exposed * 3 - pressure * 0.35,
    FLANK: temper + exposed * 2.5 + (flankGates >= 2 ? 2 : -3) - pressure * 0.25,
    RESERVE: reserves ? 1 + (breached ? 4 : 0) + (flagThreat ? 8 : 0) + pressure * 0.7 : -1,
  };
  if (/CHEN_YU|XIANG_YU/.test(style)) scores.SALLY += 1.5;
  if (/AGGRESSIVE/.test(style)) scores.SALLY += 2;
  if (/CAUTIOUS/.test(style)) scores.HOLD += 2;
  if (/WEI_BAO/.test(style)) scores.FLANK += 2;
  if (/ZANG_TU|ZHANG_HAN/.test(style)) scores.HOLD += 1;
  return { plan: Object.keys(scores).sort((a, b) => scores[b] - scores[a])[0], scores, temper };
}
