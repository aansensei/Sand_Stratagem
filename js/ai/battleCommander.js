// Both watch commanders perceive through their own squads and issue the public player orders.
import { FACTIONS, TERRAIN, UNIT_STATS, GRID_COLS, GRID_ROWS } from '../core/constants.js';
import { SeededRNG } from '../core/rng.js';

const active = (u) => u.alive && !u.routed && !u.fled && !u.isSiegeTrain;
const point = (x, y) => ({ kind: 'TILE', x, y });
const step = (target, stance = 'STEADY', trigger = 'IMMEDIATE', seconds = 0) => ({ target, stance, trigger: { kind: trigger, seconds } });
const center = (units) => units.length ? { x: units.reduce((n, u) => n + u.x, 0) / units.length, y: units.reduce((n, u) => n + u.y, 0) / units.length } : { x: 12, y: 7 };

export class BattleCommander {
  constructor(engine, faction, { temper = 'BALANCED' } = {}) {
    this.engine = engine; this.faction = faction; this.temper = temper;
    this.enemy = faction === FACTIONS.HAN ? FACTIONS.CHU : FACTIONS.HAN;
    this.rng = new SeededRNG(`${engine.rng.seedString}:${faction}:${temper}:commander`);
    this.flankRow = this.rng.next() < .5 ? 1.5 : GRID_ROWS - 1.5;
    this.signatures = new Map(); this.positions = new Map(); this.patrol = new Set(); this.history = [];
    this.lastActiveTick = 0; this.maxIdleTicks = 0; this.thought = { plan: 'SCOUT', reason: 'KNOW_TERRAIN' };
  }

  observe() {
    this.own = this.engine.units.filter((u) => u.faction === this.faction && active(u));
    this.seen = this.engine.units.filter((u) => u.faction !== this.faction && active(u) && this.engine.ambushSystem.canSee(this.faction, u));
    let moving = false;
    for (const u of this.own) {
      const old = this.positions.get(u.id);
      if (!old || Math.hypot(u.x - old.x, u.y - old.y) > .04 || u.lastStrikeTick >= this.engine.tick - 30) moving = true;
      this.positions.set(u.id, { x: u.x, y: u.y });
    }
    if (moving || !this.own.length || this.own.every((u) => u.ambushWaiting)) this.lastActiveTick = this.engine.tick;
    this.maxIdleTicks = Math.max(this.maxIdleTicks, this.engine.tick - this.lastActiveTick);
  }

  safePoint(x, y, type = 'INFANTRY') {
    const choices = [];
    for (let row = 0; row < GRID_ROWS; row++) for (let col = 0; col < GRID_COLS; col++) {
      if (!this.engine.isTilePassable(col, row, type, this.faction)) continue;
      choices.push({ x: col + .5, y: row + .5, score: Math.hypot(col + .5 - x, row + .5 - y) });
    }
    choices.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
    return point(choices[0]?.x ?? .5, choices[0]?.y ?? .5);
  }

  plan(id, steps) {
    const col = this.engine.commandSystem.column(id, this.faction); if (!col) return;
    const signature = JSON.stringify(steps);
    if (this.signatures.get(id) === signature) return;
    this.signatures.set(id, signature);
    Object.assign(col, { steps, cursor: 0, started: false, stepTick: this.engine.tick, completedTick: this.engine.tick });
    const ids = this.own.filter((u) => col.unitIds.includes(u.id) && !u.ambushWaiting && u.withdrawal?.kind !== 'FEIGNED_RETREAT').map((u) => u.id);
    if (ids.length) this.engine.issueOrder(ids, { kind: 'RESUME', faction: this.faction });
  }

  think(plan, reason) {
    if (this.thought.plan !== plan || this.thought.reason !== reason) this.history.push({ tick: this.engine.tick, plan, reason });
    if (this.history.length > 60) this.history.shift();
    this.thought = { plan, reason };
  }

  chooseGate() {
    const gates = this.engine.stage.gates.filter((g) => !g.breached);
    if (!gates.length) return null;
    const front = center(this.own.filter((u) => !UNIT_STATS[u.type].isRanged));
    const scored = gates.map((gate) => ({ gate, score: gate.hp / gate.maxHp * 3 + Math.hypot(front.x - gate.col - .5, front.y - gate.row - .5) * .25 + this.seen.filter((u) => Math.hypot(u.x - gate.col - .5, u.y - gate.row - .5) < 3).length }));
    scored.sort((a, b) => a.score - b.score || a.gate.col - b.gate.col || a.gate.row - b.gate.row);
    const previous = scored.find((s) => s.gate === this.breachGate);
    if (!previous || previous.score > scored[0].score + 2) this.breachGate = scored[0].gate;
    return this.breachGate;
  }

