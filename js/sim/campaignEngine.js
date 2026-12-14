// Battle engine for the story campaign: a defender AI that holds, sallies, feints and ambushes,
// the sally gate, the field mechanics of each stage and the tallies that decide the seals.
// Runs on the same fixed tick as BattleEngine and uses no randomness of its own.

import {
  FACTIONS,
  GRID_COLS,
  GRID_ROWS,
  MAX_BATTLE_TICKS,
  PALETTE,
  TERRAIN,
  UNIT_STATS,
  UNIT_TYPES,
} from '../core/constants.js';
import { BattleEngine } from './battleEngine.js';

const SALLY_OPEN_SEC = 3.0;
const SALLY_COOLDOWN_SEC = 6.0;
const FOREST_SIGHT = 2.05;
const WALL_COVER_MULT = 0.55;
const SPOTTED_TICKS = 90;

const living = (u) => u.alive && !u.routed;

export class CampaignEngine extends BattleEngine {
  constructor(opts) {
    super(opts);
    this.aiProfile = this.stage.campaign.aiProfile || {};
    this.mechanics = this.stage.campaign.mechanics || [];
    this.wallCol = this.stage.gates.length > 0 ? Math.min(...this.stage.gates.map((g) => g.col)) : 9;
    this.garrisonCount = this.initialCounts[FACTIONS.CHU];

    for (const g of this.stage.gates) {
      g.sallyOpenTimer = 0;
      g.sallyCooldown = 0;
    }

    this.spawnedReinforcements = new Set();
    this.activeFires = [];
    this.triggeredFires = new Set();
    this.watchtowers = [];
    this.caltrops = [];
    this.sluice = null;
    this.nightMist = null;
    this.lastStand = false;
    this.ambushRevealed = false;
    this.tally = {
      fireDeaths: 0,
      songsRouts: 0,
      songsAfterBreach: false,
      towersDestroyed: 0,
      caltropsCleared: 0,
      cavalryCaltropHits: 0,
      floodChuHits: 0,
      reinforcementTick: null,
      archersLostToRelief: 0,
    };

    for (const m of this.mechanics) {
      if (m.type === 'WATCHTOWER') {
        for (const tw of m.towers) this.watchtowers.push({ ...tw, maxHp: tw.hp, alive: true });
      } else if (m.type === 'CALTROPS') {
        for (const tile of m.tiles) this.caltrops.push({ col: tile.col, row: tile.row, clearProgress: 0, cleared: false, cfg: m });
      } else if (m.type === 'FLOOD_SLUICE') {
        this.sluice = { ...m, maxHp: m.hp || 180, hp: m.hp || 180, released: false };
      } else if (m.type === 'NIGHT_MIST') {
        this.nightMist = m;
      }
    }

    this._assignRoles();
  }

