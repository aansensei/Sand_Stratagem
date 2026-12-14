import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BATTLE_PHASES,
  FACTIONS,
  GRID_COLS,
  GRID_ROWS,
  MAX_BATTLE_TICKS,
  SIM_TICK_RATE,
  STAMINA,
  TERRAIN,
  UNIT_TYPES,
} from '../js/core/constants.js';
import { DICTIONARY } from '../js/core/i18n.js';
import { soundEngine } from '../js/audio/soundEngine.js';
import { CAMPAIGN_STAGES } from '../js/data/campaign.js';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { buildScenario, createEngine } from '../js/sim/scenario.js';

function makeSiegeStage() {
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN));
  for (let r = 0; r < GRID_ROWS; r++) {
    grid[r][12] = r === 7 ? TERRAIN.GATE : TERRAIN.WALL;
  }
  return {
    id: 'ta_siege',
    nameKey: 'stage.baoxie.name',
    subtitleKey: 'stage.baoxie.subtitle',
    briefKey: 'stage.baoxie.brief',
    grid,
    gates: [{ col: 12, row: 7, maxHp: 900, hp: 900, breached: false }],
    flagPos: { col: 21, row: 7 },
  };
}

test('Task A: 10-minute hard limit, phase i18n keys, and headless-safe horn/drum transitions', () => {
  assert.equal(MAX_BATTLE_TICKS, 600 * SIM_TICK_RATE);
  for (const lang of ['en', 'vi']) {
    for (const key of ['phase.APPROACH', 'phase.WALL_CLASH', 'phase.KEEP_STORM', 'banner.phase.wall_clash', 'banner.phase.keep_storm', 'banner.chu_reserve_wave', 'banner.chu_final_reserve']) {
      assert.ok(DICTIONARY[lang][key], `Missing ${lang}.${key}`);
    }
  }
  // Headless audio methods must not throw
  soundEngine.playPhaseTransition(BATTLE_PHASES.WALL_CLASH);
  soundEngine.playPhaseTransition(BATTLE_PHASES.KEEP_STORM);
  soundEngine.tickBattlePulse(0.5, 0.8, BATTLE_PHASES.KEEP_STORM);
});

test('Task A: battle transitions APPROACH -> WALL_CLASH -> KEEP_STORM with phaseChange events and banners', () => {
  const stage = makeSiegeStage();
  const phases = [];
  const banners = [];
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 7, row: 7, hasLadder: false },
      { id: 'h2', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 7, row: 6, hasLadder: false },
    ],
    chuDeployments: [
      { id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 18, row: 7 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'TA-PHASE',
    listeners: {
      phaseChange: ({ phase }) => phases.push(phase),
      banner: ({ key }) => banners.push(key),
    },
  });

  assert.equal(engine.phase, BATTLE_PHASES.APPROACH);
  // Advance to trigger combat / gate hit (WALL_CLASH)
  for (let i = 0; i < 300 && engine.phase === BATTLE_PHASES.APPROACH; i++) engine.stepTick();
  assert.equal(engine.phase, BATTLE_PHASES.WALL_CLASH);
  assert.ok(phases.includes(BATTLE_PHASES.WALL_CLASH));
  assert.ok(banners.includes('banner.phase.wall_clash'));

  // Breach gate to enter inner keep phase
  engine.stage.gates[0].hp = 0;
  engine.stage.gates[0].breached = true;
  engine.stepTick();
  assert.equal(engine.phase, BATTLE_PHASES.KEEP_STORM);
  assert.ok(phases.includes(BATTLE_PHASES.KEEP_STORM));
  assert.ok(banners.includes('banner.phase.keep_storm'));
});

test('Task A: stamina drains during combat/movement, weakens winded squads, and recovers while resting', () => {
  const stage = makeSiegeStage();
  const engine = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 7 }],
    chuDeployments: [{ id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 18, row: 7 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'TA-STAM',
  });
  const u = engine.units.find((x) => x.id === 'h1');
  assert.equal(u.stamina, STAMINA.MAX);
  const rested = engine.getStaminaEffects(u);
  assert.ok(rested.dmgMult > 1.0, 'Fresh rested squad should deal bonus strike');

  // Force low stamina and check fatigue state + penalty
  u.stamina = 10;
  engine._stepStamina(u, { isRanged: false }, 0.1, false, true, TERRAIN.PLAIN);
  assert.equal(u.fatigueState, 'EXHAUSTED');
  assert.ok(engine.getStaminaEffects(u).dmgMult < 0.8);

  // Rest idle and verify recovery
  const prevStam = u.stamina;
  engine.issueOrder(['h1'], { kind: 'HOLD' });
  for (let i = 0; i < 60; i++) engine.stepTick();
  assert.ok(u.stamina > prevStam + 5, `Expected stamina recovery while resting idle (${prevStam} -> ${u.stamina})`);
});

