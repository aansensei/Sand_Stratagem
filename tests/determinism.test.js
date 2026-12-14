import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FACTIONS,
  SIM_FIXED_DT,
  UNIT_TYPES,
} from '../js/core/constants.js';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { buildScenario, runBattleScenario, createEngine } from '../js/sim/scenario.js';

const SAMPLE_HAN = [
  { id: 'han_1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 3 },
  { id: 'han_2', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 5 },
  { id: 'han_3', faction: FACTIONS.HAN, type: UNIT_TYPES.SIEGE_RAM, col: 5, row: 4 },
  { id: 'han_4', faction: FACTIONS.HAN, type: UNIT_TYPES.ARCHER, col: 2, row: 4 },
  { id: 'han_5', faction: FACTIONS.HAN, type: UNIT_TYPES.CAVALRY, col: 3, row: 1 },
];

function snapshotUnits(engine) {
  return engine.units.map((u) => ({
    id: u.id,
    x: u.x,
    y: u.y,
    facing: u.facing,
    hp: u.hp,
    morale: u.morale,
    alive: u.alive,
    routed: u.routed,
    fled: u.fled,
    animPhase: u.animPhase,
  }));
}

function runWithFrameDeltas(config, frameDeltas, battleSpeed = 1) {
  const { stage, doctrine, chuPlan } = buildScenario(config.stageId, config.seed);
  const engine = createEngine({
    stage,
    hanDeployments: config.hanDeployments,
    chuDeployments: chuPlan.placements,
    doctrine,
    besiegeDays: config.besiegeDays || 0,
    starving: config.starving || false,
    seed: config.seed,
    scheduledInputs: config.stratagemInputs || null,
  });

  const maxStepsPerFrame = 6;
  let accumulator = 0;
  let frameIdx = 0;
  let safety = 0;

  while (!engine.finished && safety < 200000) {
    safety++;
    const rawDt = frameDeltas[frameIdx % frameDeltas.length];
    frameIdx++;
    accumulator = Math.min(accumulator + rawDt * battleSpeed, SIM_FIXED_DT * maxStepsPerFrame);
    while (accumulator >= SIM_FIXED_DT && !engine.finished) {
      engine.stepTick();
      accumulator -= SIM_FIXED_DT;
    }
  }

  return { engine, summary: engine.getSummary() };
}

test('same seed reproduces identical scenario and battle across all stages', () => {
  for (const stageId of ['chencang', 'jingxing', 'gaixia', 'skirmish']) {
    const config = {
      stageId,
      seed: 'CHU-7492',
      hanDeployments: SAMPLE_HAN,
      besiegeDays: 1,
      starving: false,
      stratagemInputs: [
        { tick: 45, id: 'AMBUSH', target: null },
        { tick: 90, id: 'DECOY', target: { x: 8.5, y: 2.5 } },
        { tick: 150, id: 'CHU_SONGS', target: { x: 9.5, y: 4.5 } },
      ],
    };

    const runA = runBattleScenario(config);
    const runB = runBattleScenario(config);

    assert.deepEqual(runA.stage.grid, runB.stage.grid);
    assert.deepEqual(runA.doctrine.id, runB.doctrine.id);
    assert.deepEqual(runA.chuPlan.placements, runB.chuPlan.placements);
    assert.deepEqual(runA.summary, runB.summary);
    assert.deepEqual(snapshotUnits(runA.engine), snapshotUnits(runB.engine));
    assert.deepEqual(runA.engine.stage.gates, runB.engine.stage.gates);
  }
});

test('simulation never calls Math.random during setup or battle', () => {
  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error('Math.random must not be called by simulation');
  };

  try {
    const result = runBattleScenario({
      stageId: 'skirmish',
      seed: 'CHU-3141',
      hanDeployments: SAMPLE_HAN,
      besiegeDays: 2,
      stratagemInputs: [
        { tick: 30, id: 'AMBUSH', target: null },
        { tick: 60, id: 'DECOY', target: { x: 7.5, y: 3.5 } },
        { tick: 120, id: 'CHU_SONGS', target: { x: 9.5, y: 4.5 } },
      ],
    });
    assert.equal(result.engine.finished, true);
    assert.ok(result.summary.ticks > 0);
  } finally {
    Math.random = originalRandom;
  }
});

test('fixed 30 Hz accumulator produces identical results at 20 fps, 60 fps, 144 Hz, and 2x speed', () => {
  const config = {
    stageId: 'chencang',
    seed: 'CHU-4821',
    hanDeployments: SAMPLE_HAN,
    besiegeDays: 1,
    stratagemInputs: [
      { tick: 60, id: 'DECOY', target: { x: 8.5, y: 4.5 } },
      { tick: 120, id: 'AMBUSH', target: null },
      { tick: 210, id: 'CHU_SONGS', target: { x: 9.5, y: 4.5 } },
    ],
  };

  const headless = runBattleScenario(config);
  const fps20 = runWithFrameDeltas(config, [0.05], 1);
  const fps60 = runWithFrameDeltas(config, [1 / 60], 1);
  const fps144 = runWithFrameDeltas(config, [1 / 144], 1);
  const jitter2x = runWithFrameDeltas(config, [0.007, 0.019, 0.033, 0.011, 0.041], 2);

  for (const run of [fps20, fps60, fps144, jitter2x]) {
    assert.deepEqual(run.summary, headless.summary);
    assert.deepEqual(snapshotUnits(run.engine), snapshotUnits(headless.engine));
  }
});

test('stepTick stores previous unit coordinates for render interpolation', () => {
  const { stage, doctrine, chuPlan } = buildScenario('chencang', 'CHU-7492');
  const engine = new BattleEngine({
    stage,
    hanDeployments: SAMPLE_HAN,
    chuDeployments: chuPlan.placements,
    doctrine,
    seed: 'CHU-7492',
  });

  const beforeX = engine.units[0].x;
  const beforeY = engine.units[0].y;

  engine.stepTick();

  assert.equal(engine.tick, 1);
  assert.equal(engine.elapsed, 1 / 30);
  assert.equal(engine.units[0].prevX, beforeX);
  assert.equal(engine.units[0].prevY, beforeY);
  assert.ok(engine.units[0].x !== beforeX || engine.units[0].y !== beforeY);
});
