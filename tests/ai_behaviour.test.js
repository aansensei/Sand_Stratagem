import test from 'node:test';
import assert from 'node:assert/strict';
import { FACTIONS, GRID_COLS, GRID_ROWS, TERRAIN, UNIT_TYPES } from '../js/core/constants.js';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { CampaignEngine } from '../js/sim/campaignEngine.js';

const H = FACTIONS.HAN, C = FACTIONS.CHU, T = UNIT_TYPES;
const dep = (id, faction, type, col, row) => ({ id, faction, type, col, row });
function make(han, chu, campaign = false, seed = 'tactics-test') {
  const stage = {
    id: 'ai_behaviour', nameKey: 'stage.procedural.name', gates: [],
    flagPos: { col: 22, row: 7 },
    grid: Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN)),
    playerGold: 2000, playerProvisions: 1000, enemyBudget: 1000,
  };
  if (campaign) stage.campaign = { order: 8, mechanics: [], aiProfile: { maxChaseGateGuard: 1.8, sallyDelaySec: 60 }, objective: { type: 'TAKE_TENT' } };
  return new (campaign ? CampaignEngine : BattleEngine)({ stage, hanDeployments: han, chuDeployments: chu, seed, doctrine: { id: 'IRON_WALL' } });
}
const get = (e, id) => e.units.find(u => u.id === id);
function observedHit(e, from, to) {
  const attacker = get(e, from), defender = get(e, to);
  defender.hp -= 10;
  e.emitEvent('hit', { attacker, defender, dmg: 10, isRanged: false });
}
function run(e, ticks) { for (let t = 0; t < ticks && !e.finished; t++) e.stepTick(); }

for (const side of [H, C]) test(side + ' spear supports an attacked neighboring archer against cavalry', () => {
  const other = side === H ? C : H;
  const friends = [dep('help', side, T.SPEARMEN, 8, 6), dep('friend', side, T.ARCHER, 10, 5)];
  const enemies = [dep('cavalry', other, T.CAVALRY, 11, 5), dep('distract', other, T.HEAVY_SHIELD, 8, 9)];
  const e = make(side === H ? friends : enemies, side === C ? friends : enemies);
  observedHit(e, 'cavalry', 'friend');
  run(e, 12);
  const helper = get(e, 'help');
  assert.equal(helper._aimId, 'cavalry');
  assert.ok(Math.hypot(helper.x - 11.5, helper.y - 5.5) < Math.hypot(3, 1), 'Helper moves toward the attack, not the nearby shield');
});

test('untouched campaign wing relieves a local fight while a guard remains at its post', () => {
  const e = make([dep('attacker', H, T.CAVALRY, 10, 4)],
    [dep('victim', C, T.ARCHER, 11, 4), dep('wing', C, T.SPEARMEN, 13, 6), dep('anchor', C, T.HEAVY_SHIELD, 13, 7)], true);
  for (const u of e.units.filter(u => u.faction === C)) {
    u.aiRole = 'GATE_GUARD'; u.homeX = u.x; u.homeY = u.y; u.maxChase = 1.8;
  }
  observedHit(e, 'attacker', 'victim');
  run(e, 16);
  assert.equal(get(e, 'wing')._aimId, 'attacker');
  assert.ok(Math.hypot(get(e, 'wing').x - 10.5, get(e, 'wing').y - 4.5) < Math.hypot(3, 2));
  assert.ok(Math.hypot(get(e, 'anchor').x - 13.5, get(e, 'anchor').y - 7.5) < .6);
});

test('manual hold remains stationary even while a neighboring squad is attacked', () => {
  const e = make([dep('held', H, T.HORSE_ARCHER, 8, 6), dep('friend', H, T.ARCHER, 10, 5)],
    [dep('attacker', C, T.CAVALRY, 10, 6)]);
  e.issueOrder(['held'], { kind: 'HOLD', faction: H });
  const u = get(e, 'held'), before = { x: u.x, y: u.y };
  observedHit(e, 'attacker', 'friend');
  run(e, 70);
  assert.deepEqual({ x: u.x, y: u.y }, before);
  assert.equal(u.playerOrder.kind, 'HOLD');

  const siege = make([dep('treb', H, T.TREBUCHET, 5, 7)], [dep('target', C, T.ARCHER, 12, 7)]);
  siege.issueOrder(['treb'], { kind: 'HOLD', faction: H });
  siege.setArtilleryTarget('treb', 11.5, 7.5);
  const trebuchet = get(siege, 'treb');
  const shot = siege.selectTarget(trebuchet);
  assert.equal(shot.kind, 'GROUND');
  assert.equal(shot.x, 11.5);
  siege.setArtilleryTarget('treb', 21.5, 7.5);
  assert.equal(siege.selectTarget(trebuchet), null);
});

test('a squad that finished its march helps a neighbour and walks back to its post', () => {
  const e = make([dep('post', H, T.SPEARMEN, 6, 7), dep('friend', H, T.ARCHER, 9, 6)],
    [dep('cavalry', C, T.CAVALRY, 10, 5), dep('far', C, T.ARCHER, 23, 0)]);
  e.issueOrder(['far'], { kind: 'HOLD', faction: C });
  const u = get(e, 'post');
  e.issueOrder(['post'], { kind: 'MOVE', x: 7.5, y: 7.5 });
  run(e, 90);
  assert.equal(u.playerOrder.arrived, true);
  observedHit(e, 'cavalry', 'friend');
  run(e, 12);
  assert.equal(u._aimId, 'cavalry');
  const foe = get(e, 'cavalry');
  foe.alive = false;
  run(e, 200);
  assert.ok(Math.hypot(u.x - 7.5, u.y - 7.5) < .6, 'walks back to the post');
});

