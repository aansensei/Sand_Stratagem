/**
 * Han Xin Active Stratagems logic module.
 * Handles Decoy Banner, Four-Sided Ambush, and Songs of Chu.
 */

import { FACTIONS, STRATAGEMS, TERRAIN } from '../core/constants.js';

export class StratagemManager {
  constructor() {
    this.reset();
  }

  reset() {
    this.used = {
      DECOY: false,
      AMBUSH: false,
      CHU_SONGS: false,
    };
    this.activeDecoy = null; // { x, y, remaining, duration, radius }
    this.ambushTimer = 0;
    this.chuSongsWaves = []; // [{ x, y, prevElapsed, elapsed, duration, radius }]
  }

  canUse(id) {
    return Boolean(STRATAGEMS[id]) && !this.used[id];
  }

  /**
   * Stores previous-tick wave elapsed times for render interpolation.
   */
  snapshotForRender() {
    for (const wave of this.chuSongsWaves) {
      wave.prevElapsed = wave.elapsed;
    }
  }

  /**
   * Triggers a stratagem on the live BattleEngine.
   * @returns {boolean} true if successfully activated.
   */
  activate(id, targetPos, engine) {
    if (!this.canUse(id)) return false;
    const def = STRATAGEMS[id];

    if (id === 'DECOY') {
      if (!targetPos) return false;
      this.used.DECOY = true;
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
      this.used.AMBUSH = true;
      this.ambushTimer = def.duration;

      let buffedCount = 0;
      for (const u of engine.units) {
        if (!u.alive || u.routed || u.faction !== FACTIONS.HAN) continue;
        const terrain = engine.getTerrainAt(u.x, u.y);
        const isFlankBand = u.y < 2.8 || u.y > 6.2;
        const isConcealed = u.concealed || terrain === TERRAIN.FOREST;
        if (isConcealed || isFlankBand) {
          u.ambushBuffTimer = def.duration;
          u.ambushShockReady = true;
          buffedCount++;
          engine.emitCallout('callout.ambush', u.x, u.y - 0.35, def.color);
        }
      }

      // If no units are on flanks or in forests, grant a shorter 3s surge to all living Han units
      if (buffedCount === 0) {
        for (const u of engine.units) {
          if (!u.alive || u.routed || u.faction !== FACTIONS.HAN) continue;
          u.ambushBuffTimer = 3.0;
          u.ambushShockReady = true;
          engine.emitCallout('callout.ambush', u.x, u.y - 0.35, def.color);
        }
      }

      engine.emitEvent('stratagem', { id, x: 7, y: 4.5, radius: 5 });
      return true;
    }

    if (id === 'CHU_SONGS') {
      if (!targetPos) return false;
      this.used.CHU_SONGS = true;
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
          engine.applyMoraleDamage(u, totalDrain, targetPos.x, targetPos.y);
        }
      }

      engine.emitEvent('stratagem', { id, x: targetPos.x, y: targetPos.y, radius: def.radius });
      engine.emitCallout('callout.chu_songs', targetPos.x, targetPos.y - 0.4, def.color);
      return true;
    }

    return false;
  }

  update(dt) {
    if (this.activeDecoy) {
      this.activeDecoy.remaining -= dt;
      if (this.activeDecoy.remaining <= 0) {
        this.activeDecoy = null;
      }
    }
    if (this.ambushTimer > 0) {
      this.ambushTimer = Math.max(0, this.ambushTimer - dt);
    }
    for (let i = this.chuSongsWaves.length - 1; i >= 0; i--) {
      this.chuSongsWaves[i].elapsed += dt;
      if (this.chuSongsWaves[i].elapsed >= this.chuSongsWaves[i].duration) {
        this.chuSongsWaves.splice(i, 1);
      }
    }
  }
}