  attack() {
    const e = this.engine; const gate = this.chooseGate(); const objective = e.objective;
    let destination = point(e.stage.flagPos.col + .5, e.stage.flagPos.row + .5);
    if (objective.type === 'HOLD_POINT') destination = point(objective.holdPoint.col + .5, objective.holdPoint.row + .5);
    if (objective.type === 'ESCORT_TRAIN') destination = point(objective.targetPos.col + .5, objective.targetPos.row + .5);
    if (objective.type === 'BURN_GRANARIES') {
      const granary = e.granaries.find((g) => !g.burned); if (granary) destination = point(granary.col + .5, granary.row + .5);
    }
    const commander = this.seen.find((u) => u.isCommander);
    if (objective.type === 'KILL_COMMANDER' && commander) destination = { kind: 'COMMANDER', x: commander.x, y: commander.y };
    if (objective.type === 'SURVIVE_RELIEF') {
      this.think('HOLD', 'WAIT_RELIEF');
      const home = this.safePoint(5.5, 7.5);
      this.plan(1, [step(home, 'CAUTIOUS')]); this.plan(3, [step({ kind: 'COLUMN', columnId: 1 })]);
      this.plan(4, [step(this.safePoint(2.5, 7.5), 'CAUTIOUS')]); this.plan(5, [step(home, 'STEADY')]); return;
    }
    if (gate) {
      const target = { kind: 'GATE', x: gate.col + .5, y: gate.row + .5 };
      const front = this.safePoint(gate.col - 1.5, gate.row + .5);
      this.think(e.elapsed < 12 ? 'SCOUT' : 'BREACH', e.elapsed < 12 ? 'KNOW_TERRAIN' : 'WEAK_GATE');
      this.plan(1, [step(front, this.temper === 'CAUTIOUS' ? 'CAUTIOUS' : 'STEADY'), step(target, this.temper === 'AGGRESSIVE' ? 'CHARGE' : 'STEADY'), step(destination)]);
      this.plan(4, [step(target), step(destination)]);
      const probe = this.safePoint(gate.col - 2.5, this.flankRow, 'CAVALRY');
      const fallback = this.safePoint(Math.max(3.5, gate.col - 5), gate.row + .5, 'CAVALRY');
      this.plan(2, this.temper === 'CAUTIOUS' ? [step(probe, 'CAUTIOUS'), step(fallback, 'STEADY', 'DELAY', 6), step(destination)] : [step(probe), step(target, 'CHARGE'), step(destination)]);
    } else {
      this.think('STORM', objective.type === 'KILL_COMMANDER' ? 'FIND_COMMANDER' : 'TAKE_OBJECTIVE');
      this.plan(1, [step(destination, this.temper === 'AGGRESSIVE' ? 'CHARGE' : 'STEADY')]);
      this.plan(2, [step(this.safePoint(destination.x - 2, this.flankRow, 'CAVALRY')), step(destination, 'CHARGE')]);
      this.plan(4, [step(destination)]);
    }
    const engines = this.own.some((u) => UNIT_STATS[u.type].isEngine);
    this.plan(3, [step({ kind: 'COLUMN', columnId: engines ? 4 : 1 })]);
    this.plan(5, [step(gate ? { kind: 'GATE', x: gate.col + .5, y: gate.row + .5 } : destination, this.temper === 'AGGRESSIVE' ? 'CHARGE' : 'STEADY')]);
  }

