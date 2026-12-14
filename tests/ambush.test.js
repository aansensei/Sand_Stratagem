import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { buildAmbushSpots, hasLineOfSight, visibleFromSpot } from '../js/sim/ambush.js';

function setup(types = ['INFANTRY', 'INFANTRY', 'INFANTRY'], enemyType = 'INFANTRY') {
  const stage = { id: 'ambush_test', grid: Array.from({ length: 14 }, () => Array(24).fill('PLAIN')), gates: [], flagPos: { col: 22, row: 6 }, ambushSpots: [{ id: 'grass', kind: 'TALL_GRASS', col: 5, row: 6, capacity: 3, sight: 6, radius: 1.25 }] };
  const engine = new BattleEngine({ stage, seed: 'AMBUSH-TEST', doctrine: { id: 'IRON_WALL' }, hanDeployments: types.map((type, i) => ({ id: `h${i}`, type, col: 5, row: 6 })), chuDeployments: [{ id: 'enemy', type: enemyType, col: 15, row: 6 }] });
  for (const u of engine.units) if (u.faction === 'HAN') u.ambushWaiting = true;
  return engine;
}

test('marked cover has capacity, cavalry hides worse, and terrain visibility stops at walls', () => {
  const e = setup(['CAVALRY', 'INFANTRY', 'INFANTRY']); e.ambushSystem.update();
  assert.equal(e.units.filter((u) => u.ambushHidden).length, 2);
  assert.equal(e.units[2].orderReason, 'ambush.full');
  e.stage.grid[6][7] = 'WALL';
  assert.equal(hasLineOfSight(e.stage, 5.5, 6.5, 9.5, 6.5), false);
  assert.ok(!visibleFromSpot(e.stage, e.stage.ambushSpots[0]).some((p) => p.col === 9 && p.row === 6));
  e.stage.grid[3][3] = 'FOREST'; e.stage.grid[4][4] = 'HILL'; e.stage.grid[5][4] = 'FORD';
  assert.deepEqual(buildAmbushSpots(e.stage, 'COVER-1'), buildAmbushSpots(e.stage, 'COVER-1'));
});

test('signals reveal hidden squads, reward nearby ambush timing and briefly stop the victim', () => {
  const e = setup(); e.units.find((u) => u.id === 'enemy').x = 8.5;
  e.ambushSystem.update(); assert.equal(e.units[0].ambushHidden, true);
  e.signalColumn(1); assert.equal(e.units[0].ambushStrikeReady, true); assert.equal(e.units[0].concealed, false);
  const enemy = e.units.find((u) => u.id === 'enemy'); enemy.x = 6.5;
  e.resolveAttack(e.units[0], { kind: 'UNIT', unit: enemy, x: enemy.x, y: enemy.y, dist: 1 });
  assert.ok(enemy.stunnedUntil > e.tick); assert.equal(e.units[0].ambushStrikeReady, false);
  const early = setup(); early.ambushSystem.update(); early.signalColumn(1);
  assert.equal(Boolean(early.units[0].ambushStrikeReady), false);
});

test('moving, scouts and fire expose ambushers; exposure can expire after the threat leaves', () => {
  for (const kind of ['MOVE', 'SCOUT', 'FIRE']) {
    const e = setup(['INFANTRY'], kind === 'SCOUT' ? 'HORSE_ARCHER' : 'INFANTRY'); e.ambushSystem.update();
    assert.equal(e.units[0].ambushHidden, true);
    if (kind === 'MOVE') e.units[0].isMoving = true;
    if (kind === 'SCOUT') e.units[1].x = 9;
    if (kind === 'FIRE') e.stratagems.fireZones.push({ x: 5.5, y: 6.5, radius: 2 });
    e.tick++; e.ambushSystem.update(); assert.equal(e.units[0].ambushHidden, false, kind);
    e.units[0].isMoving = false; e.units[1].x = 20; e.stratagems.fireZones = [];
    e.tick += 91; e.ambushSystem.update(); assert.equal(e.units[0].ambushHidden, true, kind);
  }
});

test('both factions must obey real sight when watch mode asks what they know', () => {
  const e = setup(['INFANTRY']); const target = e.units[1];
  assert.equal(e.ambushSystem.canSee('HAN', target), false);
  target.x = 9; e.tick++; assert.equal(e.ambushSystem.canSee('HAN', target), true);
  target.concealed = true; e.tick++; assert.equal(e.ambushSystem.canSee('HAN', target), false);
});