  _assignRoles() {
    let feintsLeft = this.aiProfile.feintCount || 0;
    let reservesLeft = 2;
    const quickSally = this.aiProfile.sallyDelaySec !== undefined && this.aiProfile.sallyDelaySec <= 15;

    for (const u of this.units) {
      if (u.faction !== FACTIONS.CHU) continue;
      u.homeX = u.x;
      u.homeY = u.y;
      u.spottedUntilTick = -1;
      u.caltropSlowTimer = 0;
      u.ambushBurstTimer = 0;

      const terrain = this.getTerrainAt(u.x, u.y);
      const gateDist = this.stage.gates.length
        ? Math.min(...this.stage.gates.map((g) => Math.hypot(g.col + 0.5 - u.x, g.row + 0.5 - u.y)))
        : 99;
      const outside = u.x < this.wallCol;

      if (u.type === UNIT_TYPES.ARCHER && (terrain === TERRAIN.WALL || (terrain === TERRAIN.HILL && !outside))) {
        Object.assign(u, { aiRole: 'GARRISON_ARCHER', maxChase: 1.5 });
      } else if (feintsLeft > 0 && outside && u.type !== UNIT_TYPES.ARCHER) {
        Object.assign(u, { aiRole: 'FEINT_BAIT', maxChase: 3.2, feintState: 'HOLD', feintTimer: 0 });
        feintsLeft--;
      } else if (terrain === TERRAIN.FOREST || (this.doctrine.id === 'DECEPTIVE_TRAP' && u.x > this.wallCol)) {
        Object.assign(u, { aiRole: 'AMBUSH_RESERVE', maxChase: 4.8, ambushSprung: false });
      } else if (this.doctrine.id === 'XIANG_YU_VANGUARD' || (u.type === UNIT_TYPES.CAVALRY && (outside || quickSally))) {
        Object.assign(u, { aiRole: 'SALLY_VANGUARD', maxChase: 6.5, sallyTriggered: outside || this.aiProfile.sallyDelaySec === 0 });
      } else if (u.type === UNIT_TYPES.INFANTRY && (gateDist <= 2.8 || terrain === TERRAIN.FORD)) {
        Object.assign(u, { aiRole: 'GATE_GUARD', maxChase: this.aiProfile.maxChaseGateGuard || 1.8 });
      } else if (reservesLeft > 0 && u.x > this.wallCol) {
        Object.assign(u, { aiRole: 'RESERVE', maxChase: 5.0, reserveTriggered: false });
        reservesLeft--;
      } else {
        Object.assign(u, { aiRole: 'GATE_GUARD', maxChase: this.aiProfile.maxChaseGateGuard || 2.2 });
      }
    }
  }

  get damReady() {
    return Boolean(this.sluice && this.sluice.mode === 'PLAYER_DAM' && !this.sluice.released && !this.finished);
  }

  activateStratagem(id, targetPos = null) {
    if (id === 'DAM') {
      if (!this.damReady) return false;
      this.inputLog.push({ tick: this.tick, id, target: null });
      this._releaseFlood();
      return true;
    }
    const routed = () => this.units.filter((u) => u.faction === FACTIONS.CHU && u.routed).length;
    const before = routed();
    const ok = super.activateStratagem(id, targetPos);
    if (ok && id === 'CHU_SONGS') {
      this.tally.songsRouts = routed() - before;
      this.tally.songsAfterBreach = this.stage.gates.some((g) => g.breached);
    }
    return ok;
  }

  isTilePassable(col, row, unitType) {
    if (this.watchtowers?.some((tw) => tw.alive && tw.col === col && tw.row === row)) return false;
    if (this.stage.grid[row]?.[col] === TERRAIN.GATE && this.getGateAt(col, row)?.sallyOpenTimer > 0) return true;
    return super.isTilePassable(col, row, unitType);
  }

  getUnitEffectiveRange(u) {
    let range = super.getUnitEffectiveRange(u);
    if (!UNIT_STATS[u.type].isRanged) return range;
    if (this.nightMist) range *= this.nightMist.rangedRangeMult || 0.8;
    if (u.faction === FACTIONS.CHU && this.watchtowers.some((tw) => tw.alive && Math.hypot(tw.col + 0.5 - u.x, tw.row + 0.5 - u.y) <= 2.5)) {
      range *= 1.15;
    }
    return range;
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
    if (u.caltropSlowTimer > 0) mult *= u.caltropSlowMult;
    if (u.ambushBurstTimer > 0) mult *= 1.25;
    if (u.feintState === 'WITHDRAW') mult *= 1.05;
    return mult;
  }

  updateConcealment() {
    for (const u of this.units) {
      u.concealed = false;
      if (!living(u)) continue;
      const near = (x, y, radius) => Math.hypot(x - u.x, y - u.y) <= radius;
      const lit =
        this.activeFires.some((f) => near(f.col + 0.5, f.row + 0.5, f.lightRadius)) ||
        (u.faction === FACTIONS.HAN && this.watchtowers.some((tw) => tw.alive && near(tw.col + 0.5, tw.row + 0.5, tw.revealRadius || 4.0))) ||
        u.spottedUntilTick >= this.tick;
      if (lit) continue;

      const forest = this.getTerrainAt(u.x, u.y) === TERRAIN.FOREST;
      if (!forest && !this.nightMist) continue;
      const sight = forest ? FOREST_SIGHT : this.nightMist.sightRadius || 3.5;
      u.concealed = !this.units.some((o) => living(o) && o.faction !== u.faction && near(o.x, o.y, sight));
    }
  }

