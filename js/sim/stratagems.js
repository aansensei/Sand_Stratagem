// Han Xin Active Stratagems logic module.
// Handles Decoy Banner, Four-Sided Ambush, and Songs of Chu.

import { FACTIONS, GRID_COLS, GRID_ROWS, STRATAGEMS, TERRAIN } from '../core/constants.js';

export class StratagemManager {
  constructor() {
    this.reset();
  }

  reset() {
    this.used = {};
    this.usedCount = {};
    this.cooldowns = {};
    for (const id of Object.keys(STRATAGEMS)) {
      this.used[id] = false;
      this.usedCount[id] = 0;
      this.cooldowns[id] = 0;
    }
    this.activeDecoy = null; // { x, y, remaining, duration, radius }
    this.ambushTimer = 0;
    this.nightRaidTimer = 0;
    this.feignedRetreat = null; // { phase, remaining }
    this.fireZones = []; // [{ x, y, radius, remaining }]
    this.mudZones = []; // [{ x, y, radius, remaining }]
    this.chuSongsWaves = []; // [{ x, y, prevElapsed, elapsed, duration, radius }]
  }

  getMomentumCost(id) {
    const def = STRATAGEMS[id];
    if (!def) return 0;
    return (this.usedCount[id] || 0) === 0 ? (def.momentumCost || 0) : (def.reuseMomentumCost ?? 50);
  }

  canUse(id, engine = null) {
    const def = STRATAGEMS[id];
    if (!def) return false;
    if ((this.cooldowns[id] || 0) > 0) return false;
    const cost = this.getMomentumCost(id);
    if (cost > 0 && engine && (engine.momentum || 0) < cost) return false;
    return true;
  }

  // Stores previous-tick wave elapsed times for render interpolation.
  snapshotForRender() {
    for (const wave of this.chuSongsWaves) {
      wave.prevElapsed = wave.elapsed;
    }
  }