test('move ignores nearby enemies outside its contact corridor, even after damage', () => {
  const e = make([dep('moving', H, T.HEAVY_SHIELD, 5, 7)],
    [dep('enemy', C, T.ARCHER, 7, 9), dep('far', C, T.ARCHER, 23, 0)]);
  e.issueOrder(['enemy', 'far'], { kind: 'HOLD', faction: C });
  e.issueOrder(['moving'], { kind: 'MOVE', x: 13.5, y: 7.5 });
  observedHit(e, 'enemy', 'moving');
  run(e, 240);
  const u = get(e, 'moving');
  assert.equal(u.playerOrder.kind, 'HOLD');
  assert.ok(Math.hypot(u.x - 13.5, u.y - 7.5) < .3);
});

test('local relief and target commitments replay deterministically with the same seed', () => {
  const simulate = () => {
    const e = make([dep('a', H, T.CAVALRY, 10, 4), dep('a2', H, T.ARCHER, 9, 4)],
      [dep('victim', C, T.ARCHER, 11, 4), dep('wing', C, T.SPEARMEN, 13, 6), dep('anchor', C, T.HEAVY_SHIELD, 13, 7)], true);
    observedHit(e, 'a', 'victim');
    const trace = [];
    for (let i = 0; i < 360 && !e.finished; i++) {
      e.stepTick();
      if (i % 12 === 0) trace.push(e.units.map(u => [u.id, u.x, u.y, u.hp, u.morale, u._aimId]));
    }
    return trace;
  };
  assert.deepEqual(simulate(), simulate());
});


test('watch assault keeps engaging after reaching its formation mark', () => {
  const e = make([dep('marcher', H, T.INFANTRY, 6, 7)], [dep('foe', C, T.INFANTRY, 11, 7)]);
  e.watchMode = true;
  e.ambushSystem.canSee = () => true;
  e.issueOrder(['foe'], { kind: 'HOLD', faction: C });
  const u = get(e, 'marcher');
  e.commandSystem.apply(u, { kind: 'ATTACK_MOVE', x: u.x, y: u.y, source: 'PLAN' });
  run(e, 180);
  assert.ok(u.x > 8.5, 'assault advances beyond the completed mark');
  assert.equal(u.manualOverride, false);
});

test('stationary ally does not reserve a one tile gate', () => {
  const e = make([dep('front', H, T.INFANTRY, 8, 7), dep('one', H, T.INFANTRY, 7, 7), dep('two', H, T.INFANTRY, 6, 7)], [dep('foe', C, T.INFANTRY, 20, 7)]);
  for (let row = 0; row < GRID_ROWS; row++) e.stage.grid[row][8] = TERRAIN.WALL;
  e.stage.grid[7][8] = TERRAIN.GATE;
  e.stage.gates.push({ col: 8, row: 7, hp: 0, maxHp: 320, breached: true });
  e._gateByIdx[7 * GRID_COLS + 8] = e.stage.gates[0];
  e._connectivityDirty = true;
  e.issueOrder(['front', 'foe'], { kind: 'HOLD' });
  for (const id of ['one', 'two']) e.issueOrder([id], { kind: 'MOVE', x: 11.5, y: id === 'one' ? 7.2 : 7.8 });
  assert.equal(e._shouldYieldAtChokepoint(get(e, 'one'), 8.5, 7.5), 0);
  run(e, 300);
  for (const id of ['one', 'two']) assert.ok(get(e, id).x > 9, id + ' gets past the standing ally');
});

test('archer discards an unreachable firing target for a reachable opponent', () => {
  const e = make([dep('bow', H, T.ARCHER, 3, 7)], [dep('isolated', C, T.INFANTRY, 12, 7), dep('reachable', C, T.INFANTRY, 3, 13)]);
  for (let row = 0; row < GRID_ROWS; row++) e.stage.grid[row][7] = TERRAIN.RIVER;
  e._connectivityDirty = true;
  const bow = get(e, 'bow');
  bow._aimId = 'isolated';
  assert.equal(e.selectTarget(bow)?.unit?.id, 'reachable');
});


test('a waiting column protects a nearby ally and keeps its trigger post', () => {
  const e = make([dep('waiting', H, T.SPEARMEN, 6, 7), dep('friend', H, T.ARCHER, 8, 6)], [dep('raider', C, T.CAVALRY, 9, 6)]);
  const u = get(e, 'waiting');
  e.issueOrder(['raider'], { kind: 'HOLD', faction: C });
  u.playerOrder = { kind: 'HOLD', waiting: true, x: u.x, y: u.y };
  observedHit(e, 'raider', 'friend');
  run(e, 12);
  assert.equal(u._aimId, 'raider');
  assert.equal(u.playerOrder.x, 6.5);
  assert.ok(Math.hypot(u.x - 9.5, u.y - 6.5) < Math.hypot(3, 1));
});

test('an engine spawned on stairs can leave for a legal neighbouring tile', () => {
  const e = make([dep('ram', H, T.SIEGE_RAM, 6, 7)], [dep('foe', C, T.INFANTRY, 20, 7)]);
  const u = get(e, 'ram');
  e.stage.grid[7][6] = TERRAIN.STAIRS;
  e._connectivityDirty = true;
  e.issueOrder(['ram'], { kind: 'MOVE', x: 8.5, y: 7.5 });
  run(e, 180);
  assert.ok(u.x > 7.5);
  assert.equal(e.isTilePassable(6, 7, T.SIEGE_RAM, H), false);
});
