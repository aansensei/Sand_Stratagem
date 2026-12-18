// Finds squads that neither move nor strike for long stretches while their army fights, and why

const root = new URL('../', import.meta.url).href;
const { FACTIONS, UNIT_STATS } = await import(root + 'js/core/constants.js');
const { buildScenario, createEngine } = await import(root + 'js/sim/scenario.js');
const { draftArmy, placeFormation } = await import(root + 'js/data/armyPresets.js');
const { UNIT_ORDER } = await import(root + 'js/core/constants.js');
const { buildWatchScenario } = await import(root + 'js/ai/watchBattle.js');

const live = (u) => u.alive && !u.routed && !u.fled && !u.dockedWall;

function run(name, engine) {
  const lastMove = new Map(), lastPos = new Map(), lastHurt = new Map();
  const tally = {}, sample = {};
  let idle = 0, total = 0;
  const streaks = new Map(); let longest = 0, longestUnexplained = 0;
  engine.listeners.hit = (e) => { if (e.defender?.id != null) lastHurt.set(e.defender.id, engine.tick); };
  const select = engine.selectTarget.bind(engine);
  const seen = new Map();
  let current = null; const move = new Map();
  engine.selectTarget = (u) => { current = u.id; move.delete(u.id); const t = select(u); seen.set(u.id, t); return t; };
  const way = engine.findNextWaypoint.bind(engine);
  engine.findNextWaypoint = (x, y, tx, ty, ...rest) => { const wp = way(x, y, tx, ty, ...rest); move.set(current, { step: wp ? Math.hypot(wp.x - x, wp.y - y) : -1, yield: 0 }); return wp; };
  const yieldAt = engine._shouldYieldAtChokepoint.bind(engine);
  engine._shouldYieldAtChokepoint = (u, ...rest) => { const level = yieldAt(u, ...rest); const m = move.get(u.id); if (m) m.yield = level; return level; };
  while (!engine.finished && engine.tick < 14400) {
    engine.stepTick();
    for (const u of engine.units) {
      if (!live(u)) continue;
      const p = lastPos.get(u.id);
      if (!p || Math.hypot(u.x - p.x, u.y - p.y) > 0.5) { lastPos.set(u.id, { x: u.x, y: u.y }); lastMove.set(u.id, engine.tick); }
    }
    if (engine.tick % 30) continue;
    const alive = engine.units.filter(live);
    const idleIds = new Set();
    for (const u of alive) {
      total++;
      if (engine.tick - (lastMove.get(u.id) ?? 0) < 150) continue;
      if (engine.tick - (u.lastStrikeTick ?? -999) < 150) continue;
      const fighting = alive.some((a) => a !== u && a.faction === u.faction && engine.tick - (lastHurt.get(a.id) ?? -999) < 90);
      if (!fighting) continue;
      idle++;
      idleIds.add(u.id);
      const streak = (streaks.get(u.id) || 0) + 1;
      streaks.set(u.id, streak);
      if (streak > longest) longest = streak;
      const roleHold = u.ambushWaiting || UNIT_STATS[u.type].isRanged && engine.isOnWall(u) || u.playerOrder?.kind === 'HOLD' && !u.playerOrder.arrived && !u.playerOrder.waiting && u.manualOverride;
      if (!roleHold) longestUnexplained = Math.max(longestUnexplained, streak);
      const t = seen.get(u.id);
      const foes = alive.filter((e) => e.faction !== u.faction && !e.concealed);
      const near = Math.min(99, ...foes.map((e) => Math.hypot(e.x - u.x, e.y - u.y)));
      const melee = !UNIT_STATS[u.type].isRanged;
      const reachable = foes.filter((e) => !melee || engine.canUnitReach(u, e.x, e.y, u.faction === FACTIONS.CHU)).length;
      const order = u.playerOrder ? u.playerOrder.kind + (u.playerOrder.arrived ? '(arrived)' : '') : u.tacticalOrder ? 'plan ' + u.tacticalOrder.kind : 'free';
      const target = t === undefined ? 'not asked' : t === null ? 'none' : t.kind + (t.kind === 'UNIT' ? (t.dist > engine.getUnitEffectiveRange(u) ? ' out of range' : ' in range') : '');
      const m = move.get(u.id);
      const stuck = t?.kind === 'UNIT' && t.dist > engine.getUnitEffectiveRange(u) ? (!m ? 'movement never tried' : m.step < 0 ? 'no path' : m.step <= 0.02 ? 'path says already there' : m.yield === 2 ? 'yielding at chokepoint' : 'walking but blocked') : '';
      const why = [stuck, u.faction, order, 'target ' + target, u.holdFire ? 'holdFire' : '', u.ambushWaiting ? 'ambush' : '', u.aiRole || '', reachable ? '' : 'NO REACHABLE FOE', u.orderReason || ''].filter(Boolean).join(' | ');
      tally[why] = (tally[why] || 0) + 1;
      sample[why] ||= `${u.type} manual=${u.manualOverride} plan=${JSON.stringify(u.tacticalOrder)} at ${u.x.toFixed(1)},${u.y.toFixed(1)} t=${(engine.tick / 30).toFixed(0)}s nearest foe ${near.toFixed(1)}`;
    }
    for (const id of streaks.keys()) if (!idleIds.has(id)) streaks.delete(id);
  }
  console.log('Longest idle streak:', longest, 'seconds; without role reason:', longestUnexplained);
  console.log(`\n=== ${name}: idle ${idle} of ${total} squad seconds (${(100 * idle / total).toFixed(1)}%), ${(engine.tick / 30).toFixed(0)}s`);
  for (const [why, n] of Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(String(n).padStart(5), why, '  e.g.', sample[why]);
}

for (const seed of ['SK-1', 'SK-2', 'SK-3']) {
  const { stage, doctrine, chuPlan } = buildScenario('skirmish', seed);
  const counts = draftArmy(stage.playerGold, stage.playerProvisions, undefined, 'BALANCED');
  const units = [];
  for (const type of UNIT_ORDER) for (let i = 0; i < (counts[type] || 0); i++) units.push({ id: 'h' + units.length, faction: FACTIONS.HAN, type, col: 0, row: 0 });
  run('sand table ' + seed, createEngine({ stage, doctrine, seed, hanDeployments: placeFormation(stage, units, 'LINE', 'HAN'), chuDeployments: chuPlan.placements }));
}
for (const [a, b, seed] of [['BALANCED', 'BALANCED', 'W-1'], ['AGGRESSIVE', 'CAUTIOUS', 'W-2'], ['SENSEI', 'BALANCED', 'W-3']]) {
  const scene = buildWatchScenario({ attackerTemper: a, enemyTemper: b }, seed);
  run(`watch ${a} vs ${b}`, createEngine(scene));
}