  resolveAttack(attacker, target) {
    if (target.kind === 'WATCHTOWER') {
      const tw = target.tower;
      if (!tw.alive) return;
      const stats = UNIT_STATS[attacker.type];
      tw.hp = Math.max(0, tw.hp - stats.atk * (stats.isRanged ? 1.0 : 1.8));
      this._strikeEvent(attacker, tw.col + 0.5, tw.row + 0.5);
      if (tw.hp <= 0) {
        tw.alive = false;
        this.tally.towersDestroyed++;
        this.emitCallout('callout.tower_down', tw.col + 0.5, tw.row + 0.2, '#e2a354');
      }
      return;
    }
    if (target.kind === 'SLUICE') {
      const sl = this.sluice;
      if (!sl || sl.released) return;
      const stats = UNIT_STATS[attacker.type];
      sl.hp = Math.max(0, sl.hp - stats.atk * (stats.isRanged ? 0.8 : 1.5));
      this._strikeEvent(attacker, target.x, target.y);
      if (sl.hp <= 0) this._releaseFlood();
      return;
    }

    const victim = target.kind === 'UNIT' ? target.unit : null;
    const wasAlive = victim?.alive;
    super.resolveAttack(attacker, target);
    if (attacker.faction === FACTIONS.HAN) attacker.spottedUntilTick = this.tick + SPOTTED_TICKS;
    if (wasAlive && !victim.alive && victim.type === UNIT_TYPES.ARCHER && attacker.reinforcement) this.tally.archersLostToRelief++;
  }

  _strikeEvent(attacker, x, y) {
    attacker.facing = Math.atan2(y - attacker.y, x - attacker.x);
    if (UNIT_STATS[attacker.type].isRanged) {
      this.emitEvent('arrow', { fromX: attacker.x, fromY: attacker.y, toX: x, toY: y, faction: attacker.faction });
    }
  }

  selectTarget(u) {
    return u.faction === FACTIONS.HAN ? this._selectAttackerTarget(u) : this._selectDefenderTarget(u);
  }

  _selectAttackerTarget(u) {
    const reach = super.getUnitEffectiveRange(u);
    const tower = this.watchtowers.find((tw) => tw.alive && Math.hypot(tw.col + 0.5 - u.x, tw.row + 0.5 - u.y) <= reach + 1.2);
    if (tower && (u.type === UNIT_TYPES.ARCHER || u.type === UNIT_TYPES.CAVALRY)) {
      const x = tower.col + 0.5;
      const y = tower.row + 0.5;
      return { kind: 'WATCHTOWER', tower, x, y, dist: Math.hypot(x - u.x, y - u.y) };
    }
    const sl = this.sluice;
    if (sl && sl.mode === 'BREAKABLE_SLUICE' && !sl.released && u.type !== UNIT_TYPES.SIEGE_RAM) {
      const x = sl.sluicePos.col + 0.5;
      const y = sl.sluicePos.row + 0.5;
      const dist = Math.hypot(x - u.x, y - u.y);
      if (dist <= 4.5) return { kind: 'SLUICE', x, y, dist };
    }
    return super.selectTarget(u);
  }

  _moveOrder(u, x, y) {
    return { kind: 'REPOSITION', x, y, dist: Math.hypot(x - u.x, y - u.y) };
  }

  _unitTarget(u, e) {
    return { kind: 'UNIT', unit: e, x: e.x, y: e.y, dist: Math.hypot(e.x - u.x, e.y - u.y) };
  }

