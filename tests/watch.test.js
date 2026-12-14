import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWatchScenario } from '../js/ai/watchBattle.js';
import { createEngine } from '../js/sim/scenario.js';
import { UNIT_STATS } from '../js/core/constants.js';
import { encodeCustomShareCode, decodeCustomShareCode, buildCustomScenario } from '../js/data/customBattle.js';

const config = { source: 'SEEDED', seed: 'WATCH-1', preset: 'OPEN', playerGold: 600, playerProvisions: 1000, enemyBudget: 400, weather: 'CLEAR', objective: 'TAKE_TENT', attackerTemper: 'AGGRESSIVE', enemyTemper: 'CAUTIOUS', hanReserveGroups: 1, chuReserveGroups: 1 };

test('watched battles draft paid armies and use canonical stats on both sides', () => {
  const scene = buildWatchScenario({ ...config, objective: 'KILL_COMMANDER' }); const e = createEngine(scene);
  assert.ok(scene.spending.HAN <= scene.stage.playerGold); assert.ok(scene.spending.CHU <= scene.stage.enemyBudget);
  for (const u of [...e.units, ...e.reserves.han.flatMap((g) => g.units), ...e.reserves.chu.flatMap((g) => g.units)]) {
    assert.equal(u.maxHp, Math.round(UNIT_STATS[u.type].maxHp * e._pacing.HP_MULT), u.id);
    assert.equal(u.maxMorale, UNIT_STATS[u.type].morale, u.id);
  }
  assert.equal(e.stratagems.selected.size, 5); assert.equal(e.enemyStratagems.selected.size, 5);
});

test('smoke, night raids and feigned withdrawal obey the same rules for each faction', () => {
  const loadout = ['SMOKE', 'NIGHT_RAID', 'FEIGNED_RETREAT', 'RALLY', 'REST'];
  const e = createEngine({ ...buildWatchScenario(config), watchCommanders: null, selectedStratagems: loadout, enemySelectedStratagems: loadout });
  const actors = ['HAN', 'CHU'].map((side) => e.units.find((u) => u.faction === side));
  for (const unit of actors) {
    unit.ambushWaiting = false;
    assert.equal(e.activateFactionStratagem(unit.faction, 'SMOKE', unit), true);
  }
  e.updateConcealment(); e.ambushSystem.update();
  for (const unit of actors) assert.equal(unit.concealed, true, unit.faction);
  for (const unit of actors) {
    unit.smokeUntil = 0;
    assert.equal(e.activateFactionStratagem(unit.faction, 'NIGHT_RAID'), true);
  }
  e.updateConcealment(); e.ambushSystem.update();
  for (const unit of actors) assert.equal(unit.concealed, true, unit.faction);
  for (const unit of actors) {
    unit.x = unit.faction === 'HAN' ? 5.5 : 18.5;
    unit.tacticalOrder = { kind: 'ATTACK_MOVE', x: 12.5, y: 6.5 };
    unit.manualOverride = false;
    assert.equal(e.activateFactionStratagem(unit.faction, 'FEIGNED_RETREAT'), true);
    assert.equal(unit.tacticalOrder, null); assert.equal(unit.manualOverride, true);
    assert.equal(Math.sign(unit.playerOrder.x - unit.x), unit.faction === 'HAN' ? -1 : 1);
  }
  e.commandSystem.step();
  for (const unit of actors) assert.equal(unit.playerOrder.kind, 'MOVE');
  e.stratagems.update(2.3, e); e.enemyStratagems.update(2.3, e);
  for (const unit of actors) { assert.equal(unit.manualOverride, false); assert.equal(unit.tacticalOrder.kind, 'ATTACK_MOVE'); assert.equal(unit.withdrawal, null); }
});

test('same seed replays commander decisions, stratagem use and the entire watched battle exactly', () => {
  const random = Math.random; Math.random = () => { throw new Error('Unseeded random'); };
  try {
    const first = createEngine(buildWatchScenario(config)); const second = createEngine(buildWatchScenario(config));
    assert.deepEqual(first.runToCompletion(), second.runToCompletion());
    assert.deepEqual(first.units, second.units); assert.deepEqual(first.commanders.log, second.commanders.log);
    for (const side of ['HAN', 'CHU']) assert.ok(first.commanders[side].maxIdleTicks <= 20 * 30, side);
    assert.ok(first.commanders.log.some((entry) => entry.faction === 'HAN'));
    assert.ok(first.commanders.log.some((entry) => entry.faction === 'CHU'));
  } finally { Math.random = random; }
});

test('a commander cannot use hidden enemy positions when observing and planning', () => {
  const e = createEngine(buildWatchScenario(config));
  for (const u of e.units) if (u.faction === 'CHU') { u.concealed = true; u.x = 20; u.y = 12; }
  e.commanders.HAN.observe(); assert.equal(e.commanders.HAN.seen.length, 0);
  e.commanders.HAN.act();
  assert.notEqual(e.commanders.HAN.thought.reason, 'ENGINES_EXPOSED');
  for (const col of e.commandSystem.columns.filter((c) => c.faction === 'HAN')) for (const step of col.steps) assert.notEqual(step.target.kind, 'COMMANDER');
});

test('custom options, ambush brushes and mirrored terrain survive the extended SS2 share code', () => {
  const cfg = { ...config, source: 'EDITOR', grid: Array.from({ length: 14 }, () => Array(24).fill('PLAIN')), flagPos: { col: 21, row: 6 }, weather: 'STORM', timeOfDay: 'DUSK', mirror: true, ambushSpots: [{ kind: 'REEDS', col: 12, row: 4 }] };
  const code = encodeCustomShareCode(cfg); const decoded = decodeCustomShareCode(code);
  assert.equal(decoded.weather, 'STORM'); assert.equal(decoded.timeOfDay, 'DUSK'); assert.equal(decoded.hanReserveGroups, 1); assert.equal(decoded.mirror, true);
  const scene = buildCustomScenario(decoded);
  assert.equal(scene.stage.ambushSpots[0].row, 9); assert.equal(scene.stage.reserveConfig.han, 1);
  assert.equal(scene.stage.timeOfDay, 'DUSK'); assert.equal(scene.stage.campaign.objective.type, 'TAKE_TENT');
});
