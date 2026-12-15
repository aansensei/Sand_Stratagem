import test from 'node:test';
import assert from 'node:assert/strict';
import { FACTIONS, GRID_COLS, GRID_ROWS, TERRAIN, UNIT_STATS, UNIT_TYPES } from '../js/core/constants.js';
import { CAMPAIGN_STAGES } from '../js/data/campaign.js';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { buildScenario, createEngine } from '../js/sim/scenario.js';

function makeFlatWallStage() {
  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN));
  for (let r = 0; r < GRID_ROWS; r++) {
    grid[r][9] = r === 4 ? TERRAIN.GATE : TERRAIN.WALL;
  }
  return {
    id: 'test_wall',
    nameKey: 'stage.chencang.name',
    subtitleKey: 'stage.chencang.subtitle',
    briefKey: 'stage.chencang.brief',
    playerGold: 300,
    playerProvisions: 150,
    enemyBudget: 300,
    allowedDoctrines: ['IRON_WALL'],
    flagPos: { col: 12, row: 4 },
    grid,
    gates: [{ col: 9, row: 4, maxHp: 380, hp: 380, breached: false }],
  };
}

test('Phase 1 height rule: ground cavalry and infantry cannot melee wall archers, missiles hit with cover', () => {
  const stage = makeFlatWallStage();
  let meleeHitsOnWall = 0;
  let arrowHitsOnWall = 0;
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'han_cav', faction: FACTIONS.HAN, type: UNIT_TYPES.CAVALRY, col: 8, row: 2 },
      { id: 'han_inf', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 8, row: 3, hasLadder: false },
      { id: 'han_arc', faction: FACTIONS.HAN, type: UNIT_TYPES.ARCHER, col: 6, row: 2 },
    ],
    chuDeployments: [
      { id: 'chu_arc', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 9, row: 2 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P1-HEIGHT',
    listeners: {
      hit: ({ defender, isRanged }) => {
        if (engine.getTerrainAt(defender.x, defender.y) === TERRAIN.WALL) {
          if (isRanged) arrowHitsOnWall++;
          else meleeHitsOnWall++;
        }
      },
    },
  });

  const cav = engine.units.find((u) => u.id === 'han_cav');
  const inf = engine.units.find((u) => u.id === 'han_inf');
  cav.x = 8.95;
  inf.x = 8.95;

  for (let i = 0; i < 180; i++) engine.stepTick();

  assert.equal(meleeHitsOnWall, 0);
  assert.ok(arrowHitsOnWall > 0, 'Expected archers to hit wall defenders with missiles');
  assert.notEqual(engine.getTerrainAt(cav.x, cav.y), TERRAIN.WALL);
  assert.notEqual(engine.getTerrainAt(inf.x, inf.y), TERRAIN.WALL);
});

test('Phase 1 wall blocking: melee blows cannot cross a wall or shut gate', () => {
  const stage = makeFlatWallStage();
  let blockedHits = 0;
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'han_inf_wall', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 8, row: 2 },
      { id: 'han_inf_gate', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 8, row: 4 },
    ],
    chuDeployments: [
      { id: 'chu_inf_wall', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 10, row: 2 },
      { id: 'chu_inf_gate', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 10, row: 4 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P1-WALL-BLOCK',
    listeners: {
      hit: ({ attacker, defender, isRanged }) => {
        if (!isRanged && engine.isMeleeBlocked(attacker, defender)) blockedHits++;
      },
    },
  });

  const h1 = engine.units.find((u) => u.id === 'han_inf_wall');
  const c1 = engine.units.find((u) => u.id === 'chu_inf_wall');
  h1.x = 8.98;
  c1.x = 10.01;
  engine.resolveAttack(h1, { kind: 'UNIT', unit: c1, x: c1.x, y: c1.y, dist: 1.03 });
  assert.equal(c1.hp, c1.maxHp, 'Direct resolveAttack across wall must deal zero damage');

  const hg = engine.units.find((u) => u.id === 'han_inf_gate');
  const cg = engine.units.find((u) => u.id === 'chu_inf_gate');
  hg.x = 8.98;
  cg.x = 10.01;
  engine.resolveAttack(hg, { kind: 'UNIT', unit: cg, x: cg.x, y: cg.y, dist: 1.03 });
  assert.equal(cg.hp, cg.maxHp, 'Direct resolveAttack across shut gate must deal zero damage');
  assert.equal(blockedHits, 0);

  // A squad can climb after the spatial buckets were built earlier in the same tick.
  c1.x = 9.5; c1.y = 2.5; c1._isOnWall = false;
  h1.x = 8.5; h1.y = 2.5; h1._isOnWall = false;
  const hp = c1.hp;
  engine.resolveAttack(h1, { kind: 'UNIT', unit: c1, x: c1.x, y: c1.y, dist: 1 });
  assert.equal(c1.hp, hp, 'Stale spatial height must never allow a ground strike onto a parapet');
});

