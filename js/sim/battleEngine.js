// Fixed-timestep (30 Hz) auto-battle simulation engine.
// Decoupled from DOM and Canvas so identical inputs produce identical results
// in both the browser and Node.

import {
  CAPTURE,
  DEATH_GROUND_BUFF,
  FACTIONS,
  GRID_COLS,
  GRID_ROWS,
  MAX_BATTLE_TICKS,
  PALETTE,
  SIEGE_CONSTANTS,
  SIM_FIXED_DT,
  SIM_TICK_RATE,
  TERRAIN,
  TERRAIN_CONFIG,
  UNIT_STATS,
  UNIT_TYPES,
} from '../core/constants.js';
import { SeededRNG } from '../core/rng.js';
import { StratagemManager } from './stratagems.js';

const SALLY_OPEN_SEC = 3.2;
const SALLY_COOLDOWN_SEC = 5.5;
const WALL_COVER_MULT = 0.55;

function speedProfileKey(type) {
  const s = UNIT_STATS[type];
  if (!s) return 'INFANTRY';
  if (s.isMounted) return 'CAVALRY';
  if (s.isEngine) return 'SIEGE_RAM';
  if (type === UNIT_TYPES.ARCHER) return 'ARCHER';
  return 'INFANTRY';
}

// Checks whether deploying a Han unit at (col, row) triggers Back-to-the-River (Death Ground).
// True when there is a RIVER tile directly west of the unit.
export function isDeathGroundTile(stage, col, row) {
  if (!stage || !stage.grid) return false;
  if (col <= 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return false;
  const tile = stage.grid[row][col];
  if (tile === TERRAIN.RIVER || tile === TERRAIN.WALL || tile === TERRAIN.GATE) return false;
  return stage.grid[row][col - 1] === TERRAIN.RIVER;
}

function normalizeTarget(targetPos) {
  if (!targetPos) return null;
  return { x: Number(targetPos.x), y: Number(targetPos.y) };
}

function normalizeScheduledInputs(scheduledInputs) {
  if (!Array.isArray(scheduledInputs) || scheduledInputs.length === 0) return [];
  return scheduledInputs
    .map((entry, index) => ({
      tick: Math.max(0, Math.floor(Number(entry.tick) || 0)),
      id: entry.id,
      target: normalizeTarget(entry.target ?? (entry.x !== undefined && entry.y !== undefined ? { x: entry.x, y: entry.y } : null)),
      unitIds: Array.isArray(entry.unitIds) ? entry.unitIds.slice() : null,
      unitOrder: entry.order ? { ...entry.order } : null,
      unitId: entry.unitId || null,
      seqIndex: index,
    }))
    .sort((a, b) => a.tick - b.tick || a.seqIndex - b.seqIndex);
}

const STALL_TICKS = 40 * SIM_TICK_RATE;

export class BattleEngine {
  constructor({
    stage,
    hanDeployments,
    chuDeployments,
    doctrine,
    besiegeDays = 0,
    starving = false,
    seed = 'BATTLE-DEFAULT',
    rng = null,
    scheduledInputs = null,
    listeners = {},
  }) {
    this.stage = {
      ...stage,
      grid: stage.grid.map((row) => row.slice()),
      gates: stage.gates.map((g) => ({ ...g })),
      flagPos: { ...stage.flagPos },
    };
    this.doctrine = doctrine;
    this.besiegeDays = besiegeDays;
    this.starving = starving;
    this.listeners = listeners;
    this.rng = rng ? rng.fork('battle') : new SeededRNG(seed).fork('battle');
    this.stratagems = new StratagemManager();

    this.tickRate = SIM_TICK_RATE;
    this.fixedDt = SIM_FIXED_DT;
    this.tick = 0;
    this.lastActionTick = 0;
    this.elapsed = 0;
    this.finished = false;
    this.winner = null;
    this.victoryReason = null;
    this.flagCaptureProgress = 0;
    this.captureState = 'IDLE';
    this.momentum = 0;
    this.maxMomentum = 100;

    this.inputLog = [];
    this._scheduledInputs = normalizeScheduledInputs(scheduledInputs);
    this._scheduledCursor = 0;

    // Apply pre-battle siege days to gates
    const gateMult = Math.max(
      0.35,
      1 - besiegeDays * SIEGE_CONSTANTS.GATE_HP_REDUCTION_PER_DAY
    );
    for (const g of this.stage.gates) {
      g.hp = Math.round(g.maxHp * gateMult);
      g.breached = g.hp <= 0;
      g.sallyOpenTimer = 0;
      g.sallyCooldown = 0;
    }
    this.wallCol = this.stage.gates.length > 0 ? Math.min(...this.stage.gates.map((g) => g.col)) : 9;

    this.walls = new Map();
    this.moats = new Map();
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const t = this.stage.grid[r][c];
        if (t === TERRAIN.WALL) {
          this.walls.set(`${c},${r}`, {
            col: c,
            row: r,
            maxHp: TERRAIN_CONFIG[TERRAIN.WALL].baseHp || 420,
            hp: TERRAIN_CONFIG[TERRAIN.WALL].baseHp || 420,
            collapsed: false,
          });
        } else if (t === TERRAIN.MOAT) {
          this.moats.set(`${c},${r}`, {
            col: c,
            row: r,
            fillProgress: 0,
            fillNeeded: 2.5,
            bridged: false,
          });
        }
      }
    }

    this.ladders = [];
    this._nextLadderId = 1;
    this._ladderEdgeMap = new Map();
    this._towerBridgeMap = new Map();
    this.projectiles = [];
    this._nextProjId = 1;
    this.wallDefenseStock = this.walls.size > 0 ? Math.max(4, Math.round(this.walls.size * 0.45)) : 0;
    this._wallDefenseCooldowns = new Map();
    this._wallDefSubTick = 0;
    this._ladderWallsCacheTick = -1;
    this._ladderWallTargets = [];
    this.wallEngines = [];
    this._initWallEngines();

    const cellCount = GRID_COLS * GRID_ROWS;
    this._gateByIdx = new Array(cellCount).fill(null);
    for (const g of this.stage.gates) {
      this._gateByIdx[g.row * GRID_COLS + g.col] = g;
    }
    this._moatByIdx = new Array(cellCount).fill(null);
    for (const m of this.moats.values()) {
      this._moatByIdx[m.row * GRID_COLS + m.col] = m;
    }
    this._climbEdgeSet = new Set();
    this._intactGates = this.stage.gates.filter((g) => !g.breached);
    this._intactGatesTick = -1;

    this.units = [];
    this._initUnits(hanDeployments, chuDeployments);
    this.initialCounts = {
      [FACTIONS.HAN]: hanDeployments.length,
      [FACTIONS.CHU]: chuDeployments.length,
    };
    this._bucketGrid = Array.from({ length: cellCount }, () => []);
    this._activeHan = [];
    this._activeChu = [];
    this._bfsVisited = new Uint8Array(cellCount);
    this._bfsDist = new Int16Array(cellCount);
    this._bfsQueue = new Int16Array(cellCount);
    this._compOpen = new Int16Array(cellCount);
    this._compChu = new Int16Array(cellCount);
    this._compClimb = new Int16Array(cellCount);
    this._compWall = new Int16Array(cellCount);
    this._connectivityKey = '';
    this._hasSiegeTowers = hanDeployments.some((d) => d.type === UNIT_TYPES.SIEGE_TOWER);
    this._hasGenerals =
      hanDeployments.some((d) => d.type === UNIT_TYPES.GENERAL) ||
      chuDeployments.some((d) => d.type === UNIT_TYPES.GENERAL);
    this._flowCache = new Map();
    this._routedFlowCache = new Map();
    this._bucketsTick = -1;
    this._hasDynamicClimbers = false;
  }

  _initWallEngines() {
    if (this.walls.size === 0) return;
    // Place defender wall engines on bastion corner towers and watchtower wall tiles
    for (const w of this.walls.values()) {
      const isCorner = (w.row === 0 || w.row === GRID_ROWS - 1) && w.col > this.wallCol;
      if (isCorner) {
        this.wallEngines.push({
          col: w.col,
          row: w.row,
          hp: 160,
          maxHp: 160,
          alive: true,
          cooldown: 1.5,
          range: 8.5,
          minRange: 2.2,
          atk: 24,
        });
      }
    }
  }

  _initUnits(hanDeployments, chuDeployments) {
    const chuMoralePenalty = this.besiegeDays * SIEGE_CONSTANTS.ENEMY_MORALE_REDUCTION_PER_DAY;
    const hanStarvePenalty = this.starving ? SIEGE_CONSTANTS.STARVATION_MORALE_PENALTY : 0;

    let ladderIndex = 0;
    const hasWalls = this.walls.size > 0;
    for (const d of hanDeployments) {
      const stats = UNIT_STATS[d.type];
      const deathGround = isDeathGroundTile(this.stage, d.col, d.row);
      const startMorale = Math.max(
        25,
        deathGround ? stats.morale : stats.morale - hanStarvePenalty
      );
      const startX = d.col + 0.5;
      const startY = d.row + 0.5;
      const animPhase = this.rng.next() * Math.PI * 2;
      const getsLadder =
        d.hasLadder === true ||
        (d.hasLadder !== false && hasWalls && stats.canCarryLadder && ladderIndex++ % 2 === 0);

      this.units.push({
        id: d.id,
        faction: FACTIONS.HAN,
        type: d.type,
        x: startX,
        y: startY,
        prevX: startX,
        prevY: startY,
        facing: 0,
        prevFacing: 0,
        hp: stats.maxHp,
        maxHp: stats.maxHp,
        morale: startMorale,
        maxMorale: stats.morale,
        attackTimer: 0.2,
        alive: true,
        routed: false,
        fled: false,
        deathGround,
        concealed: this.stage.grid[d.row][d.col] === TERRAIN.FOREST,
        ambushBuffTimer: 0,
        ambushShockReady: false,
        hitFlash: 0,
        animPhase,
        prevAnimPhase: animPhase,
        targetId: null,
        isMoving: false,
        hasLadder: Boolean(getsLadder),
        ammo: stats.ammo ?? null,
        aimTarget: d.aimTarget ?? null,
        dockedWall: null,
        playerOrder: null,
        _generalAura: false,
      });
    }

    for (const d of chuDeployments) {
      const stats = UNIT_STATS[d.type];
      const startMorale = Math.max(35, stats.morale - chuMoralePenalty);
      const startX = d.col + 0.5;
      const startY = d.row + 0.5;
      const animPhase = this.rng.next() * Math.PI * 2;

      this.units.push({
        id: d.id,
        faction: FACTIONS.CHU,
        type: d.type,
        x: startX,
        y: startY,
        prevX: startX,
        prevY: startY,
        facing: Math.PI,
        prevFacing: Math.PI,
        hp: stats.maxHp,
        maxHp: stats.maxHp,
        morale: startMorale,
        maxMorale: stats.morale,
        attackTimer: 0.25,
        alive: true,
        routed: false,
        fled: false,
        deathGround: false,
        concealed: this.stage.grid[d.row][d.col] === TERRAIN.FOREST,
        ambushBuffTimer: 0,
        ambushShockReady: false,
        hitFlash: 0,
        animPhase,
        prevAnimPhase: animPhase,
        targetId: null,
        isMoving: false,
        hasLadder: false,
        ammo: stats.ammo ?? null,
        aimTarget: null,
        dockedWall: null,
        _generalAura: false,
      });
    }

    // Emit opening callouts for Death Ground or Starvation
    for (const u of this.units) {
      if (u.faction === FACTIONS.HAN && u.deathGround) {
        this.emitCallout('callout.death_ground', u.x, u.y - 0.35, PALETTE.deathGroundGlow);
      }
    }
    if (this.starving && this.units.some((u) => u.faction === FACTIONS.HAN)) {
      const firstHan = this.units.find((u) => u.faction === FACTIONS.HAN);
      this.emitCallout('callout.starving', firstHan.x, firstHan.y - 0.45, PALETTE.moraleLow);
    }
  }

  emitEvent(name, payload) {
    if (name !== 'callout' && name !== 'battleEnd') this.lastActionTick = this.tick;
    if (this.listeners && typeof this.listeners[name] === 'function') {
      this.listeners[name](payload);
    }
  }

  emitCallout(i18nKey, x, y, color = '#f5e6c8') {
    this.emitEvent('callout', { key: i18nKey, x, y, color });
  }

  // Adds earned Command Momentum clamped between 0 and maxMomentum.
  addMomentum(amount) {
    this.momentum = Math.max(0, Math.min(this.maxMomentum || 100, (this.momentum || 0) + amount));
  }

  // Issues a tactical command to one or more living Han units and records it in inputLog.
  issueOrder(unitIds, order) {
    if (this.finished || !Array.isArray(unitIds) || unitIds.length === 0 || !order) return false;
    const appliedIds = this._applyOrderInternal(unitIds, order);
    if (appliedIds.length === 0) return false;
    this.inputLog.push({
      tick: this.tick,
      id: 'ORDER',
      target: null,
      unitIds: appliedIds,
      order: { ...order },
    });
    return true;
  }

  _applyOrderInternal(unitIds, order) {
    const idSet = new Set(unitIds);
    const appliedIds = [];
    for (const u of this.units) {
      if (!u.alive || u.routed || u.faction !== FACTIONS.HAN || !idSet.has(u.id)) continue;
      if (order.kind === 'ADVANCE') {
        u.playerOrder = null;
      } else if (order.kind === 'HOLD') {
        u.playerOrder = { kind: 'HOLD' };
      } else if (order.kind === 'FALL_BACK') {
        u.playerOrder = { kind: 'FALL_BACK', x: Math.max(1.2, u.x - 4.5), y: u.y };
      } else if (order.kind === 'MOVE') {
        u.playerOrder = { kind: 'MOVE', x: Number(order.x), y: Number(order.y) };
      } else if (order.kind === 'FOCUS') {
        u.playerOrder = {
          kind: 'FOCUS',
          targetId: order.targetId || null,
          x: order.x != null ? Number(order.x) : null,
          y: order.y != null ? Number(order.y) : null,
        };
      } else {
        continue;
      }
      appliedIds.push(u.id);
    }
    return appliedIds;
  }

  // Records a ground bombardment point for a Trebuchet unit and logs it for deterministic replay.
  issueArtilleryAim(unitId, x, y) {
    if (this.finished) return false;
    const ok = this.setArtilleryTarget(unitId, x, y);
    if (ok) {
      this.inputLog.push({
        tick: this.tick,
        id: 'AIM',
        target: x != null && y != null ? { x: Number(x), y: Number(y) } : null,
        unitId,
      });
    }
    return ok;
  }

  // Sets a Trebuchet aim target directly without appending to inputLog.
  setArtilleryTarget(unitId, x, y) {
    const u = this.units.find((unit) => unit.id === unitId && unit.alive);
    if (!u || u.type !== UNIT_TYPES.TREBUCHET) return false;
    u.aimTarget = x != null && y != null ? { x: Number(x), y: Number(y) } : null;
    return true;
  }

  // Damages a destructible wall tile and turns it into passable rubble when collapsed.
  damageWall(col, row, dmg) {
    const key = `${col},${row}`;
    const wall = this.walls.get(key);
    if (!wall || wall.collapsed) return false;
    wall.hp = Math.max(0, wall.hp - dmg);
    this.emitEvent('wallHit', { wall, dmg });
    if (wall.hp > 0) return false;

    wall.collapsed = true;
    this.walls.delete(key);
    this.stage.grid[row][col] = TERRAIN.RUBBLE;
    this.ladders = this.ladders.filter((l) => l.col !== col || l.row !== row);
    for (const u of this.units) {
      if (u.dockedWall && u.dockedWall.col === col && u.dockedWall.row === row) {
        u.dockedWall = null;
      }
    }
    for (const eng of this.wallEngines) {
      if (eng.col === col && eng.row === row) eng.alive = false;
    }
    this._connectivityKey = '';
    this.emitEvent('wallCollapse', { col, row });
    this.emitCallout('callout.wall_breached', col + 0.5, row + 0.25, '#e2a354');
    this.addMomentum(12);
    this._forEachNearbyUnit(col + 0.5, row + 0.5, 4.0, (ally) => {
      if (ally.alive && !ally.routed && ally.faction === FACTIONS.CHU) {
        this.applyMoraleDamage(ally, 12, col + 0.5, row + 0.5);
      }
    });
    return true;
  }

  // Activates a stratagem at the current simulation tick and records it in the input log.
  // @returns {boolean} true if activated.
  activateStratagem(id, targetPos = null) {
    if (this.finished) return false;
    const normalizedTarget = normalizeTarget(targetPos);
    const ok = this.stratagems.activate(id, normalizedTarget, this);
    if (ok) {
      this.inputLog.push({
        tick: this.tick,
        id,
        target: normalizedTarget,
      });
    }
    return ok;
  }

  getInputLog() {
    return this.inputLog.map((entry) => {
      const out = {
        tick: entry.tick,
        id: entry.id,
        target: entry.target ? { x: entry.target.x, y: entry.target.y } : null,
      };
      if (entry.unitIds) out.unitIds = entry.unitIds.slice();
      if (entry.order) out.order = { ...entry.order };
      if (entry.unitId) out.unitId = entry.unitId;
      return out;
    });
  }

  getTerrainAt(x, y) {
    const c = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(x)));
    const r = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(y)));
    return this.stage.grid[r][c];
  }

  getGateAt(col, row) {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return null;
    return this._gateByIdx[row * GRID_COLS + col];
  }

  isGatePassable(col, row, faction = null) {
    const gate = this.getGateAt(col, row);
    if (!gate) return false;
    // An open sally gate lets either side through, so a fast attacker can force the way in.
    return gate.breached || gate.sallyOpenTimer > 0;
  }

  isOnWall(unit) {
    return this.getTerrainAt(unit.x, unit.y) === TERRAIN.WALL;
  }

  isWallOrShutGate(col, row) {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return false;
    const t = this.stage.grid[row][col];
    if (t === TERRAIN.WALL) return true;
    if (t === TERRAIN.GATE) return !this.isGatePassable(col, row);
    return false;
  }

  // Returns true when height difference or an intervening wall/shut gate blocks melee combat.
  isMeleeBlocked(attacker, defender) {
    const attackerOnWall = this.isOnWall(attacker);
    const defenderOnWall = this.isOnWall(defender);
    if (attackerOnWall !== defenderOnWall) return true;

    const ac = Math.floor(attacker.x);
    const ar = Math.floor(attacker.y);
    const dc = Math.floor(defender.x);
    const dr = Math.floor(defender.y);

    if (!attackerOnWall && Math.abs(ac - dc) === 1 && Math.abs(ar - dr) === 1) {
      if (this.isWallOrShutGate(ac, dr) || this.isWallOrShutGate(dc, ar)) return true;
    }

    const samples = 12;
    for (let i = 1; i < samples; i++) {
      const s = i / samples;
      const sx = attacker.x + (defender.x - attacker.x) * s;
      const sy = attacker.y + (defender.y - attacker.y) * s;
      const sc = Math.floor(sx);
      const sr = Math.floor(sy);
      if (sc === ac && sr === ar) continue;
      if (sc === dc && sr === dr) continue;
      const t = this.stage.grid[sr]?.[sc];
      if (!attackerOnWall && t === TERRAIN.WALL) return true;
      if (t === TERRAIN.GATE && !this.isGatePassable(sc, sr)) return true;
    }
    return false;
  }

  isTilePassable(col, row, unitType, faction = null) {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return false;
    const t = this.stage.grid[row][col];
    if (t === TERRAIN.RIVER) return false;
    if (t === TERRAIN.MOAT) return Boolean(this._moatByIdx[row * GRID_COLS + col]?.bridged);
    if (t === TERRAIN.STAIRS) return Boolean(UNIT_STATS[unitType]?.isFoot);
    if (t === TERRAIN.WALL) return unitType === UNIT_TYPES.ARCHER;
    if (t === TERRAIN.GATE) return this.isGatePassable(col, row, faction);
    return true;
  }

  _hasClimbEdge(c1, r1, c2, r2) {
    if (this._climbEdgeSet.size === 0) return false;
    const a = r1 * GRID_COLS + c1;
    const b = r2 * GRID_COLS + c2;
    return this._climbEdgeSet.has((a << 10) | b) || this._climbEdgeSet.has((b << 10) | a);
  }

  canTraverseEdge(c1, r1, c2, r2, unitType, allowIntactGates = false, allowClimb = false, faction = null) {
    if (c2 < 0 || c2 >= GRID_COLS || r2 < 0 || r2 >= GRID_ROWS) return false;
    const t2 = this.stage.grid[r2][c2];
    const t1 = this.stage.grid[r1]?.[c1];
    const stats = UNIT_STATS[unitType];
    if (!stats) return false;

    if (t2 === TERRAIN.WALL) {
      if (!stats.isFoot) return false;
      if (t1 === TERRAIN.WALL || t1 === TERRAIN.STAIRS) return true;
      if (allowClimb && this._hasClimbEdge(c1, r1, c2, r2)) return true;
      return false;
    }
    if (t1 === TERRAIN.WALL && t2 !== TERRAIN.WALL && t2 !== TERRAIN.STAIRS) {
      if (!allowClimb || !this._hasClimbEdge(c1, r1, c2, r2)) return false;
    }
    if (t2 === TERRAIN.GATE && allowIntactGates) return true;
    return this.isTilePassable(c2, r2, unitType, faction);
  }

  canStepBetween(fromX, fromY, toX, toY, unitType, allowClimb = true, faction = null) {
    const fc = Math.floor(fromX);
    const fr = Math.floor(fromY);
    const tc = Math.floor(toX);
    const tr = Math.floor(toY);
    if (fc === tc && fr === tr) {
      const t = this.stage.grid[tr]?.[tc];
      if (t === TERRAIN.WALL) return Boolean(UNIT_STATS[unitType]?.isFoot);
      return this.isTilePassable(tc, tr, unitType, faction);
    }
    if (Math.abs(fc - tc) + Math.abs(fr - tr) === 1) {
      return this.canTraverseEdge(fc, fr, tc, tr, unitType, false, allowClimb, faction);
    }
    if (fc !== tc && fr !== tr) {
      return (
        this.canTraverseEdge(fc, fr, tc, fr, unitType, false, allowClimb, faction) &&
        this.canTraverseEdge(fc, fr, fc, tr, unitType, false, allowClimb, faction) &&
        this.canTraverseEdge(tc, fr, tc, tr, unitType, false, allowClimb, faction)
      );
    }
    return false;
  }

  _rebuildSpatialBuckets() {
    for (let i = 0; i < this._bucketGrid.length; i++) {
      this._bucketGrid[i].length = 0;
    }
    this._activeHan.length = 0;
    this._activeChu.length = 0;
    for (const u of this.units) {
      if (!u.alive || u.fled) continue;
      const c = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(u.x)));
      const r = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(u.y)));
      const idx = r * GRID_COLS + c;
      u._cellIdx = idx;
      u._isOnWall = this.stage.grid[r][c] === TERRAIN.WALL;
      this._bucketGrid[idx].push(u);
      if (!u.routed) {
        if (u.faction === FACTIONS.HAN) this._activeHan.push(u);
        else this._activeChu.push(u);
      }
    }
    this._bucketsTick = this.tick;
  }

  _ensureBuckets() {
    if (this._bucketsTick !== this.tick) this._rebuildSpatialBuckets();
  }

  _forEachNearbyUnit(x, y, radius, fn) {
    this._ensureBuckets();
    const c0 = Math.max(0, Math.floor(x - radius));
    const c1 = Math.min(GRID_COLS - 1, Math.floor(x + radius));
    const r0 = Math.max(0, Math.floor(y - radius));
    const r1 = Math.min(GRID_ROWS - 1, Math.floor(y + radius));
    for (let r = r0; r <= r1; r++) {
      const rowOffset = r * GRID_COLS;
      for (let c = c0; c <= c1; c++) {
        const bucket = this._bucketGrid[rowOffset + c];
        for (let i = 0; i < bucket.length; i++) {
          fn(bucket[i]);
        }
      }
    }
  }

  getConnectivitySignature() {
    let sig = '';
    for (let i = 0; i < this.stage.gates.length; i++) {
      const g = this.stage.gates[i];
      sig += g.breached ? '2' : g.sallyOpenTimer > 0 ? '1' : '0';
    }
    sig += `|w:${this.walls.size}|l:${this._ladderEdgeMap.size}|t:${this._towerBridgeMap.size}`;
    if (this.moats.size > 0) {
      let mBits = 0;
      for (const m of this.moats.values()) if (m.bridged) mBits++;
      sig += `|m:${mBits}`;
    }
    return sig;
  }

  _rebuildEdgeMaps() {
    this._ladderEdgeMap.clear();
    this._towerBridgeMap.clear();
    this._climbEdgeSet.clear();
    if (this.ladders.length > 0) {
      for (const l of this.ladders) {
        if (!l.active) continue;
        this._ladderEdgeMap.set(`${l.fromCol},${l.fromRow}|${l.col},${l.row}`, l);
        const a = l.fromRow * GRID_COLS + l.fromCol;
        const b = l.row * GRID_COLS + l.col;
        this._climbEdgeSet.add((a << 10) | b);
      }
    }
    if (this._hasSiegeTowers) {
      for (const u of this.units) {
        if (u.alive && !u.routed && u.type === UNIT_TYPES.SIEGE_TOWER && u.dockedWall) {
          const d = u.dockedWall;
          this._towerBridgeMap.set(`${d.fromCol},${d.fromRow}|${d.col},${d.row}`, u);
          const a = d.fromRow * GRID_COLS + d.fromCol;
          const b = d.row * GRID_COLS + d.col;
          this._climbEdgeSet.add((a << 10) | b);
        }
      }
    }
  }

  _fillComponents(targetArr, edgeFn) {
    targetArr.fill(-1);
    let compId = 0;
    const queue = this._bfsQueue;
    const total = GRID_COLS * GRID_ROWS;
    for (let start = 0; start < total; start++) {
      if (targetArr[start] !== -1) continue;
      const sc = start % GRID_COLS;
      const sr = Math.floor(start / GRID_COLS);
      const t = this.stage.grid[sr][sc];
      if (t === TERRAIN.RIVER) continue;
      if (t === TERRAIN.MOAT && !this.moats.get(`${sc},${sr}`)?.bridged) continue;
      if (t === TERRAIN.GATE && !edgeFn(sc, sr, sc, sr)) continue;
      if (t === TERRAIN.WALL && !edgeFn(sc, sr, sc, sr)) continue;
      targetArr[start] = compId;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      while (head < tail) {
        const curr = queue[head++];
        const cc = curr % GRID_COLS;
        const cr = Math.floor(curr / GRID_COLS);
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nc = cc + dc;
          const nr = cr + dr;
          if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
          const nIdx = nr * GRID_COLS + nc;
          if (targetArr[nIdx] !== -1 || !edgeFn(cc, cr, nc, nr)) continue;
          targetArr[nIdx] = compId;
          queue[tail++] = nIdx;
        }
      }
      compId++;
    }
  }

  _ensureConnectivity() {
    this._rebuildEdgeMaps();
    const key = this.getConnectivitySignature();
    if (key === this._connectivityKey) return;
    this._connectivityKey = key;
    this._flowCache.clear();
    this._routedFlowCache.clear();
    this._hasDynamicClimbers = this._ladderEdgeMap.size > 0 || this._towerBridgeMap.size > 0;
    this._fillComponents(this._compOpen, (c1, r1, c2, r2) => this.isTilePassable(c2, r2, UNIT_TYPES.CAVALRY, FACTIONS.HAN));
    this._fillComponents(
      this._compChu,
      (c1, r1, c2, r2) => this.canTraverseEdge(c1, r1, c2, r2, UNIT_TYPES.INFANTRY, true, true, FACTIONS.CHU)
    );
    this._fillComponents(
      this._compClimb,
      (c1, r1, c2, r2) => this.canTraverseEdge(c1, r1, c2, r2, UNIT_TYPES.INFANTRY, false, true, FACTIONS.HAN)
    );
    this._fillComponents(this._compWall, (c1, r1, c2, r2) => this.isTilePassable(c2, r2, UNIT_TYPES.ARCHER, FACTIONS.HAN));
  }

  canUnitReach(u, goalX, goalY, allowIntactGates = false) {
    this._ensureConnectivity();
    const uc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(u.x)));
    const ur = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(u.y)));
    const gc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(goalX)));
    const gr = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(goalY)));
    const uIdx = ur * GRID_COLS + uc;
    const gIdx = gr * GRID_COLS + gc;
    if (u.type === UNIT_TYPES.ARCHER && this.isOnWall(u) && this.stage.grid[gr][gc] === TERRAIN.WALL) {
      return this._compWall[uIdx] !== -1 && this._compWall[uIdx] === this._compWall[gIdx];
    }
    const comp = allowIntactGates
      ? this._compChu
      : UNIT_STATS[u.type]?.isFoot
        ? this._compClimb
        : this._compOpen;
    return comp[uIdx] !== -1 && comp[uIdx] === comp[gIdx];
  }

  hasReachableAdjacent(u, col, row, allowIntactGates = false) {
    this._ensureConnectivity();
    const uc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(u.x)));
    const ur = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(u.y)));
    const comp = allowIntactGates
      ? this._compChu
      : UNIT_STATS[u.type]?.isFoot
        ? this._compClimb
        : this._compOpen;
    const uComp = comp[ur * GRID_COLS + uc];
    if (uComp === -1) return false;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
      if (comp[nr * GRID_COLS + nc] === uComp) return true;
    }
    return false;
  }

  _getGoalFlowField(goalX, goalY, unitType, allowIntactGates, allowIntactGateGoal, stopInRange) {
    this._ensureConnectivity();
    const gc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(goalX)));
    const gr = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(goalY)));
    const isFoot = Boolean(UNIT_STATS[unitType]?.isFoot);
    const isArcher = unitType === UNIT_TYPES.ARCHER;
    const rangeTag = stopInRange > 0 ? Math.round(stopInRange * 10) : 0;
    const key = `${gc},${gr},${isArcher ? 2 : isFoot ? 1 : 0},${allowIntactGates ? 1 : 0},${allowIntactGateGoal ? 1 : 0},${rangeTag}`;
    const cached = this._flowCache.get(key);
    if (cached) return cached;

    const total = GRID_COLS * GRID_ROWS;
    const nextIdx = new Int16Array(total).fill(-1);
    const dist = this._bfsDist;
    dist.fill(-1);
    const queue = this._bfsQueue;
    let head = 0;
    let tail = 0;

    const factionTag = allowIntactGates ? FACTIONS.CHU : FACTIONS.HAN;
    const canWalk = (c, r) =>
      this.isTilePassable(c, r, unitType, factionTag) ||
      (isFoot && this.stage.grid[r][c] === TERRAIN.WALL) ||
      (allowIntactGates && this.stage.grid[r][c] === TERRAIN.GATE);

    // Reverse step check: can a unit move FROM (nc, nr) TO (cc, cr)?
    const canReverseStep = (nc, nr, cc, cr) =>
      this.canTraverseEdge(nc, nr, cc, cr, unitType, allowIntactGates, isFoot, factionTag);

    if (rangeTag > 0) {
      const limit = stopInRange * 0.92;
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 0; c < GRID_COLS; c++) {
          if (!canWalk(c, r)) continue;
          if (Math.hypot(goalX - (c + 0.5), goalY - (r + 0.5)) <= limit) {
            const idx = r * GRID_COLS + c;
            dist[idx] = 0;
            nextIdx[idx] = idx;
            queue[tail++] = idx;
          }
        }
      }
    } else {
      const goalIdx = gr * GRID_COLS + gc;
      const goalTerrain = this.stage.grid[gr][gc];
      if (allowIntactGateGoal && (goalTerrain === TERRAIN.GATE || goalTerrain === TERRAIN.WALL || goalTerrain === TERRAIN.MOAT)) {
        dist[goalIdx] = 0;
        nextIdx[goalIdx] = goalIdx;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nc = gc + dc;
          const nr = gr + dr;
          if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
          if (!this.isTilePassable(nc, nr, unitType, factionTag)) continue;
          const idx = nr * GRID_COLS + nc;
          dist[idx] = 1;
          nextIdx[idx] = goalIdx;
          queue[tail++] = idx;
        }
      } else if (canWalk(gc, gr)) {
        dist[goalIdx] = 0;
        nextIdx[goalIdx] = goalIdx;
        queue[tail++] = goalIdx;
      }
    }

    while (head < tail) {
      const curr = queue[head++];
      const cc = curr % GRID_COLS;
      const cr = Math.floor(curr / GRID_COLS);
      const nextDist = dist[curr] + 1;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
        const nIdx = nr * GRID_COLS + nc;
        if (dist[nIdx] !== -1 || !canReverseStep(nc, nr, cc, cr)) continue;
        dist[nIdx] = nextDist;
        nextIdx[nIdx] = curr;
        queue[tail++] = nIdx;
      }
    }

    const field = { nextIdx };
    this._flowCache.set(key, field);
    return field;
  }

  // Computes the next passable waypoint toward (goalX, goalY), or null if unreachable.
  findNextWaypoint(startX, startY, goalX, goalY, unitType, options = false) {
    const opts = typeof options === 'boolean' ? { allowIntactGateGoal: options } : (options || {});
    const sc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(startX)));
    const sr = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(startY)));
    const startIdx = sr * GRID_COLS + sc;
    const stopInRange = opts.stopInRange > 0 ? opts.stopInRange : 0;

    const flow = this._getGoalFlowField(
      goalX,
      goalY,
      unitType,
      Boolean(opts.allowIntactGates),
      Boolean(opts.allowIntactGateGoal),
      stopInRange
    );

    const nxt = flow.nextIdx[startIdx];
    if (nxt === -1) return null;
    if (nxt === startIdx) {
      if (stopInRange > 0) return null;
      return { x: goalX, y: goalY, gatesOnPath: [] };
    }

    const nc = nxt % GRID_COLS;
    const nr = Math.floor(nxt / GRID_COLS);
    const gatesOnPath = [];
    if (this.stage.grid[nr][nc] === TERRAIN.GATE) {
      gatesOnPath.push({ col: nc, row: nr });
    } else {
      const nxt2 = flow.nextIdx[nxt];
      if (nxt2 !== -1 && nxt2 !== nxt) {
        const c2 = nxt2 % GRID_COLS;
        const r2 = Math.floor(nxt2 / GRID_COLS);
        if (this.stage.grid[r2][c2] === TERRAIN.GATE) {
          gatesOnPath.push({ col: c2, row: r2 });
        }
      }
    }
    return { x: nc + 0.5, y: nr + 0.5, gatesOnPath };
  }

  getActiveGates() {
    if (this._intactGatesTick !== this.tick) {
      this._intactGates = this.stage.gates.filter((g) => !g.breached);
      this._intactGatesTick = this.tick;
    }
    return this._intactGates;
  }

  getUnitEffectiveRange(u) {
    const stats = UNIT_STATS[u.type];
    let range = stats.range;
    const terrain = this.getTerrainAt(u.x, u.y);
    if (stats.isRanged && TERRAIN_CONFIG[terrain].archerRangeBonus) {
      range *= 1 + TERRAIN_CONFIG[terrain].archerRangeBonus;
    }
    return range;
  }

  updateConcealment() {
    this._ensureBuckets();
    for (const u of this.units) {
      if (!u.alive || u.routed) {
        u.concealed = false;
        continue;
      }
      if (this.stratagems.nightRaidTimer > 0 && u.faction === FACTIONS.HAN) {
        u.concealed = true;
        continue;
      }
      const terrain = this.getTerrainAt(u.x, u.y);
      if (terrain !== TERRAIN.FOREST) {
        u.concealed = false;
        continue;
      }
      let spotted = false;
      this._forEachNearbyUnit(u.x, u.y, 2.2, (other) => {
        if (spotted || !other.alive || other.routed || other.faction === u.faction) return;
        if (Math.hypot(other.x - u.x, other.y - u.y) <= 2.05) {
          spotted = true;
        }
      });
      u.concealed = !spotted;
    }
  }

  selectTarget(u) {
    this._ensureBuckets();
    const decoy = this.stratagems.activeDecoy;
    // Chu units near Decoy Banner are taunted toward the decoy
    if (u.faction === FACTIONS.CHU && decoy) {
      const distDecoy = Math.hypot(decoy.x - u.x, decoy.y - u.y);
      if (distDecoy <= decoy.radius) {
        return { kind: 'DECOY', x: decoy.x, y: decoy.y, dist: distDecoy };
      }
    }

    const stats = UNIT_STATS[u.type];
    const allowIntactGates = u.faction === FACTIONS.CHU;
    const intactGates = this.getActiveGates();
    const effectiveRange = this.getUnitEffectiveRange(u);

    // Player tactical orders override default targeting until resolved
    if (u.faction === FACTIONS.HAN && u.playerOrder) {
      const po = u.playerOrder;
      if (po.kind === 'MOVE' || po.kind === 'FALL_BACK') {
        const d = Math.hypot(po.x - u.x, po.y - u.y);
        if (d <= 0.45) {
          u.playerOrder = po.kind === 'FALL_BACK' ? { kind: 'HOLD' } : null;
        } else {
          return { kind: 'REPOSITION', x: po.x, y: po.y, dist: d };
        }
      } else if (po.kind === 'FOCUS' && po.targetId) {
        const tgt = this.units.find((e) => e.id === po.targetId && e.alive && !e.routed && !e.concealed);
        if (!tgt) {
          u.playerOrder = null;
        } else {
          return { kind: 'UNIT', unit: tgt, x: tgt.x, y: tgt.y, dist: Math.hypot(tgt.x - u.x, tgt.y - u.y) };
        }
      }
    }

    // Docked siege towers act as fixed assault bridges onto the wall parapet.
    if (u.type === UNIT_TYPES.SIEGE_TOWER && u.dockedWall) {
      return null;
    }

    // Han Siege Towers prioritize reaching intact outer wall tiles.
    if (u.faction === FACTIONS.HAN && u.type === UNIT_TYPES.SIEGE_TOWER && this.walls.size > 0) {
      let bestWall = null;
      let bestDist = Infinity;
      for (const w of this.walls.values()) {
        if (!this.hasReachableAdjacent(u, w.col, w.row, false)) continue;
        const alreadyDocked = this.units.some(
          (other) => other.alive && other.dockedWall && other.dockedWall.col === w.col && other.dockedWall.row === w.row
        );
        if (alreadyDocked) continue;
        const d = Math.hypot(w.col + 0.5 - u.x, w.row + 0.5 - u.y);
        if (d < bestDist) {
          bestDist = d;
          bestWall = w;
        }
      }
      if (bestWall) {
        return { kind: 'WALL', wall: bestWall, x: bestWall.col + 0.5, y: bestWall.row + 0.5, dist: bestDist };
      }
    }

    // Han Engineers bridge moats blocking approach, then sap reachable outer walls or gates.
    if (u.faction === FACTIONS.HAN && u.type === UNIT_TYPES.ENGINEER) {
      const adjacentEnemy = this._activeChu.find(
        (e) => e.alive && !e.routed && !e.concealed && this.isOnWall(e) === this.isOnWall(u) && Math.hypot(e.x - u.x, e.y - u.y) <= 1.25
      );
      if (!adjacentEnemy) {
        let bestStruct = null;
        let bestStructDist = Infinity;
        for (const w of this.walls.values()) {
          if (!this.hasReachableAdjacent(u, w.col, w.row, false)) continue;
          const d = Math.hypot(w.col + 0.5 - u.x, w.row + 0.5 - u.y);
          if (d < bestStructDist) {
            bestStructDist = d;
            bestStruct = { kind: 'WALL', wall: w, x: w.col + 0.5, y: w.row + 0.5, dist: d };
          }
        }
        for (const g of intactGates) {
          if (!this.hasReachableAdjacent(u, g.col, g.row, false)) continue;
          const d = Math.hypot(g.col + 0.5 - u.x, g.row + 0.5 - u.y);
          if (d < bestStructDist) {
            bestStructDist = d;
            bestStruct = { kind: 'GATE', gate: g, x: g.col + 0.5, y: g.row + 0.5, dist: d };
          }
        }
        if (bestStruct) return bestStruct;

        let bestMoat = null;
        let bestMoatDist = Infinity;
        for (const m of this.moats.values()) {
          if (m.bridged || !this.hasReachableAdjacent(u, m.col, m.row, false)) continue;
          const d = Math.hypot(m.col + 0.5 - u.x, m.row + 0.5 - u.y);
          if (d < bestMoatDist) {
            bestMoatDist = d;
            bestMoat = m;
          }
        }
        if (bestMoat) {
          return { kind: 'MOAT', moat: bestMoat, x: bestMoat.col + 0.5, y: bestMoat.row + 0.5, dist: bestMoatDist };
        }
      }
    }

    // Trebuchet honors manual aim point or selects high value structures and clusters within arc range.
    if (u.type === UNIT_TYPES.TREBUCHET) {
      if ((u.ammo ?? 0) <= 0) return null;
      const minR = stats.minRange || 0;
      if (u.aimTarget) {
        const d = Math.hypot(u.aimTarget.x - u.x, u.aimTarget.y - u.y);
        return { kind: 'GROUND', x: u.aimTarget.x, y: u.aimTarget.y, dist: d };
      }
      let bestArt = null;
      let bestArtScore = -Infinity;
      const enemies = u.faction === FACTIONS.HAN ? this._activeChu : this._activeHan;
      if (u.faction === FACTIONS.HAN) {
        for (const eng of this.wallEngines) {
          if (!eng.alive) continue;
          const ex = eng.col + 0.5;
          const ey = eng.row + 0.5;
          const d = Math.hypot(ex - u.x, ey - u.y);
          if (d < minR) continue;
          const score = 14 - d * 0.6;
          if (score > bestArtScore) {
            bestArtScore = score;
            bestArt = { kind: 'GROUND', x: ex, y: ey, dist: d };
          }
        }
        for (const g of intactGates) {
          const gx = g.col + 0.5;
          const gy = g.row + 0.5;
          const d = Math.hypot(gx - u.x, gy - u.y);
          if (d < minR) continue;
          const score = 12 - d * 0.55;
          if (score > bestArtScore) {
            bestArtScore = score;
            bestArt = { kind: 'GROUND', x: gx, y: gy, dist: d };
          }
        }
      }
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.alive || e.routed || e.concealed) continue;
        const d = Math.hypot(e.x - u.x, e.y - u.y);
        if (d < minR) continue;
        let cluster = 0;
        this._forEachNearbyUnit(e.x, e.y, stats.splashRadius || 1.35, (near) => {
          if (near.alive && !near.routed && near.faction === e.faction) cluster++;
        });
        const bonus = (this.isOnWall(e) ? 3.5 : 0) + (UNIT_STATS[e.type]?.isEngine ? 5 : 0);
        const score = cluster * 3.0 + bonus - d * 0.55;
        if (score > bestArtScore && (d <= effectiveRange || !bestArt)) {
          bestArtScore = score;
          bestArt = { kind: 'GROUND', x: e.x, y: e.y, dist: d };
        }
      }
      if (bestArt) return bestArt;
    }

    // Han Siege Rams prioritize reachable intact gates above all else
    if (u.faction === FACTIONS.HAN && u.type === UNIT_TYPES.SIEGE_RAM && intactGates.length > 0) {
      let nearestGate = null;
      let bestDist = Infinity;
      for (const g of intactGates) {
        if (!this.hasReachableAdjacent(u, g.col, g.row, false)) continue;
        const d = Math.hypot(g.col + 0.5 - u.x, g.row + 0.5 - u.y);
        if (d < bestDist) {
          bestDist = d;
          nearestGate = g;
        }
      }
      if (nearestGate) {
        return { kind: 'GATE', gate: nearestGate, x: nearestGate.col + 0.5, y: nearestGate.row + 0.5, dist: bestDist };
      }
    }

    const uOnWall = u._isOnWall ?? this.isOnWall(u);
    const enemies = u.faction === FACTIONS.HAN ? this._activeChu : this._activeHan;
    const uIdx = u._cellIdx ?? (Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(u.y))) * GRID_COLS + Math.max(0, Math.min(GRID_COLS - 1, Math.floor(u.x))));
    const comp = allowIntactGates
      ? this._compChu
      : stats.isFoot
        ? this._compClimb
        : this._compOpen;
    const uComp = comp[uIdx];

    // Find best visible and reachable (for melee) enemy unit
    let bestEnemy = null;
    let bestScore = -Infinity;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.routed || e.concealed) continue;

      if (!stats.isRanged) {
        if (uComp === -1 || comp[e._cellIdx] !== uComp) continue;
      }

      const dx = e.x - u.x;
      const dy = e.y - u.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      let score = -dist * 2.2;

      if (stats.isMounted && !stats.isRanged && (e.type === UNIT_TYPES.ARCHER || UNIT_STATS[e.type]?.isArtillery || e.type === UNIT_TYPES.SIEGE_RAM)) {
        score += 3.2;
      }
      if (stats.isRanged && UNIT_STATS[e.type]?.isMounted) {
        score += 1.4;
      }
      if (stats.isFoot && uOnWall === e._isOnWall) {
        score += 0.8;
      }
      if (u.faction === FACTIONS.CHU && this.doctrine.id === 'XIANG_YU_VANGUARD' && e.type === UNIT_TYPES.SIEGE_RAM) {
        score += 3.5;
      }

      if (score > bestScore) {
        bestScore = score;
        bestEnemy = { kind: 'UNIT', unit: e, x: e.x, y: e.y, dist };
      }
    }

    // Ladder bearing foot soldiers march to intact outer walls when gates block or parapet foes hold walls.
    if (u.faction === FACTIONS.HAN && u.hasLadder && this.walls.size > 0 && (!bestEnemy || (intactGates.length > 0 && bestEnemy.dist > 3.2))) {
      if (this._ladderWallsCacheTick !== this.tick) {
        this._ladderWallsCacheTick = this.tick;
        const cachedWalls = [];
        for (const w of this.walls.values()) {
          if (w.col > this.wallCol + 3) continue;
          let foeNear = 0;
          this._forEachNearbyUnit(w.col + 0.5, w.row + 0.5, 2.5, (other) => {
            if (other.alive && !other.routed && other.faction === FACTIONS.CHU && this.isOnWall(other)) foeNear++;
          });
          cachedWalls.push({ w, foeNear });
        }
        this._ladderWallTargets = cachedWalls;
      }

      let bestWall = null;
      let bestWallScore = -Infinity;
      for (let i = 0; i < this._ladderWallTargets.length; i++) {
        const { w, foeNear } = this._ladderWallTargets[i];
        let adjOk = false;
        if (w.col > 0 && comp[w.row * GRID_COLS + (w.col - 1)] === uComp) adjOk = true;
        else if (w.col + 1 < GRID_COLS && comp[w.row * GRID_COLS + (w.col + 1)] === uComp) adjOk = true;
        else if (w.row > 0 && comp[(w.row - 1) * GRID_COLS + w.col] === uComp) adjOk = true;
        else if (w.row + 1 < GRID_ROWS && comp[(w.row + 1) * GRID_COLS + w.col] === uComp) adjOk = true;
        if (!adjOk) continue;
        const d = Math.hypot(w.col + 0.5 - u.x, w.row + 0.5 - u.y);
        const s = -d + foeNear * 1.4;
        if (s > bestWallScore) {
          bestWallScore = s;
          bestWall = w;
        }
      }
      if (bestWall) {
        const wd = Math.hypot(bestWall.col + 0.5 - u.x, bestWall.row + 0.5 - u.y);
        return { kind: 'WALL', wall: bestWall, x: bestWall.col + 0.5, y: bestWall.row + 0.5, dist: wd };
      }
    }

    // If Han melee unit has no reachable enemy and intact gates remain, attack nearest reachable gate
    if (u.faction === FACTIONS.HAN && !stats.isRanged && intactGates.length > 0 && !bestEnemy) {
      let nearestGate = null;
      let bestDist = Infinity;
      for (const g of intactGates) {
        if (!this.hasReachableAdjacent(u, g.col, g.row, false)) continue;
        const d = Math.hypot(g.col + 0.5 - u.x, g.row + 0.5 - u.y);
        if (d < bestDist) {
          bestDist = d;
          nearestGate = g;
        }
      }
      if (nearestGate) {
        return { kind: 'GATE', gate: nearestGate, x: nearestGate.col + 0.5, y: nearestGate.row + 0.5, dist: bestDist };
      }
    }

    // Han units advance toward a reachable Command Flag once gates are open or defenders yield
    const anyGateBreached = intactGates.length < this.stage.gates.length || this.stage.gates.length === 0;
    const fc = this.stage.flagPos.col;
    const fr = this.stage.flagPos.row;
    const canReachFlag = stats.isRanged || (uComp !== -1 && comp[fr * GRID_COLS + fc] === uComp);
    if (u.faction === FACTIONS.HAN && canReachFlag && (anyGateBreached || !bestEnemy)) {
      const flagX = this.stage.flagPos.col + 0.5;
      const flagY = this.stage.flagPos.row + 0.5;
      const flagDist = Math.hypot(flagX - u.x, flagY - u.y);
      if (!bestEnemy || (flagDist < 3.0 && bestEnemy.dist > 1.8)) {
        bestEnemy = { kind: 'FLAG', x: flagX, y: flagY, dist: flagDist };
      }
    }

    if (u.faction === FACTIONS.HAN && u.playerOrder?.kind === 'HOLD') {
      if (bestEnemy && bestEnemy.kind !== 'FLAG' && bestEnemy.dist <= effectiveRange) {
        return bestEnemy;
      }
      return null;
    }

    return bestEnemy;
  }

  _triggerGeneralFall(unit) {
    if (unit.type !== UNIT_TYPES.GENERAL || unit._generalFellEmitted) return;
    unit._generalFellEmitted = true;
    const shock = UNIT_STATS.GENERAL.fallMoraleShock || 26;
    this.emitCallout('callout.general_fall', unit.x, unit.y - 0.4, PALETTE.moraleLow);
    this._forEachNearbyUnit(unit.x, unit.y, 5.5, (ally) => {
      if (!ally.alive || ally.routed || ally.faction !== unit.faction || ally.id === unit.id) return;
      if (Math.hypot(ally.x - unit.x, ally.y - unit.y) <= 5.5) {
        this.applyMoraleDamage(ally, shock, unit.x, unit.y);
      }
    });
  }

  applyMoraleDamage(target, amount, sourceX, sourceY) {
    if (!target.alive || target.routed) return;
    if (target._generalAura) {
      amount *= 1 - UNIT_STATS.GENERAL.auraMoraleResist;
    }
    if (target.deathGround && DEATH_GROUND_BUFF.immuneToRout) {
      target.morale = Math.max(20, target.morale - amount * 0.4);
      return;
    }

    target.morale = Math.max(0, target.morale - amount);
    if (target.morale <= 0) {
      target.routed = true;
      target.concealed = false;
      this.emitCallout('callout.routed', target.x, target.y - 0.35, PALETTE.moraleLow);
      this.emitEvent('rout', { unit: target, sourceX, sourceY });
      if (target.faction === FACTIONS.CHU) this.addMomentum(8);
      this._triggerGeneralFall(target);

      // Localized morale penalty to nearby allies (routing cascade)
      this._forEachNearbyUnit(target.x, target.y, 2.7, (ally) => {
        if (!ally.alive || ally.routed || ally.faction !== target.faction || ally.id === target.id) return;
        if (Math.hypot(ally.x - target.x, ally.y - target.y) <= 2.6) {
          this.applyMoraleDamage(ally, 12, target.x, target.y);
        }
      });
    }
  }

  resolveAttack(attacker, target) {
    const stats = UNIT_STATS[attacker.type];
    const terrainA = this.getTerrainAt(attacker.x, attacker.y);
    attacker.concealed = false;
    attacker.facing = Math.atan2(target.y - attacker.y, target.x - attacker.x);
    const generalAtkMult = attacker._generalAura ? 1 + UNIT_STATS.GENERAL.auraAtkBonus : 1.0;

    if (target.kind === 'DECOY') {
      if (stats.isRanged) {
        this.emitEvent('arrow', {
          fromX: attacker.x,
          fromY: attacker.y,
          toX: target.x,
          toY: target.y,
          faction: attacker.faction,
        });
      }
      return;
    }

    if (attacker.type === UNIT_TYPES.TREBUCHET) {
      if ((attacker.ammo ?? 0) <= 0) return;
      attacker.ammo -= 1;
      const dist = Math.hypot(target.x - attacker.x, target.y - attacker.y);
      const flightTime = Math.max(0.75, Math.min(1.65, dist * 0.135));
      this.projectiles.push({
        id: this._nextProjId++,
        kind: 'STONE',
        faction: attacker.faction,
        fromX: attacker.x,
        fromY: attacker.y,
        x: attacker.x,
        y: attacker.y,
        prevX: attacker.x,
        prevY: attacker.y,
        toX: target.x,
        toY: target.y,
        progress: 0,
        flightTime,
        splashRadius: stats.splashRadius || 1.35,
        atk: stats.atk * generalAtkMult * (attacker.deathGround ? DEATH_GROUND_BUFF.atkMult : 1),
        structureDamage: (stats.structureDamage || 95) * generalAtkMult,
        moraleShock: stats.moraleShock || 22,
        splashFriendly: true,
      });
      this.emitEvent('stoneLaunch', { fromX: attacker.x, fromY: attacker.y, toX: target.x, toY: target.y, faction: attacker.faction });
      if (attacker.ammo === 0) {
        this.emitCallout('callout.out_of_ammo', attacker.x, attacker.y - 0.35, PALETTE.parchment);
      }
      return;
    }

    if (target.kind === 'WALL' && attacker.type === UNIT_TYPES.ENGINEER) {
      const sapDmg = (stats.wallSapDamage || 38) * generalAtkMult * (attacker.deathGround ? DEATH_GROUND_BUFF.atkMult : 1);
      this.damageWall(target.wall.col, target.wall.row, sapDmg);
      return;
    }

    if (target.kind === 'GATE') {
      const gate = target.gate;
      if (gate.breached) return;
      let dmg = stats.atk * stats.gateDamageMult * generalAtkMult;
      if (attacker.deathGround) dmg *= DEATH_GROUND_BUFF.atkMult;
      gate.hp = Math.max(0, gate.hp - dmg);
      this.emitEvent('gateHit', { gate, dmg, attacker });

      if (gate.hp <= 0 && !gate.breached) {
        gate.breached = true;
        this.emitEvent('gateBreach', { gate });
        this.emitCallout('callout.gate_breached', gate.col + 0.5, gate.row + 0.2, '#e2a354');
        this.addMomentum(12);

        // Losing a City Gate causes heavy morale shock to Chu defenders
        for (const u of this.units) {
          if (u.alive && !u.routed && u.faction === FACTIONS.CHU) {
            this.applyMoraleDamage(u, 18, gate.col + 0.5, gate.row + 0.5);
          }
        }
      }
      return;
    }

    if (attacker.type === UNIT_TYPES.GREAT_CROSSBOW && target.kind === 'UNIT') {
      const dx = target.x - attacker.x;
      const dy = target.y - attacker.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const rayLen = dist + (stats.pierceLength || 3.4);
      const endX = Math.max(0.2, Math.min(GRID_COLS - 0.2, attacker.x + ux * rayLen));
      const endY = Math.max(0.2, Math.min(GRID_ROWS - 0.2, attacker.y + uy * rayLen));
      const enemies = attacker.faction === FACTIONS.HAN ? this._activeChu : this._activeHan;
      const hits = [];
      for (const e of enemies) {
        if (!e.alive || e.routed || e.concealed) continue;
        const rx = e.x - attacker.x;
        const ry = e.y - attacker.y;
        const proj = rx * ux + ry * uy;
        if (proj < 0.4 || proj > rayLen) continue;
        const perp = Math.abs(rx * -uy + ry * ux);
        if (perp <= 0.5) hits.push({ unit: e, proj });
      }
      hits.sort((a, b) => a.proj - b.proj);
      const maxTargets = stats.pierceMaxTargets || 4;
      const falloffs = [1.0, 0.85, 0.7, 0.55];
      for (let i = 0; i < Math.min(maxTargets, hits.length); i++) {
        const hitUnit = hits[i].unit;
        const defStats = UNIT_STATS[hitUnit.type];
        const terrainD = this.getTerrainAt(hitUnit.x, hitUnit.y);
        let bdmg = stats.atk * falloffs[i] * generalAtkMult * this.getCoverMult(attacker, hitUnit);
        bdmg *= TERRAIN_CONFIG[terrainA].archerDmgMult || 1.0;
        bdmg *= TERRAIN_CONFIG[terrainD].arrowDmgMult || 1.0;
        if (attacker.deathGround) bdmg *= DEATH_GROUND_BUFF.atkMult;
        bdmg = Math.max(6, bdmg - defStats.armor * 0.45);
        if (hitUnit.deathGround) bdmg *= DEATH_GROUND_BUFF.dmgTakenMult;
        hitUnit.hp = Math.max(0, hitUnit.hp - bdmg);
        hitUnit.hitFlash = 0.2;
        this.emitEvent('hit', { attacker, defender: hitUnit, dmg: bdmg, isRanged: true, isFlank: false });
        this.applyMoraleDamage(hitUnit, (stats.moraleShock || 14) * falloffs[i], attacker.x, attacker.y);
        if (hitUnit.hp <= 0) {
          hitUnit.alive = false;
          this.emitEvent('death', { unit: hitUnit });
          this._triggerGeneralFall(hitUnit);
        }
      }
      this.emitEvent('greatBolt', { fromX: attacker.x, fromY: attacker.y, toX: endX, toY: endY, faction: attacker.faction });
      return;
    }

    if (target.kind !== 'UNIT' || !target.unit.alive) return;
    const defender = target.unit;
    if (!stats.isRanged && this.isMeleeBlocked(attacker, defender)) return;
    const defStats = UNIT_STATS[defender.type];
    const terrainD = this.getTerrainAt(defender.x, defender.y);

    // Angle check for Flanking / Rear Charge
    const attackAngle = Math.atan2(defender.y - attacker.y, defender.x - attacker.x);
    let angleDiff = Math.abs(attackAngle - defender.facing);
    if (angleDiff > Math.PI) angleDiff = Math.PI * 2 - angleDiff;
    const isFlankOrRear = angleDiff < 1.95;

    let dmg = stats.atk * generalAtkMult * this.getCoverMult(attacker, defender);
    let moraleShock = stats.moraleShock;

    if (attacker.deathGround) {
      dmg *= DEATH_GROUND_BUFF.atkMult;
    }

    if (stats.isRanged) {
      dmg *= TERRAIN_CONFIG[terrainA].archerDmgMult || 1.0;
      dmg *= TERRAIN_CONFIG[terrainD].arrowDmgMult || 1.0;
      if (this.stratagems.nightRaidTimer > 0 && defender.faction === FACTIONS.HAN) {
        dmg *= 0.5;
      }

      if (!isFlankOrRear && defStats.frontalArrowReduction) {
        dmg *= 1 - defStats.frontalArrowReduction;
      }

      if (!defStats.allyArrowCoverRadius) {
        let bestShieldCover = 0;
        this._forEachNearbyUnit(defender.x, defender.y, 1.8, (ally) => {
          if (!ally.alive || ally.routed || ally.faction !== defender.faction) return;
          const allyCover = UNIT_STATS[ally.type]?.allyArrowCoverRadius || 0;
          if (!allyCover) return;
          if (Math.hypot(ally.x - defender.x, ally.y - defender.y) <= allyCover) {
            bestShieldCover = Math.max(bestShieldCover, UNIT_STATS[ally.type].allyArrowCoverReduction || 0);
          }
        });
        if (bestShieldCover > 0) {
          dmg *= 1 - bestShieldCover;
        }
      }

      if (target.dist < 1.35) {
        dmg *= stats.meleePenalty ?? 0.5;
      }

      this.emitEvent('arrow', {
        fromX: attacker.x,
        fromY: attacker.y,
        toX: defender.x,
        toY: defender.y,
        faction: attacker.faction,
      });
    } else {
      if (terrainA === TERRAIN.HILL && terrainD !== TERRAIN.HILL) {
        dmg *= 1 + (TERRAIN_CONFIG[TERRAIN.HILL].downhillChargeBonus || 0.2);
      }

      if (stats.isMounted) {
        if (isFlankOrRear) {
          dmg *= stats.flankDamageMult;
          moraleShock *= stats.flankMoraleShockMult;
          this.emitCallout('callout.flank', defender.x, defender.y - 0.35, '#e2a354');
        } else if (defStats.antiCavalryBracedMult >= 1.5) {
          dmg *= stats.frontalInfantryPenalty || 0.55;
          this.emitCallout('callout.braced', defender.x, defender.y - 0.35, PALETTE.hanPrimary);
        }
      } else if (isFlankOrRear) {
        dmg *= 1.18;
        moraleShock *= 1.3;
      }

      if (stats.antiCavalryBracedMult && defStats.isMounted && !isFlankOrRear) {
        dmg *= stats.antiCavalryBracedMult;
      }

      const armorAfterPierce = defStats.armor * (1 - (stats.armorPierce || 0));
      const effectiveArmor = isFlankOrRear ? armorAfterPierce * 0.45 : armorAfterPierce;
      dmg = Math.max(4, dmg - effectiveArmor);
    }

    if (defender.deathGround) {
      dmg *= DEATH_GROUND_BUFF.dmgTakenMult;
    }

    if (attacker.ambushShockReady) {
      moraleShock += 18;
      dmg *= 1.25;
      attacker.ambushShockReady = false;
    }
    if (this.stratagems.feignedRetreat?.phase === 'RETREAT' && defender.faction === FACTIONS.HAN) {
      dmg *= 0.65;
    }

    defender.hp = Math.max(0, defender.hp - dmg);
    defender.hitFlash = 0.2;
    this.emitEvent('hit', { attacker, defender, dmg, isRanged: stats.isRanged, isFlank: isFlankOrRear });

    this.applyMoraleDamage(defender, moraleShock, attacker.x, attacker.y);

    if (defender.hp <= 0) {
      defender.alive = false;
      this.emitEvent('death', { unit: defender });
      if (defender.faction === FACTIONS.CHU) this.addMomentum(8);
      this._triggerGeneralFall(defender);
      this._forEachNearbyUnit(defender.x, defender.y, 2.5, (ally) => {
        if (!ally.alive || ally.routed || ally.faction !== defender.faction) return;
        if (Math.hypot(ally.x - defender.x, ally.y - defender.y) <= 2.3) {
          this.applyMoraleDamage(ally, 9, defender.x, defender.y);
        }
      });
    }
  }

  // Flat shots lobbed across an intact rampart from open ground lose force.
  getCoverMult(attacker, defender) {
    if (!UNIT_STATS[attacker.type].isRanged || !this.stage.gates.some((g) => !g.breached)) return 1;
    const terrain = this.getTerrainAt(attacker.x, attacker.y);
    if (terrain === TERRAIN.WALL || terrain === TERRAIN.HILL) return 1;
    const crosses =
      (attacker.x < this.wallCol && defender.x > this.wallCol + 0.5) ||
      (attacker.x > this.wallCol + 0.5 && defender.x < this.wallCol);
    return crosses ? WALL_COVER_MULT : 1;
  }

  getSpeedMult(u) {
    let mult = 1;
    if (this.stratagems.nightRaidTimer > 0 && u.faction === FACTIONS.HAN) {
      mult *= 1.35;
    }
    if (u.faction === FACTIONS.CHU && this.stratagems.mudZones?.length > 0) {
      for (const mz of this.stratagems.mudZones) {
        if (Math.hypot(u.x - mz.x, u.y - mz.y) <= mz.radius) {
          mult *= 0.58;
          break;
        }
      }
    }
    return mult;
  }

  _stepGates() {
    const dt = this.fixedDt;
    for (const g of this.stage.gates) {
      const occupied = this.units.some((u) => u.alive && !u.fled && Math.floor(u.x) === g.col && Math.floor(u.y) === g.row);
      g.sallyOpenTimer = Math.max(0, (g.sallyOpenTimer || 0) - dt);
      if (occupied && !g.breached && g.sallyOpenTimer <= dt) {
        g.sallyOpenTimer = dt * 3;
      }
      g.sallyCooldown = Math.max(0, (g.sallyCooldown || 0) - dt);
      if (g.breached || g.sallyOpenTimer > 0 || g.sallyCooldown > 0) continue;

      const gateKey = `${g.col},${g.row}`;
      const wantsCross = this.units.some(
        (u) =>
          u.alive &&
          !u.fled &&
          u.faction === FACTIONS.CHU &&
          u._wantsGateKey === gateKey &&
          Math.hypot(u.x - (g.col + 0.5), u.y - (g.row + 0.5)) <= 2.1
      );
      if (!wantsCross) continue;
      g.sallyOpenTimer = SALLY_OPEN_SEC;
      g.sallyCooldown = SALLY_COOLDOWN_SEC;
      this.emitCallout('callout.gate_sally', g.col + 0.5, g.row + 0.2, PALETTE.chuAccent);
    }
  }

  _moveWithCollision(u, vx, vy, dt, allowOutOfBounds = false) {
    const minX = allowOutOfBounds ? -0.6 : 0.3;
    const maxX = allowOutOfBounds ? GRID_COLS + 0.6 : GRID_COLS - 0.3;
    const minY = allowOutOfBounds ? -0.6 : 0.3;
    const maxY = allowOutOfBounds ? GRID_ROWS + 0.6 : GRID_ROWS - 0.3;

    const nextX = Math.max(minX, Math.min(maxX, u.x + vx * dt));
    const nextY = Math.max(minY, Math.min(maxY, u.y + vy * dt));
    const nc = Math.floor(nextX);
    const nr = Math.floor(nextY);
    const inBounds = nc >= 0 && nc < GRID_COLS && nr >= 0 && nr < GRID_ROWS;

    if (!inBounds && allowOutOfBounds) {
      u.x = nextX;
      u.y = nextY;
      return;
    }

    if (this.canStepBetween(u.x, u.y, nextX, nextY, u.type, true, u.faction)) {
      u.x = nextX;
      u.y = nextY;
    } else if (this.isTilePassable(nc, Math.floor(u.y), u.type, u.faction)) {
      u.x = nextX;
    } else if (this.isTilePassable(Math.floor(u.x), nr, u.type, u.faction)) {
      u.y = nextY;
    }
  }

  _applySeparation(u, vx, vy) {
    const uOnWall = this.isOnWall(u);
    const minSep = 0.52;
    const minSepSq = minSep * minSep;
    this._forEachNearbyUnit(u.x, u.y, 0.75, (other) => {
      if (other.id === u.id || !other.alive || other.fled) return;
      if (this.isOnWall(other) !== uOnWall) return;
      const sx = u.x - other.x;
      const sy = u.y - other.y;
      const sdSq = sx * sx + sy * sy;
      if (sdSq > 0.000001 && sdSq < minSepSq) {
        const sd = Math.sqrt(sdSq);
        const push = ((minSep - sd) / minSep) * 1.1;
        vx += (sx / sd) * push;
        vy += (sy / sd) * push;
      }
    });
    return { vx, vy };
  }

  _getRoutedFlowField(faction, unitType) {
    this._ensureConnectivity();
    const isFoot = Boolean(UNIT_STATS[unitType]?.isFoot);
    const isArcher = unitType === UNIT_TYPES.ARCHER;
    const key = `${faction}|${isArcher ? 2 : isFoot ? 1 : 0}`;
    const cached = this._routedFlowCache.get(key);
    if (cached) return cached;

    const total = GRID_COLS * GRID_ROWS;
    const homeCol = faction === FACTIONS.HAN ? 0 : GRID_COLS - 1;
    const allowIntactGates = faction === FACTIONS.CHU;
    const canWalk = (c, r) =>
      this.isTilePassable(c, r, unitType) ||
      (isFoot && this.stage.grid[r][c] === TERRAIN.WALL) ||
      (allowIntactGates && this.stage.grid[r][c] === TERRAIN.GATE);

    const buildFromSeeds = (seeds) => {
      const nextIdx = new Int16Array(total).fill(-1);
      const dist = this._bfsDist;
      dist.fill(-1);
      const queue = this._bfsQueue;
      let head = 0;
      let tail = 0;
      for (const idx of seeds) {
        dist[idx] = 0;
        nextIdx[idx] = idx;
        queue[tail++] = idx;
      }
      while (head < tail) {
        const curr = queue[head++];
        const cc = curr % GRID_COLS;
        const cr = Math.floor(curr / GRID_COLS);
        const nd = dist[curr] + 1;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nc = cc + dc;
          const nr = cr + dr;
          if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
          const nIdx = nr * GRID_COLS + nc;
          if (dist[nIdx] !== -1 || !this.canTraverseEdge(nc, nr, cc, cr, unitType, allowIntactGates, isFoot)) continue;
          dist[nIdx] = nd;
          nextIdx[nIdx] = curr;
          queue[tail++] = nIdx;
        }
      }
      return nextIdx;
    };

    const homeSeeds = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      if (canWalk(homeCol, r)) homeSeeds.push(r * GRID_COLS + homeCol);
    }
    const homeNext = buildFromSeeds(homeSeeds);

    const borderSeeds = [];
    for (let c = 0; c < GRID_COLS; c++) {
      if (canWalk(c, 0)) borderSeeds.push(c);
      if (canWalk(c, GRID_ROWS - 1)) borderSeeds.push((GRID_ROWS - 1) * GRID_COLS + c);
    }
    const borderNext = buildFromSeeds(borderSeeds);

    const result = { homeNext, borderNext };
    this._routedFlowCache.set(key, result);
    return result;
  }

  _stepRoutedUnit(u, stats, dt) {
    const fleeSpeed = stats.speed * 1.15;
    const curC = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(u.x)));
    const curR = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(u.y)));
    const homeCol = u.faction === FACTIONS.HAN ? 0 : GRID_COLS - 1;
    const homeDir = u.faction === FACTIONS.HAN ? -1 : 1;

    if (curC === homeCol && this.isTilePassable(curC, curR, u.type)) {
      u.facing = homeDir < 0 ? Math.PI : 0;
      this._moveWithCollision(u, homeDir * fleeSpeed, 0, dt, true);
      u.isMoving = true;
      if (u.x < -0.35 || u.x > GRID_COLS + 0.35) u.fled = true;
      return;
    }

    const { homeNext, borderNext } = this._getRoutedFlowField(u.faction, u.type);
    const startIdx = curR * GRID_COLS + curC;
    let nxt = homeNext[startIdx];
    let usingBorder = false;
    if (nxt === -1) {
      nxt = borderNext[startIdx];
      usingBorder = true;
    }

    if (nxt === -1) {
      u.isMoving = false;
      return;
    }

    if (usingBorder && nxt === startIdx && (curR === 0 || curR === GRID_ROWS - 1)) {
      const edgeDir = curR === 0 ? -1 : 1;
      u.facing = edgeDir < 0 ? -Math.PI / 2 : Math.PI / 2;
      this._moveWithCollision(u, 0, edgeDir * fleeSpeed, dt, true);
      u.isMoving = true;
      if (u.y < -0.35 || u.y > GRID_ROWS + 0.35) u.fled = true;
      return;
    }

    const nc = nxt % GRID_COLS;
    const nr = Math.floor(nxt / GRID_COLS);
    if (u.faction === FACTIONS.CHU && this.stage.grid[nr][nc] === TERRAIN.GATE) {
      u._wantsGateKey = `${nc},${nr}`;
    } else {
      const activeFlow = usingBorder ? borderNext : homeNext;
      const nxt2 = activeFlow[nxt];
      if (nxt2 !== -1 && nxt2 !== nxt) {
        const c2 = nxt2 % GRID_COLS;
        const r2 = Math.floor(nxt2 / GRID_COLS);
        if (u.faction === FACTIONS.CHU && this.stage.grid[r2][c2] === TERRAIN.GATE) {
          u._wantsGateKey = `${c2},${r2}`;
        }
      }
    }

    const dx = nc + 0.5 - u.x;
    const dy = nr + 0.5 - u.y;
    const len = Math.hypot(dx, dy);
    if (len > 0.02) {
      const vx = (dx / len) * fleeSpeed;
      const vy = (dy / len) * fleeSpeed;
      this._moveWithCollision(u, vx, vy, dt, false);
      u.facing = Math.atan2(vy, vx);
      u.isMoving = Math.hypot(u.x - u.prevX, u.y - u.prevY) > 0.002;
    } else {
      u.isMoving = false;
    }
  }

  _snapshotRenderState() {
    for (const u of this.units) {
      u.prevX = u.x;
      u.prevY = u.y;
      u.prevFacing = u.facing;
      u.prevAnimPhase = u.animPhase;
    }
    this.stratagems.snapshotForRender();
  }

  _applyScheduledInputsForCurrentTick() {
    while (
      this._scheduledCursor < this._scheduledInputs.length &&
      this._scheduledInputs[this._scheduledCursor].tick <= this.tick
    ) {
      const entry = this._scheduledInputs[this._scheduledCursor++];
      if (entry.id === 'ORDER' && entry.unitIds && entry.unitOrder) {
        this.issueOrder(entry.unitIds, entry.unitOrder);
      } else if (entry.id === 'AIM' && entry.unitId) {
        this.issueArtilleryAim(entry.unitId, entry.target?.x ?? null, entry.target?.y ?? null);
      } else {
        this.activateStratagem(entry.id, entry.target);
      }
    }
  }

  _updateGeneralAuras() {
    if (!this._hasGenerals) return;
    const auraR = UNIT_STATS.GENERAL.auraRadius || 4.2;
    for (const u of this.units) u._generalAura = false;
    for (const g of this.units) {
      if (!g.alive || g.routed || g.type !== UNIT_TYPES.GENERAL) continue;
      this._forEachNearbyUnit(g.x, g.y, auraR + 0.2, (ally) => {
        if (!ally.alive || ally.routed || ally.faction !== g.faction) return;
        if (Math.hypot(ally.x - g.x, ally.y - g.y) <= auraR) {
          ally._generalAura = true;
        }
      });
    }
  }

  _stepProjectiles(dt) {
    if (this.projectiles.length === 0) return;
    const survivors = [];
    for (const p of this.projectiles) {
      p.prevX = p.x;
      p.prevY = p.y;
      p.progress += dt / Math.max(0.25, p.flightTime);
      const t = Math.min(1, p.progress);
      p.x = p.fromX + (p.toX - p.fromX) * t;
      p.y = p.fromY + (p.toY - p.fromY) * t;
      if (p.progress < 1) {
        survivors.push(p);
        continue;
      }
      this._resolveProjectileImpact(p);
    }
    this.projectiles = survivors;
  }

  _resolveProjectileImpact(p) {
    const ix = p.toX;
    const iy = p.toY;
    if (p.kind === 'STONE') {
      for (const g of this.stage.gates) {
        if (g.breached) continue;
        if (Math.hypot(g.col + 0.5 - ix, g.row + 0.5 - iy) <= 1.05) {
          g.hp = Math.max(0, g.hp - p.structureDamage);
          this.emitEvent('gateHit', { gate: g, dmg: p.structureDamage });
          if (g.hp <= 0 && !g.breached) {
            g.breached = true;
            this.emitEvent('gateBreach', { gate: g });
            this.emitCallout('callout.gate_breached', g.col + 0.5, g.row + 0.2, '#e2a354');
          }
        }
      }
      const wallHits = [];
      for (const w of this.walls.values()) {
        if (Math.hypot(w.col + 0.5 - ix, w.row + 0.5 - iy) <= 1.05) {
          wallHits.push([w.col, w.row]);
        }
      }
      for (const [wc, wr] of wallHits) {
        this.damageWall(wc, wr, p.structureDamage);
      }
      for (const eng of this.wallEngines) {
        if (!eng.alive) continue;
        if (Math.hypot(eng.col + 0.5 - ix, eng.row + 0.5 - iy) <= 1.1) {
          eng.hp = Math.max(0, eng.hp - p.structureDamage);
          if (eng.hp <= 0) eng.alive = false;
        }
      }
    }

    const r = p.splashRadius || 0.75;
    this._forEachNearbyUnit(ix, iy, r + 0.3, (target) => {
      if (!target.alive || target.fled) return;
      const d = Math.hypot(target.x - ix, target.y - iy);
      if (d > r) return;
      const isFriendly = target.faction === p.faction;
      if (isFriendly && !p.splashFriendly) return;
      const falloff = Math.max(0.35, 1 - (d / r) * 0.65);
      const defStats = UNIT_STATS[target.type];
      const friendMult = isFriendly ? 0.55 : 1.0;
      let dmg = Math.max(6, (p.atk - defStats.armor * 0.3) * falloff * friendMult);
      if (target.deathGround) dmg *= DEATH_GROUND_BUFF.dmgTakenMult;
      target.hp = Math.max(0, target.hp - dmg);
      target.hitFlash = 0.22;
      this.emitEvent('hit', { attacker: null, defender: target, dmg, isRanged: true, isFlank: false });
      this.applyMoraleDamage(target, (p.moraleShock || 14) * falloff * friendMult, ix, iy);
      if (target.hp <= 0) {
        target.alive = false;
        this.emitEvent('death', { unit: target });
        this._triggerGeneralFall(target);
      }
    });
    this.emitEvent('artilleryImpact', { x: ix, y: iy, radius: r, kind: p.kind });
  }

  _stepSiegeWork(u, stats, dt) {
    if (!u.alive || u.routed || u.faction !== FACTIONS.HAN) return;
    const uc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(u.x)));
    const ur = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(u.y)));

    if (u.type === UNIT_TYPES.ENGINEER && this.moats.size > 0) {
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const m = this.moats.get(`${uc + dc},${ur + dr}`);
        if (m && !m.bridged) {
          m.fillProgress += dt * (stats.moatFillRate || 1.0);
          if (m.fillProgress >= m.fillNeeded) {
            m.bridged = true;
            this._connectivityKey = '';
            this.emitEvent('moatBridged', { col: m.col, row: m.row });
            this.emitCallout('callout.moat_bridged', m.col + 0.5, m.row + 0.2, PALETTE.hanAccent);
            this.addMomentum(5);
          }
          break;
        }
      }
    }

    if (u.type === UNIT_TYPES.SIEGE_TOWER && !u.dockedWall && this.stage.grid[ur][uc] !== TERRAIN.WALL) {
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const wc = uc + dc;
        const wr = ur + dr;
        const w = this.walls.get(`${wc},${wr}`);
        if (!w || w.collapsed) continue;
        const occupied = this.units.some(
          (other) => other.alive && other.dockedWall && other.dockedWall.col === wc && other.dockedWall.row === wr
        );
        if (occupied) continue;
        u.dockedWall = { col: wc, row: wr, fromCol: uc, fromRow: ur };
        this._connectivityKey = '';
        this.emitEvent('towerDocked', { unit: u, col: wc, row: wr });
        this.emitCallout('callout.tower_docked', wc + 0.5, wr + 0.2, PALETTE.hanAccent);
        this.addMomentum(6);
        break;
      }
    }

    if (u.hasLadder && this.stage.grid[ur][uc] !== TERRAIN.WALL) {
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const wc = uc + dc;
        const wr = ur + dr;
        const w = this.walls.get(`${wc},${wr}`);
        if (!w || w.collapsed) continue;
        const exists = this.ladders.some((l) => l.active && l.col === wc && l.row === wr && l.fromCol === uc && l.fromRow === ur);
        if (!exists) {
          u.hasLadder = false;
          const ladder = {
            id: this._nextLadderId++,
            col: wc,
            row: wr,
            fromCol: uc,
            fromRow: ur,
            hp: 90,
            maxHp: 90,
            active: true,
            pushProgress: 0,
          };
          this.ladders.push(ladder);
          this._connectivityKey = '';
          this.emitEvent('ladderPlanted', { ladder, unit: u });
          this.emitCallout('callout.ladder_planted', wc + 0.5, wr + 0.25, PALETTE.hanAccent);
          this.addMomentum(4);
          break;
        }
      }
    }
  }

  _stepLadders(dt) {
    if (this.ladders.length === 0) return;
    let changed = false;
    const kept = [];
    for (const l of this.ladders) {
      if (!l.active || !this.walls.has(`${l.col},${l.row}`)) {
        changed = true;
        continue;
      }
      let chuPushers = 0;
      let hanClimbers = 0;
      this._forEachNearbyUnit(l.col + 0.5, l.row + 0.5, 1.35, (u) => {
        if (!u.alive || u.routed) return;
        const d = Math.hypot(u.x - (l.col + 0.5), u.y - (l.row + 0.5));
        if (d > 1.25) return;
        if (u.faction === FACTIONS.CHU && this.isOnWall(u)) chuPushers++;
        else if (u.faction === FACTIONS.HAN && d <= 0.95) hanClimbers++;
      });
      if (chuPushers > 0) {
        const rate = (hanClimbers > 0 ? 0.12 : 0.28) * Math.min(2, chuPushers);
        l.pushProgress = Math.min(1, l.pushProgress + dt * rate);
      } else {
        l.pushProgress = Math.max(0, l.pushProgress - dt * 0.08);
      }
      if (l.pushProgress >= 1) {
        l.active = false;
        changed = true;
        this.emitEvent('ladderPushed', { ladder: l });
        this.emitCallout('callout.ladder_pushed', l.col + 0.5, l.row + 0.2, PALETTE.chuAccent);
        continue;
      }
      kept.push(l);
    }
    this.ladders = kept;
    if (changed) this._connectivityKey = '';
  }

  _stepWallDefenses(dt) {
    for (const [key, timer] of this._wallDefenseCooldowns.entries()) {
      const next = timer - dt;
      if (next <= 0) this._wallDefenseCooldowns.delete(key);
      else this._wallDefenseCooldowns.set(key, next);
    }
    if (this.wallDefenseStock <= 0 || this.walls.size === 0) return;
    this._wallDefSubTick = (this._wallDefSubTick + 1) % 3;
    if (this._wallDefSubTick !== 0) return;

    for (const w of this.walls.values()) {
      if (this.wallDefenseStock <= 0) break;
      const wKey = `${w.col},${w.row}`;
      if (this._wallDefenseCooldowns.has(wKey)) continue;
      const c0 = Math.max(0, w.col - 1);
      const c1 = Math.min(GRID_COLS - 1, w.col + 1);
      const r0 = Math.max(0, w.row - 1);
      const r1 = Math.min(GRID_ROWS - 1, w.row + 1);
      let hasUnit = false;
      for (let r = r0; r <= r1 && !hasUnit; r++) {
        const off = r * GRID_COLS;
        for (let c = c0; c <= c1; c++) {
          if (this._bucketGrid[off + c].length > 0) {
            hasUnit = true;
            break;
          }
        }
      }
      if (!hasUnit) continue;

      const wx = w.col + 0.5;
      const wy = w.row + 0.5;
      let crewed = false;
      let v1 = null;
      let v2 = null;
      let v3 = null;
      for (let r = r0; r <= r1; r++) {
        const off = r * GRID_COLS;
        for (let c = c0; c <= c1; c++) {
          const bucket = this._bucketGrid[off + c];
          for (let i = 0; i < bucket.length; i++) {
            const u = bucket[i];
            if (!u.alive || u.routed) continue;
            const d = Math.hypot(u.x - wx, u.y - wy);
            if (u.faction === FACTIONS.CHU && this.isOnWall(u) && d <= 1.9) {
              crewed = true;
            } else if (u.faction === FACTIONS.HAN && !this.isOnWall(u) && d <= 1.35) {
              if (!v1) v1 = u;
              else if (!v2) v2 = u;
              else if (!v3) v3 = u;
            }
          }
        }
      }
      if (!crewed || !v1) continue;

      this.wallDefenseStock -= 1;
      this._wallDefenseCooldowns.set(wKey, 7.5);
      const targets = v3 ? [v1, v2, v3] : v2 ? [v1, v2] : [v1];
      for (let i = 0; i < targets.length; i++) {
        const v = targets[i];
        let dmg = 22;
        if (v.deathGround) dmg *= DEATH_GROUND_BUFF.dmgTakenMult;
        v.hp = Math.max(0, v.hp - dmg);
        v.hitFlash = 0.2;
        this.emitEvent('hit', { attacker: null, defender: v, dmg, isRanged: true, isFlank: false });
        this.applyMoraleDamage(v, 10, wx, wy);
        if (v.hp <= 0) {
          v.alive = false;
          this.emitEvent('death', { unit: v });
          this._triggerGeneralFall(v);
        }
      }
      this.emitEvent('wallDefenseDrop', { col: w.col, row: w.row, x: wx, y: wy });
      this.emitCallout('callout.boiling_oil', wx, wy - 0.3, PALETTE.chuAccent);
    }
  }

  _stepWallEngines(dt) {
    for (const eng of this.wallEngines) {
      if (!eng.alive) continue;
      if (!this.walls.has(`${eng.col},${eng.row}`)) {
        eng.alive = false;
        continue;
      }
      eng.cooldown = Math.max(0, eng.cooldown - dt);
      if (eng.cooldown > 0) continue;

      const ex = eng.col + 0.5;
      const ey = eng.row + 0.5;
      let crewed = false;
      this._forEachNearbyUnit(ex, ey, 1.85, (u) => {
        if (u.alive && !u.routed && u.faction === FACTIONS.CHU && Math.hypot(u.x - ex, u.y - ey) <= 1.85) {
          crewed = true;
        }
      });
      if (!crewed) continue;

      let best = null;
      let bestScore = -Infinity;
      for (const h of this._activeHan) {
        if (!h.alive || h.routed || h.concealed) continue;
        const d = Math.hypot(h.x - ex, h.y - ey);
        if (d < eng.minRange || d > eng.range) continue;
        const st = UNIT_STATS[h.type];
        const prio = st?.isEngine ? 8 : st?.isRanged ? 3 : 0;
        const score = prio - d * 0.5;
        if (score > bestScore) {
          bestScore = score;
          best = h;
        }
      }
      if (!best) continue;
      eng.cooldown = 3.8;
      const d = Math.hypot(best.x - ex, best.y - ey);
      this.projectiles.push({
        id: this._nextProjId++,
        kind: 'WALL_BOLT',
        faction: FACTIONS.CHU,
        fromX: ex,
        fromY: ey,
        x: ex,
        y: ey,
        prevX: ex,
        prevY: ey,
        toX: best.x,
        toY: best.y,
        progress: 0,
        flightTime: Math.max(0.45, Math.min(1.05, d * 0.1)),
        splashRadius: 0.72,
        atk: eng.atk,
        structureDamage: 0,
        moraleShock: 10,
        splashFriendly: false,
      });
      this.emitEvent('stoneLaunch', { fromX: ex, fromY: ey, toX: best.x, toY: best.y, faction: FACTIONS.CHU });
    }
  }

  _stepHorseArcherKite(u, target, moveSpeed, dt) {
    const dx = u.x - target.x;
    const dy = u.y - target.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const candDirs = [
      [ux, uy],
      [ux * 0.7 - uy * 0.7, uy * 0.7 + ux * 0.7],
      [ux * 0.7 + uy * 0.7, uy * 0.7 - ux * 0.7],
      [-uy, ux],
      [uy, -ux],
    ];
    for (const [cx, cy] of candDirs) {
      const nx = Math.max(0.35, Math.min(GRID_COLS - 0.35, u.x + cx * moveSpeed * dt));
      const ny = Math.max(0.35, Math.min(GRID_ROWS - 0.35, u.y + cy * moveSpeed * dt));
      if (this.canStepBetween(u.x, u.y, nx, ny, u.type, false, u.faction)) {
        const sep = this._applySeparation(u, cx * moveSpeed * 0.88, cy * moveSpeed * 0.88);
        this._moveWithCollision(u, sep.vx, sep.vy, dt, false);
        u.isMoving = Math.hypot(u.x - u.prevX, u.y - u.prevY) > 0.002;
        return;
      }
    }
    u.isMoving = false;
  }

  // Advances the battle by exactly one fixed 30 Hz tick (1/30 s).
  stepTick() {
    if (this.finished) return;

    this._snapshotRenderState();
    this._applyScheduledInputsForCurrentTick();

    const dt = this.fixedDt;
    this.tick += 1;
    this.elapsed = this.tick / this.tickRate;

    this.stratagems.update(dt, this);
    this._rebuildSpatialBuckets();
    if (this._activeHan.some((u) => u.hitFlash > 0) || this._activeChu.some((u) => u.hitFlash > 0)) {
      this.addMomentum(1.4 * dt);
    }
    this._ensureConnectivity();
    this.updateConcealment();
    this._updateGeneralAuras();
    this._stepGates();
    this._stepLadders(dt);
    this._stepWallDefenses(dt);
    this._stepWallEngines(dt);
    this._stepProjectiles(dt);

    for (const u of this.units) {
      if (!u.alive || u.fled) continue;
      u._wantsGateKey = null;
      u._lastBfs = null;
      u.animPhase += dt * 5.2;
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);
      if (u.ambushBuffTimer > 0) u.ambushBuffTimer = Math.max(0, u.ambushBuffTimer - dt);
      if (u.attackTimer > 0) u.attackTimer = Math.max(0, u.attackTimer - dt);

      const stats = UNIT_STATS[u.type];
      const terrain = this.getTerrainAt(u.x, u.y);
      const terrainSpeed = TERRAIN_CONFIG[terrain].moveSpeedMult[speedProfileKey(u.type)] || 0.7;
      const ambushMult = u.ambushBuffTimer > 0 ? 1.5 : 1.0;
      const moveSpeed = stats.speed * terrainSpeed * ambushMult * this.getSpeedMult(u);

      // Routed behavior: flee toward nearest passable edge exit
      if (u.routed) {
        this._stepRoutedUnit(u, stats, dt);
        continue;
      }

      // Passive slight morale recovery when untouched
      if (u.morale < u.maxMorale && u.hitFlash <= 0) {
        u.morale = Math.min(u.maxMorale, u.morale + 0.55 * dt);
      }

      if (u.faction === FACTIONS.HAN && (u.hasLadder || u.type === UNIT_TYPES.ENGINEER || u.type === UNIT_TYPES.SIEGE_TOWER)) {
        this._stepSiegeWork(u, stats, dt);
      }
      if (u.type === UNIT_TYPES.SIEGE_TOWER && u.dockedWall) {
        u.isMoving = false;
        continue;
      }

      const target = this.selectTarget(u);
      if (!target) {
        u.isMoving = false;
        continue;
      }

      const effectiveRange = this.getUnitEffectiveRange(u);

      const meleeBlocked = !stats.isRanged && target.kind === 'UNIT' && this.isMeleeBlocked(u, target.unit);
      const structureReach = target.kind === 'WALL' || target.kind === 'GATE';
      const inRange = target.dist <= (structureReach ? Math.max(effectiveRange, 1.35) : effectiveRange);
      const aboveMinRange = !stats.minRange || target.dist >= stats.minRange;
      const canAttackWall = target.kind === 'WALL' && u.type === UNIT_TYPES.ENGINEER;
      const actionableTarget = target.kind !== 'FLAG' && target.kind !== 'REPOSITION' && target.kind !== 'MOAT' && (target.kind !== 'WALL' || canAttackWall);

      if (actionableTarget && inRange && aboveMinRange && !meleeBlocked) {
        u.facing = Math.atan2(target.y - u.y, target.x - u.x);
        if (u.attackTimer <= 0) {
          this.resolveAttack(u, target);
          u.attackTimer = stats.attackCooldown;
        }
        if (stats.kitesMelee && target.kind === 'UNIT' && !UNIT_STATS[target.unit.type].isRanged && target.dist < 2.1) {
          this._stepHorseArcherKite(u, target, moveSpeed, dt);
        } else {
          u.isMoving = false;
          const sep = this._applySeparation(u, 0, 0);
          if (Math.hypot(sep.vx, sep.vy) > 0.05) {
            this._moveWithCollision(u, sep.vx * 0.45, sep.vy * 0.45, dt, false);
          }
        }
      } else {
        // Wall archers hold their parapet during combat unless ordered to reposition along walls
        if (target.kind !== 'REPOSITION' && u.type === UNIT_TYPES.ARCHER && terrain === TERRAIN.WALL && target.dist <= effectiveRange * 1.65) {
          u.isMoving = false;
          u.facing = Math.atan2(target.y - u.y, target.x - u.x);
          continue;
        }
        if (u.type === UNIT_TYPES.TREBUCHET && target.dist < (stats.minRange || 0)) {
          u.isMoving = false;
          continue;
        }

        const allowGateGoal = target.kind === 'GATE' || target.kind === 'WALL' || target.kind === 'MOAT';
        const allowIntactGates = u.faction === FACTIONS.CHU;
        const stopInRange = stats.isRanged && target.kind !== 'REPOSITION' && target.kind !== 'FLAG' ? effectiveRange : 0;
        const wp = this.findNextWaypoint(u.x, u.y, target.x, target.y, u.type, {
          allowIntactGateGoal: allowGateGoal,
          allowIntactGates,
          stopInRange,
        });

        if (!wp) {
          u.isMoving = false;
          continue;
        }
        if (u.faction === FACTIONS.CHU && wp.gatesOnPath?.length > 0) {
          u._wantsGateKey = `${wp.gatesOnPath[0].col},${wp.gatesOnPath[0].row}`;
        }

        const dx = wp.x - u.x;
        const dy = wp.y - u.y;
        const len = Math.hypot(dx, dy);

        if (len > 0.02) {
          const sep = this._applySeparation(u, (dx / len) * moveSpeed, (dy / len) * moveSpeed);
          this._moveWithCollision(u, sep.vx, sep.vy, dt, false);
          u.facing = Math.atan2(sep.vy, sep.vx);
          u.isMoving = Math.hypot(u.x - u.prevX, u.y - u.prevY) > 0.002;
        } else {
          u.isMoving = false;
        }
      }
    }

    this._stepCapture(dt);
    this._checkWinLoss();
  }

  // Advances by one fixed tick. Kept for callers invoking step().
  step() {
    this.stepTick();
  }

  // Runs the battle synchronously until completion and returns the summary.
  runToCompletion(maxTicks = MAX_BATTLE_TICKS + 10) {
    while (!this.finished && this.tick < maxTicks) {
      this.stepTick();
    }
    return this.getSummary();
  }

  // Attackers fill the bar while they stand in the circle and no defender does. A defender inside
  // freezes it, and an empty circle drains it. Siege engines cannot hold ground.
  _stepCapture(dt) {
    const flag = { x: this.stage.flagPos.col + 0.5, y: this.stage.flagPos.row + 0.5 };
    let han = 0;
    let chu = 0;
    for (const u of this.units) {
      if (!u.alive || u.routed || u.fled || UNIT_STATS[u.type].isEngine) continue;
      if (Math.hypot(u.x - flag.x, u.y - flag.y) > CAPTURE.RADIUS || this.isMeleeBlocked(u, flag)) continue;
      if (u.faction === FACTIONS.HAN) han++;
      else chu++;
    }

    const state = han === 0 ? 'IDLE' : chu > 0 ? 'CONTESTED' : 'TAKING';
    if (state !== this.captureState && state !== 'IDLE') {
      const key = state === 'TAKING' ? 'callout.capture_start' : 'callout.capture_contested';
      this.emitCallout(key, flag.x, flag.y - 0.9, state === 'TAKING' ? PALETTE.hanAccent : PALETTE.chuAccent);
    }
    this.captureState = state;

    if (state === 'TAKING') {
      this.lastActionTick = this.tick;
      this.flagCaptureProgress += dt * (1 + 0.25 * (Math.min(han, 5) - 1));
      if (this.flagCaptureProgress >= CAPTURE.SECONDS) {
        this.emitCallout('callout.flag_captured', flag.x, flag.y - 0.35, PALETTE.hanAccent);
        this._finishBattle(FACTIONS.HAN, 'FLAG');
      }
    } else if (state === 'IDLE') {
      this.flagCaptureProgress = Math.max(0, this.flagCaptureProgress - dt * 0.5);
    }
  }

  // Nothing has been struck by either side for a long while, so the battle is decided early.
  _isStalled() {
    return this.tick - this.lastActionTick > STALL_TICKS;
  }

  _checkWinLoss() {
    const activeHan = this.units.filter(
      (u) => u.faction === FACTIONS.HAN && u.alive && !u.routed
    ).length;
    const activeChu = this.units.filter(
      (u) => u.faction === FACTIONS.CHU && u.alive && !u.routed
    ).length;

    if (activeChu === 0) {
      this._finishBattle(FACTIONS.HAN, 'ROUT');
    } else if (activeHan === 0) {
      this._finishBattle(FACTIONS.CHU, 'DEFEAT');
    } else if (this.tick > MAX_BATTLE_TICKS || this._isStalled()) {
      this._finishBattle(
        activeHan >= activeChu ? FACTIONS.HAN : FACTIONS.CHU,
        activeHan >= activeChu ? 'ROUT' : 'DEFEAT'
      );
    }
  }

  _finishBattle(winner, reason) {
    if (this.finished) return;
    this.finished = true;
    this.winner = winner;
    this.victoryReason = reason;
    this.emitEvent('battleEnd', this.getSummary());
  }

  getLiveCounts() {
    const hanActive = this.units.filter((u) => u.faction === FACTIONS.HAN && u.alive && !u.routed).length;
    const chuActive = this.units.filter((u) => u.faction === FACTIONS.CHU && u.alive && !u.routed).length;
    return {
      hanActive,
      hanTotal: this.initialCounts[FACTIONS.HAN],
      chuActive,
      chuTotal: this.initialCounts[FACTIONS.CHU],
    };
  }

  getSummary() {
    const counts = this.getLiveCounts();
    return {
      winner: this.winner,
      victoryReason: this.victoryReason,
      ticks: this.tick,
      elapsed: this.elapsed,
      hanTotal: counts.hanTotal,
      hanSurvivors: counts.hanActive,
      hanCasualties: counts.hanTotal - counts.hanActive,
      chuTotal: counts.chuTotal,
      chuDefeated: counts.chuTotal - counts.chuActive,
      doctrineId: this.doctrine.id,
      stratagemInputs: this.getInputLog(),
    };
  }
}
