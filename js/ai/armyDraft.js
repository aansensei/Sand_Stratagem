// Fixed benchmark policy mirrors the starter roster and automatic deployment in the game.
import { UNIT_TYPES, UNIT_STATS, UNIT_ORDER, GRID_ROWS, HAN_DEPLOY_MAX_COL, TERRAIN, FACTIONS } from '../core/constants.js';
import { isDeathGroundTile } from '../sim/battleEngine.js';
export class StarterArmy {
  constructor(stage) {
    this.stage = stage;
    this.unlocks = stage.campaign.unlocks;
    this.recruited = this._emptyCounts();
    this.hanDeployments = [];
    this.nextHanId = 1;
    this._seedDefaultStarterRoster();
    this._autoDeployHan();
  }
  _getRemainingGold() { return this.stage.playerGold - UNIT_ORDER.reduce((n, t) => n + this.recruited[t] * UNIT_STATS[t].goldCost, 0); }
  _getRemainingProvisions() { return this.stage.playerProvisions - UNIT_ORDER.reduce((n, t) => n + this.recruited[t] * UNIT_STATS[t].provisionsCost, 0); }
  _updateDeploymentUI() {}
  _seedDefaultStarterRoster() {
    const cycle = [
      UNIT_TYPES.INFANTRY,
      UNIT_TYPES.SPEARMEN,
      UNIT_TYPES.ARCHER,
      UNIT_TYPES.HEAVY_SHIELD,
      UNIT_TYPES.CAVALRY,
      UNIT_TYPES.SHOCK_SWORDS,
      UNIT_TYPES.ARCHER,
      UNIT_TYPES.HORSE_ARCHER,
      UNIT_TYPES.ENGINEER,
      UNIT_TYPES.SIEGE_RAM,
      UNIT_TYPES.GREAT_CROSSBOW,
      UNIT_TYPES.GENERAL,
      UNIT_TYPES.TREBUCHET,
      UNIT_TYPES.SIEGE_TOWER,
    ];
    let guard = 0;
    let placedAny = true;
    while (placedAny && guard < 100) {
      placedAny = false;
      guard++;
      for (const type of cycle) {
        if (type === UNIT_TYPES.GENERAL && this.recruited[type] >= 1) continue;
        if (type === UNIT_TYPES.SIEGE_RAM && this.recruited[type] >= 3) continue;
        if (type === UNIT_TYPES.SIEGE_TOWER && this.recruited[type] >= 2) continue;
        if (type === UNIT_TYPES.TREBUCHET && this.recruited[type] >= 2) continue;
        if (type === UNIT_TYPES.GREAT_CROSSBOW && this.recruited[type] >= 2) continue;
        if (type === UNIT_TYPES.ENGINEER && this.recruited[type] >= 3) continue;
        const { goldCost, provisionsCost } = UNIT_STATS[type];
        if (!this.unlocks.units.includes(type) || this._getRemainingGold() < goldCost) continue;
        if (this.stage.campaign && this._getRemainingProvisions() < provisionsCost) continue;
        this.recruited[type]++;
        placedAny = true;
      }
    }
  }

  _autoDeployHan() {
    this.hanDeployments = [];
    this.selectedUnitId = null;
    const queue = [];
    for (const type of UNIT_ORDER) {
      for (let i = 0; i < this.recruited[type]; i++) queue.push(type);
    }

    const midRow = (GRID_ROWS - 1) / 2;
    const gateRows = this.stage.gates.length ? this.stage.gates.map((g) => g.row) : [Math.round(midRow)];

    for (const type of queue) {
      let best = null;
      let bestScore = -Infinity;
      const stats = UNIT_STATS[type];
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 0; c <= HAN_DEPLOY_MAX_COL; c++) {
          if (!this._isValidHanDeployTile(c, r)) continue;
          const terrain = this.stage.grid[r][c];
          const dg = isDeathGroundTile(this.stage, c, r);
          const nearGateRow = Math.min(...gateRows.map((gr) => Math.abs(r - gr)));
          let score = 0;

          if (type === UNIT_TYPES.TREBUCHET || type === UNIT_TYPES.GREAT_CROSSBOW) {
            score += (terrain === TERRAIN.HILL ? 4.2 : 0) + (HAN_DEPLOY_MAX_COL - c) * 1.35 - Math.abs(r - midRow) * 0.15;
          } else if (type === UNIT_TYPES.ARCHER) {
            score += (terrain === TERRAIN.HILL ? 5.5 : 0) + (HAN_DEPLOY_MAX_COL - c) * 0.65 - Math.abs(r - midRow) * 0.12;
          } else if (type === UNIT_TYPES.GENERAL) {
            score += Math.max(0, 4 - Math.abs(c - Math.floor(HAN_DEPLOY_MAX_COL * 0.55))) - Math.abs(r - midRow) * 0.25;
          } else if (stats.isMounted) {
            const flank = r <= 2 || r >= GRID_ROWS - 3 ? 4.0 : 0;
            score += flank + (terrain === TERRAIN.FOREST ? 1.8 : 0) + c * 0.55;
          } else if (type === UNIT_TYPES.SIEGE_RAM || type === UNIT_TYPES.SIEGE_TOWER || type === UNIT_TYPES.ENGINEER) {
            score += c * 1.65 - nearGateRow * 1.1;
          } else {
            score += c * 1.4 - nearGateRow * 0.35 + (dg ? 3.2 : 0);
          }

          if (score > bestScore) {
            bestScore = score;
            best = { col: c, row: r };
          }
        }
      }
      if (best) this.hanDeployments.push(this._createHanUnit(type, best.col, best.row));
    }
    this._updateDeploymentUI();
  }

  _emptyCounts() {
    const counts = {};
    for (const type of UNIT_ORDER) counts[type] = 0;
    return counts;
  }

  _isValidHanDeployTile(col, row, ignoreUnitId = null) {
    if (col < 0 || col > HAN_DEPLOY_MAX_COL || row < 0 || row >= GRID_ROWS) return false;
    const terrain = this.stage.grid[row][col];
    if (terrain === TERRAIN.RIVER || terrain === TERRAIN.WALL || terrain === TERRAIN.GATE || terrain === TERRAIN.MOAT) return false;
    return !this.hanDeployments.some((u) => u.id !== ignoreUnitId && u.col === col && u.row === row);
  }

  _createHanUnit(type, col, row) {
    return {
      id: `han_${this.nextHanId++}`,
      faction: FACTIONS.HAN,
      type,
      col,
      row,
      x: col + 0.5,
      y: row + 0.5,
      facing: 0,
      deathGround: isDeathGroundTile(this.stage, col, row),
    };
  }
}