  // Triggers a stratagem on the live BattleEngine.
  // @returns {boolean} true if successfully activated.
  activate(id, targetPos, engine) {
    if (!this.canUse(id, engine)) return false;
    const def = STRATAGEMS[id];
    const cost = this.getMomentumCost(id);

    const commitUse = () => {
      this.used[id] = true;
      this.usedCount[id] = (this.usedCount[id] || 0) + 1;
      this.cooldowns[id] = def.cooldown || 20;
      if (cost > 0 && engine) {
        engine.momentum = Math.max(0, (engine.momentum || 0) - cost);
      }
    };

    if (id === 'DECOY') {
      if (!targetPos) return false;
      commitUse();
      this.activeDecoy = {
        x: targetPos.x,
        y: targetPos.y,
        remaining: def.duration,
        duration: def.duration,
        radius: def.radius,
      };
      engine.emitEvent('stratagem', { id, x: targetPos.x, y: targetPos.y, radius: def.radius });
      engine.emitCallout('callout.decoy', targetPos.x, targetPos.y - 0.35, def.color);
      return true;
    }

    if (id === 'AMBUSH') {
      commitUse();
      this.ambushTimer = def.duration;

      let buffedCount = 0;
      for (const u of engine.units) {
        if (!u.alive || u.routed || u.faction !== FACTIONS.HAN) continue;
        const terrain = engine.getTerrainAt(u.x, u.y);
        const isFlankBand = u.y < GRID_ROWS * 0.28 || u.y > GRID_ROWS * 0.72;
        const isConcealed = u.concealed || terrain === TERRAIN.FOREST;
        if (isConcealed || isFlankBand) {
          u.ambushBuffTimer = def.duration;
          u.ambushShockReady = true;
          buffedCount++;
          engine.emitCallout('callout.ambush', u.x, u.y - 0.35, def.color);
        }
      }

      if (buffedCount === 0) {
        for (const u of engine.units) {
          if (!u.alive || u.routed || u.faction !== FACTIONS.HAN) continue;
          u.ambushBuffTimer = 3.0;
          u.ambushShockReady = true;
          engine.emitCallout('callout.ambush', u.x, u.y - 0.35, def.color);
        }
      }

      engine.emitEvent('stratagem', { id, x: GRID_COLS / 2, y: GRID_ROWS / 2, radius: 5 });
      return true;
    }

    if (id === 'CHU_SONGS') {
      if (!targetPos) return false;
      commitUse();
      this.chuSongsWaves.push({
        x: targetPos.x,
        y: targetPos.y,
        prevElapsed: 0,
        elapsed: 0,
        duration: def.duration,
        radius: def.radius,
      });

      const besiegedBonus = engine.besiegeDays > 0 ? 6 * engine.besiegeDays : 0;
      for (const u of engine.units) {
        if (!u.alive || u.routed || u.faction !== FACTIONS.CHU) continue;
        const dist = Math.hypot(u.x - targetPos.x, u.y - targetPos.y);
        if (dist <= def.radius) {
          const lowHpExtra = u.hp < u.maxHp * 0.65 ? def.extraDrainLowHp : 0;
          const totalDrain = def.moraleDrain + lowHpExtra + besiegedBonus;
          engine.applyMoraleDamage(u, totalDrain, targetPos.x, targetPos.y, { isNeighbour: false, reason: 'losses' });
        }
      }

      engine.emitEvent('stratagem', { id, x: targetPos.x, y: targetPos.y, radius: def.radius });
      engine.emitCallout('callout.chu_songs', targetPos.x, targetPos.y - 0.4, def.color);
      return true;
    }

    if (id === 'FIRE_ATTACK') {
      if (!targetPos) return false;
      commitUse();
      this.fireZones.push({
        x: targetPos.x,
        y: targetPos.y,
        radius: def.radius,
        remaining: def.duration,
        duration: def.duration,
      });
      engine.emitEvent('stratagem', { id, x: targetPos.x, y: targetPos.y, radius: def.radius });
      engine.emitCallout('callout.fire_attack', targetPos.x, targetPos.y - 0.35, def.color);
      return true;
    }

    if (id === 'NIGHT_RAID') {
      commitUse();
      this.nightRaidTimer = def.duration;
      for (const u of engine.units) {
        if (u.alive && !u.routed && u.faction === FACTIONS.HAN) {
          u.concealed = true;
        }
      }
      engine.emitEvent('stratagem', { id, x: GRID_COLS * 0.4, y: GRID_ROWS / 2, radius: 5 });
      engine.emitCallout('callout.night_raid', GRID_COLS * 0.35, GRID_ROWS * 0.35, def.color);
      return true;
    }

    if (id === 'FEIGNED_RETREAT') {
      commitUse();
      this.feignedRetreat = { phase: 'RETREAT', remaining: 2.2, surgeRemaining: 3.3 };
      for (const u of engine.units) {
        if (!u.alive || u.routed || u.faction !== FACTIONS.HAN) continue;
        if (u.x >= 2.2) {
          const destX = Math.max(1.2, u.x - 2.3);
          u._feignedRetreatOriginX = u.x;
          u.playerOrder = { kind: 'MOVE', x: destX, y: u.y };
          u.withdrawal = { kind: 'FEIGNED_RETREAT', x: destX, y: u.y };
        }
      }
      engine.emitEvent('stratagem', { id, x: GRID_COLS * 0.4, y: GRID_ROWS / 2, radius: 4 });
      engine.emitEvent('banner', { key: 'banner.withdraw_feint', faction: FACTIONS.HAN, kind: 'FEIGNED_RETREAT' });
      engine.emitCallout('callout.feigned_retreat', GRID_COLS * 0.38, GRID_ROWS * 0.5, def.color);
      return true;
    }

    if (id === 'CUT_WATER') {
      if (!targetPos) return false;
      commitUse();
      if (engine.moats) {
        let bridged = false;
        for (const m of engine.moats.values()) {
          if (!m.bridged && Math.hypot(m.col + 0.5 - targetPos.x, m.row + 0.5 - targetPos.y) <= def.radius) {
            m.bridged = true;
            m.fillProgress = m.fillNeeded;
            bridged = true;
          }
        }
        if (bridged) engine._connectivityKey = '';
      }
      for (let i = this.fireZones.length - 1; i >= 0; i--) {
        const fz = this.fireZones[i];
        if (Math.hypot(fz.x - targetPos.x, fz.y - targetPos.y) <= def.radius + 1.0) this.fireZones.splice(i, 1);
      }
      this.mudZones.push({
        x: targetPos.x,
        y: targetPos.y,
        radius: def.radius,
        remaining: def.duration,
        duration: def.duration,
      });
      engine.emitEvent('stratagem', { id, x: targetPos.x, y: targetPos.y, radius: def.radius });
      engine.emitCallout('callout.cut_water', targetPos.x, targetPos.y - 0.35, def.color);
      return true;
    }

    return false;
  }