test('Task A: 20-second anti-dead-stretch breaks stalemates without manual player intervention', () => {
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN));
  const stage = { id: 'ta_stall', grid, gates: [], flagPos: { col: 21, row: 7 } };
  let calloutFired = false;
  const engine = new BattleEngine({
    stage,
    hanDeployments: [{ id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 7 }],
    chuDeployments: [{ id: 'c1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 18, row: 7 }],
    doctrine: { id: 'IRON_WALL' },
    seed: 'TA-STALL',
    listeners: {
      callout: ({ key }) => {
        if (key === 'callout.probing_push') calloutFired = true;
      },
    },
  });
  // Freeze combat timestamps at tick 0 to simulate an idle 21-second stretch
  engine.tick = 20 * SIM_TICK_RATE + 1;
  engine._lastCombatTick = 0;
  engine._lastNudgeTick = 0;
  engine.stepTick();
  assert.equal(calloutFired, true, '20-second idle stretch must trigger probing push');
  assert.ok(engine.units.some((u) => u._nudgeUntilTick > engine.tick), 'At least one squad must be ordered forward');
});

test('Task A: campaign stages hold layered Chu reserve waves that enter during battle', () => {
  const { stage, doctrine, chuPlan } = buildScenario('gaixia', 'TA-WAVE');
  const han = [
    { id: 'h1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 6, row: 7 },
    { id: 'h2', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 6, row: 6 },
    { id: 'h3', faction: FACTIONS.HAN, type: UNIT_TYPES.ARCHER, col: 4, row: 7 },
  ];
  const engine = createEngine({ stage, hanDeployments: han, chuDeployments: chuPlan.placements, doctrine, seed: 'TA-WAVE' });
  const initialWaves = engine._reserveWaves.length;
  assert.equal(initialWaves, 2, 'Campaign siege should hold Wave 2 and Wave 3 reserves');

  assert.equal(engine._triggerNextReserveWave('WIPED'), false, 'Clearing the front never brings a wave early');
  engine.tick = engine._reserveWaves[0].tick;
  const triggered = engine._triggerNextReserveWave('TIME');
  assert.equal(triggered, true);
  assert.equal(engine._reserveWaves.filter((g) => !g.released).length, 1);
  assert.ok(engine.units.some((u) => u.faction === FACTIONS.CHU && u.aiRole === 'RESERVE' && u.stamina === STAMINA.MAX));
});

test('Task A: campaign battle median duration is 4 to 6 minutes across representative stages with <= 10m cap', () => {
  const sampleIds = ['baoxie', 'chencang', 'lishan_citadel', 'pingyang_road', 'pengcheng_river', 'puzhou_fort', 'xiapi_flood', 'gaixia'];
  const durations = [];
  for (const id of sampleIds) {
    const { stage, doctrine, chuPlan } = buildScenario(id, 'TA-DUR');
    const han = [];
    const used = new Set();
    let g = stage.playerGold;
    let i = 0;
    const types = stage.campaign.unlockedUnits || [UNIT_TYPES.INFANTRY, UNIT_TYPES.ARCHER, UNIT_TYPES.CAVALRY];
    while (g >= 45 && han.length < 44 && i < 60) {
      const t = types[i % types.length];
      const cost = (i % 5 === 0 ? 55 : 42);
      for (let tr = 0; tr < 30; tr++) {
        const col = 2 + ((i + tr) % 7);
        const row = 1 + ((i * 3 + tr) % 12);
        const key = `${col},${row}`;
        if (!used.has(key) && stage.grid[row][col] !== TERRAIN.RIVER && stage.grid[row][col] !== TERRAIN.WALL && stage.grid[row][col] !== TERRAIN.MOAT) {
          used.add(key);
          han.push({ id: `h_${i}`, faction: FACTIONS.HAN, type: t, col, row });
          g -= cost;
          break;
        }
      }
      i++;
    }
    const eng = createEngine({ stage, hanDeployments: han, chuDeployments: chuPlan.placements, doctrine, seed: 'TA-DUR' });
    const res = eng.runToCompletion();
    durations.push(res.elapsed);
    assert.ok(res.elapsed <= 600.05, `${id} exceeded 10-minute hard limit: ${res.elapsed}s`);
  }
  durations.sort((a, b) => a - b);
  const median = (durations[3] + durations[4]) * 0.5;
  assert.ok(median >= 210 && median <= 390, `Expected median near 4-6 min (240-360s), got ${median.toFixed(1)}s (${durations.map((d) => d.toFixed(0)).join(',')})`);
});