  _selectDefenderTarget(u) {
    const decoy = this.stratagems.activeDecoy;
    if (decoy && Math.hypot(decoy.x - u.x, decoy.y - u.y) <= decoy.radius) {
      return { kind: 'DECOY', x: decoy.x, y: decoy.y, dist: Math.hypot(decoy.x - u.x, decoy.y - u.y) };
    }

    const seen = this.units.filter((e) => e.faction === FACTIONS.HAN && living(e) && !e.concealed);
    const nearUnit = (e, radius) => Math.hypot(e.x - u.x, e.y - u.y) <= radius;

    // Long Ju marches the vanguard into the riverbed during the opening seconds.
    if (
      this.aiProfile.commanderStyle === 'LONG_JU_VANGUARD_CROSSING' &&
      !this.sluice?.released &&
      this.elapsed < 16 &&
      (u.aiRole === 'SALLY_VANGUARD' || u.aiRole === 'GATE_GUARD') &&
      u.x > 7.4 &&
      !seen.some((e) => nearUnit(e, 1.8))
    ) {
      return this._moveOrder(u, 6.5, Math.max(1.5, Math.min(6.5, u.homeY)));
    }

    const fx = this.stage.flagPos.col + 0.5;
    const fy = this.stage.flagPos.row + 0.5;
    const flagThreat = seen.find((e) => Math.hypot(e.x - fx, e.y - fy) <= 2.6);
    if (flagThreat && u.aiRole !== 'GARRISON_ARCHER' && Math.hypot(u.x - fx, u.y - fy) <= 6.0) {
      return this._unitTarget(u, flagThreat);
    }

    const breached = this.stage.gates.some((g) => g.breached);
    const gateWeak = breached || this.stage.gates.some((g) => g.hp < g.maxHp * (this.aiProfile.reserveGateHpPct || 0.6));

    if (u.aiRole === 'AMBUSH_RESERVE' && !u.ambushSprung) {
      const hold = this.aiProfile.ambushHoldDist || 3.5;
      const baited = seen.some((e) => nearUnit(e, hold) || e.x > u.x - 0.5);
      if (!baited && !gateWeak && this.elapsed < 22 && u.concealed) return null;
      u.ambushSprung = true;
      u.ambushBurstTimer = 3.0;
      if (u.concealed && !this.ambushRevealed) {
        this.ambushRevealed = true;
        this.emitCallout('callout.ambush_sprung', u.x, u.y - 0.35, PALETTE.chuAccent);
      }
    }

    if (u.aiRole === 'RESERVE' && !u.reserveTriggered) {
      // Bombardment with no melee escort near the walls draws the reserve out.
      const shelled =
        this.elapsed >= 16 &&
        seen.some((e) => UNIT_STATS[e.type].isRanged) &&
        !this.units.some((e) => e.faction === FACTIONS.HAN && living(e) && !UNIT_STATS[e.type].isRanged && e.x >= this.wallCol - 3.5);
      if (!gateWeak && !flagThreat && !shelled && this.elapsed < 26) return null;
      u.reserveTriggered = true;
      if (this.stage.gates.length > 0) {
        const weakest = this.stage.gates.slice().sort((a, b) => a.hp - b.hp)[0];
        u.homeX = weakest.col + 0.8;
        u.homeY = weakest.row + 0.5;
      }
    }

    if (u.aiRole === 'SALLY_VANGUARD' && !u.sallyTriggered) {
      const ramNear = seen.some((e) => e.type === UNIT_TYPES.SIEGE_RAM && e.x >= this.wallCol - 4.5);
      if (this.elapsed < (this.aiProfile.sallyDelaySec || 12) && !ramNear && !gateWeak) return null;
      u.sallyTriggered = true;
    }

    if (u.aiRole === 'FEINT_BAIT') {
      if (u.feintState === 'HOLD' && (u.hp < u.maxHp * 0.78 || seen.some((e) => nearUnit(e, 3.2)))) {
        u.feintTimer += this.fixedDt;
        if (u.feintTimer >= 2.0 || u.hp < u.maxHp * 0.8) {
          u.feintState = 'WITHDRAW';
          u.feintTimer = 6.0;
          u.homeX = Math.min(GRID_COLS - 2, this.wallCol + 1.5);
          if (this.stage.gates.length > 0) u.homeY = this.stage.gates[0].row + 0.5;
          this.emitCallout('callout.feint_retreat', u.x, u.y - 0.35, PALETTE.chuAccent);
        }
      } else if (u.feintState === 'WITHDRAW') {
        u.feintTimer -= this.fixedDt;
        if (u.feintTimer > 0 && Math.hypot(u.homeX - u.x, u.homeY - u.y) > 0.8) return this._moveOrder(u, u.homeX, u.homeY);
        u.feintState = 'FIGHT';
        u.maxChase = 5.0;
      }
    }

    let best = null;
    let bestScore = -Infinity;
    const reach = super.getUnitEffectiveRange(u);
    for (const e of seen) {
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (u.aiRole === 'GARRISON_ARCHER' && d > reach + 0.5) continue;
      if (u.aiRole === 'GATE_GUARD') {
        const cap = breached ? Math.max(u.maxChase, 3.2) : u.maxChase;
        if (Math.hypot(e.x - u.homeX, e.y - u.homeY) > cap + 0.6) continue;
      }
      let score = -d * 2.2;
      if (u.aiRole === 'GARRISON_ARCHER') {
        if (e.type === UNIT_TYPES.SIEGE_RAM) score += 4.0;
        if (this.getTerrainAt(e.x, e.y) === TERRAIN.FORD) score += 2.5;
      }
      if (u.aiRole === 'SALLY_VANGUARD' && e.type === UNIT_TYPES.SIEGE_RAM) score += 4.5;
      if (u.type === UNIT_TYPES.CAVALRY && (e.type === UNIT_TYPES.ARCHER || e.type === UNIT_TYPES.SIEGE_RAM)) score += 3.2;
      if (score > bestScore) {
        bestScore = score;
        best = this._unitTarget(u, e);
      }
    }

    if (!best && u.aiRole !== 'GARRISON_ARCHER' && Math.hypot(u.homeX - u.x, u.homeY - u.y) > 0.35) {
      return this._moveOrder(u, u.homeX, u.homeY);
    }
    return best;
  }