test('Phase 1 routed pathing: routed squads never enter rivers, walls, or shut gates', () => {
  const { stage, doctrine } = buildScenario('feiqiu', 'P1-ROUT-FORD');
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'han_rout', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 8, row: 4 },
      { id: 'han_keep', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 1, row: 0 },
    ],
    chuDeployments: [
      { id: 'chu_anchor', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 11, row: 4 },
    ],
    doctrine,
    seed: 'P1-ROUT-FORD',
  });

  const han = engine.units.find((u) => u.id === 'han_rout');
  assert.equal(han.deathGround, false);
  engine.applyMoraleDamage(han, 500, 9, 4);
  assert.equal(han.routed, true);

  for (let i = 0; i < 400 && !han.fled; i++) {
    engine.stepTick();
    const col = Math.floor(han.x);
    const row = Math.floor(han.y);
    if (col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS) {
      assert.equal(engine.isTilePassable(col, row, han.type), true, `Routed unit entered impassable (${col},${row})`);
    }
  }
  assert.equal(han.fled, true, 'Routed unit should navigate around river via ford and flee off map');

  const jx = buildScenario('jingxing', 'P1-ROUT-JX');
  const jxEngine = new BattleEngine({
    stage: jx.stage,
    hanDeployments: [
      { id: 'han_jx', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 3, row: 4 },
      { id: 'han_dg', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 1, row: 4 },
    ],
    chuDeployments: [
      { id: 'chu_jx', faction: FACTIONS.CHU, type: UNIT_TYPES.ARCHER, col: 11, row: 4 },
    ],
    doctrine: jx.doctrine,
    seed: 'P1-ROUT-JX',
  });
  const jxHan = jxEngine.units.find((u) => u.id === 'han_jx');
  jxEngine.applyMoraleDamage(jxHan, 500, 9, 4);
  assert.equal(jxHan.routed, true);
  for (let i = 0; i < 400 && !jxHan.fled; i++) {
    jxEngine.stepTick();
    const col = Math.floor(jxHan.x);
    const row = Math.floor(jxHan.y);
    if (col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS) {
      assert.equal(jxEngine.isTilePassable(col, row, jxHan.type), true, `Jingxing routed unit entered impassable (${col},${row})`);
    }
  }
  assert.equal(jxHan.fled, true, 'Routed unit backed by full river should flee off passable border');
});

test('Phase 1 gates: skirmish shares sally gate behavior and attackers can rush open gates', () => {
  const stageA = makeFlatWallStage();
  const engineA = new BattleEngine({
    stage: stageA,
    hanDeployments: [
      { id: 'han_inf', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 2, row: 4 },
    ],
    chuDeployments: [
      { id: 'chu_inf', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 11, row: 1 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P1-SKIRMISH-EXIT',
  });

  let gateOpened = false;
  let chuExited = false;
  const chuA = engineA.units.find((u) => u.id === 'chu_inf');
  for (let i = 0; i < 300; i++) {
    engineA.stepTick();
    if (engineA.stage.gates[0].sallyOpenTimer > 0) gateOpened = true;
    if (chuA.x < 9) chuExited = true;
  }

  assert.equal(gateOpened, true, 'Skirmish defender behind wall must walk to gate and open it');
  assert.equal(chuExited, true, 'Skirmish defender must pass through the opened gate');

  const stageB = makeFlatWallStage();
  const engineB = new BattleEngine({
    stage: stageB,
    hanDeployments: [
      { id: 'han_cav', faction: FACTIONS.HAN, type: UNIT_TYPES.CAVALRY, col: 7, row: 4 },
    ],
    chuDeployments: [
      { id: 'chu_inf', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 11, row: 1 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P1-SKIRMISH-RUSH',
  });
  let hanRushedIn = false;
  const hanB = engineB.units.find((u) => u.id === 'han_cav');
  for (let i = 0; i < 300; i++) {
    engineB.stepTick();
    if (hanB.x > 9.2) hanRushedIn = true;
  }
  assert.equal(hanRushedIn, true, 'Fast Han cavalry must be able to force through an open sally gate');
});

test('Phase 1 pathfinding: archers stop cleanly in range instead of grinding against walls', () => {
  const stage = makeFlatWallStage();
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'han_arc', faction: FACTIONS.HAN, type: UNIT_TYPES.ARCHER, col: 4, row: 2 },
    ],
    chuDeployments: [
      { id: 'chu_inf', faction: FACTIONS.CHU, type: UNIT_TYPES.INFANTRY, col: 12, row: 2 },
    ],
    doctrine: { id: 'IRON_WALL' },
    seed: 'P1-ARCHER-PATH',
  });

  const arc = engine.units.find((u) => u.id === 'han_arc');
  let stalledTicks = 0;
  for (let i = 0; i < 240; i++) {
    engine.stepTick();
    const moved = Math.hypot(arc.x - arc.prevX, arc.y - arc.prevY);
    if (arc.isMoving && moved < 0.005) stalledTicks++;
    else stalledTicks = 0;
    assert.ok(stalledTicks < 30, 'Archer must not grind against wall');
  }
});

