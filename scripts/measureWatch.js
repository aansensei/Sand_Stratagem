// Measures both roles on the same seed and its north south mirror with real commander decisions.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { writeFile, readFile } from 'node:fs/promises';
import { buildWatchScenario } from '../js/ai/watchBattle.js';
import { createEngine } from '../js/sim/scenario.js';

const tempers = ['BALANCED', 'AGGRESSIVE', 'CAUTIOUS'];
if (!isMainThread) {
  parentPort.on('message', (job) => {
    const scene = buildWatchScenario(job.config);
    const engine = createEngine(scene); const outcome = engine.runToCompletion();
    parentPort.postMessage({ ...job, winner: outcome.winner, reason: outcome.victoryReason, seconds: engine.elapsed,
      idleSeconds: Object.fromEntries(['HAN', 'CHU'].map((side) => [side, engine.commanders[side].maxIdleTicks / 30])),
      spending: scene.spending, stratagems: engine.commanders.log, decisions: Object.fromEntries(['HAN', 'CHU'].map((side) => [side, engine.commanders[side].history])) });
  });
} else {
  const arg = (name, fallback) => process.argv.find((s) => s.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
  const output = arg('output', 'handoff/watch-measurement.json');
  let jobs = [];
  for (let pair = 0; pair < 54; pair++) for (const mirror of [false, true]) {
    const attackerTemper = tempers[pair % 3]; const enemyTemper = tempers[Math.floor(pair / 3) % 3];
    const ratio = [0.75, 1, 1.5][Math.floor(pair / 9) % 3];
    jobs.push({ pair, mirror, config: { source: 'SEEDED', seed: `WATCH-MIRROR-${pair}`, preset: ['OPEN', 'FORTRESS', 'RIVER'][Math.floor(pair / 18)],
      playerGold: Math.round(850 * ratio), enemyBudget: 850, playerProvisions: 1500, weather: 'RANDOM', objective: 'TAKE_TENT',
      hanReserveGroups: 1, chuReserveGroups: 1, attackerTemper, enemyTemper, mirror } });
  }
  const results = []; const started = Date.now(); const deadline = started + Number(arg('seconds', 3600)) * 1000; let checkpoint = Promise.resolve();
  if (arg('resume', 'false') === 'true') {
    try { results.push(...JSON.parse(await readFile(output, 'utf8')).results); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    jobs = jobs.filter((job) => !results.some((r) => r.pair === job.pair && r.mirror === job.mirror));
  }
  const report = () => ({ battles: results.length, plannedBattles: 108, elapsedSeconds: (Date.now() - started) / 1000,
    conditions: '54 fixed seeds, each original and north south mirrored. Three tempers in both roles, attacker budgets 75%, 100%, 150% of defender budget. No stat boosts.',
    tempers: Object.fromEntries(tempers.map((temper) => [temper, {
      wins: results.filter((r) => (r.winner === 'HAN' ? r.config.attackerTemper : r.config.enemyTemper) === temper).length,
      appearances: results.filter((r) => r.config.attackerTemper === temper).length + results.filter((r) => r.config.enemyTemper === temper).length,
      attackerWins: results.filter((r) => r.winner === 'HAN' && r.config.attackerTemper === temper).length,
      defenderWins: results.filter((r) => r.winner === 'CHU' && r.config.enemyTemper === temper).length,
    }])), idleViolations: results.filter((r) => Object.values(r.idleSeconds).some((s) => s > 20)).map((r) => ({ pair: r.pair, mirror: r.mirror, idleSeconds: r.idleSeconds })), results });
  await Promise.all(Array.from({ length: Number(arg('workers', 4)) }, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url)); worker.on('error', reject);
    const next = () => { const job = Date.now() < deadline && jobs.shift(); if (job) worker.postMessage(job); else worker.terminate().then(resolve, reject); };
    worker.on('message', (result) => { results.push(result); const snapshot = JSON.stringify(report(), null, 2) + '\n'; checkpoint = checkpoint.then(() => writeFile(output, snapshot)); if (results.length % 12 === 0) console.log(`${results.length}/108 watched battles`); next(); });
    next();
  })));
  await checkpoint; console.log(JSON.stringify({ ...report(), results: undefined }, null, 2));
}