  stepTick() {
    if (this.finished) return;
    this._stepGates();
    this._stepReinforcements();
    this._stepFires();
    this._stepCaltrops();
    this._stepLastStand();
    super.stepTick();
  }

  // Defenders that need to cross swing the gate open for a few seconds. Attackers can rush it too.
  _stepGates() {
    const dt = this.fixedDt;
    for (const g of this.stage.gates) {
      g.sallyOpenTimer = Math.max(0, g.sallyOpenTimer - dt);
      g.sallyCooldown = Math.max(0, g.sallyCooldown - dt);
      if (g.breached || g.sallyOpenTimer > 0 || g.sallyCooldown > 0) continue;
      const wantsCross = this.units.some(
        (u) =>
          living(u) &&
          u.faction === FACTIONS.CHU &&
          ((u.aiRole === 'SALLY_VANGUARD' && u.sallyTriggered) ||
            (u.aiRole === 'RESERVE' && u.reserveTriggered) ||
            (u.aiRole === 'FEINT_BAIT' && u.feintState === 'WITHDRAW')) &&
          Math.hypot(u.x - (g.col + 0.5), u.y - (g.row + 0.5)) <= 2.4
      );
      if (!wantsCross) continue;
      g.sallyOpenTimer = SALLY_OPEN_SEC;
      g.sallyCooldown = SALLY_COOLDOWN_SEC;
      this.emitCallout('callout.gate_sally', g.col + 0.5, g.row + 0.2, PALETTE.chuAccent);
    }
  }

  // Seconds left before a timed relief column arrives, or null when none is pending.
  reliefCountdown(m) {
    if (m.type !== 'REINFORCEMENTS' || this.spawnedReinforcements.has(m)) return null;
    return Math.max(0, (m.tick - this.tick) / this.tickRate);
  }

