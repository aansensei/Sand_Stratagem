// Reserves are existing paid squads held off the field, never newly generated troops.
import { FACTIONS, GRID_COLS, GRID_ROWS, TERRAIN } from '../core/constants.js';

const passable = (stage, col, row) => ![TERRAIN.RIVER, TERRAIN.MOAT, TERRAIN.WALL, TERRAIN.GATE].includes(stage.grid[row]?.[col]);
export function reservePolicy(stage) {
  if (stage.reserveConfig) return { chu: stage.reserveConfig.chu || 0, han: stage.reserveConfig.han || 0 };
  const order = stage.campaign?.order || 0;
  return { chu: order >= 16 ? 2 : 0, han: order >= 21 ? 2 : 0 };
}

export function reserveEntry(stage, faction, row) {
  const candidates = [];
  for (let c = 0; c < 3; c++) for (let r = 0; r < GRID_ROWS; r++) {
    const col = faction === FACTIONS.HAN ? c : GRID_COLS - 1 - c;
    if (passable(stage, col, r)) candidates.push({ col, row: r, score: Math.abs(r - row) + c * 4 });
  }
  candidates.sort((a, b) => a.score - b.score || a.row - b.row);
  return candidates[0] || null;
}

export function prepareReserveOptions(opts) {
  const groups = reservePolicy(opts.stage).han ? (opts.hanReserveGroups || []).slice(0, reservePolicy(opts.stage).han) : [];
  const extra = groups.flatMap((group, i) => group.types.map((type, j) => ({ id: `han_res_${i}_${j}`, type, col: 1, row: 2 + j % 10 })));
  return { ...opts, hanDeployments: [...opts.hanDeployments, ...extra], reserveGroups: groups.map((g, i) => ({ id: i, ids: g.types.map((_, j) => `han_res_${i}_${j}`) })) };
}

