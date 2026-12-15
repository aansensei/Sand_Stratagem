import test from 'node:test';
import assert from 'node:assert/strict';
import { ARMY_PRESETS, FORMATIONS, draftArmy, placeFormation } from '../js/data/armyPresets.js';
import { UNIT_ORDER, UNIT_STATS, STRATAGEMS, TERRAIN } from '../js/core/constants.js';
import { DICTIONARY } from '../js/core/i18n.js';
import { createBlankCustomGrid, encodeCustomShareCode, decodeCustomShareCode } from '../js/data/customBattle.js';
import { buildWatchScenario } from '../js/ai/watchBattle.js';
import { createEngine } from '../js/sim/scenario.js';
import { BattleEngine } from '../js/sim/battleEngine.js';

test('army themes spend real gold and provisions and obey campaign unlocks', () => {
  for (const preset of Object.keys(ARMY_PRESETS)) for (const allowed of [UNIT_ORDER, ['INFANTRY', 'ARCHER']]) {
    const counts = draftArmy(750, 180, allowed, preset);
    assert.ok(Object.entries(counts).reduce((n, [type, count]) => n + UNIT_STATS[type].goldCost * count, 0) <= 750);
    assert.ok(Object.entries(counts).reduce((n, [type, count]) => n + UNIT_STATS[type].provisionsCost * count, 0) <= 180);
    for (const type of UNIT_ORDER.filter((id) => !allowed.includes(id))) assert.equal(counts[type], 0);
  }
  const majority = { SPEARS: ['SPEARMEN'], ARCHERS: ['ARCHER'], HORSE: ['CAVALRY', 'HORSE_ARCHER'], SIEGE: ['SIEGE_RAM', 'TREBUCHET', 'GREAT_CROSSBOW'] };
  for (const [preset, types] of Object.entries(majority)) {
    const counts = draftArmy(1400, 650, UNIT_ORDER, preset);
    assert.ok(types.reduce((n, type) => n + counts[type], 0) > Object.values(counts).reduce((a, b) => a + b, 0) * .5, preset);
  }
});

test('eight formations are distinct, deterministic, editable and avoid blocked cells', () => {
  const stage = { ...createBlankCustomGrid(), gates: [] };
  stage.grid[5][7] = TERRAIN.RIVER; stage.grid[6][7] = TERRAIN.MOAT;
  const units = Array.from({ length: 30 }, (_, i) => ({ id: `unit_${i}`, type: UNIT_ORDER[i % UNIT_ORDER.length], faction: 'HAN' }));
  const layouts = new Set();
  for (const formation of FORMATIONS) {
    const placed = placeFormation(stage, units, formation);
    assert.equal(placed.length, units.length);
    assert.equal(new Set(placed.map((u) => `${u.col},${u.row}`)).size, units.length);
    assert.deepEqual(placeFormation(stage, units, formation), placed);
    for (const unit of placed) assert.ok(![TERRAIN.RIVER, TERRAIN.MOAT, TERRAIN.WALL, TERRAIN.GATE].includes(stage.grid[unit.row][unit.col]));
    layouts.add(JSON.stringify(placed));
  }
  assert.equal(layouts.size, 8);
});

test('watch choices and five skill slots survive a share code and reach both real commanders', () => {
  const config = { source: 'SEEDED', seed: 'CHOICES-26', preset: 'OPEN', playerGold: 1400, playerProvisions: 650, enemyBudget: 1300,
    hanArmy: 'SPEARS', chuArmy: 'ARCHERS', hanFormation: 'WEDGE', chuFormation: 'CRANE', attackerTemper: 'AGGRESSIVE', enemyTemper: 'CAUTIOUS',
    hanSkills: ['RALLY', 'REST', 'TRIAGE', 'SMOKE', 'VOLLEY'], chuSkills: ['FORTIFY', 'DECOY', 'CHU_SONGS', 'REVEAL', 'FIRE_ATTACK'] };
  const decoded = decodeCustomShareCode(encodeCustomShareCode(config));
  for (const key of ['hanArmy', 'chuArmy', 'hanFormation', 'chuFormation', 'hanSkills', 'chuSkills']) assert.deepEqual(decoded[key], config[key]);
  const scene = buildWatchScenario(decoded);
  const engine = createEngine({ ...scene, hanDeployments: scene.hanDeployments, chuDeployments: scene.chuDeployments });
  assert.deepEqual([...engine.stratagems.selected], config.hanSkills);
  assert.deepEqual([...engine.enemyStratagems.selected], config.chuSkills);
  assert.equal(engine.commanders.HAN.temper, 'AGGRESSIVE');
  assert.equal(engine.commanders.CHU.temper, 'CAUTIOUS');
  assert.ok(scene.hanDeployments.filter((u) => u.type === 'SPEARMEN').length > scene.hanDeployments.filter((u) => u.type === 'ARCHER').length);
  assert.equal(engine.units.filter((u) => u.faction === 'CHU').length, scene.chuDeployments.length);
});

test('all new skill summaries are bilingual and contain at most five words', () => {
  for (const lang of ['en', 'vi']) for (const id of Object.keys(STRATAGEMS)) {
    const short = DICTIONARY[lang][`short.${id}`]; assert.ok(short, `${lang}.${id}`); assert.ok(short.split(/\s+/).length <= 5, `${lang}.${id}`);
    assert.ok(STRATAGEMS[id].cooldown >= STRATAGEMS[id].duration);
  }
});

test('full battle squad clashes resolve in seconds and a direct counter finishes faster', () => {
  const clash = (attacker, defender) => {
    const stage = { id: 'clash', grid: Array.from({ length: 14 }, () => Array(24).fill(TERRAIN.PLAIN)), gates: [], flagPos: { col: 23, row: 13 } };
    for (const row of stage.grid) { row[4] = TERRAIN.WALL; row[19] = TERRAIN.WALL; }
    const han = [{ id: 'striker', type: attacker, col: 8, row: 7 }];
    const chu = [{ id: 'victim', type: defender, col: 9, row: 7 }];
    for (let i = 0; i < 11; i++) { han.push({ id: `h${i}`, type: 'INFANTRY', col: 0, row: i, hasLadder: false }); chu.push({ id: `c${i}`, type: 'INFANTRY', col: 23, row: i, hasLadder: false }); }
    const engine = new BattleEngine({ stage, hanDeployments: han, chuDeployments: chu, seed: 'CLASH', doctrine: { id: 'IRON_WALL' } });
    for (const unit of engine.units) unit.playerOrder = { kind: 'HOLD' };
    const striker = engine.units.find((u) => u.id === 'striker'); const victim = engine.units.find((u) => u.id === 'victim');
    while (engine.tick < 3600 && striker.alive && victim.alive && !striker.routed && !victim.routed) engine.stepTick();
    return { seconds: engine.elapsed, won: !victim.alive || victim.routed, attacker: [striker.hp, striker.maxHp, striker.morale, striker.routed], defender: [victim.hp, victim.maxHp, victim.morale, victim.routed] };
  };
  const neutral = clash('INFANTRY', 'INFANTRY'); const counter = clash('SHOCK_SWORDS', 'HEAVY_SHIELD');
  assert.ok(neutral.seconds < 90, `Neutral clash took ${neutral.seconds}s`);
  assert.ok(counter.won && counter.seconds < 45 && counter.seconds < neutral.seconds * .7, JSON.stringify({ neutral, counter }));
});
