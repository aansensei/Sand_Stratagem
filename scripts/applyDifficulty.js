// Apply only complete measured budgets, preserving the hand edited campaign layout.
import { readFile, writeFile } from 'node:fs/promises';
import { CAMPAIGN_STAGES } from '../js/data/campaign.js';

const path = process.argv.find((arg) => arg.startsWith('--report='))?.slice(9);
if (!path) throw new Error('Pass --report with a complete tuning report');
const report = JSON.parse(await readFile(path, 'utf8'));
if (!report.complete || report.stages.length !== CAMPAIGN_STAGES.length || new Set(report.stages.map((row) => row.stageId)).size !== CAMPAIGN_STAGES.length) throw new Error('A complete report must cover every battle exactly once');
let source = await readFile('js/data/campaign.js', 'utf8');
for (const stage of CAMPAIGN_STAGES) {
  const row = report.stages.find((row) => row.stageId === stage.id);
  if (!row || row.samples < 20 || row.wins < row.samples * .35 || !Number.isInteger(row.enemyBudget) || row.enemyBudget <= 0) throw new Error(`Invalid measurements for ${stage.id}`);
  const pattern = new RegExp(`("id": "${stage.id}"[\\s\\S]*?"playerGold": )\\d+([\\s\\S]*?"playerProvisions": )\\d+([\\s\\S]*?"enemyBudget": )\\d+`);
  if (!pattern.test(source)) throw new Error(`Cannot locate ${stage.id}`);
  source = source.replace(pattern, (_match, gold, provisions, enemy) => `${gold}${row.playerGold}${provisions}${row.playerProvisions}${enemy}${row.enemyBudget}`);
  const target = new RegExp(`("id": "${stage.id}"[\\s\\S]*?"targetWinRate": )[0-9.]+`);
  source = source.replace(target, (_match, prefix) => `${prefix}${row.targetWins / 20}`);
}
await writeFile('js/data/campaign.js', source);
console.log('Applied measured budgets for all 24 battles. Run measureDifficulty again to confirm.');
