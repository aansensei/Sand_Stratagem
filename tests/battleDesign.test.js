import test from 'node:test';
import assert from 'node:assert/strict';
import { STRATAGEMS, FACTIONS, TERRAIN, UNIT_STATS, UNIT_ORDER, getCounterMultiplier } from '../js/core/constants.js';
import { DICTIONARY } from '../js/core/i18n.js';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { StratagemManager } from '../js/sim/stratagems.js';
import { BattlefieldWeather, buildWeatherForecast } from '../js/sim/weather.js';
import { chooseDefenderPlan, targetUtility } from '../js/ai/commandUtility.js';

const loadout = (id) => [id, ...Object.keys(STRATAGEMS).filter((other) => other !== id).slice(0, 4)];

test('cached utility retains the exact counter formula and stays below the target pruning bound', () => {
  for (const attacker of UNIT_ORDER) for (const defender of UNIT_ORDER) for (const distance of [0, 1, 2.3, 10]) {
    const unit = { type: attacker }; const enemy = { type: defender, hp: 0, maxHp: UNIT_STATS[defender].maxHp };
    const stats = UNIT_STATS[attacker]; const other = UNIT_STATS[defender];
    const expected = Math.max(-2, Math.min(4, (getCounterMultiplier(attacker, defender, { dist: distance }) - 1) * 2.5)) + Math.min(2, (other.atk / other.attackCooldown) / 35) / (1 + distance * .12) + 1;
    assert.equal(targetUtility(unit, enemy, distance), expected);
    const bonuses = (stats.isMounted && !stats.isRanged && (defender === 'ARCHER' || other.isArtillery || defender === 'SIEGE_RAM') ? 3.2 : 0) + (stats.isRanged && other.isMounted ? 1.4 : 0) + (stats.isFoot ? .8 : 0) + Math.max(defender === 'SIEGE_RAM' ? 3.5 : 0, 4.5);
    assert.ok(expected + bonuses < 14);
  }
});
function engine(id = 'RALLY', weatherForecast = []) {
  return new BattleEngine({
    stage: { id: 'design', grid: Array.from({ length: 14 }, () => Array(24).fill(TERRAIN.PLAIN)), gates: [], flagPos: { col: 22, row: 7 }, weatherForecast },
    seed: 'DESIGN-42', doctrine: { id: 'IRON_WALL' }, selectedStratagems: loadout(id),
    hanDeployments: [{ id: 'han', faction: FACTIONS.HAN, type: 'TREBUCHET', col: 2, row: 6 }],
    chuDeployments: [{ id: 'chu', faction: FACTIONS.CHU, type: 'INFANTRY', col: 20, row: 6 }],
  });
}

test('sixteen bilingual stratagems enforce five slots, valid targets and recharge without a resource', () => {
  assert.ok(Object.keys(STRATAGEMS).length >= 16);
  assert.throws(() => new StratagemManager(['RALLY']));
  assert.throws(() => new StratagemManager(Array(5).fill('RALLY')));
  for (const def of Object.values(STRATAGEMS)) {
    for (const lang of ['vi', 'en']) { assert.ok(DICTIONARY[lang][def.nameKey]); assert.ok(DICTIONARY[lang][def.descKey]); }
    const battle = engine(def.id);
    if (def.requiresTarget) {
      assert.equal(battle.activateStratagem(def.id, { x: NaN, y: 2 }), false);
      assert.equal(battle.stratagems.used[def.id], false);
    }
    assert.equal(battle.activateStratagem(def.id, { x: 2.5, y: 6.5 }), true, def.id);
    assert.equal(battle.activateStratagem(def.id, { x: 2.5, y: 6.5 }), false, def.id);
    assert.equal(battle.stratagems.cooldowns[def.id], def.cooldown);
    battle.stratagems.update(10000, battle);
    battle.momentum = 0;
    assert.equal(battle.activateStratagem(def.id, { x: 2.5, y: 6.5 }), true, def.id);
    assert.equal(battle.stratagems.usedCount[def.id], 2);
    const outside = Object.keys(STRATAGEMS).find((other) => !loadout(def.id).includes(other));
    assert.equal(battle.activateStratagem(outside, { x: 2, y: 2 }), false);
  }
});

test('support stratagems restore only the relevant resource and empty casts can be wasted', () => {
  for (const [id, field, initial] of [['RALLY', 'morale', 10], ['REST', 'stamina', 10], ['TRIAGE', 'hp', 30], ['RESUPPLY', 'ammo', 0]]) {
    const battle = engine(id); const unit = battle.units.find((u) => u.id === 'han');
    unit[field] = initial;
    assert.equal(battle.activateStratagem(id, { x: 2.5, y: 6.5 }), true);
    assert.ok(unit[field] > initial, id);
    const wasted = engine(id); const other = wasted.units[0]; other[field] = initial;
    assert.equal(wasted.activateStratagem(id, { x: 12, y: 0 }), true);
    assert.equal(other[field], initial);
  }
  const battle = engine('SMOKE'); battle.activateStratagem('SMOKE', { x: 2.5, y: 6.5 });
  battle.updateConcealment(); assert.equal(battle.units[0].concealed, true);
  battle.tick = 241; battle.updateConcealment(); assert.equal(battle.units[0].concealed, false);
});

