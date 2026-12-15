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
import { buildWeatherForecast } from './weather.js';
import { buildAmbushSpots, placeDefenderAmbushes } from './ambush.js';
import { CommanderDuel } from '../ai/battleCommander.js';
import { FORMATIONS, placeFormation } from '../data/armyPresets.js';

// Campaign stages fight under the defender AI and field mechanics, other stages under the base rules.
export function createEngine(options) {
  if (!options.stage.weatherForecast) options.stage.weatherForecast = buildWeatherForecast(options.stage, options.seed);
  const engine = options.stage.campaign ? new CampaignEngine(options) : new BattleEngine(options);
  if (options.watchCommanders) {
    engine.ambushSystem.assignFaction('HAN', options.hanDeployments);
    for (const unit of engine.units) if (unit.ambushWaiting) unit.manualOverride = true;
    engine.commanders = new CommanderDuel(engine, options.watchCommanders);
  }
  return engine;
}

export function buildScenario(stageId, seed) {
  const rng = new SeededRNG(seed);
  const stage = buildStageInstance(stageId, rng);
  stage.weatherForecast = buildWeatherForecast(stage, seed);
  stage.ambushSpots = buildAmbushSpots(stage, seed);
  const doctrine = selectDoctrineForStage(stage, rng.fork('doctrine'));
  const composed = composeEnemyArmy(stage.enemyBudget, doctrine, rng.fork('composer'));
  const deployed = deployEnemyArmy(stage, composed.roster, doctrine, rng.fork('deployer'));
  if (stage.campaign) {
    stage.enemyFormation = FORMATIONS[(stage.campaign.order - 1) % FORMATIONS.length];
    deployed.placements = placeFormation(stage, deployed.placements, stage.enemyFormation, 'CHU');
  }
  placeDefenderAmbushes(stage, deployed.placements);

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
  selectedStratagems = undefined,
  hanReserveGroups = undefined,
  warPlans = [],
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
    selectedStratagems,
    hanReserveGroups,
    warPlans,
    listeners,
  });
  const summary = engine.runToCompletion();
  return { engine, summary, stage, doctrine, chuPlan };
}
