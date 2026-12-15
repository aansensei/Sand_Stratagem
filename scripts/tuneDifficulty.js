// Searches only garrison budgets using every fixed seed, with checkpoints between bounded work batches.
import { Worker } from 'node:worker_threads';
import { readFile, writeFile } from 'node:fs/promises';
import { CAMPAIGN_STAGES } from '../js/data/campaign.js';

const arg = (name, fallback) => process.argv.find((s) => s.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const checkpointPath = arg('checkpoint', 'handoff/difficulty-tuning.json');
let states;
try { states = JSON.parse(await readFile(checkpointPath, 'utf8')).states; }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  let baseline = { results: [] };
  try { baseline = JSON.parse(await readFile(arg('baseline', 'handoff/difficulty-v2-baseline.json'), 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const targetWins = (order) => order <= 6 ? Math.round(18 - (order - 1) * 3 / 5) : order <= 12 ? Math.round(15 - (order - 6) / 2) : Math.round(12 - (order - 12) / 4);
  states = CAMPAIGN_STAGES.map((stage, index) => ({ stageId: stage.id, originalBudget: stage.enemyBudget, playerGold: stage.playerGold, targetWins: targetWins(index + 1), attempts: [{ budget: stage.enemyBudget, results: baseline.results.filter((r) => r.stageId === stage.id) }] }));
}
const wins = (attempt) => attempt.results.filter((r) => r.win).length;
const projectedWins = (attempt) => wins(attempt) * 20 / attempt.results.length;
for (const state of states) {
  if (!state.field) {
    state.field = 'enemyBudget';
    state.playerProvisions = CAMPAIGN_STAGES.find((s) => s.id === state.stageId).playerProvisions;
    if (state.field === 'playerGold') state.attempts = [{ budget: state.playerGold, results: [] }];
  }
}
for (const state of states) for (const attempt of state.attempts) attempt.quota ??= attempt.results.length >= 20 ? 20 : 5;
const best = (state) => state.attempts.filter((a) => a.results.length === 20 && wins(a) >= 7).sort((a, b) => Math.abs(wins(a) - state.targetWins) - Math.abs(wins(b) - state.targetWins) || a.budget - b.budget)[0];
const refresh = (state) => {
  const latest = state.attempts.at(-1);
  if (state.done || latest.results.length < latest.quota) return;
  const nearest = best(state);
  if (nearest && (Math.abs(wins(nearest) - state.targetWins) <= 1 || state.attempts.length >= 14)) { state.done = true; return; }
  if (latest.quota < 20 && (Math.abs(projectedWins(latest) - state.targetWins) <= 3 || state.attempts.length >= 8)) { latest.quota = 20; return; }
  const direction = state.field === 'playerGold' ? -1 : 1;
  const hard = state.attempts.filter((a) => a.results.length >= a.quota && projectedWins(a) < state.targetWins).sort((a, b) => (a.budget - b.budget) * direction)[0];
  const easy = state.attempts.filter((a) => a.results.length >= a.quota && projectedWins(a) >= state.targetWins).sort((a, b) => (b.budget - a.budget) * direction)[0];
  const precision = hard && easy && Math.abs(hard.budget - easy.budget) <= 20 ? 1 : 10;
  const increase = 1 + (state.searchFactor ?? .5); const decrease = 1 - (state.searchFactor ?? .4);
  const candidate = Math.max(150, Math.round((hard && easy ? (hard.budget + easy.budget) / 2 : hard ? hard.budget * (direction > 0 ? decrease : increase) : easy.budget * (direction > 0 ? increase : decrease)) / precision) * precision);
  if (state.attempts.some((a) => a.budget === candidate)) {
    const existing = state.attempts.find((a) => a.budget === candidate);
    if (existing.results.length < 20) { existing.quota = 20; state.attempts.splice(state.attempts.indexOf(existing), 1); state.attempts.push(existing); }
    else state.done = true;
    return;
  }
  state.attempts.push({ budget: candidate, results: [], quota: 5 });
};
for (const state of states) refresh(state);
const running = new Set(); const deadline = Date.now() + Number(arg('seconds', 45)) * 1000;
let stateCursor = 0;
let pendingWrite = Promise.resolve();
const persist = () => {
  const snapshot = JSON.stringify({ states, complete: states.every((s) => s.done) }, null, 2) + '\n';
  pendingWrite = pendingWrite.then(() => writeFile(checkpointPath, snapshot));
};
const next = () => {
  if (Date.now() >= deadline) return null;
  for (let index = 0; index < states.length; index++) {
    const state = states[(stateCursor + index) % states.length];
    if (state.done) continue;
    const attempt = state.attempts.at(-1);
    for (let sample = 0; sample < attempt.quota; sample++) {
      const key = `${state.stageId}:${attempt.budget}:${sample}`;
      if (running.has(key) || attempt.results.some((r) => r.sample === sample)) continue;
      running.add(key); stateCursor = (stateCursor + index + 1) % states.length;
      return { stageId: state.stageId, enemyBudget: state.field === 'enemyBudget' ? attempt.budget : state.originalBudget,
        playerGold: state.field === 'playerGold' ? attempt.budget : state.playerGold,
        playerProvisions: state.field === 'playerGold' ? Math.round(state.playerProvisions * attempt.budget / state.playerGold) : state.playerProvisions,
        measurementBudget: attempt.budget, sample, key };
    }
  }
  return null;
};
await Promise.all(Array.from({ length: Number(arg('workers', 10)) }, () => new Promise((resolve, reject) => {
  const worker = new Worker(new URL('./measureDifficulty.js', import.meta.url)); worker.on('error', reject);
  const dispatch = () => { const job = next(); if (job) worker.postMessage(job); else worker.terminate().then(resolve, reject); };
  worker.on('message', (result) => {
    const state = states.find((s) => s.stageId === result.stageId); const attempt = state.attempts.find((a) => a.budget === result.measurementBudget);
    running.delete(`${result.stageId}:${result.measurementBudget}:${result.sample}`); attempt.results.push(result);
    if (attempt.results.length === 20) console.log(`${state.stageId} budget ${attempt.budget}: ${wins(attempt)}/20, target ${state.targetWins}/20`);
    refresh(state); persist(); dispatch();
  }); dispatch();
})));
persist(); await pendingWrite;
const chosen = states.map((state) => ({ state, attempt: best(state) })).filter((row) => row.attempt);
const report = { complete: states.every((s) => s.done), policy: 'Starter roster, automatic deployment, no orders or stratagems, no siege days. BAL-0000 through BAL-0019 for every budget. Rates describe this fixed policy.',
  samples: 20, stages: chosen.map(({ state, attempt }) => ({ stageId: state.stageId, enemyBudget: state.field === 'enemyBudget' ? attempt.budget : state.originalBudget, playerGold: state.field === 'playerGold' ? attempt.budget : state.playerGold,
    playerProvisions: state.field === 'playerGold' ? Math.round(state.playerProvisions * attempt.budget / state.playerGold) : state.playerProvisions,
    wins: wins(attempt), samples: 20, targetWins: state.targetWins, attempts: state.attempts.length })), results: chosen.flatMap(({ attempt }) => attempt.results).sort((a, b) => a.stageId.localeCompare(b.stageId) || a.sample - b.sample) };
await writeFile(arg('output', 'handoff/difficulty-final.json'), JSON.stringify(report, null, 2) + '\n');
console.log(`Completed stages ${states.filter((s) => s.done).length}/24; sampled battles ${states.reduce((n, s) => n + s.attempts.reduce((n, a) => n + a.results.length, 0), 0)}`);
