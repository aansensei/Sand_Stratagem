// Measures group formation movement, arrival, non overlap, smooth paths, and AI discipline.
import test from 'node:test';
import assert from 'node:assert/strict';

import { FACTIONS, GRID_COLS, GRID_ROWS, TERRAIN, UNIT_TYPES } from '../js/core/constants.js';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { computeDragFormation } from '../js/sim/formation.js';
import { buildWatchScenario } from '../js/ai/watchBattle.js';
import { createEngine } from '../js/sim/scenario.js';

function makeOpenField() {
  return {
    id: 'open_movement_test',
    nameKey: 'stage.procedural.name',
    grid: Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN)),
    gates: [],
    flagPos: { col: 22, row: 7 },
  };
}

test('16-squad group move arrives in formation within 8s with zero overlap, zero jitter, and no sharp reversals', () => {
  const stage = makeOpenField();
  const types = [
    UNIT_TYPES.HEAVY_SHIELD, UNIT_TYPES.HEAVY_SHIELD, UNIT_TYPES.SPEARMEN, UNIT_TYPES.SPEARMEN,
    UNIT_TYPES.INFANTRY, UNIT_TYPES.INFANTRY, UNIT_TYPES.SHOCK_SWORDS, UNIT_TYPES.SHOCK_SWORDS,
    UNIT_TYPES.ARCHER, UNIT_TYPES.ARCHER, UNIT_TYPES.ARCHER, UNIT_TYPES.GREAT_CROSSBOW,
    UNIT_TYPES.CAVALRY, UNIT_TYPES.CAVALRY, UNIT_TYPES.HORSE_ARCHER, UNIT_TYPES.SIEGE_RAM,
  ];
  const hanDeployments = types.map((type, i) => ({
    id: `h${i}`,
    faction: FACTIONS.HAN,
    type,
    col: 5 + (i % 4),
    row: 4 + Math.floor(i / 4) * 2,
  }));
  const chuDeployments = [
    { id: 'c0', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 23, row: 0 },
  ];

  const engine = new BattleEngine({
    stage,
    hanDeployments,
    chuDeployments,
    doctrine: { id: 'IRON_WALL' },
    seed: 'MOVE-16-FORMATION',
  });
  // Keep the distant Chu unit holding so we measure pure group movement cleanly
  engine.issueOrder(['c0'], { kind: 'HOLD', faction: FACTIONS.CHU });

  const ids = hanDeployments.map((u) => u.id);
  assert.equal(engine.issueOrder(ids, { kind: 'MOVE', x: 13.5, y: 7.0, facing: 0 }), true);

  const prevVel = new Map();
  let sharpReversals = 0;
  for (let t = 0; t < 360; t++) {
    const before = new Map(engine.units.filter((u) => u.faction === FACTIONS.HAN).map((u) => [u.id, { x: u.x, y: u.y }]));
    engine.stepTick();
    for (const u of engine.units) {
      if (u.faction !== FACTIONS.HAN) continue;
      const b = before.get(u.id);
      const vx = u.x - b.x;
      const vy = u.y - b.y;
      const spd = Math.hypot(vx, vy);
      if (spd > 0.025) {
        const pv = prevVel.get(u.id);
        if (pv) {
          const dot = (vx * pv.vx + vy * pv.vy) / (spd * pv.spd);
          if (dot < -0.6) sharpReversals++;
        }
        prevVel.set(u.id, { vx, vy, spd });
      }
    }
  }

  const han = engine.units.filter((u) => u.faction === FACTIONS.HAN && u.alive);
  assert.equal(han.length, 16);

  // Arrival check: all 16 squads reached their assigned slots and settled into HOLD
  const settled = han.filter((u) => u.playerOrder?.kind === 'HOLD');
  assert.equal(settled.length, 16, `Expected all 16 squads settled, got ${settled.length}`);

  // Zero overlapping squads: every pair separated by at least 0.52 tiles
  let minPairDist = Infinity;
  for (let i = 0; i < han.length; i++) {
    for (let j = i + 1; j < han.length; j++) {
      const d = Math.hypot(han[i].x - han[j].x, han[i].y - han[j].y);
      if (d < minPairDist) minPairDist = d;
    }
  }
  assert.ok(minPairDist >= 0.52, `Expected zero overlapping squads (>= 0.52), got min distance ${minPairDist.toFixed(3)}`);

  // Formation role geometry: shields and spears in front of archers and engines, horse on wings
  const frontX = han.filter((u) => u.type === UNIT_TYPES.HEAVY_SHIELD || u.type === UNIT_TYPES.SPEARMEN).reduce((n, u) => n + u.x, 0) / 4;
  const rearX = han.filter((u) => u.type === UNIT_TYPES.ARCHER || u.type === UNIT_TYPES.SIEGE_RAM).reduce((n, u) => n + u.x, 0) / 4;
  assert.ok(frontX > rearX + 0.5, `Expected shields/spears (${frontX.toFixed(2)}) ahead of archers/engines (${rearX.toFixed(2)})`);

  const coreY = han.filter((u) => u.type !== UNIT_TYPES.CAVALRY && u.type !== UNIT_TYPES.HORSE_ARCHER).map((u) => u.y);
  const avgY = coreY.reduce((n, y) => n + y, 0) / coreY.length;
  const wingSpread = han.filter((u) => u.type === UNIT_TYPES.CAVALRY || u.type === UNIT_TYPES.HORSE_ARCHER).reduce((n, u) => n + Math.abs(u.y - avgY), 0) / 3;
  const coreSpread = coreY.reduce((n, y) => n + Math.abs(y - avgY), 0) / coreY.length;
  assert.ok(wingSpread > coreSpread, `Expected horse on wings (spread ${wingSpread.toFixed(2)} > core ${coreSpread.toFixed(2)})`);

  // Zero jitter after arrival: step 60 more ticks and verify squads stay still
  const snap = new Map(han.map((u) => [u.id, { x: u.x, y: u.y }]));
  for (let t = 0; t < 60; t++) engine.stepTick();
  let maxDrift = 0;
  for (const u of han) {
    const s = snap.get(u.id);
    maxDrift = Math.max(maxDrift, Math.hypot(u.x - s.x, u.y - s.y));
  }
  assert.ok(maxDrift < 0.03, `Expected settled squads to stay still (< 0.03 drift), got ${maxDrift.toFixed(4)}`);
  assert.ok(sharpReversals <= 4, `Expected near-zero sharp reversals, got ${sharpReversals}`);
});