test('Phase 1 campaign sweep: zero height hits, zero wall hits, zero bad routs, zero stuck squads across 24 battles x 10 seeds', () => {
  let cavWallHits = 0;
  let infWallHits = 0;
  let meleeThroughWall = 0;
  let badRouts = 0;
  let stuckSquads = 0;
  let defendersCameOut = 0;

  for (const st of CAMPAIGN_STAGES) {
    for (let s = 0; s < 10; s++) {
      const seed = `P1-SWEEP-${st.id}-${s}`;
      const { stage, doctrine, chuPlan } = buildScenario(st.id, seed);
      const han = [];
      let gold = st.playerGold;
      const roster = ['INFANTRY', 'INFANTRY', 'ARCHER', 'SIEGE_RAM', 'CAVALRY', 'INFANTRY', 'ARCHER', 'CAVALRY', 'INFANTRY'];
      const costs = { INFANTRY: 32, CAVALRY: 50, ARCHER: 35, SIEGE_RAM: 75 };
      const walkable = [];
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 5; c >= 0; c--) {
          const t = stage.grid[r][c];
          if (t !== TERRAIN.RIVER && t !== TERRAIN.WALL && t !== TERRAIN.GATE) walkable.push([c, r]);
        }
      }
      let idx = 0;
      for (const type of roster) {
        if (gold >= costs[type] && idx < walkable.length) {
          gold -= costs[type];
          const [col, row] = walkable[idx++];
          han.push({ id: `han_${idx}`, faction: FACTIONS.HAN, type, col, row });
        }
      }

      const engine = createEngine({
        stage,
        hanDeployments: han,
        chuDeployments: chuPlan.placements,
        doctrine,
        seed,
        listeners: {
          hit: ({ attacker, defender, isRanged }) => {
            if (!attacker || isRanged) return;
            if (!engine.isOnWall(attacker) && engine.isOnWall(defender)) {
              if (attacker.type === UNIT_TYPES.CAVALRY) cavWallHits++;
              if (attacker.type === UNIT_TYPES.INFANTRY) infWallHits++;
            }
            if (engine.isMeleeBlocked(attacker, defender)) meleeThroughWall++;
          },
        },
      });

      const wallCol = stage.gates.length ? Math.min(...stage.gates.map((g) => g.col)) : 99;
      const tracked = new Map();
      for (const u of engine.units) {
        if (u.faction === FACTIONS.CHU && u.type !== UNIT_TYPES.ARCHER && u.x > wallCol) {
          tracked.set(u.id, { cameOut: false });
        }
      }
      const stuckTicks = new Map();
      const badRouted = new Set();

      while (!engine.finished && engine.tick < 4500) {
        engine.stepTick();
        for (const u of engine.units) {
          if (!u.alive || u.fled) continue;
          if (u.routed) {
            const col = Math.floor(u.x);
            const row = Math.floor(u.y);
            if (col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS) {
              const t = engine.stage.grid[row][col];
              const legalWall = t === TERRAIN.WALL && UNIT_STATS[u.type]?.isFoot;
              if (t === TERRAIN.RIVER || (!legalWall && !engine.isTilePassable(col, row, u.type))) {
                badRouted.add(u.id);
              }
            }
          }
          if (tracked.has(u.id) && u.x < wallCol) tracked.get(u.id).cameOut = true;
          const distMoved = Math.hypot(u.x - u.prevX, u.y - u.prevY);
          if (u.isMoving && distMoved < 0.005) stuckTicks.set(u.id, (stuckTicks.get(u.id) || 0) + 1);
          else stuckTicks.set(u.id, 0);
        }
      }
      for (const v of tracked.values()) if (v.cameOut) defendersCameOut++;
      badRouts += badRouted.size;
      for (const count of stuckTicks.values()) if (count >= 90) stuckSquads++;
    }
  }

  assert.equal(cavWallHits, 0);
  assert.equal(infWallHits, 0);
  assert.equal(meleeThroughWall, 0);
  assert.equal(badRouts, 0);
  assert.equal(stuckSquads, 0);
  assert.ok(defendersCameOut >= 350, `Expected defenders to exit gates, got ${defendersCameOut}`);
});