  _stepReinforcements() {
    for (const m of this.mechanics) {
      if (m.type !== 'REINFORCEMENTS' || this.spawnedReinforcements.has(m)) continue;
      const breachHit = m.trigger === 'GATE_BREACH' && this.stage.gates.some((g) => g.breached);
      if (this.tick < m.tick && !breachHit) continue;
      this.spawnedReinforcements.add(m);
      this.tally.reinforcementTick = this.tick;
      m.spawns.forEach((spawn, i) => {
        const stats = UNIT_STATS[spawn.unitType];
        const x = spawn.col + 0.5;
        const y = spawn.row + 0.5;
        this.units.push({
          id: `chu_relief_${this.tick}_${i}`,
          faction: FACTIONS.CHU,
          type: spawn.unitType,
          x,
          y,
          prevX: x,
          prevY: y,
          facing: Math.PI,
          prevFacing: Math.PI,
          hp: stats.maxHp,
          maxHp: stats.maxHp,
          morale: stats.morale,
          maxMorale: stats.morale,
          attackTimer: 0.25,
          alive: true,
          routed: false,
          fled: false,
          deathGround: false,
          concealed: false,
          ambushBuffTimer: 0,
          ambushShockReady: false,
          hitFlash: 0,
          animPhase: i,
          prevAnimPhase: i,
          targetId: null,
          isMoving: false,
          reinforcement: true,
          aiRole: 'SALLY_VANGUARD',
          sallyTriggered: true,
          maxChase: 6.5,
          homeX: x,
          homeY: y,
          spottedUntilTick: -1,
          caltropSlowTimer: 0,
          ambushBurstTimer: 0,
        });
        this.initialCounts[FACTIONS.CHU]++;
      });
      const first = m.spawns[0];
      this.emitCallout('callout.reinforce', first.col + 0.5, first.row + 0.2, PALETTE.chuAccent);
    }
  }

  _ignite(col, row, remaining, spreadLeft, lightRadius) {
    this.activeFires.push({ col, row, remaining, spreadLeft, spreadTimer: 6.0, lightRadius });
  }

