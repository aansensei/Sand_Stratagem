// Watch setup pays for both rosters and can mirror a map along its north south axis.
import { buildCustomScenario } from '../data/customBattle.js';
import { StarterArmy } from './armyDraft.js';
import { SeededRNG } from '../core/rng.js';
import { reservePolicy } from '../sim/reserves.js';
import { mirrorStage } from '../data/customOptions.js';

export function mirrorWatchStage(stage) {
  return mirrorStage(stage);
}

export function chooseWatchStratagems(temper, faction, seed) {
  const pools = {
    AGGRESSIVE: ['DECOY', 'AMBUSH', 'FIRE_ATTACK', 'NIGHT_RAID', 'CHU_SONGS', 'VOLLEY', faction === 'HAN' ? 'SABOTAGE' : 'FORTIFY'],
    CAUTIOUS: ['FORTIFY', 'TRIAGE', 'RESUPPLY', 'SMOKE', 'RALLY', 'REVEAL', 'CUT_WATER'],
    BALANCED: ['DECOY', 'RALLY', 'FIRE_ATTACK', 'CHU_SONGS', 'FEIGNED_RETREAT', 'VOLLEY', 'AMBUSH'],
  };
  return new SeededRNG(`${seed}:${faction}:loadout`).shuffle(pools[temper] || pools.BALANCED).slice(0, 5);
}

export function buildWatchScenario(config, seed = config.seed || 'WATCH-2026') {
  const scene = buildCustomScenario({ ...config, seed, aiDiff: 'STANDARD' });
  const draft = new StarterArmy(scene.stage);
  const front = draft.hanDeployments.slice(); const hanReserveGroups = [];
  for (let i = 0; i < reservePolicy(scene.stage).han && front.length > 3; i++) hanReserveGroups.push({ types: front.splice(-3).map((u) => u.type) });
  for (const spot of scene.stage.ambushSpots.filter((s) => s.col < 10).slice(0, 1)) {
    const unit = front.find((u) => u.type === 'INFANTRY');
    const free = !front.some((u) => u.col === spot.col && u.row === spot.row) && !['WALL', 'GATE', 'RIVER', 'MOAT'].includes(scene.stage.grid[spot.row][spot.col]);
    if (unit && free) Object.assign(unit, { col: spot.col, row: spot.row, x: spot.col + .5, y: spot.row + .5, ambushSpotId: spot.id });
  }
  const attackers = config.attackerTemper || 'BALANCED'; const defenders = config.enemyTemper || 'BALANCED';
  return { ...scene, seed, hanDeployments: front, chuDeployments: scene.chuPlan.placements, hanReserveGroups,
    selectedStratagems: chooseWatchStratagems(attackers, 'HAN', seed), enemySelectedStratagems: chooseWatchStratagems(defenders, 'CHU', seed),
    watchMode: true, watchCommanders: { HAN: { temper: attackers }, CHU: { temper: defenders } },
    spending: { HAN: scene.stage.playerGold - draft._getRemainingGold(), CHU: scene.chuPlan.spentGold },
  };
}
