// Fixed-timestep (30 Hz) auto-battle simulation engine.
// Decoupled from DOM and Canvas so identical inputs produce identical results
// in both the browser and Node.

import {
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
      order: index,
    }))
    .sort((a, b) => a.tick - b.tick || a.order - b.order);
}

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
    this.elapsed = 0;
    this.finished = false;
    this.winner = null;
    this.victoryReason = null;
    this.flagCaptureProgress = 0;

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
    }

    this.units = [];
    this._initUnits(hanDeployments, chuDeployments);
    this.initialCounts = {
      [FACTIONS.HAN]: hanDeployments.length,
      [FACTIONS.CHU]: chuDeployments.length,
    };
  }

  _initUnits(hanDeployments, chuDeployments) {
    const chuMoralePenalty = this.besiegeDays * SIEGE_CONSTANTS.ENEMY_MORALE_REDUCTION_PER_DAY;
    const hanStarvePenalty = this.starving ? SIEGE_CONSTANTS.STARVATION_MORALE_PENALTY : 0;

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
    if (this.listeners && typeof this.listeners[name] === 'function') {
      this.listeners[name](payload);
    }
  }

  emitCallout(i18nKey, x, y, color = '#f5e6c8') {
    this.emitEvent('callout', { key: i18nKey, x, y, color });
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
    return this.inputLog.map((entry) => ({
      tick: entry.tick,
      id: entry.id,
      target: entry.target ? { x: entry.target.x, y: entry.target.y } : null,
    }));
  }

  getTerrainAt(x, y) {
    const c = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(x)));
    const r = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(y)));
    return this.stage.grid[r][c];
  }

  getGateAt(col, row) {
    return this.stage.gates.find((g) => g.col === col && g.row === row) || null;
  }

  isTilePassable(col, row, unitType) {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return false;
    const t = this.stage.grid[row][col];
    if (t === TERRAIN.RIVER) return false;
    if (t === TERRAIN.WALL) return unitType === UNIT_TYPES.ARCHER;
    if (t === TERRAIN.GATE) {
      const gate = this.getGateAt(col, row);
      return gate ? gate.breached : false;
    }
    return true;
  }

  // Lightweight BFS next-step waypoint on the 14x9 grid so units navigate
  // around rivers, through fords, and through breached gates.
  findNextWaypoint(startX, startY, goalX, goalY, unitType, allowIntactGateGoal = false) {
    const sc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(startX)));
    const sr = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(startY)));
    const gc = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(goalX)));
    const gr = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(goalY)));

    if (sc === gc && sr === gr) return { x: goalX, y: goalY };

    const visited = new Uint8Array(GRID_COLS * GRID_ROWS);
    const parent = new Int16Array(GRID_COLS * GRID_ROWS).fill(-1);
    const queue = [sr * GRID_COLS + sc];
    visited[sr * GRID_COLS + sc] = 1;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    let foundIdx = -1;
    let bestFallbackIdx = sr * GRID_COLS + sc;
    let bestFallbackDist = Math.hypot(gc - sc, gr - sr);

    let head = 0;
    while (head < queue.length) {
      const curr = queue[head++];
      const cr = Math.floor(curr / GRID_COLS);
      const cc = curr % GRID_COLS;

      if (cc === gc && cr === gr) {
        foundIdx = curr;
        break;
      }

      const dGoal = Math.hypot(gc - cc, gr - cr);
      if (dGoal < bestFallbackDist) {
        bestFallbackDist = dGoal;
        bestFallbackIdx = curr;
      }

      for (const [dc, dr] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
        const nIdx = nr * GRID_COLS + nc;
        if (visited[nIdx]) continue;

        const isGoalTile = nc === gc && nr === gr;
        const passable =
          this.isTilePassable(nc, nr, unitType) ||
          (allowIntactGateGoal && isGoalTile && this.stage.grid[nr][nc] === TERRAIN.GATE);

        if (!passable) continue;
        visited[nIdx] = 1;
        parent[nIdx] = curr;
        queue.push(nIdx);
      }
    }

    let stepIdx = foundIdx !== -1 ? foundIdx : bestFallbackIdx;
    if (stepIdx === sr * GRID_COLS + sc) {
      return { x: goalX, y: goalY };
    }
    while (parent[stepIdx] !== -1 && parent[stepIdx] !== sr * GRID_COLS + sc) {
      stepIdx = parent[stepIdx];
    }
    return {
      x: (stepIdx % GRID_COLS) + 0.5,
      y: Math.floor(stepIdx / GRID_COLS) + 0.5,
    };
  }

  getActiveGates() {
    return this.stage.gates.filter((g) => !g.breached);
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
    for (const u of this.units) {
      if (!u.alive || u.routed) {
        u.concealed = false;
        continue;
      }
      const terrain = this.getTerrainAt(u.x, u.y);
      if (terrain !== TERRAIN.FOREST) {
        u.concealed = false;
        continue;
      }
      // Revealed if any enemy is within 2.05 tiles
      let spotted = false;
      for (const other of this.units) {
        if (!other.alive || other.routed || other.faction === u.faction) continue;
        if (Math.hypot(other.x - u.x, other.y - u.y) <= 2.05) {
          spotted = true;
          break;
        }
      }
      u.concealed = !spotted;
    }
  }

  selectTarget(u) {
    const decoy = this.stratagems.activeDecoy;
    // Chu units near Decoy Banner are taunted toward the decoy
    if (u.faction === FACTIONS.CHU && decoy) {
      const distDecoy = Math.hypot(decoy.x - u.x, decoy.y - u.y);
      if (distDecoy <= decoy.radius) {
        return { kind: 'DECOY', x: decoy.x, y: decoy.y, dist: distDecoy };
      }
    }

    const intactGates = this.getActiveGates();

    // Han Siege Rams prioritize intact gates above all else
    if (u.faction === FACTIONS.HAN && u.type === UNIT_TYPES.SIEGE_RAM && intactGates.length > 0) {
      let nearestGate = null;
      let bestDist = Infinity;
      for (const g of intactGates) {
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

    // Find best visible enemy unit
    let bestEnemy = null;
    let bestScore = -Infinity;

    for (const e of this.units) {
      if (!e.alive || e.routed || e.faction === u.faction) continue;
      if (e.concealed) continue;

      const dist = Math.hypot(e.x - u.x, e.y - u.y);
      let score = -dist * 2.2;

      if (u.type === UNIT_TYPES.CAVALRY && (e.type === UNIT_TYPES.ARCHER || e.type === UNIT_TYPES.SIEGE_RAM)) {
        score += 3.2;
      }
      if (u.type === UNIT_TYPES.ARCHER && e.type === UNIT_TYPES.CAVALRY) {
        score += 1.4;
      }
      if (u.faction === FACTIONS.CHU && this.doctrine.id === 'XIANG_YU_VANGUARD' && e.type === UNIT_TYPES.SIEGE_RAM) {
        score += 3.5;
      }
      if (!UNIT_STATS[u.type].isRanged && intactGates.length > 0) {
        const wallCol = intactGates[0].col;
        const crossesWall = (u.x < wallCol && e.x > wallCol + 1) || (u.x > wallCol + 1 && e.x < wallCol);
        if (crossesWall && intactGates.length === this.stage.gates.length) {
          score -= 5.0;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestEnemy = { kind: 'UNIT', unit: e, x: e.x, y: e.y, dist };
      }
    }

    // If Han melee unit is blocked by intact gates and no close outside enemy, attack nearest intact gate
    if (u.faction === FACTIONS.HAN && !UNIT_STATS[u.type].isRanged && intactGates.length > 0) {
      const allGatesIntact = intactGates.length === this.stage.gates.length;
      if (allGatesIntact && (!bestEnemy || bestEnemy.x > intactGates[0].col + 0.8)) {
        let nearestGate = intactGates[0];
        let bestDist = Infinity;
        for (const g of intactGates) {
          const d = Math.hypot(g.col + 0.5 - u.x, g.row + 0.5 - u.y);
          if (d < bestDist) {
            bestDist = d;
            nearestGate = g;
          }
        }
        return { kind: 'GATE', gate: nearestGate, x: nearestGate.col + 0.5, y: nearestGate.row + 0.5, dist: bestDist };
      }
    }

    // Once a gate is breached, Han units advance toward the Command Flag when clear
    const anyGateBreached = this.stage.gates.some((g) => g.breached) || this.stage.gates.length === 0;
    if (u.faction === FACTIONS.HAN && anyGateBreached) {
      const flagX = this.stage.flagPos.col + 0.5;
      const flagY = this.stage.flagPos.row + 0.5;
      const flagDist = Math.hypot(flagX - u.x, flagY - u.y);
      if (!bestEnemy || (flagDist < 3.0 && bestEnemy.dist > 1.8)) {
        return { kind: 'FLAG', x: flagX, y: flagY, dist: flagDist };
      }
    }

    return bestEnemy;
  }

  applyMoraleDamage(target, amount, sourceX, sourceY) {
    if (!target.alive || target.routed) return;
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

      // Localized morale penalty to nearby allies (routing cascade)
      for (const ally of this.units) {
        if (!ally.alive || ally.routed || ally.faction !== target.faction || ally.id === target.id) continue;
        const d = Math.hypot(ally.x - target.x, ally.y - target.y);
        if (d <= 2.6) {
          this.applyMoraleDamage(ally, 12, target.x, target.y);
        }
      }
    }
  }

  resolveAttack(attacker, target) {
    const stats = UNIT_STATS[attacker.type];
    const terrainA = this.getTerrainAt(attacker.x, attacker.y);
    attacker.concealed = false;
    attacker.facing = Math.atan2(target.y - attacker.y, target.x - attacker.x);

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

    if (target.kind === 'GATE') {
      const gate = target.gate;
      if (gate.breached) return;
      let dmg = stats.atk * stats.gateDamageMult;
      if (attacker.deathGround) dmg *= DEATH_GROUND_BUFF.atkMult;
      gate.hp = Math.max(0, gate.hp - dmg);
      this.emitEvent('gateHit', { gate, dmg, attacker });

      if (gate.hp <= 0 && !gate.breached) {
        gate.breached = true;
        this.emitEvent('gateBreach', { gate });
        this.emitCallout('callout.gate_breached', gate.col + 0.5, gate.row + 0.2, '#e2a354');

        // Losing a City Gate causes heavy morale shock to Chu defenders
        for (const u of this.units) {
          if (u.alive && !u.routed && u.faction === FACTIONS.CHU) {
            this.applyMoraleDamage(u, 18, gate.col + 0.5, gate.row + 0.5);
          }
        }
      }
      return;
    }

    if (target.kind !== 'UNIT' || !target.unit.alive) return;
    const defender = target.unit;
    const defStats = UNIT_STATS[defender.type];
    const terrainD = this.getTerrainAt(defender.x, defender.y);

    // Angle check for Flanking / Rear Charge
    const attackAngle = Math.atan2(defender.y - attacker.y, defender.x - attacker.x);
    let angleDiff = Math.abs(attackAngle - defender.facing);
    if (angleDiff > Math.PI) angleDiff = Math.PI * 2 - angleDiff;
    const isFlankOrRear = angleDiff < 1.95;

    let dmg = stats.atk * this.getCoverMult(attacker, defender);
    let moraleShock = stats.moraleShock;

    if (attacker.deathGround) {
      dmg *= DEATH_GROUND_BUFF.atkMult;
    }

    if (stats.isRanged) {
      dmg *= TERRAIN_CONFIG[terrainA].archerDmgMult || 1.0;
      dmg *= TERRAIN_CONFIG[terrainD].arrowDmgMult || 1.0;

      if (!isFlankOrRear && defStats.frontalArrowReduction) {
        dmg *= 1 - defStats.frontalArrowReduction;
      }

      if (defender.type !== UNIT_TYPES.INFANTRY) {
        const covered = this.units.some(
          (ally) =>
            ally.alive &&
            !ally.routed &&
            ally.faction === defender.faction &&
            ally.type === UNIT_TYPES.INFANTRY &&
            Math.hypot(ally.x - defender.x, ally.y - defender.y) <=
              UNIT_STATS.INFANTRY.allyArrowCoverRadius
        );
        if (covered) {
          dmg *= 1 - UNIT_STATS.INFANTRY.allyArrowCoverReduction;
        }
      }

      if (target.dist < 1.35) {
        dmg *= stats.meleePenalty;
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

      if (attacker.type === UNIT_TYPES.CAVALRY) {
        if (isFlankOrRear) {
          dmg *= stats.flankDamageMult;
          moraleShock *= stats.flankMoraleShockMult;
          this.emitCallout('callout.flank', defender.x, defender.y - 0.35, '#e2a354');
        } else if (defender.type === UNIT_TYPES.INFANTRY) {
          dmg *= stats.frontalInfantryPenalty;
          this.emitCallout('callout.braced', defender.x, defender.y - 0.35, PALETTE.hanPrimary);
        }
      } else if (isFlankOrRear) {
        dmg *= 1.18;
        moraleShock *= 1.3;
      }

      if (attacker.type === UNIT_TYPES.INFANTRY && defender.type === UNIT_TYPES.CAVALRY && !isFlankOrRear) {
        dmg *= stats.antiCavalryBracedMult;
      }

      const effectiveArmor = isFlankOrRear ? defStats.armor * 0.45 : defStats.armor;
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

    defender.hp = Math.max(0, defender.hp - dmg);
    defender.hitFlash = 0.2;
    this.emitEvent('hit', { attacker, defender, dmg, isRanged: stats.isRanged, isFlank: isFlankOrRear });

    this.applyMoraleDamage(defender, moraleShock, attacker.x, attacker.y);

    if (defender.hp <= 0) {
      defender.alive = false;
      this.emitEvent('death', { unit: defender });
      for (const ally of this.units) {
        if (!ally.alive || ally.routed || ally.faction !== defender.faction) continue;
        if (Math.hypot(ally.x - defender.x, ally.y - defender.y) <= 2.3) {
          this.applyMoraleDamage(ally, 9, defender.x, defender.y);
        }
      }
    }
  }

  // Extra damage multiplier from the field between two units. Campaign walls override this.
  getCoverMult() {
    return 1;
  }

  getSpeedMult() {
    return 1;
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
      this.activateStratagem(entry.id, entry.target);
    }
  }

  // Advances the battle by exactly one fixed 30 Hz tick (1/30 s).
  stepTick() {
    if (this.finished) return;

    this._snapshotRenderState();
    this._applyScheduledInputsForCurrentTick();

    const dt = this.fixedDt;
    this.tick += 1;
    this.elapsed = this.tick / this.tickRate;

    this.stratagems.update(dt);
    this.updateConcealment();

    for (const u of this.units) {
      if (!u.alive || u.fled) continue;
      u.animPhase += dt * 5.2;
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);
      if (u.ambushBuffTimer > 0) u.ambushBuffTimer = Math.max(0, u.ambushBuffTimer - dt);
      if (u.attackTimer > 0) u.attackTimer = Math.max(0, u.attackTimer - dt);

      const stats = UNIT_STATS[u.type];
      const terrain = this.getTerrainAt(u.x, u.y);
      const terrainSpeed = TERRAIN_CONFIG[terrain].moveSpeedMult[u.type] || 0.7;
      const ambushMult = u.ambushBuffTimer > 0 ? 1.5 : 1.0;
      const moveSpeed = stats.speed * terrainSpeed * ambushMult * this.getSpeedMult(u);

      // Routed behavior: flee toward home edge
      if (u.routed) {
        const fleeDir = u.faction === FACTIONS.HAN ? -1 : 1;
        u.facing = fleeDir < 0 ? Math.PI : 0;
        u.x += fleeDir * stats.speed * 1.15 * dt;
        u.isMoving = true;
        if (u.x < -0.35 || u.x > GRID_COLS + 0.35) {
          u.fled = true;
        }
        continue;
      }

      // Passive slight morale recovery when untouched
      if (u.morale < u.maxMorale && u.hitFlash <= 0) {
        u.morale = Math.min(u.maxMorale, u.morale + 0.55 * dt);
      }

      const target = this.selectTarget(u);
      if (!target) {
        u.isMoving = false;
        continue;
      }

      const effectiveRange = this.getUnitEffectiveRange(u);

      // Check Command Flag capture
      if (u.faction === FACTIONS.HAN) {
        const fx = this.stage.flagPos.col + 0.5;
        const fy = this.stage.flagPos.row + 0.5;
        if (Math.hypot(fx - u.x, fy - u.y) <= 0.78) {
          this.flagCaptureProgress += dt;
          if (this.flagCaptureProgress >= 0.45) {
            this._finishBattle(FACTIONS.HAN, 'FLAG');
            this.emitCallout('callout.flag_captured', fx, fy - 0.35, PALETTE.hanAccent);
            return;
          }
        }
      }

      // FLAG and REPOSITION targets are movement orders: the unit walks until it arrives.
      if (target.kind !== 'FLAG' && target.kind !== 'REPOSITION' && target.dist <= effectiveRange) {
        u.isMoving = false;
        u.facing = Math.atan2(target.y - u.y, target.x - u.x);
        if (u.attackTimer <= 0) {
          this.resolveAttack(u, target);
          u.attackTimer = stats.attackCooldown;
        }
      } else {
        // Wall archers hold their parapet unless no targets exist in wide range
        if (u.type === UNIT_TYPES.ARCHER && terrain === TERRAIN.WALL && target.dist <= effectiveRange * 1.65) {
          u.isMoving = false;
          u.facing = Math.atan2(target.y - u.y, target.x - u.x);
          continue;
        }

        const allowGateGoal = target.kind === 'GATE';
        const wp = this.findNextWaypoint(u.x, u.y, target.x, target.y, u.type, allowGateGoal);
        const dx = wp.x - u.x;
        const dy = wp.y - u.y;
        const len = Math.hypot(dx, dy);

        if (len > 0.02) {
          let vx = (dx / len) * moveSpeed;
          let vy = (dy / len) * moveSpeed;

          // Soft separation from nearby living units so tokens stay readable
          for (const other of this.units) {
            if (other.id === u.id || !other.alive || other.fled) continue;
            const sx = u.x - other.x;
            const sy = u.y - other.y;
            const sd = Math.hypot(sx, sy);
            const minSep = 0.52;
            if (sd > 0.001 && sd < minSep) {
              const push = ((minSep - sd) / minSep) * 1.1;
              vx += (sx / sd) * push;
              vy += (sy / sd) * push;
            }
          }

          const nextX = Math.max(0.3, Math.min(GRID_COLS - 0.3, u.x + vx * dt));
          const nextY = Math.max(0.3, Math.min(GRID_ROWS - 0.3, u.y + vy * dt));
          const nc = Math.floor(nextX);
          const nr = Math.floor(nextY);

          if (this.isTilePassable(nc, nr, u.type)) {
            u.x = nextX;
            u.y = nextY;
          } else if (this.isTilePassable(nc, Math.floor(u.y), u.type)) {
            u.x = nextX;
          } else if (this.isTilePassable(Math.floor(u.x), nr, u.type)) {
            u.y = nextY;
          }

          u.facing = Math.atan2(vy, vx);
          u.isMoving = true;
        }
      }
    }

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
    } else if (this.tick > MAX_BATTLE_TICKS) {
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
