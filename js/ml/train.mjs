// Teaches the squad brains by playing battles headlessly, with the cross entropy method on the network weights.
//   node js/ml/train.mjs                  learns the common brain, then each general, and writes weights.js
//   node js/ml/train.mjs common|general <name>|collect   the same steps one at a time, for separate machines
// Finished brains are kept in js/ml/brain-*.json, and a later run continues after them.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { FACTIONS, UNIT_ORDER } from '../core/constants.js';
import { CAMPAIGN_STAGES } from '../data/campaign.js';
import { ARMY_PRESETS, draftArmy, placeFormation } from '../data/armyPresets.js';
import { buildWatchScenario } from '../ai/watchBattle.js';
import { buildScenario, createEngine } from '../sim/scenario.js';
import { BRAIN_LIMITS, makeBrain, startGenome } from './squadBrain.js';
import { COMMON_BRAIN, GENERAL_BRAINS } from './weights.js';

const BEST = new URL('./brain-best.json', import.meta.url);
const WEIGHTS = new URL('./weights.js', import.meta.url);
const PRESETS = Object.keys(ARMY_PRESETS);
const TEMPERS = ['BALANCED', 'AGGRESSIVE', 'CAUTIOUS'];
const POPULATION = 32;
const ELITE = 8;
const GENERATIONS = { common: 12, general: 6 };
// Each repeated training round plays battles with its own seeds
const ROUND = process.env.ROUND || '1';
const CAMPAIGN_GENERALS = ['zhang_han', 'wei_bao', 'chen_yu', 'zang_tu', 'long_ju', 'xiang_yu'];
// Watch mode tempers that stand for a general
const WATCH_TEMPER = { han_xin: 'BALANCED', long_ju: 'BALANCED', xiang_yu: 'AGGRESSIVE' };
const ALL_GENERALS = ['han_xin', 'aansensei', ...CAMPAIGN_GENERALS];

function campaignBattle({ stageId, seed, preset }) {
  const { stage, doctrine, chuPlan } = buildScenario(stageId, seed);
  const allowed = stage.campaign?.unlocks?.units || UNIT_ORDER;
  const counts = draftArmy(stage.playerGold, stage.playerProvisions, allowed, preset);
  const roster = UNIT_ORDER.flatMap((type) => Array.from({ length: counts[type] }, (_, i) => ({ id: `${type}-${i}`, faction: FACTIONS.HAN, type, col: 0, row: 0 })));
  return createEngine({ stage, doctrine, seed, hanDeployments: placeFormation(stage, roster, 'LINE'), chuDeployments: chuPlan.placements });
}

function watchBattle({ seed, hanTemper, chuTemper }) {
  const scene = buildWatchScenario({ source: 'SEEDED', seed, playerGold: 1400, playerProvisions: 650, enemyBudget: 1300, attackerTemper: hanTemper, enemyTemper: chuTemper }, seed);
  return createEngine({ ...scene, chuDeployments: scene.chuPlan.placements, watchMode: true });
}

// Plays one battle with the given genome on one side and the foe genome on the other, and returns how well that side did
function battle(job) {
  const engine = job.stageId ? campaignBattle(job) : watchBattle(job);
  const other = job.side === FACTIONS.HAN ? FACTIONS.CHU : FACTIONS.HAN;
  engine.brains = { [job.side]: job.weights ? makeBrain(job.weights) : null, [other]: job.foe ? makeBrain(job.foe) : null };
  engine.runToCompletion();
  const left = (faction) => {
    const units = engine.units.filter((u) => u.faction === faction);
    return units.reduce((sum, u) => sum + (u.alive && !u.routed ? u.hp / u.maxHp : 0), 0) / Math.max(1, units.length);
  };
  const won = engine.winner === job.side;
  return { score: left(job.side) - left(other) + (won ? 0.5 : -0.5), won };
}

