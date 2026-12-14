import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FACTIONS,
  GRID_COLS,
  GRID_ROWS,
  TERRAIN,
  UNIT_TYPES,
} from '../js/core/constants.js';
import { CampaignEngine } from '../js/sim/campaignEngine.js';

function makeCampaignFortStage(commanderStyle = 'CHEN_YU_SALLY', doubleWall = false) {
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN));
  for (let r = 0; r < GRID_ROWS; r++) {
    grid[r][13] = r === 3 || r === 10 ? TERRAIN.GATE : TERRAIN.WALL;
    if (doubleWall && r >= 4 && r <= 9) {
      grid[r][19] = r === 6 ? TERRAIN.GATE : TERRAIN.WALL;
    }
  }
  const gates = [
    { col: 13, row: 3, maxHp: 360, hp: 360, breached: false },
    { col: 13, row: 10, maxHp: 360, hp: 360, breached: false },
  ];
  if (doubleWall) {
    gates.push({ col: 19, row: 6, maxHp: 420, hp: 420, breached: false });
  }
  return {
    id: 'p4_test',
    nameKey: 'stage.chencang.name',
    subtitleKey: 'stage.chencang.subtitle',
    briefKey: 'stage.chencang.brief',
    grid,
    gates,
    flagPos: { col: 21, row: 6 },
    campaign: {
      order: 10,
      aiProfile: {
        commanderStyle,
        sallyDelaySec: 4,
        reserveGateHpPct: 0.7,
      },
      mechanics: [],
    },
  };
}

test('Phase 4 open-gate sortie strikes exposed trebuchet then retreats behind gate', () => {
  const stage = makeCampaignFortStage('CHEN_YU_SALLY');
  const callouts = [];
  const engine = new CampaignEngine({
    stage,
    hanDeployments: [
      { id: 'han_treb', faction: FACTIONS.HAN, type: UNIT_TYPES.TREBUCHET, col: 7, row: 3 },
      { id: 'han_escort', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 11, hasLadder: false },
    ],
    chuDeployments: [
      { id: 'chu_cav1', faction: FACTIONS.CHU, type: UNIT_TYPES.CAVALRY, col: 15, row: 3 },
      { id: 'chu_cav2', faction: FACTIONS.CHU, type: UNIT_TYPES.CAVALRY, col: 15, row: 4 },
      { id: 'chu_arc', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 13, row: 6 },
    ],
    doctrine: { id: 'HAMMER_AND_ANVIL' },
    seed: 'P4-SORTIE',
    listeners: {
      callout: (c) => callouts.push(c.key),
    },
  });

  // The escort survives the charge, so the battle lasts long enough for the sortie to return
  const escort = engine.units.find((u) => u.id === 'han_escort');
  escort.hp = escort.maxHp = 5000;

  let sawAttacking = false;
  let sawRetreating = false;
  let cavMovedOutside = false;

  for (let i = 0; i < 650 && !engine.finished; i++) {
    engine.stepTick();
    for (const u of engine.units) {
      if (u.faction === FACTIONS.CHU && u.type === UNIT_TYPES.CAVALRY) {
        if (u._sortieState === 'ATTACKING') sawAttacking = true;
        if (u._sortieState === 'RETREATING') sawRetreating = true;
        if (u.x < 12.5) cavMovedOutside = true;
      }
    }
  }

  assert.ok(sawAttacking && cavMovedOutside, 'Defender cavalry should sortie outside intact gates toward exposed artillery');
  assert.ok(sawRetreating, 'Sortieing unit should transition to RETREATING back inside the gate');
  assert.ok(
    callouts.includes('callout.defender_sortie') || callouts.includes('callout.flank_sortie'),
    'Commander sortie intent callout should fire'
  );
});