  defend() {
    const e = this.engine; const gates = e.stage.gates; const homeGate = gates.filter((g) => !g.breached).sort((a, b) => a.col - b.col || a.row - b.row)[0];
    const flag = point(e.stage.flagPos.col + .5, e.stage.flagPos.row + .5);
    const flagThreat = this.seen.filter((u) => Math.hypot(u.x - flag.x, u.y - flag.y) < 4);
    const unguarded = this.seen.filter((u) => UNIT_STATS[u.type].isRanged && this.seen.filter((other) => !UNIT_STATS[other.type].isRanged && Math.hypot(u.x - other.x, u.y - other.y) < 3).length < 2);
    if (flagThreat.length || gates.length && gates.every((g) => g.breached)) {
      this.think('FALLBACK', 'KEEP_THREAT');
      this.plan(1, [step(flag, 'STEADY')]); this.plan(2, [step(flag, 'CHARGE')]); this.plan(3, [step({ kind: 'COLUMN', columnId: 1 })]);
    } else if (unguarded.length && (this.temper !== 'CAUTIOUS' || this.seen.length < this.own.length * .7)) {
      const victim = unguarded.slice().sort((a, b) => Number(Boolean(UNIT_STATS[b.type].isArtillery)) - Number(Boolean(UNIT_STATS[a.type].isArtillery)))[0];
      const target = UNIT_STATS[victim.type].isEngine ? { kind: 'ENGINE', x: victim.x, y: victim.y } : point(victim.x, victim.y);
      this.think(this.temper === 'AGGRESSIVE' ? 'SALLY' : 'FLANK', 'ENGINES_EXPOSED');
      this.plan(2, [step(this.safePoint(victim.x + 2, this.flankRow, 'CAVALRY')), step(target, 'CHARGE')]);
      this.plan(1, [step(this.safePoint(homeGate ? homeGate.col + 1.5 : flag.x - 2, homeGate ? homeGate.row + .5 : flag.y))]);
      this.plan(3, [step({ kind: 'COLUMN', columnId: 1 })]);
    } else {
      this.think('HOLD', this.seen.length ? 'FRONT_PRESSURE' : 'KNOW_TERRAIN');
      const hold = this.safePoint(homeGate ? homeGate.col + 1.5 : flag.x - 2, homeGate ? homeGate.row + .5 : flag.y);
      this.plan(1, [step(hold, 'STEADY')]);
      this.plan(2, [step(this.safePoint(hold.x + 1, this.flankRow, 'CAVALRY'), 'CAUTIOUS')]);
      this.plan(3, [step({ kind: 'COLUMN', columnId: 1 })]);
    }
    this.plan(4, [step(this.safePoint(flag.x - 1.5, flag.y), 'CAUTIOUS')]);
    this.plan(5, [step(this.safePoint(homeGate ? homeGate.col + 1.5 : flag.x, homeGate ? homeGate.row + .5 : flag.y), 'STEADY')]);
  }

  reserves() {
    const groups = this.faction === FACTIONS.HAN ? this.engine.reserves.han : this.engine.reserves.chu;
    const committed = groups.filter((g) => g.called || g.released).length;
    const underPressure = this.seen.length > this.own.length * .65 || this.own.length < this.engine.initialCounts[this.faction] * .65;
    if (this.engine.elapsed < (!this.own.length ? 0 : committed ? 125 : underPressure ? 30 : 65)) return;
    const next = groups.find((g) => !g.called && !g.released && !g.cancelled);
    if (next) {
      const target = this.chooseGate();
      this.engine.callFactionReserve(this.faction, next.id, target?.row ?? this.engine.stage.flagPos.row);
      this.history.push({ tick: this.engine.tick, plan: 'RESERVE', reason: 'FRONT_PRESSURE' });
    }
  }

  stratagems() {
    const e = this.engine; const manager = e.getFactionStratagems(this.faction); if (!manager || e.tick % 150) return;
    const injured = this.own.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    const cluster = this.seen.slice().sort((a, b) => this.seen.filter((u) => Math.hypot(u.x - b.x, u.y - b.y) < 2.6).length - this.seen.filter((u) => Math.hypot(u.x - a.x, u.y - a.y) < 2.6).length)[0];
    for (const id of manager.selected) {
      if (!manager.canUse(id, e)) continue;
      let target = null; let ready = false;
      if (id === 'FIRE_ATTACK') {
        const camp = this.faction === FACTIONS.HAN && e.reserves.chu.find((g) => !g.cancelled && !g.released && g.camp.hp > 0)?.camp;
        const ownGranary = this.faction === FACTIONS.CHU && cluster && e.granaries.some((g) => !g.burned && Math.hypot(g.col + .5 - cluster.x, g.row + .5 - cluster.y) <= 3.1);
        if (!ownGranary && !e.weather.active.some((w) => w.kind === 'RAIN') && (camp || cluster && this.seen.length >= 2)) { target = camp ? { x: camp.col + .5, y: camp.row + .5 } : cluster; ready = true; }
      } else if (id === 'VOLLEY' || id === 'CHU_SONGS') { target = cluster; ready = Boolean(cluster && (id === 'VOLLEY' ? this.seen.length >= 2 : this.seen.some((u) => u.morale < u.maxMorale * .65 || u.hp < u.maxHp * .65))); }
      else if (id === 'TRIAGE' || id === 'SMOKE') { target = injured; ready = Boolean(injured && injured.hp < injured.maxHp * .55 && this.seen.length); }
      else if (id === 'RALLY') { target = this.own.find((u) => u.morale < u.maxMorale * .55); ready = Boolean(target); }
      else if (id === 'REST') { target = this.own.find((u) => u.stamina < 25); ready = Boolean(target); }
      else if (id === 'RESUPPLY') { target = this.own.find((u) => u.ammo !== null && u.ammo <= 3); ready = Boolean(target); }
      else if (id === 'FORTIFY') { target = center(this.own.filter((u) => this.seen.some((v) => Math.hypot(u.x - v.x, u.y - v.y) < 3))); ready = this.own.some((u) => this.seen.some((v) => Math.hypot(u.x - v.x, u.y - v.y) < 3)); }
      else if (id === 'NIGHT_RAID' || id === 'FEIGNED_RETREAT') ready = e.elapsed > 15 && this.seen.length >= 2;
      else if (id === 'AMBUSH') ready = this.own.some((u) => u.ambushHidden && this.seen.some((v) => Math.hypot(u.x - v.x, u.y - v.y) < 4.5));
      else if (id === 'DECOY' && cluster) { target = this.safePoint(cluster.x + (this.faction === FACTIONS.HAN ? -1.5 : 1.5), cluster.y + 1.5); ready = this.seen.length >= 2; }
      else if (id === 'SABOTAGE' && this.faction === FACTIONS.HAN) { const gate = e.stage.gates.find((g) => !g.breached && this.own.some((u) => Math.hypot(u.x - g.col - .5, u.y - g.row - .5) <= 2.5)); if (gate) { target = { x: gate.col + .5, y: gate.row + .5 }; ready = true; } }
      else if (id === 'CUT_WATER') { const moat = [...e.moats.values()].find((m) => !m.bridged && this.own.some((u) => Math.hypot(u.x - m.col - .5, u.y - m.row - .5) < 3)); if (moat) { target = { x: moat.col + .5, y: moat.row + .5 }; ready = true; } }
      else if (id === 'REVEAL') { const hint = e.ambushSystem.hints.find((h) => { const spot = e.ambushSystem.spots.find((s) => s.id === h.spotId); return spot && this.own.some((u) => Math.hypot(u.x - spot.col - .5, u.y - spot.row - .5) < 6); }); if (hint) { const spot = e.ambushSystem.spots.find((s) => s.id === hint.spotId); target = { x: spot.col + .5, y: spot.row + .5 }; ready = true; } }
      if (ready && e.activateFactionStratagem(this.faction, id, target ? { x: target.x, y: target.y } : null)) break;
    }
  }

