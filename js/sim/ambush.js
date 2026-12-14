// Marked cover has finite capacity and is revealed by motion, attacks, scouts and fire.
import { FACTIONS, GRID_COLS, GRID_ROWS, TERRAIN, UNIT_STATS } from '../core/constants.js';
import { SeededRNG, hashSeedString } from '../core/rng.js';

export const AMBUSH_KINDS = ['TALL_GRASS', 'FOREST_EDGE', 'RAVINE', 'REEDS', 'HILL_COVER', 'RUINS'];
export function hasLineOfSight(stage, x1, y1, x2, y2) {
  const steps = Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) * 2);
  let previous = '';
  for (let i = 1; i < steps; i++) {
    const col = Math.floor(x1 + (x2 - x1) * i / steps); const row = Math.floor(y1 + (y2 - y1) * i / steps);
    const key = `${col},${row}`; if (key === previous || (col === Math.floor(x1) && row === Math.floor(y1))) continue;
    previous = key;
    if (col === Math.floor(x2) && row === Math.floor(y2)) break;
    if ([TERRAIN.WALL, TERRAIN.HILL, TERRAIN.FOREST].includes(stage.grid[row]?.[col])) return false;
  }
  return true;
}

export function visibleFromSpot(stage, spot) {
  const cells = [];
  for (let row = 0; row < GRID_ROWS; row++) for (let col = 0; col < GRID_COLS; col++) if (Math.hypot(col - spot.col, row - spot.row) <= spot.sight && hasLineOfSight(stage, spot.col + .5, spot.row + .5, col + .5, row + .5)) cells.push({ col, row });
  return cells;
}
export function buildAmbushSpots(stage, seed) {
  const rng = new SeededRNG(`${seed}:${stage.id}:ambush`);
  const groups = Object.fromEntries(AMBUSH_KINDS.map((kind) => [kind, []]));
  for (let row = 1; row < GRID_ROWS - 1; row++) for (let col = 1; col < GRID_COLS - 1; col++) {
    const tile = stage.grid[row][col]; const pos = { col, row };
    if (tile === TERRAIN.FOREST) groups.FOREST_EDGE.push(pos);
    if (tile === TERRAIN.HILL) { groups.HILL_COVER.push(pos); groups.RAVINE.push(pos); }
    if (tile === TERRAIN.FORD) groups.REEDS.push(pos);
    if (tile === TERRAIN.PLAIN) { groups.TALL_GRASS.push(pos); groups.RUINS.push(pos); }
  }
  const spots = []; const occupied = new Set();
  for (const kind of AMBUSH_KINDS) for (const east of [false, true]) {
    const pool = groups[kind].filter((p) => (p.col >= GRID_COLS / 2) === east && !occupied.has(`${p.col},${p.row}`));
    const pos = rng.pick(pool); if (!pos) continue;
    occupied.add(`${pos.col},${pos.row}`);
    spots.push({ id: `${kind}_${east ? 'E' : 'W'}`, kind, ...pos, capacity: kind === 'RUINS' ? 2 : 3, sight: kind === 'RAVINE' || kind === 'RUINS' ? 4.5 : 6, radius: 1.25 });
  }
  return spots;
}

export function placeDefenderAmbushes(stage, placements) {
  const occupied = new Set(placements.map((p) => `${p.col},${p.row}`));
  const candidates = placements.filter((p) => !UNIT_STATS[p.type].isEngine && !UNIT_STATS[p.type].isGeneral && p.concealedInPrep);
  let index = 0;
  for (const spot of stage.ambushSpots.filter((s) => s.col >= GRID_COLS * .55)) {
    let remaining = spot.capacity;
    for (const [dc, dr] of [[0, 0], [0, -1], [0, 1]]) {
      if (index >= Math.min(6, candidates.length)) return;
      const unit = candidates[index]; const cost = UNIT_STATS[unit.type].isMounted ? 2 : 1;
      const col = spot.col + dc; const row = spot.row + dr;
      if (cost > remaining || occupied.has(`${col},${row}`) || [TERRAIN.RIVER, TERRAIN.WALL, TERRAIN.GATE, TERRAIN.MOAT].includes(stage.grid[row]?.[col])) continue;
      occupied.delete(`${unit.col},${unit.row}`);
      Object.assign(unit, { col, row, ambushSpotId: spot.id, concealedInPrep: true }); occupied.add(`${col},${row}`);
      remaining -= cost; index++;
    }
  }
}

export class AmbushSystem {
  constructor(engine) { this.engine = engine; this.spots = engine.stage.ambushSpots || []; this.hints = []; this.visibility = new Map(); this.visibilityTick = -1; }
  spotAt(x, y) {
    if ([TERRAIN.WALL, TERRAIN.GATE, TERRAIN.RIVER, TERRAIN.MOAT].includes(this.engine.getTerrainAt(x, y))) return null;
    return this.spots.find((s) => Math.hypot(s.col + .5 - x, s.row + .5 - y) <= s.radius);
  }
  assignDefenders(placements) {
    this.assignFaction(FACTIONS.CHU, placements);
  }
  assignFaction(faction, placements) {
    for (const p of placements) {
      const u = this.engine.units.find((other) => other.id === p.id && other.faction === faction);
      if (u && p.ambushSpotId && this.spots.some((s) => s.id === p.ambushSpotId)) Object.assign(u, { aiRole: 'AMBUSH_RESERVE', ambushWaiting: true, ambushSprung: false, maxChase: 5 });
    }
  }