test('Phase 4 parapet archers shift along wall toward active climbing ladders', () => {
  const stage = makeCampaignFortStage('ZANG_TU_CITADEL');
  stage.grid[3][13] = TERRAIN.WALL;
  stage.gates = [{ col: 13, row: 10, maxHp: 360, hp: 360, breached: false }];
  const engine = new CampaignEngine({
    stage,
    hanDeployments: [
      { id: 'han_climb', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 11, row: 8, hasLadder: true },
    ],
    chuDeployments: [
      { id: 'chu_arc', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 13, row: 1 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P4-SHIFT',
  });

  const arc = engine.units.find((u) => u.id === 'chu_arc');
  let shiftedSouth = false;
  for (let i = 0; i < 420 && !engine.finished; i++) {
    engine.stepTick();
    if (arc.y > 2.3) shiftedSouth = true;
  }

  assert.ok(shiftedSouth, 'Wall archer should shift south along connected parapet tiles toward planted ladder');
});

test('Phase 4 reserve plugs collapsed wall breach and erects temporary barricade on breached gate', () => {
  const stage = makeCampaignFortStage('DISCIPLINED_RESERVE');
  const engine = new CampaignEngine({
    stage,
    hanDeployments: [
      { id: 'han_eng', faction: FACTIONS.HAN, type: UNIT_TYPES.ENGINEER, col: 2, row: 5 },
      { id: 'han_inf', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 2, row: 11, hasLadder: false },
    ],
    chuDeployments: [
      { id: 'chu_res', faction: FACTIONS.CHU, type: UNIT_TYPES.HEAVY_SHIELD, col: 16, row: 7 },
      { id: 'chu_gate', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 14, row: 3 },
      { id: 'chu_arc', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 20, row: 6 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P4-PLUG',
  });

  // Trigger a breached gate and collapsed wall section to test automated plugging and barricade reaction.
  engine.stage.gates[0].hp = 0;
  engine.stage.gates[0].breached = true;
  engine.damageWall(13, 5, 500);

  let barricaded = false;
  for (let i = 0; i < 240 && !engine.finished; i++) {
    engine.stepTick();
    if (engine.stage.gates[0]._barricaded) barricaded = true;
  }

  const plugger = engine.units.find((u) => u.id === 'chu_res');
  assert.ok(barricaded, 'Gate guard near clear breached gate should raise a temporary barricade');
  assert.ok(plugger._plugAssigned, 'Reserve unit should be dispatched to plug collapsed outer wall breach');
});

test('Phase 4 defenders fall back to inner keep when two outer gates fall unless Xiang Yu commands', () => {
  const keepStage = makeCampaignFortStage('ZANG_TU_CITADEL', true);
  const eKeep = new CampaignEngine({
    stage: keepStage,
    hanDeployments: [{ id: 'han_inf', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 6 }],
    chuDeployments: [
      { id: 'chu_g1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 14, row: 4 },
      { id: 'chu_arc', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 13, row: 5 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P4-KEEP',
  });

  eKeep.stage.gates[0].breached = true;
  eKeep.stage.gates[1].breached = true;
  eKeep.stepTick();
  eKeep.stepTick();
  assert.equal(eKeep._keepFallbackTriggered, true, 'Zang Tu should order fallback when two outer gates breach');

  const xyStage = makeCampaignFortStage('XIANG_YU_LAST_STAND', true);
  const eXy = new CampaignEngine({
    stage: xyStage,
    hanDeployments: [{ id: 'han_inf', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 6 }],
    chuDeployments: [
      { id: 'chu_g1', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 14, row: 4 },
      { id: 'chu_arc', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 13, row: 5 },
    ],
    doctrine: { id: 'XIANG_YU_VANGUARD' },
    seed: 'P4-XY',
  });
  eXy.stage.gates[0].breached = true;
  eXy.stage.gates[1].breached = true;
  eXy.stepTick();
  eXy.stepTick();
  assert.equal(eXy._keepFallbackTriggered, false, 'Xiang Yu refuses to retreat when outer gates breach');
});

test('Phase 4 counter-battery targeting focuses Han trebuchet without hidden stat cheats', () => {
  const stage = makeCampaignFortStage('ZANG_TU_CITADEL');
  const engine = new CampaignEngine({
    stage,
    hanDeployments: [
      { id: 'han_inf', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 9, row: 6, hasLadder: false },
      { id: 'han_treb', faction: FACTIONS.HAN, type: UNIT_TYPES.TREBUCHET, col: 8, row: 6 },
    ],
    chuDeployments: [
      { id: 'chu_arc', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 13, row: 6 },
    ],
    doctrine: { id: 'KILL_ZONE' },
    seed: 'P4-COUNTER',
  });

  engine._rebuildSpatialBuckets();
  engine._seenHan = engine._activeHan;
  const arc = engine.units.find((u) => u.id === 'chu_arc');
  const tgt = engine._selectDefenderTarget(arc);
  assert.equal(tgt?.unit?.id, 'han_treb', 'Garrison archer should prioritize exposed Han Trebuchet over closer infantry');
});