export class ReserveController {
  constructor(engine, opts) {
    this.engine = engine;
    this.chu = [];
    this.han = [];
    this.camps = [];
    const policy = reservePolicy(engine.stage);
    if (policy.chu && !opts.noReserveWaves && !engine.stage._isCustomTest) {
      const pool = engine.units.filter((u) => u.faction === FACTIONS.CHU && !u.isCommander && !u.ambushWaiting && u.aiRole !== 'GARRISON_ARCHER').sort((a, b) => b.x - a.x || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const count = Math.min(pool.length, Math.max(2, Math.round(engine.initialCounts.CHU * 0.16)));
      const held = pool.slice(0, count);
      for (let i = 0; i < policy.chu; i++) {
        const units = held.filter((_, j) => j % policy.chu === i);
        if (!units.length) continue;
        const spot = this.entry(FACTIONS.CHU, i ? 10 : 3);
        if (!spot) continue;
        const camp = { id: i, ...spot, hp: 100, maxHp: 100 };
        this.camps.push(camp);
        this.chu.push({ id: i, wave: i + 2, units, triggerSec: i ? 225 : 115, tick: engine.watchMode ? null : (i ? 225 : 115) * 30, camp, warned: false, called: !engine.watchMode });
      }
      const ids = new Set(this.chu.flatMap((g) => g.units.map((u) => u.id)));
      engine.units = engine.units.filter((u) => !ids.has(u.id));
    }
    for (const group of opts.reserveGroups || []) {
      const ids = new Set(group.ids);
      const units = engine.units.filter((u) => ids.has(u.id));
      engine.units = engine.units.filter((u) => !ids.has(u.id));
      this.han.push({ id: group.id, units, tick: null, warned: false, called: false });
    }
    engine._bucketsTick = -1;
    for (const [faction, groups] of [[FACTIONS.HAN, this.han], [FACTIONS.CHU, this.chu]]) {
      const ids = new Set(groups.flatMap((g) => g.units.map((u) => u.id)));
      const col = engine.commandSystem?.column(5, faction);
      if (col) {
        for (const other of engine.commandSystem.columns) if (other.faction === faction) other.unitIds = other.unitIds.filter((id) => !ids.has(id));
        col.unitIds.push(...ids);
        col.initialHp = groups.flatMap((g) => g.units).reduce((total, unit) => total + unit.maxHp, 0);
        for (const group of groups) for (const unit of group.units) unit.columnId = 5;
      }
    }
  }

  entry(faction, row) {
    return reserveEntry(this.engine.stage, faction, row);
  }

  hasPending(faction) { return (faction === FACTIONS.HAN ? this.han : this.chu).some((g) => !g.released && !g.cancelled && g.units.length); }

  callHan(id, row) {
    return this.call(FACTIONS.HAN, id, row);
  }

  call(faction, id, row) {
    const group = (faction === FACTIONS.HAN ? this.han : this.chu).find((g) => g.id === id);
    if (!group || group.called || !Number.isInteger(row) || row < 0 || row >= GRID_ROWS) return false;
    const spot = this.entry(faction, row);
    if (!spot) return false;
    Object.assign(group, { called: true, spot, tick: this.engine.tick + 150, warned: true });
    this.engine.emitEvent('reserveWarning', { faction, group: id, ...spot, seconds: 5 });
    return true;
  }

  blocked(group) {
    const gate = this.engine.stage.gates.slice().sort((a, b) => b.col - a.col)[0];
    return gate && this.engine.units.some((u) => u.alive && !u.routed && u.faction === FACTIONS.HAN && Math.hypot(u.x - gate.col - 0.5, u.y - gate.row - 0.5) < 1.8);
  }

  release(group, faction) {
    const e = this.engine;
    if (group.released || group.cancelled || group.tick === null || e.tick < group.tick) return false;
    const spot = group.spot || group.camp;
    if (!spot) return false;
    if (faction === FACTIONS.CHU && this.blocked(group)) { group.tick = e.tick + 30; group.delayed = true; return false; }
    for (const [i, u] of group.units.entries()) {
      const at = this.entry(faction, Math.max(0, Math.min(GRID_ROWS - 1, spot.row + i % 3 - 1)));
      if (!at) return false;
      Object.assign(u, { x: at.col + 0.5, y: at.row + 0.5, prevX: at.col + 0.5, prevY: at.row + 0.5, aiRole: faction === FACTIONS.CHU ? 'RESERVE' : u.aiRole, reserveTriggered: true, maxChase: 12 });
      e.units.push(u);
    }
    group.released = true;
    e._bucketsTick = -1;
    e.emitEvent('banner', { key: faction === FACTIONS.HAN ? 'reserve.han_arrived' : 'reserve.chu_arrived', faction, kind: 'RESERVE' });
    return true;
  }

  releaseNextChu() {
    const next = this.chu.find((g) => !g.released && !g.cancelled);
    return Boolean(next && this.release(next, FACTIONS.CHU));
  }

  step() {
    const e = this.engine;
    for (const group of this.chu) {
      if (group.released || group.cancelled) continue;
      const camp = group.camp;
      const burning = e.stratagems.fireZones.some((f) => Math.hypot(f.x - camp.col - 0.5, f.y - camp.row - 0.5) <= f.radius) || e.activeFires.some((f) => Math.hypot(f.col - camp.col, f.row - camp.row) <= 1.5);
      if (burning) camp.hp = Math.max(0, camp.hp - 14 * e.fixedDt);
      if (!camp.hp) { group.cancelled = true; e.emitEvent('banner', { key: 'reserve.camp_burned', faction: FACTIONS.HAN }); continue; }
      if (group.tick === null) continue;
      if (!group.warned && e.tick >= group.tick - 150) {
        group.warned = true;
        e.emitEvent('reserveWarning', { faction: FACTIONS.CHU, group: group.id, col: camp.col, row: camp.row, seconds: 5 });
      }
      this.release(group, FACTIONS.CHU);
    }
    for (const group of this.han) if (group.called) this.release(group, FACTIONS.HAN);
  }

  status() {
    const pending = (groups) => groups.filter((g) => !g.released && !g.cancelled).length;
    return { han: pending(this.han), chu: pending(this.chu), hanSide: 'WEST', chuSide: 'EAST' };
  }
}