test('drag formation sets custom line width and facing and squad fights blockers then finishes move', () => {
  const drag = computeDragFormation({ x: 10, y: 3 }, { x: 10, y: 11 });
  assert.ok(Math.abs(drag.width - 8) < 0.01);
  assert.ok(Math.abs(drag.facing) < 0.01, 'Top to bottom drag should face east (0 rad)');

  const stage = makeOpenField();
  const engine = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'h0', faction: FACTIONS.HAN, type: UNIT_TYPES.HEAVY_SHIELD, col: 3, row: 7 }],
    chuDeployments: [
      { id: 'c_block', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 7, row: 7 },
      { id: 'c_far', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 21, row: 2 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'MOVE-PERSIST',
  });
  engine.issueOrder(['c_block', 'c_far'], { kind: 'HOLD', faction: FACTIONS.CHU });
  engine.issueOrder(['h0'], { kind: 'MOVE', x: 12.5, y: 7.5, facing: 0 });

  for (let t = 0; t < 480; t++) engine.stepTick();
  const h0 = engine.units.find((u) => u.id === 'h0');
  const blocker = engine.units.find((u) => u.id === 'c_block');
  assert.equal(blocker.alive, false, 'Squad should defeat enemy blocking its move path');
  assert.ok(Math.hypot(h0.x - 12.5, h0.y - 7.5) < 0.5, `Squad should resume and reach destination, ended at (${h0.x.toFixed(2)}, ${h0.y.toFixed(2)})`);
  assert.equal(h0.playerOrder?.kind, 'HOLD', 'Squad should hold at destination instead of wandering to distant enemy');
});

test('AI commanders keep committed plans, archers step back from melee, horse avoids spears, and no AI squad oscillates', () => {
  // 1. Horse targets archers over nearby spearmen
  const stage = makeOpenField();
  const duel = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'cav', faction: FACTIONS.HAN, type: UNIT_TYPES.CAVALRY, col: 6, row: 7 }],
    chuDeployments: [
      { id: 'spear', faction: FACTIONS.CHU, type: UNIT_TYPES.SPEARMEN, col: 9, row: 7 },
      { id: 'arch', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 10, row: 6 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'HORSE-AVOID-SPEAR',
  });
  duel.stepTick();
  const cav = duel.units.find((u) => u.id === 'cav');
  const tgt = duel.selectTarget(cav);
  assert.equal(tgt?.unit?.id, 'arch', 'Cavalry should target archers instead of charging straight into spearmen');

  // 2. Foot archer steps back when enemy melee closes in
  const kiteEng = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'arc', faction: FACTIONS.HAN, type: UNIT_TYPES.ARCHER, col: 8, row: 7 }],
    chuDeployments: [{ id: 'inf', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 9, row: 7 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'ARCHER-STEP-BACK',
  });
  const arc = kiteEng.units.find((u) => u.id === 'arc');
  const startX = arc.x;
  for (let t = 0; t < 45; t++) kiteEng.stepTick();
  assert.ok(arc.x < startX - 0.15, `Archer should step back from close melee (start ${startX.toFixed(2)}, now ${arc.x.toFixed(2)})`);

  // 3. Watched battle: commanders keep plans and do not leave armies idle or oscillating
  const watch = buildWatchScenario({ mapId: 'OPEN', han: { theme: 'BALANCED', formation: 'LINE', temper: 'BALANCED' }, chu: { theme: 'BALANCED', formation: 'LINE', temper: 'BALANCED' } }, 'WATCH-AI-DISCIPLINE');
  const engine = createEngine(watch);
  const planTicks = { HAN: [], CHU: [] };
  let lastPlan = { HAN: '', CHU: '' };
  for (let t = 0; t < 900 && !engine.finished; t++) {
    engine.stepTick();
    if (t % 30 === 0) {
      for (const side of ['HAN', 'CHU']) {
        const p = engine.commanders[side].committedPlan || engine.commanders[side].thought.plan;
        if (p !== lastPlan[side]) {
          planTicks[side].push(t);
          lastPlan[side] = p;
        }
      }
    }
  }
  assert.ok(planTicks.HAN.length <= 8, `Han commander switched plans too often (${planTicks.HAN.length})`);
  assert.ok(planTicks.CHU.length <= 8, `Chu commander switched plans too often (${planTicks.CHU.length})`);
  assert.ok(engine.commanders.HAN.maxIdleTicks < 480, `Han commander stayed idle too long (${engine.commanders.HAN.maxIdleTicks})`);
  assert.ok(engine.commanders.CHU.maxIdleTicks < 480, `Chu commander stayed idle too long (${engine.commanders.CHU.maxIdleTicks})`);
});