function pool() {
  const workers = Array.from({ length: Math.max(1, os.cpus().length - (process.env.CI ? 0 : 2)) }, () => new Worker(new URL(import.meta.url)));
  return {
    run(jobs) {
      const results = Array(jobs.length);
      let next = 0;
      let done = 0;
      return new Promise((resolve, reject) => {
        const feed = (worker) => {
          if (next >= jobs.length) return;
          const index = next++;
          worker.once('message', (result) => {
            results[index] = result;
            if (++done === jobs.length) resolve(results);
            else feed(worker);
          });
          worker.postMessage(jobs[index]);
        };
        for (const worker of workers) {
          worker.removeAllListeners('error');
          worker.on('error', reject);
          feed(worker);
        }
      });
    },
    close: () => Promise.all(workers.map((worker) => worker.terminate())),
  };
}

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;

// The battles a brain is judged on. A label keeps training seeds apart from the unseen ones used to check it.
function matches(who, round, label) {
  const stages = CAMPAIGN_STAGES.map((s) => s.id);
  const list = [];
  if (who === 'common') {
    for (let i = 0; i < 10; i++) {
      const stageId = stages[(round * 10 + i) % stages.length];
      for (const side of [FACTIONS.HAN, FACTIONS.CHU]) list.push({ stageId, side, seed: `${label}-${round}-${i}`, preset: PRESETS[(round + i) % PRESETS.length] });
    }
    return list;
  }
  if (who === 'han_xin') {
    for (let i = 0; i < 12; i++) list.push({ side: FACTIONS.HAN, seed: `${label}-${round}-${i}`, hanTemper: WATCH_TEMPER.han_xin, chuTemper: TEMPERS[i % TEMPERS.length] });
    return list;
  }
  // AanSensei leads either side, so half the battles are fought from each
  if (who === 'aansensei') {
    for (let i = 0; i < 12; i++) {
      const han = i % 2 === 0;
      const other = TEMPERS[(i >> 1) % TEMPERS.length];
      list.push({ side: han ? FACTIONS.HAN : FACTIONS.CHU, seed: `${label}-${round}-${i}`, hanTemper: han ? 'SENSEI' : other, chuTemper: han ? other : 'SENSEI' });
    }
    return list;
  }
  const stage = CAMPAIGN_STAGES.find((s) => s.campaign.commanderKey === `commander.${who}.name`);
  for (let i = 0; i < 8; i++) list.push({ stageId: stage.id, side: FACTIONS.CHU, seed: `${label}-${who}-${round}-${i}`, preset: PRESETS[(round + i) % PRESETS.length] });
  if (WATCH_TEMPER[who]) {
    for (let i = 0; i < 4; i++) list.push({ side: FACTIONS.CHU, seed: `${label}-${who}-w-${round}-${i}`, hanTemper: TEMPERS[i % TEMPERS.length], chuTemper: WATCH_TEMPER[who] });
  }
  return list;
}

// Evolves a genome from a starting point. Scores are reported as the gain over the brain it started from.
async function evolve(workers, who, start, foe, spreadSize, generations) {
  let mean = [...start];
  let spread = BRAIN_LIMITS.map(() => spreadSize);
  for (let g = 0; g < generations; g++) {
    const games = matches(who, g, `train${ROUND}`);
    const candidates = [who === 'common' ? foe : start, ...Array.from({ length: POPULATION }, () => mean.map((m, i) => {
      const [lo, hi] = BRAIN_LIMITS[i];
      return Math.max(lo, Math.min(hi, m + gauss() * spread[i]));
    }))];
    const results = await workers.run(candidates.flatMap((weights) => games.map((game) => ({ ...game, weights, foe }))));
    const table = candidates.map((weights, c) => {
      const own = results.slice(c * games.length, (c + 1) * games.length);
      return { weights, score: average(own.map((r) => r.score)), wins: own.filter((r) => r.won).length / own.length };
    });
    const [baseline] = table;
    const elite = table.slice(1).sort((a, b) => b.score - a.score).slice(0, ELITE);
    const centre = mean.map((_, i) => average(elite.map((e) => e.weights[i])));
    spread = spread.map((s, i) => Math.max(spreadSize * 0.2, 0.4 * s + 0.6 * Math.sqrt(average(elite.map((e) => (e.weights[i] - centre[i]) ** 2)))));
    mean = mean.map((m, i) => 0.3 * m + 0.7 * centre[i]);
    console.log(`${who} gen ${g + 1}/${generations} best gain ${(elite[0].score - baseline.score).toFixed(3)} elite wins ${Math.round(average(elite.map((e) => e.wins)) * 100)}% baseline ${Math.round(baseline.wins * 100)}%`);
  }
  return mean.map((x) => +x.toFixed(3));
}