  _stepFires() {
    const dt = this.fixedDt;
    this.mechanics.forEach((m, i) => {
      if (m.type !== 'FIRE_ZONE' || this.triggeredFires.has(i)) return;
      const lit =
        (m.trigger === 'TIMER' && this.tick >= (m.igniteTick || 0)) ||
        (m.trigger === 'GATE_BREACH' && this.stage.gates.some((g) => g.breached));
      if (!lit) return;
      this.triggeredFires.add(i);
      for (const tile of m.tiles) this._ignite(tile.col, tile.row, m.durationSec || 18, m.spreadSteps || 0, m.lightRadius || 1.2);
    });

    for (let i = this.activeFires.length - 1; i >= 0; i--) {
      const f = this.activeFires[i];
      f.remaining -= dt;
      if (f.spreadLeft > 0) {
        f.spreadTimer -= dt;
        if (f.spreadTimer <= 0) {
          f.spreadLeft = 0;
          for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const col = f.col + dc;
            const row = f.row + dr;
            if (this.stage.grid[row]?.[col] !== TERRAIN.FOREST) continue;
            if (this.activeFires.some((o) => o.col === col && o.row === row)) continue;
            this._ignite(col, row, 14, 0, 1.2);
            this.emitCallout('callout.fire_spread', col + 0.5, row + 0.2, PALETTE.chuAccent);
          }
        }
      }
      for (const u of this.units) {
        if (!living(u) || Math.floor(u.x) !== f.col || Math.floor(u.y) !== f.row) continue;
        u.hp = Math.max(0, u.hp - 7 * dt);
        this.applyMoraleDamage(u, 5 * dt, f.col + 0.5, f.row + 0.5);
        if (u.hp <= 0) {
          u.alive = false;
          if (u.faction === FACTIONS.HAN) this.tally.fireDeaths++;
          this.emitEvent('death', { unit: u });
        }
      }
      if (f.remaining <= 0) this.activeFires.splice(i, 1);
    }
  }

  // Spikes wound and slow the cavalry of both sides until infantry standing on them clear the tile.
  _stepCaltrops() {
    const dt = this.fixedDt;
    for (const u of this.units) {
      u.caltropSlowTimer = Math.max(0, (u.caltropSlowTimer || 0) - dt);
      u.ambushBurstTimer = Math.max(0, (u.ambushBurstTimer || 0) - dt);
    }
    for (const spikes of this.caltrops) {
      if (spikes.cleared) continue;
      let clearing = false;
      for (const u of this.units) {
        if (!living(u) || Math.floor(u.x) !== spikes.col || Math.floor(u.y) !== spikes.row) continue;
        if (u.type === UNIT_TYPES.INFANTRY) clearing = true;
        else if (u.type === UNIT_TYPES.CAVALRY && u.caltropSlowTimer <= 0) {
          u.hp = Math.max(0, u.hp - spikes.cfg.cavDamage);
          this.applyMoraleDamage(u, spikes.cfg.cavMoraleShock, spikes.col + 0.5, spikes.row + 0.5);
          u.caltropSlowTimer = spikes.cfg.slowSec;
          u.caltropSlowMult = spikes.cfg.slowMult ?? 0.4;
          if (u.hp <= 0) u.alive = false;
          if (u.faction === FACTIONS.HAN) this.tally.cavalryCaltropHits++;
          this.emitCallout('callout.caltrops_hit', u.x, u.y - 0.35, PALETTE.moraleLow);
        }
      }
      if (!clearing) continue;
      spikes.clearProgress += dt;
      if (spikes.clearProgress >= spikes.cfg.clearTimeSec) {
        spikes.cleared = true;
        this.tally.caltropsCleared++;
        this.emitCallout('callout.caltrops_cleared', spikes.col + 0.5, spikes.row + 0.2, PALETTE.hanAccent);
      }
    }
  }

  _stepLastStand() {
    if (!this.aiProfile.lastStandThreshold || this.lastStand) return;
    const holding = this.units.filter((u) => u.faction === FACTIONS.CHU && living(u));
    if (holding.length === 0 || holding.length > this.garrisonCount * this.aiProfile.lastStandThreshold) return;
    this.lastStand = true;
    for (const u of holding) u.morale = Math.min(u.maxMorale, u.morale + 25);
    this.emitCallout('callout.last_stand', this.stage.flagPos.col + 0.5, this.stage.flagPos.row, PALETTE.chuAccent);
  }

  // Turns the marked lane into deep river, hurting and displacing whoever stands in it.
  _releaseFlood() {
    const sl = this.sluice;
    if (!sl || sl.released) return;
    sl.released = true;
    for (const lt of sl.laneTiles) {
      if (lt.row >= 0 && lt.row < GRID_ROWS && lt.col >= 0 && lt.col < GRID_COLS) this.stage.grid[lt.row][lt.col] = TERRAIN.RIVER;
    }
    for (const u of this.units) {
      if (!living(u) || !sl.laneTiles.some((lt) => Math.floor(u.x) === lt.col && Math.floor(u.y) === lt.row)) continue;
      u.hp = Math.max(0, u.hp - (sl.burstDamage || 32));
      this.applyMoraleDamage(u, sl.burstMoraleShock || 18, u.x, u.y);
      if (u.faction === FACTIONS.CHU) this.tally.floodChuHits++;
      const ashore = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(u.x) + (u.faction === FACTIONS.HAN ? -1 : 1)));
      if (this.isTilePassable(ashore, Math.floor(u.y), u.type)) u.x = ashore + 0.5;
      if (u.hp <= 0) u.alive = false;
    }
    this.emitEvent('flood', { tiles: sl.laneTiles });
    this.emitCallout('callout.flood_released', sl.sluicePos.col + 0.5, sl.sluicePos.row + 0.4, PALETTE.hanAccent);
  }

  // The fortress wins when the clock runs out.
  _checkWinLoss() {
    const holding = (faction) => this.units.some((u) => u.faction === faction && living(u));
    if (!holding(FACTIONS.CHU)) this._finishBattle(FACTIONS.HAN, 'ROUT');
    else if (!holding(FACTIONS.HAN)) this._finishBattle(FACTIONS.CHU, 'DEFEAT');
    else if (this.tick >= MAX_BATTLE_TICKS) this._finishBattle(FACTIONS.CHU, 'TIMEOUT');
  }
}