  update(dt, engine = null) {
    for (const id of Object.keys(this.cooldowns)) {
      if (this.cooldowns[id] > 0) this.cooldowns[id] = Math.max(0, this.cooldowns[id] - dt);
    }

    if (this.activeDecoy) {
      this.activeDecoy.remaining -= dt;
      if (this.activeDecoy.remaining <= 0) {
        this.activeDecoy = null;
      }
    }
    if (this.ambushTimer > 0) {
      this.ambushTimer = Math.max(0, this.ambushTimer - dt);
    }
    if (this.nightRaidTimer > 0) {
      this.nightRaidTimer = Math.max(0, this.nightRaidTimer - dt);
    }

    if (this.feignedRetreat) {
      this.feignedRetreat.remaining -= dt;
      if (this.feignedRetreat.phase === 'RETREAT' && this.feignedRetreat.remaining <= 0) {
        this.feignedRetreat.phase = 'COUNTER';
        this.feignedRetreat.remaining = this.feignedRetreat.surgeRemaining || 3.3;
        if (engine) {
          for (const u of engine.units) {
            if (!u.alive || u.routed || u.faction !== FACTIONS.HAN) continue;
            if (u.playerOrder?.kind === 'MOVE') u.playerOrder = null;
            if (u.withdrawal?.kind === 'FEIGNED_RETREAT') u.withdrawal = null;
            u.ambushBuffTimer = Math.max(u.ambushBuffTimer || 0, 3.0);
            u.ambushShockReady = true;
          }
        }
      } else if (this.feignedRetreat.phase === 'COUNTER' && this.feignedRetreat.remaining <= 0) {
        this.feignedRetreat = null;
      }
    }

    for (let i = this.fireZones.length - 1; i >= 0; i--) {
      const f = this.fireZones[i];
      f.remaining -= dt;
      if (engine) {
        for (const u of engine._activeChu) {
          if (!u.alive || u.routed) continue;
          if (Math.hypot(u.x - f.x, u.y - f.y) <= f.radius) {
            u.hp = Math.max(0, u.hp - 12 * dt);
            engine.applyMoraleDamage(u, 7 * dt, f.x, f.y, { isNeighbour: false, reason: 'losses' });
            if (u.hp <= 0) {
              u.alive = false;
              engine.emitEvent('death', { unit: u });
              engine.addMomentum(8);
            }
          }
        }
        if (engine.granaries?.length) {
          for (const g of engine.granaries) {
            if (g.burned) continue;
            if (Math.hypot(g.col + 0.5 - f.x, g.row + 0.5 - f.y) <= f.radius + 0.5) {
              g.hp = Math.max(0, g.hp - Math.max(28, (g.maxHp || 160) * 0.28) * dt);
              if (g.hp <= 0) {
                g.burned = true;
                engine.emitCallout('callout.granary_burned', g.col + 0.5, g.row + 0.2, '#d96b27');
                engine.addMomentum(10);
              }
            }
          }
        }
      }
      if (f.remaining <= 0) this.fireZones.splice(i, 1);
    }

    for (let i = this.mudZones.length - 1; i >= 0; i--) {
      this.mudZones[i].remaining -= dt;
      if (this.mudZones[i].remaining <= 0) this.mudZones.splice(i, 1);
    }

    for (let i = this.chuSongsWaves.length - 1; i >= 0; i--) {
      this.chuSongsWaves[i].elapsed += dt;
      if (this.chuSongsWaves[i].elapsed >= this.chuSongsWaves[i].duration) {
        this.chuSongsWaves.splice(i, 1);
      }
    }
  }
}