  preventIdle() {
    const e = this.engine;
    for (const id of this.patrol) {
      const unit = this.own.find((u) => u.id === id);
      if (!unit || unit.playerOrder?.kind !== 'MOVE') { if (unit) e.issueOrder([id], { kind: 'RESUME', faction: this.faction }); this.patrol.delete(id); }
    }
    if (e.tick - this.lastActiveTick < 450 || !this.own.length || this.own.every((u) => u.ambushWaiting)) return;
    e._ensureConnectivity();
    for (const u of this.own.filter((unit) => !unit.ambushWaiting && !unit.dockedWall)) {
      const index = Math.floor(u.y) * GRID_COLS + Math.floor(u.x);
      const comp = e.isOnWall(u) ? e._compWall : this.faction === FACTIONS.CHU ? e._compChu : UNIT_STATS[u.type].isFoot ? e._compClimb : e._compOpen;
      const candidates = [];
      for (let row = 0; row < GRID_ROWS; row++) for (let col = 0; col < GRID_COLS; col++) {
        const distance = Math.hypot(u.x - col - .5, u.y - row - .5);
        if (distance < .8 || comp[index] < 0 || comp[row * GRID_COLS + col] !== comp[index] || !e.isTilePassable(col, row, u.type, this.faction)) continue;
        candidates.push({ x: col + .5, y: row + .5, distance });
      }
      candidates.sort((a, b) => a.distance - b.distance || a.y - b.y);
      if (candidates[0]) { e.issueOrder([u.id], { kind: 'MOVE', faction: this.faction, x: candidates[0].x, y: candidates[0].y }); this.patrol.add(u.id); return; }
    }
  }

  act() {
    if (!this.own.length) { this.reserves(); return; }
    if (this.faction === FACTIONS.HAN) this.attack(); else this.defend();
    for (const u of this.own.filter((unit) => unit.ambushWaiting)) if (this.seen.some((enemy) => Math.hypot(enemy.x - u.x, enemy.y - u.y) < 4.5) || this.faction === FACTIONS.HAN && this.engine.elapsed > 18) this.engine.signalColumn(u.columnId || 1, this.faction);
    this.reserves(); this.stratagems(); this.preventIdle();
  }
}

export class CommanderDuel {
  constructor(engine, configs) {
    this.engine = engine; this.HAN = new BattleCommander(engine, FACTIONS.HAN, configs.HAN); this.CHU = new BattleCommander(engine, FACTIONS.CHU, configs.CHU); this.log = [];
    const listener = engine.listeners.stratagem;
    engine.listeners.stratagem = (event) => { this.log.push({ tick: engine.tick, faction: event.faction || FACTIONS.HAN, id: event.id }); listener?.(event); };
  }
  step() {
    if (this.engine.tick % 30) return;
    this.HAN.observe(); this.CHU.observe();
    const order = (this.engine.tick / 30) % 2 ? [this.CHU, this.HAN] : [this.HAN, this.CHU];
    for (const commander of order) commander.act();
  }
}
