// Shared deterministic scenario builder and headless battle runner.
// Used by the browser entry point and automated Node tests so both execute
// the exact same stage, AI, and simulation pipeline.

import { SeededRNG } from '../core/rng.js';
import { buildStageInstance } from '../data/stages.js';
import { selectDoctrineForStage } from '../ai/aiDoctrine.js';
import { composeEnemyArmy } from '../ai/aiComposer.js';
import { deployEnemyArmy } from '../ai/aiDeployer.js';
import { BattleEngine } from './battleEngine.js';
import { CampaignEngine } from './campaignEngine.js';

// Campaign stages fight under the defender AI and field mechanics, other stages under the base rules.
export function createEngine(options) {
  return options.stage.campaign ? new CampaignEngine(options) : new BattleEngine(options);
}

export function buildScenario(stageId, seed) {
  const rng = new SeededRNG(seed);
  const stage = buildStageInstance(stageId, rng);
  const doctrine = selectDoctrineForStage(stage, rng.fork('doctrine'));
  const composed = composeEnemyArmy(stage.enemyBudget, doctrine, rng.fork('composer'));
  const deployed = deployEnemyArmy(stage, composed.roster, doctrine, rng.fork('deployer'));

  return {
    stage,
    doctrine,
    chuPlan: {
      ...deployed,
      roster: composed.roster,
      spentGold: composed.spentGold,
    },
  };
}

export function runBattleScenario({
  stageId,
  seed,
  hanDeployments,
  besiegeDays = 0,
  starving = false,
  stratagemInputs = null,
  listeners = {},
}) {
  const { stage, doctrine, chuPlan } = buildScenario(stageId, seed);
  const engine = createEngine({
    stage,
    hanDeployments,
    chuDeployments: chuPlan.placements,
    doctrine,
    besiegeDays,
    starving,
    seed,
    scheduledInputs: stratagemInputs,
    listeners,
  });
  const summary = engine.runToCompletion();
  return { engine, summary, stage, doctrine, chuPlan };
}