  canSee(faction, target) {
    if (target.faction === faction) return true;
    if (target.concealed) return false;
    if (this.visibilityTick !== this.engine.tick) { this.visibilityTick = this.engine.tick; this.visibility.clear(); }
    if (!this.visibility.has(faction)) {
      const seen = new Set(); const observers = this.engine.units.filter((u) => u.faction === faction && u.alive && !u.routed);
      for (const other of this.engine.units) if (other.faction !== faction && !other.concealed && observers.some((u) => Math.hypot(u.x - other.x, u.y - other.y) <= (u.type === 'HORSE_ARCHER' ? 10 : this.spotAt(u.x, u.y)?.sight || 8) && hasLineOfSight(this.engine.stage, u.x, u.y, other.x, other.y))) seen.add(other.id);
      this.visibility.set(faction, seen);
    }
    return this.visibility.get(faction).has(target.id);
  }

  exposed(u, reason) {
    const wasHidden = u.ambushHidden;
    u.ambushHidden = false; u.concealed = false; u.exposedUntil = this.engine.tick + 90;
    if (wasHidden && reason === 'SCOUT') { u.orderReason = 'ambush.discovered'; this.engine.emitCallout('ambush.discovered', u.x, u.y - .4, '#b83025'); }
  }

  releaseUnits(units, advance = false) {
    const e = this.engine;
    for (const u of units) {
      if (!u.ambushWaiting) continue;
      const nearby = e.units.filter((v) => v.alive && !v.routed && v.faction !== u.faction && !v.concealed && Math.hypot(v.x - u.x, v.y - u.y) <= 4.5).sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y));
      if (u.ambushHidden && nearby.length) { u.ambushShockReady = true; u.ambushStrikeReady = true; u.ambushBuffTimer = 3; e.emitCallout('ambush.spring', u.x, u.y - .4, '#b8902f'); }
      this.exposed(u, 'SIGNAL'); u.ambushWaiting = false; u.holdFire = false; u.playerOrder = null;
      if (advance) u.tacticalOrder = { kind: 'ATTACK_MOVE', x: nearby[0]?.x ?? e.stage.flagPos.col + .5, y: nearby[0]?.y ?? e.stage.flagPos.row + .5 };
    }
  }

  signal(column) { if (column) this.releaseUnits(this.engine.units.filter((u) => u.faction === column.faction && column.unitIds.includes(u.id)), true); }
  flare(faction, point, radius) {
    for (const column of this.engine.commandSystem.columns) if (column.faction === faction && this.engine.commandSystem.members(column).some((u) => Math.hypot(u.x - point.x, u.y - point.y) <= radius)) {
      this.engine.commandSystem.signal(column.id, faction); this.signal(column);
    }
  }

  update() {
    const e = this.engine; const used = new Map();
    const fireZones = [...e.stratagems.fireZones, ...(e.enemyStratagems?.fireZones || [])];
    this.visibility.clear(); this.visibilityTick = e.tick;
    this.hints = this.hints.filter((h) => e.tick - h.tick < 90);
    for (const u of e.units) {
      if (!u.alive || u.routed || u.fled) { u.ambushHidden = false; continue; }
      if (!u.ambushWaiting) {
        u.ambushHidden = false;
        if (this.spots.length && !e.nightMist && !(u.smokeUntil > e.tick) && !(e.getFactionStratagems(u.faction)?.nightRaidTimer > 0)) u.concealed = false;
        continue;
      }
      if (u.exposedUntil > e.tick) { u.ambushHidden = false; u.concealed = false; continue; }
      const spot = this.spotAt(u.x, u.y); const cost = UNIT_STATS[u.type].isEngine ? 4 : UNIT_STATS[u.type].isMounted ? 2 : 1;
      const key = `${u.faction}:${spot?.id}`;
      const burning = fireZones.some((f) => Math.hypot(u.x - f.x, u.y - f.y) <= f.radius) || e.activeFires?.some((f) => Math.hypot(u.x - f.col - .5, u.y - f.row - .5) < 1.5) || e.weather.active.some((f) => f.kind === 'FOREST_FIRE' && Math.hypot(u.x - f.col - .5, u.y - f.row - .5) < f.radius);
      const discovered = e.units.some((enemy) => enemy.alive && !enemy.routed && enemy.faction !== u.faction && Math.hypot(enemy.x - u.x, enemy.y - u.y) <= (enemy.type === 'HORSE_ARCHER' ? 4 : UNIT_STATS[u.type].isMounted ? 3.2 : 2));
      if (!spot || (used.get(key) || 0) + cost > spot.capacity || u.isMoving || u.lastStrikeTick >= e.tick - 1 || burning || discovered || u.revealedUntil > e.tick || (e.signalRevealed && u.faction === FACTIONS.CHU)) {
        this.exposed(u, discovered || burning ? 'SCOUT' : 'MOVE');
        u.orderReason = !spot ? 'ambush.no_spot' : (used.get(key) || 0) + cost > spot.capacity ? 'ambush.full' : u.orderReason;
        if ((discovered || burning) && u.faction === FACTIONS.CHU && u.aiRole === 'AMBUSH_RESERVE') { this.releaseUnits([u]); u.ambushSprung = true; }
        continue;
      }
      used.set(key, (used.get(key) || 0) + cost);
      u.ambushHidden = true; u.concealed = true; u.holdFire = true; u.orderLabel = 'AMBUSH';
      if ((e.tick + hashSeedString(u.id) % 180) % 180 === 0) this.hints.push({ spotId: spot.id, tick: e.tick });
      if (u.faction === FACTIONS.CHU && u.aiRole === 'AMBUSH_RESERVE' && e.units.some((enemy) => enemy.faction !== u.faction && enemy.alive && !enemy.routed && !enemy.concealed && Math.hypot(enemy.x - u.x, enemy.y - u.y) <= 3.2)) {
        this.releaseUnits([u]); u.ambushSprung = true;
      }
    }
  }
}