test('forecast covers terrain hazards and repeats exactly without Math.random', () => {
  const stage = engine().stage;
  stage.grid[5][5] = TERRAIN.FORD; stage.grid[6][6] = TERRAIN.HILL; stage.grid[7][7] = TERRAIN.FOREST;
  const kinds = new Set();
  const random = Math.random;
  Math.random = () => { throw new Error('Unseeded randomness'); };
  try {
    for (let i = 0; i < 30; i++) {
      const a = buildWeatherForecast(stage, `W-${i}`);
      assert.deepEqual(a, buildWeatherForecast(stage, `W-${i}`));
      for (const event of a) kinds.add(event.kind);
    }
  } finally { Math.random = random; }
  assert.equal(kinds.size, 5);
});

test('smoke and flares expire, cover absorbs blows, and sabotage requires an escort', () => {
  const revealed = engine('REVEAL');
  const enemy = revealed.units.find((u) => u.id === 'chu');
  revealed.stage.grid[6][20] = TERRAIN.FOREST;
  revealed.updateConcealment(); assert.equal(enemy.concealed, true);
  revealed.activateStratagem('REVEAL', { x: enemy.x, y: enemy.y });
  revealed.updateConcealment(); assert.equal(enemy.concealed, false);
  revealed.tick = 241; revealed.updateConcealment(); assert.equal(enemy.concealed, true);

  const damage = (protectedSquad) => {
    const battle = engine('FORTIFY'); const [han, chu] = battle.units;
    han.x = 3; chu.x = 4;
    if (protectedSquad) battle.activateStratagem('FORTIFY', { x: han.x, y: han.y });
    const before = han.hp;
    battle.resolveAttack(chu, { kind: 'UNIT', unit: han, x: han.x, y: han.y, dist: 1 });
    return before - han.hp;
  };
  assert.ok(Math.abs(damage(true) / damage(false) - 0.65) < 0.00001);

  for (const escort of [true, false]) {
    const battle = engine('SABOTAGE');
    battle.stage.gates.push({ col: 8, row: 6, hp: 200, maxHp: 200, breached: false });
    if (escort) battle.units[0].x = 7;
    battle.activateStratagem('SABOTAGE', { x: 8.5, y: 6.5 });
    assert.equal(battle.stage.gates[0].hp, escort ? 120 : 200);
  }
  const volley = engine('VOLLEY'); const victim = volley.units[1]; const hp = victim.hp;
  volley.activateStratagem('VOLLEY', { x: victim.x, y: victim.y }); assert.ok(victim.hp < hp);
});

test('weather and a chosen loadout replay through engine ticks without divergence', () => {
  const forecast = [{ kind: 'MUD', tick: 180, duration: 30, col: 2, row: 6, radius: 3 }, { kind: 'RAIN', tick: 200, duration: 20, col: 12, row: 7, radius: 50 }];
  const first = engine('FORTIFY', forecast);
  const second = engine('FORTIFY', forecast);
  for (let i = 0; i < 400; i++) {
    if (i === 60) {
      first.activateStratagem('FORTIFY', { x: 2.5, y: 6.5 });
      second.activateStratagem('FORTIFY', { x: 2.5, y: 6.5 });
    }
    first.stepTick(); second.stepTick();
  }
  assert.deepEqual(first.units, second.units);
  assert.deepEqual(first.weather, second.weather);
  assert.deepEqual(first.getSummary(), second.getSummary());
  assert.equal(first.weather.events[1].started, true);
});

test('hazards warn five seconds early, affect both factions and rain extinguishes every fire source', () => {
  const forecast = [
    { kind: 'FOREST_FIRE', tick: 180, duration: 30, col: 4, row: 4, radius: 2.4 },
    { kind: 'RAIN', tick: 200, duration: 30, col: 12, row: 7, radius: 50 },
  ];
  const weather = new BattlefieldWeather(forecast); const warnings = [];
  const battle = engine(); battle.weather = weather;
  battle.units.forEach((u) => { u.x = 4.5; u.y = 4.5; });
  battle.listeners.weatherWarning = (event) => warnings.push([event.kind, battle.tick]);
  battle.tick = 29; weather.step(battle); assert.equal(warnings.length, 0);
  battle.tick = 30; weather.step(battle); assert.deepEqual(warnings, [['FOREST_FIRE', 30]]);
  const before = battle.units.map((u) => u.hp);
  battle.tick = 180; weather.step(battle);
  battle.units.forEach((u, i) => assert.ok(u.hp < before[i]));
  battle.stratagems.fireZones.push({ remaining: 12 }); battle.activeFires = [{ remaining: 12 }];
  battle.tick = 200; weather.step(battle);
  assert.equal(battle.stratagems.fireZones.length, 0); assert.equal(battle.activeFires.length, 0);
  assert.ok(!weather.active.some((event) => event.kind === 'FOREST_FIRE'));
});

test('counters and danger guide targets; commander plans respond without modifying unit stats', () => {
  const mounted = { type: 'CAVALRY' };
  const enemy = (type) => ({ type, hp: UNIT_STATS[type].maxHp, maxHp: UNIT_STATS[type].maxHp });
  assert.ok(targetUtility(mounted, enemy('ARCHER'), 2) > targetUtility(mounted, enemy('SPEARMEN'), 2));
  const before = JSON.stringify(UNIT_STATS);
  assert.equal(chooseDefenderPlan('ZHANG_HAN', {}).plan, 'HOLD');
  assert.equal(chooseDefenderPlan('CHEN_YU_SALLY', { exposed: 3 }).plan, 'SALLY');
  assert.equal(chooseDefenderPlan('WEI_BAO_FLANK_RELIEF', { exposed: 3, flankGates: 2 }).plan, 'FLANK');
  assert.equal(chooseDefenderPlan('ZHANG_HAN', { flagThreat: true, breached: true, reserves: 2 }).plan, 'RESERVE');
  assert.equal(JSON.stringify(UNIT_STATS), before);
});