// Paired comparison on unseen seeds: the same battles with the new genome and with the old one
async function check(workers, who, genome, old, foe) {
  const games = Array.from({ length: who === 'common' ? 8 : 5 }, (_, round) => matches(who, round, `unseen${ROUND}`)).flat();
  const results = await workers.run([old, genome].flatMap((weights) => games.map((game) => ({ ...game, weights, foe }))));
  const before = results.slice(0, games.length);
  const after = results.slice(games.length);
  const gains = after.map((r, i) => r.score - before[i].score);
  const gain = average(gains);
  const error = Math.sqrt(average(gains.map((x) => (x - gain) ** 2)) / gains.length);
  const wins = (list) => Math.round((list.filter((r) => r.won).length / list.length) * 100);
  console.log(`CHECK ${who}: ${games.length} battles, gain ${gain.toFixed(3)} (error ${error.toFixed(3)}), wins ${wins(before)}% -> ${wins(after)}%`);
  return gain > error;
}

const read = (url) => JSON.parse(readFileSync(url, 'utf8'));
const generalFile = (who) => new URL(`./brain-${who}.json`, import.meta.url);

const weightsSource = (common, generals) => `// Genomes found by train.mjs. A general without one uses the common brain, and a null common brain plays the hand written rules.\nexport const COMMON_BRAIN = ${JSON.stringify(common)};\nexport const GENERAL_BRAINS = ${JSON.stringify(generals)};\n`;

// Every squad in the game plays the common brain, so it is kept only if the tests, counter rules included, still pass with it
function keepsRules(genome) {
  const before = readFileSync(WEIGHTS);
  writeFileSync(WEIGHTS, weightsSource(genome, GENERAL_BRAINS));
  const tests = spawnSync(process.execPath, ['--test', '--test-skip-pattern=performance'], { cwd: fileURLToPath(new URL('../../', import.meta.url)), stdio: 'inherit' });
  writeFileSync(WEIGHTS, before);
  if (tests.status !== 0) console.log('common brain dropped: the tests fail with it');
  return tests.status === 0;
}

// The common brain first learns against the hand written rules, and in later rounds against its own last self
async function learnCommon(workers) {
  const old = COMMON_BRAIN;
  const learned = await evolve(workers, 'common', old || startGenome(gauss), old, old ? 0.3 : 0.5, GENERATIONS.common);
  const better = await check(workers, 'common', learned, old, old);
  writeFileSync(BEST, JSON.stringify({ common: better && keepsRules(learned) ? learned : old }));
}

// Each general continues from their own brain, or the common one, and keeps the result only if it beats that on unseen seeds
async function learnGeneral(workers, who) {
  const common = read(BEST).common || null;
  const old = GENERAL_BRAINS[who] || common;
  const learned = await evolve(workers, who, old || startGenome(gauss), common, 0.35, GENERATIONS.general);
  writeFileSync(generalFile(who), JSON.stringify((await check(workers, who, learned, old, common)) ? learned : GENERAL_BRAINS[who] || null));
}

function collect() {
  const common = read(BEST).common || null;
  const generals = Object.fromEntries(ALL_GENERALS.filter((who) => existsSync(generalFile(who))).map((who) => [who, read(generalFile(who))]).filter(([, genome]) => genome));
  writeFileSync(WEIGHTS, weightsSource(common, generals));
  console.log('written', common ? 'common' : 'no common', Object.keys(generals).join(' '));
}

async function main(step, who) {
  if (step === 'collect') return collect();
  const workers = pool();
  if (step === 'common') await learnCommon(workers);
  else if (step === 'general') await learnGeneral(workers, who);
  else {
    if (!existsSync(BEST)) await learnCommon(workers);
    for (const name of ALL_GENERALS) if (!existsSync(generalFile(name))) await learnGeneral(workers, name);
    collect();
  }
  await workers.close();
}

if (!isMainThread) {
  parentPort.on('message', (job) => parentPort.postMessage(battle(job)));
} else {
  await main(process.argv[2], process.argv[3]);
}
