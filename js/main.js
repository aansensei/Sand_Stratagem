/**
 * Main Entry Point & Game State Machine (main.js).
 * Coordinates:
 *  - State machine: MENU -> LOGISTICS -> DEPLOYMENT -> BATTLE -> RESULT
 *  - Dynamic Seeded Chu AI (Doctrine + Composer + Utility Deployer)
 *  - Drag-and-drop & click-to-place deployment with live terrain & Death Ground preview
 *  - 60fps Canvas rendering with devicePixelRatio scaling & object-pooled VFX
 *  - Live VI / EN language switching without resetting battle state
 */

import {
  FACTIONS,
  GAME_STATES,
  GRID_COLS,
  GRID_ROWS,
  HAN_DEPLOY_MAX_COL,
  PALETTE,
  SIEGE_CONSTANTS,
  STRATAGEMS,
  TERRAIN,
  TERRAIN_CONFIG,
  UNIT_ORDER,
  UNIT_STATS,
  UNIT_TYPES,
} from './core/constants.js';
import { i18n, t } from './core/i18n.js';
import { createSeedCode, SeededRNG } from './core/rng.js';
import { buildStageInstance, STAGES } from './data/stages.js';
import { DOCTRINES, selectDoctrineForStage } from './ai/aiDoctrine.js';
import { composeEnemyArmy } from './ai/aiComposer.js';
import { deployEnemyArmy } from './ai/aiDeployer.js';
import { BattleEngine, isDeathGroundTile } from './sim/battleEngine.js';
import { computeBoardMetrics, renderBoard } from './render/boardRenderer.js';
import { renderStratagemEffects, renderUnits } from './render/unitRenderer.js';
import { FxPool } from './render/fxPool.js';
import { soundEngine } from './audio/soundEngine.js';
import { iconSvg } from './render/icons.js';

class WarTableApp {
  constructor() {
    this.state = GAME_STATES.MENU;
    this.stageId = STAGES[0].id;
    this.seed = createSeedCode('CHU');

    this.stage = null;
    this.doctrine = null;
    this.chuPlan = null; // { placements, scoutHintKey, focusFlank, roster }
    this.scouted = false;
    this.besiegeDays = 0;

    // Player recruited counts & deployments
    this.recruited = this._emptyCounts();
    this.hanDeployments = []; // [{ id, faction, type, col, row }]
    this.selectedReserveType = UNIT_TYPES.INFANTRY;
    this.draggingUnit = null;
    this.nextHanId = 1;

    // Live Battle
    this.engine = null;
    this.battlePaused = false;
    this.battleSpeed = 1;
    this.activeStratagem = null;
    this.lastResult = null;

    // Canvas & Loop
    this.canvas = document.getElementById('war-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.metrics = computeBoardMetrics(800, 520);
    this.fx = new FxPool();
    this.hoverTile = null;
    this.time = 0;
    this.lastFrameTs = 0;

    this._bindDOM();
    this._renderStageMenu();
    i18n.applyToDOM();
    i18n.onChange(() => this._onLanguageChanged());

    this._resizeCanvas();
    window.addEventListener('resize', () => this._resizeCanvas());
    requestAnimationFrame((ts) => this._loop(ts));
  }

  _emptyCounts() {
    return {
      [UNIT_TYPES.INFANTRY]: 0,
      [UNIT_TYPES.CAVALRY]: 0,
      [UNIT_TYPES.ARCHER]: 0,
      [UNIT_TYPES.SIEGE_RAM]: 0,
    };
  }

  _bindDOM() {
    // Language toggle buttons (HUD + Main Menu)
    document.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        i18n.toggle();
      });
    });

    // Audio toggle
    const btnAudio = document.getElementById('btn-audio');
    btnAudio.addEventListener('click', () => {
      const on = soundEngine.toggle();
      btnAudio.setAttribute('data-i18n', on ? 'menu.audio_on' : 'menu.audio_off');
      btnAudio.textContent = t(on ? 'menu.audio_on' : 'menu.audio_off');
    });

    // Guide modal
    document.getElementById('btn-open-guide').addEventListener('click', () => {
      document.getElementById('guide-modal').classList.remove('hidden');
    });
    document.getElementById('btn-close-guide').addEventListener('click', () => {
      document.getElementById('guide-modal').classList.add('hidden');
    });

    // Top HUD nav
    document.getElementById('btn-top-menu').addEventListener('click', () => {
      this._setState(GAME_STATES.MENU);
    });
    document.getElementById('btn-new-seed').addEventListener('click', () => {
      if (this.state === GAME_STATES.LOGISTICS || this.state === GAME_STATES.DEPLOYMENT) {
        this._startStage(this.stageId, createSeedCode('CHU'));
        soundEngine.playGong();
      }
    });

    // Logistics controls
    document.getElementById('btn-scout').addEventListener('click', () => this._buyScouts());
    document.getElementById('btn-reset-army').addEventListener('click', () => {
      this.recruited = this._emptyCounts();
      this.hanDeployments = [];
      this._updateLogisticsUI();
    });
    document.querySelectorAll('.day-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.besiegeDays = Number(btn.dataset.days) || 0;
        this._applyBesiegePreviewToGates();
        this._updateLogisticsUI();
        soundEngine.playTokenPlace();
      });
    });
    document.getElementById('btn-to-deploy').addEventListener('click', () => {
      if (this._getTotalRecruited() === 0) return;
      this._reconcileDeploymentsWithRoster();
      this._setState(GAME_STATES.DEPLOYMENT);
      soundEngine.playWarDrum(0.95);
    });

    // Deployment controls
    document.getElementById('btn-auto-deploy').addEventListener('click', () => {
      this._autoDeployHan();
      soundEngine.playTokenPlace();
    });
    document.getElementById('btn-clear-deploy').addEventListener('click', () => {
      this.hanDeployments = [];
      this._updateDeploymentUI();
    });
    document.getElementById('btn-back-logistics').addEventListener('click', () => {
      this._setState(GAME_STATES.LOGISTICS);
    });
    document.getElementById('btn-start-battle').addEventListener('click', () => {
      if (this.hanDeployments.length === 0) return;
      this._launchBattle();
    });

    // Battle controls
    document.getElementById('btn-pause').addEventListener('click', () => {
      this.battlePaused = !this.battlePaused;
      this._updateBattleUI();
    });
    document.getElementById('btn-speed-1x').addEventListener('click', () => {
      this.battleSpeed = 1;
      this.battlePaused = false;
      this._updateBattleUI();
    });
    document.getElementById('btn-speed-2x').addEventListener('click', () => {
      this.battleSpeed = 2;
      this.battlePaused = false;
      this._updateBattleUI();
    });
    document.getElementById('btn-retreat').addEventListener('click', () => {
      if (this.engine && !this.engine.finished) {
        this.engine._finishBattle(FACTIONS.CHU, 'DEFEAT');
      }
    });

    // Result modal buttons
    document.getElementById('btn-replay-same').addEventListener('click', () => {
      document.getElementById('result-modal').classList.add('hidden');
      this._startStage(this.stageId, this.seed);
    });
    document.getElementById('btn-replay-new').addEventListener('click', () => {
      document.getElementById('result-modal').classList.add('hidden');
      this._startStage(this.stageId, createSeedCode('CHU'));
    });
    document.getElementById('btn-next-stage').addEventListener('click', () => {
      document.getElementById('result-modal').classList.add('hidden');
      const idx = STAGES.findIndex((s) => s.id === this.stageId);
      const next = STAGES[(idx + 1) % STAGES.length];
      this._startStage(next.id, createSeedCode('CHU'));
    });
    document.getElementById('btn-result-menu').addEventListener('click', () => {
      document.getElementById('result-modal').classList.add('hidden');
      this._setState(GAME_STATES.MENU);
    });

    // Keyboard shortcuts (ESC cancels stratagem targeting, Space pauses battle)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.activeStratagem) {
        this.activeStratagem = null;
        this._updateBattleUI();
      } else if (e.key === ' ' && this.state === GAME_STATES.BATTLE) {
        e.preventDefault();
        this.battlePaused = !this.battlePaused;
        this._updateBattleUI();
      }
    });

    // Canvas mouse interactions
    this.canvas.addEventListener('mousemove', (e) => this._onCanvasMove(e));
    this.canvas.addEventListener('mouseleave', () => {
      this.hoverTile = null;
      this._updateHoverInspector();
    });
    this.canvas.addEventListener('mousedown', (e) => this._onCanvasDown(e));
    window.addEventListener('mouseup', (e) => this._onCanvasUp(e));
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.state === GAME_STATES.DEPLOYMENT) {
        const tile = this._eventToTile(e);
        if (tile) this._removeDeploymentAt(tile.col, tile.row);
      }
    });
  }

  _onLanguageChanged() {
    this._renderStageMenu();
    this._syncHeaderTexts();
    if (this.state === GAME_STATES.LOGISTICS) this._updateLogisticsUI();
    if (this.state === GAME_STATES.DEPLOYMENT) this._updateDeploymentUI();
    if (this.state === GAME_STATES.BATTLE) this._updateBattleUI();
    if (this.state === GAME_STATES.RESULT && this.lastResult) this._renderResultModal(this.lastResult);
    this._updateHoverInspector();
  }

  _renderStageMenu() {
    const container = document.getElementById('stage-cards');
    container.innerHTML = '';

    for (const s of STAGES) {
      const card = document.createElement('div');
      card.className = 'stage-card';
      card.innerHTML = `
        <h3>${t(s.nameKey)}</h3>
        <div class="stage-sub">${t(s.subtitleKey)}</div>
        <p>${t(s.briefKey)}</p>
        <div class="stage-meta">
          <span>${t('hud.gold')}: <strong>${s.playerGold}</strong></span>
          <span>•</span>
          <span>${t('hud.provisions')}: <strong>${s.playerProvisions}</strong></span>
        </div>
        <button class="btn btn-primary btn-block">${t('menu.start_campaign')}</button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        this._startStage(s.id, createSeedCode('CHU'));
        soundEngine.playGong();
      });
      container.appendChild(card);
    }
  }

  _startStage(stageId, seed) {
    this.stageId = stageId;
    this.seed = seed;
    const rng = new SeededRNG(seed);

    this.stage = buildStageInstance(stageId, rng);
    this.doctrine = selectDoctrineForStage(this.stage, rng.fork('doctrine'));
    const composed = composeEnemyArmy(this.stage.enemyBudget, this.doctrine, rng.fork('composer'));
    const deployed = deployEnemyArmy(this.stage, composed.roster, this.doctrine, rng.fork('deployer'));

    this.chuPlan = {
      ...deployed,
      roster: composed.roster,
      spentGold: composed.spentGold,
    };

    this.scouted = false;
    this.besiegeDays = 0;
    this.recruited = this._emptyCounts();
    this.hanDeployments = [];
    this.engine = null;
    this.activeStratagem = null;
    this.lastResult = null;
    this.fx.reset();

    // Provide a sensible starter army suggestion so players can tweak or deploy immediately
    this._seedDefaultStarterRoster();
    this._applyBesiegePreviewToGates();
    this._setState(GAME_STATES.LOGISTICS);
    this._resizeCanvas();
  }

  _seedDefaultStarterRoster() {
    // Draft 2 Infantry, 1 Archer, 1 Siege Ram if budget allows
    const starter = [
      UNIT_TYPES.INFANTRY,
      UNIT_TYPES.INFANTRY,
      UNIT_TYPES.ARCHER,
      UNIT_TYPES.SIEGE_RAM,
      UNIT_TYPES.CAVALRY,
    ];
    for (const type of starter) {
      if (this._getRemainingGold() >= UNIT_STATS[type].goldCost) {
        this.recruited[type]++;
      }
    }
  }

  _setState(nextState) {
    this.state = nextState;

    const menuView = document.getElementById('menu-view');
    const workspace = document.getElementById('workspace-view');
    const seedBox = document.getElementById('seed-box');
    const topMenuBtn = document.getElementById('btn-top-menu');

    menuView.classList.toggle('hidden', nextState !== GAME_STATES.MENU);
    workspace.classList.toggle('hidden', nextState === GAME_STATES.MENU);
    seedBox.classList.toggle('hidden', nextState === GAME_STATES.MENU);
    topMenuBtn.classList.toggle('hidden', nextState === GAME_STATES.MENU);

    document.getElementById('panel-logistics').classList.toggle('hidden', nextState !== GAME_STATES.LOGISTICS);
    document.getElementById('panel-deployment').classList.toggle('hidden', nextState !== GAME_STATES.DEPLOYMENT);
    document.getElementById('panel-battle').classList.toggle('hidden', nextState !== GAME_STATES.BATTLE && nextState !== GAME_STATES.RESULT);

    const newSeedBtn = document.getElementById('btn-new-seed');
    newSeedBtn.disabled = nextState === GAME_STATES.BATTLE || nextState === GAME_STATES.RESULT;

    this._syncHeaderTexts();

    if (nextState === GAME_STATES.LOGISTICS) this._updateLogisticsUI();
    if (nextState === GAME_STATES.DEPLOYMENT) this._updateDeploymentUI();
    if (nextState === GAME_STATES.BATTLE) this._updateBattleUI();
    this._updateHoverInspector();
    if (nextState !== GAME_STATES.MENU) {
      requestAnimationFrame(() => this._resizeCanvas());
    }
  }

  _syncHeaderTexts() {
    const phaseBadge = document.getElementById('phase-badge');
    const phaseKey = `hud.phase.${this.state}`;
    phaseBadge.setAttribute('data-i18n', phaseKey);
    phaseBadge.textContent = t(phaseKey);

    document.getElementById('seed-value').textContent = this.seed;
    if (this.stage) {
      document.getElementById('stage-title-bar').textContent = t(this.stage.nameKey);
      document.getElementById('stage-sub-bar').textContent = t(this.stage.subtitleKey);
    }
  }

  // Logistics calculations
  _getTotalRecruited() {
    return Object.values(this.recruited).reduce((sum, n) => sum + n, 0);
  }

  _getSpentGold() {
    let gold = this.scouted ? SIEGE_CONSTANTS.SCOUT_GOLD_COST : 0;
    for (const type of UNIT_ORDER) {
      gold += this.recruited[type] * UNIT_STATS[type].goldCost;
    }
    return gold;
  }

  _getRemainingGold() {
    return (this.stage ? this.stage.playerGold : 0) - this._getSpentGold();
  }

  _getBaseProvisionsUpkeep() {
    let prov = 0;
    for (const type of UNIT_ORDER) {
      prov += this.recruited[type] * UNIT_STATS[type].provisionsCost;
    }
    return prov;
  }

  _getBesiegeProvisionsCost() {
    if (this.besiegeDays <= 0) return 0;
    const base = this._getBaseProvisionsUpkeep();
    return Math.ceil(base * SIEGE_CONSTANTS.PROVISIONS_PER_DAY_RATE * this.besiegeDays);
  }

  _getRemainingProvisions() {
    return (
      (this.stage ? this.stage.playerProvisions : 0) -
      this._getBaseProvisionsUpkeep() -
      this._getBesiegeProvisionsCost()
    );
  }

  _applyBesiegePreviewToGates() {
    if (!this.stage) return;
    const mult = Math.max(
      0.35,
      1 - this.besiegeDays * SIEGE_CONSTANTS.GATE_HP_REDUCTION_PER_DAY
    );
    for (const g of this.stage.gates) {
      g.hp = Math.round(g.maxHp * mult);
      g.breached = false;
    }
  }

  _buyScouts() {
    if (this.scouted) return;
    if (this._getRemainingGold() < SIEGE_CONSTANTS.SCOUT_GOLD_COST) return;
    this.scouted = true;
    soundEngine.playGong();
    this._updateLogisticsUI();
  }

  _updateLogisticsUI() {
    if (!this.stage) return;
    document.getElementById('logistics-brief').textContent = t(this.stage.briefKey);

    const remGold = this._getRemainingGold();
    const remProv = this._getRemainingProvisions();
    const totalUnits = this._getTotalRecruited();

    document.getElementById('res-gold').textContent = remGold;
    document.getElementById('res-provisions').textContent = remProv;
    document.getElementById('res-army-count').textContent = totalUnits;

    const provPill = document.getElementById('res-prov-pill');
    provPill.classList.toggle('starving', remProv < 0);
    document.getElementById('starving-warning').classList.toggle('hidden', remProv >= 0);

    // Scout intelligence box
    const scoutText = document.getElementById('scout-intel-text');
    scoutText.textContent = t(this.chuPlan.scoutHintKey);
    const scoutBtn = document.getElementById('btn-scout');
    if (this.scouted) {
      scoutBtn.textContent = t('logistics.scout_done');
      scoutBtn.disabled = true;
    } else {
      scoutBtn.textContent = t('logistics.scout_btn', { cost: SIEGE_CONSTANTS.SCOUT_GOLD_COST });
      scoutBtn.disabled = remGold < SIEGE_CONSTANTS.SCOUT_GOLD_COST;
    }

    // Recruit list
    const list = document.getElementById('recruit-list');
    list.innerHTML = '';
    for (const type of UNIT_ORDER) {
      const s = UNIT_STATS[type];
      const count = this.recruited[type];
      const canAdd = remGold >= s.goldCost;

      const card = document.createElement('div');
      card.className = 'recruit-card';
      card.innerHTML = `
        <div class="unit-badge">${iconSvg(type)}</div>
        <div class="recruit-info">
          <strong>${t(s.nameKey)}</strong>
          <div class="recruit-costs">${s.goldCost} ${t('logistics.gold_short')} • ${s.provisionsCost} ${t('logistics.prov_short')}</div>
          <div class="recruit-role">${t(s.roleKey)}</div>
        </div>
        <div class="stepper">
          <button class="step-minus" ${count <= 0 ? 'disabled' : ''}>−</button>
          <span>${count}</span>
          <button class="step-plus" ${!canAdd ? 'disabled' : ''}>+</button>
        </div>
      `;
      card.querySelector('.step-minus').addEventListener('click', () => {
        if (this.recruited[type] > 0) {
          this.recruited[type]--;
          soundEngine.playTokenPlace();
          this._updateLogisticsUI();
        }
      });
      card.querySelector('.step-plus').addEventListener('click', () => {
        if (this._getRemainingGold() >= s.goldCost) {
          this.recruited[type]++;
          soundEngine.playTokenPlace();
          this._updateLogisticsUI();
        }
      });
      list.appendChild(card);
    }

    // Besiege day buttons
    document.getElementById('besiege-days-label').textContent = `${this.besiegeDays} ${t('hud.day_unit')}`;
    document.querySelectorAll('.day-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.days) === this.besiegeDays);
    });
    document.getElementById('besiege-effect-text').textContent = t('logistics.besiege_effect', {
      gatePct: Math.round(this.besiegeDays * SIEGE_CONSTANTS.GATE_HP_REDUCTION_PER_DAY * 100),
      moraleLoss: this.besiegeDays * SIEGE_CONSTANTS.ENEMY_MORALE_REDUCTION_PER_DAY,
      cost: this._getBesiegeProvisionsCost(),
    });

    const proceedBtn = document.getElementById('btn-to-deploy');
    proceedBtn.disabled = totalUnits === 0;
  }

  // Deployment
  _getDeployedCounts() {
    const counts = this._emptyCounts();
    for (const d of this.hanDeployments) {
      counts[d.type]++;
    }
    return counts;
  }

  _reconcileDeploymentsWithRoster() {
    const kept = [];
    const seen = this._emptyCounts();
    for (const d of this.hanDeployments) {
      if (seen[d.type] < this.recruited[d.type]) {
        kept.push(d);
        seen[d.type]++;
      }
    }
    this.hanDeployments = kept;

    // Pick first available reserve type
    const remaining = this._getReserveCounts();
    const firstAvail = UNIT_ORDER.find((type) => remaining[type] > 0);
    if (firstAvail) this.selectedReserveType = firstAvail;
  }

  _getReserveCounts() {
    const deployed = this._getDeployedCounts();
    const res = this._emptyCounts();
    for (const type of UNIT_ORDER) {
      res[type] = Math.max(0, this.recruited[type] - deployed[type]);
    }
    return res;
  }

  _isValidHanDeployTile(col, row, ignoreUnitId = null) {
    if (col < 0 || col > HAN_DEPLOY_MAX_COL || row < 0 || row >= GRID_ROWS) return false;
    const terrain = this.stage.grid[row][col];
    if (terrain === TERRAIN.RIVER || terrain === TERRAIN.WALL || terrain === TERRAIN.GATE) {
      return false;
    }
    return !this.hanDeployments.some(
      (u) => u.id !== ignoreUnitId && u.col === col && u.row === row
    );
  }

  _placeReserveAt(col, row) {
    if (!this._isValidHanDeployTile(col, row)) return false;
    const reserves = this._getReserveCounts();
    let type = this.selectedReserveType;
    if (!type || reserves[type] <= 0) {
      type = UNIT_ORDER.find((uType) => reserves[uType] > 0);
    }
    if (!type) return false;

    const unit = {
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
    this.hanDeployments.push(unit);
    soundEngine.playTokenPlace();
    if (unit.deathGround) {
      this.fx.spawnCallout('callout.death_ground', unit.x, unit.y - 0.35, PALETTE.deathGroundGlow);
    }
    this._updateDeploymentUI();
    return true;
  }

  _removeDeploymentAt(col, row) {
    const idx = this.hanDeployments.findIndex((u) => u.col === col && u.row === row);
    if (idx === -1) return false;
    const removed = this.hanDeployments.splice(idx, 1)[0];
    this.selectedReserveType = removed.type;
    soundEngine.playTokenPlace();
    this._updateDeploymentUI();
    return true;
  }

  _autoDeployHan() {
    this.hanDeployments = [];
    const queue = [];
    for (const type of [UNIT_TYPES.INFANTRY, UNIT_TYPES.SIEGE_RAM, UNIT_TYPES.CAVALRY, UNIT_TYPES.ARCHER]) {
      for (let i = 0; i < this.recruited[type]; i++) {
        queue.push(type);
      }
    }

    for (const type of queue) {
      let best = null;
      let bestScore = -Infinity;
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 0; c <= HAN_DEPLOY_MAX_COL; c++) {
          if (!this._isValidHanDeployTile(c, r)) continue;
          const terrain = this.stage.grid[r][c];
          const dg = isDeathGroundTile(this.stage, c, r);
          let score = 0;

          if (type === UNIT_TYPES.INFANTRY) {
            score += c * 1.4 - Math.abs(r - 4) * 0.4 + (dg ? 2.6 : 0);
          } else if (type === UNIT_TYPES.SIEGE_RAM) {
            score += c * 1.6 - Math.abs(r - 4) * 1.1;
          } else if (type === UNIT_TYPES.ARCHER) {
            score += (terrain === TERRAIN.HILL ? 5.5 : 0) + (HAN_DEPLOY_MAX_COL - c) * 0.5;
          } else if (type === UNIT_TYPES.CAVALRY) {
            const flank = r <= 2 || r >= 6 ? 3.4 : 0;
            score += flank + (terrain === TERRAIN.FOREST ? 1.8 : 0) + c * 0.6;
          }

          if (score > bestScore) {
            bestScore = score;
            best = { col: c, row: r };
          }
        }
      }
      if (best) {
        this.hanDeployments.push({
          id: `han_${this.nextHanId++}`,
          faction: FACTIONS.HAN,
          type,
          col: best.col,
          row: best.row,
          x: best.col + 0.5,
          y: best.row + 0.5,
          facing: 0,
          deathGround: isDeathGroundTile(this.stage, best.col, best.row),
        });
      }
    }
    this._updateDeploymentUI();
  }

  _updateDeploymentUI() {
    if (!this.stage) return;
    document.getElementById('deploy-scout-text').textContent = t(this.chuPlan.scoutHintKey);

    const reserves = this._getReserveCounts();
    const tray = document.getElementById('reserve-tray');
    tray.innerHTML = '';

    let totalLeft = 0;
    for (const type of UNIT_ORDER) {
      const left = reserves[type];
      totalLeft += left;
      const s = UNIT_STATS[type];
      const btn = document.createElement('button');
      btn.className = `reserve-chip ${this.selectedReserveType === type && left > 0 ? 'selected' : ''}`;
      btn.disabled = left <= 0;
      btn.innerHTML = `
        <div class="unit-badge">${iconSvg(type)}</div>
        <div>
          <strong style="display:block;font-size:0.8rem">${t(s.nameKey)}</strong>
          <span class="small-note">×${left}</span>
        </div>
      `;
      btn.addEventListener('click', () => {
        this.selectedReserveType = type;
        this._updateDeploymentUI();
      });
      tray.appendChild(btn);
    }

    if (totalLeft === 0) {
      const doneNote = document.createElement('p');
      doneNote.className = 'small-note';
      doneNote.style.gridColumn = '1 / -1';
      doneNote.style.color = '#59c9a5';
      doneNote.textContent = t('deploy.all_deployed');
      tray.appendChild(doneNote);
    }

    document.getElementById('btn-start-battle').disabled = this.hanDeployments.length === 0;
  }

  // Battle launch & loop
  _launchBattle() {
    this.fx.reset();
    this.battlePaused = false;
    this.battleSpeed = 1;
    this.activeStratagem = null;

    const starving = this._getRemainingProvisions() < 0;

    this.engine = new BattleEngine({
      stage: this.stage,
      hanDeployments: this.hanDeployments,
      chuDeployments: this.chuPlan.placements,
      doctrine: this.doctrine,
      besiegeDays: this.besiegeDays,
      starving,
      listeners: {
        arrow: ({ fromX, fromY, toX, toY, faction }) => {
          this.fx.spawnArrow(fromX, fromY, toX, toY, faction);
          soundEngine.playBowTwang();
        },
        hit: ({ defender, isRanged }) => {
          const color = defender.faction === FACTIONS.CHU ? PALETTE.chuPrimary : PALETTE.hanPrimary;
          this.fx.spawnInkSplatter(defender.x, defender.y, color, isRanged ? 5 : 8);
          if (!isRanged) soundEngine.playClash();
        },
        gateHit: ({ gate }) => {
          this.fx.spawnSmoke(gate.col + 0.5, gate.row + 0.5, 4, true);
          soundEngine.playWarDrum(0.85);
        },
        gateBreach: ({ gate }) => {
          this.fx.triggerShake(8, 0.42);
          this.fx.spawnSmoke(gate.col + 0.5, gate.row + 0.5, 16, true);
          this.fx.spawnInkSplatter(gate.col + 0.5, gate.row + 0.5, '#3b2416', 14);
          soundEngine.playGateBreach();
        },
        rout: () => {
          soundEngine.playGong();
        },
        callout: ({ key, x, y, color }) => {
          this.fx.spawnCallout(key, x, y, color);
        },
        stratagem: ({ id, x, y }) => {
          if (id === 'DECOY') this.fx.spawnSmoke(x, y, 14, false);
          soundEngine.playStratagem(id);
        },
        battleEnd: (summary) => {
          this.lastResult = summary;
          this._setState(GAME_STATES.RESULT);
          this._renderResultModal(summary);
          soundEngine.playGong();
        },
      },
    });

    soundEngine.playWarDrum(1.2);
    setTimeout(() => soundEngine.playWarDrum(1.0), 160);
    this._setState(GAME_STATES.BATTLE);
  }

  _updateBattleUI() {
    if (!this.engine) return;
    const counts = this.engine.getLiveCounts();
    document.getElementById('battle-han-count').textContent = `${counts.hanActive} / ${counts.hanTotal}`;
    document.getElementById('battle-chu-count').textContent = `${counts.chuActive} / ${counts.chuTotal}`;

    const gates = this.engine.stage.gates;
    const gateEl = document.getElementById('battle-gate-hp');
    if (gates.length === 0 || gates.some((g) => g.breached)) {
      gateEl.textContent = t('battle.gate_breached');
    } else {
      const lowest = gates.reduce((min, g) => Math.min(min, g.hp), Infinity);
      gateEl.textContent = `${Math.ceil(lowest)} HP`;
    }

    const pauseBtn = document.getElementById('btn-pause');
    pauseBtn.textContent = t(this.battlePaused ? 'battle.resume' : 'battle.pause');
    pauseBtn.classList.toggle('active', this.battlePaused);
    document.getElementById('btn-speed-1x').classList.toggle('active', !this.battlePaused && this.battleSpeed === 1);
    document.getElementById('btn-speed-2x').classList.toggle('active', !this.battlePaused && this.battleSpeed === 2);

    // Targeting banner
    const targetBanner = document.getElementById('targeting-banner');
    if (this.activeStratagem) {
      targetBanner.classList.remove('hidden');
      targetBanner.textContent = t('battle.stratagem_target', {
        name: t(STRATAGEMS[this.activeStratagem].nameKey),
      });
    } else {
      targetBanner.classList.add('hidden');
    }

    // Stratagem cards
    const list = document.getElementById('stratagem-list');
    list.innerHTML = '';
    for (const def of Object.values(STRATAGEMS)) {
      const used = !this.engine.stratagems.canUse(def.id);
      const isTargeting = this.activeStratagem === def.id;
      const card = document.createElement('button');
      card.className = `stratagem-card ${isTargeting ? 'active-target' : ''}`;
      card.disabled = used || this.engine.finished;
      card.innerHTML = `
        <div class="stratagem-seal" style="background:${def.color}">${iconSvg(def.id)}</div>
        <div style="flex:1">
          <div class="stratagem-head">
            <strong>${t(def.nameKey)}</strong>
            <span class="stratagem-status">${t(used ? 'battle.stratagem_used' : 'battle.stratagem_ready')}</span>
          </div>
          <p>${t(def.descKey)}</p>
        </div>
      `;
      card.addEventListener('click', () => {
        if (used) return;
        if (!def.requiresTarget) {
          this.engine.stratagems.activate(def.id, null, this.engine);
          this.activeStratagem = null;
          this._updateBattleUI();
        } else {
          this.activeStratagem = isTargeting ? null : def.id;
          this._updateBattleUI();
        }
      });
      list.appendChild(card);
    }
  }

  _computeRankKey(summary) {
    if (summary.winner !== FACTIONS.HAN) return 'result.rank.defeated';
    const survivalRatio = summary.hanSurvivors / Math.max(1, summary.hanTotal);
    const goldRatio = this._getRemainingGold() / Math.max(1, this.stage.playerGold);
    const provOk = this._getRemainingProvisions() >= 0;
    if (survivalRatio >= 0.65 && (goldRatio >= 0.08 || provOk)) {
      return 'result.rank.god_of_war';
    }
    if (survivalRatio >= 0.35) {
      return 'result.rank.grand_general';
    }
    return 'result.rank.strategist';
  }

  _renderResultModal(summary) {
    const modal = document.getElementById('result-modal');
    modal.classList.remove('hidden');

    const isWin = summary.winner === FACTIONS.HAN;
    const banner = document.getElementById('result-banner');
    banner.className = `result-banner ${isWin ? 'victory' : 'defeat'}`;
    banner.textContent = t(isWin ? 'result.victory' : 'result.defeat');

    const reasonKey = !isWin
      ? 'result.defeat_msg'
      : summary.victoryReason === 'FLAG'
      ? 'result.victory_flag'
      : 'result.victory_rout';
    document.getElementById('result-reason').textContent = t(reasonKey);

    document.getElementById('result-rank').textContent = t(this._computeRankKey(summary));

    const doc = DOCTRINES[summary.doctrineId] || this.doctrine;
    document.getElementById('result-doctrine-name').textContent = t(doc.nameKey);
    document.getElementById('result-doctrine-desc').textContent = t(doc.descKey);

    const statsEl = document.getElementById('result-stats');
    const rows = [
      [t('hud.seed'), this.seed],
      [t('result.stat.duration'), `${summary.elapsed.toFixed(1)}s`],
      [t('result.stat.gold_eff'), `${this._getRemainingGold()} / ${this.stage.playerGold}`],
      [t('result.stat.prov_eff'), `${this._getRemainingProvisions()}`],
      [t('result.stat.han_loss'), `${summary.hanCasualties} / ${summary.hanTotal}`],
      [t('result.stat.chu_loss'), `${summary.chuDefeated} / ${summary.chuTotal}`],
    ];
    statsEl.innerHTML = rows
      .map(([k, v]) => `<div class="stat-tile"><span>${k}</span><strong>${v}</strong></div>`)
      .join('');
  }

  // Canvas input & inspector
  _eventToTile(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const col = Math.floor((x - this.metrics.offsetX) / this.metrics.tileSize);
    const row = Math.floor((y - this.metrics.offsetY) / this.metrics.tileSize);
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return null;
    return {
      col,
      row,
      fx: (x - this.metrics.offsetX) / this.metrics.tileSize,
      fy: (y - this.metrics.offsetY) / this.metrics.tileSize,
    };
  }

  _onCanvasMove(e) {
    const tile = this._eventToTile(e);
    this.hoverTile = tile;

    if (this.draggingUnit && tile && this.state === GAME_STATES.DEPLOYMENT) {
      this.draggingUnit.x = Math.max(0.4, Math.min(HAN_DEPLOY_MAX_COL + 0.6, tile.fx));
      this.draggingUnit.y = Math.max(0.4, Math.min(GRID_ROWS - 0.4, tile.fy));
    }
    this._updateHoverInspector();
  }

  _onCanvasDown(e) {
    if (e.button !== 0) return;
    const tile = this._eventToTile(e);
    if (!tile) return;

    if (this.state === GAME_STATES.DEPLOYMENT) {
      const existing = this.hanDeployments.find((u) => u.col === tile.col && u.row === tile.row);
      if (existing) {
        this.draggingUnit = existing;
      } else {
        this._placeReserveAt(tile.col, tile.row);
      }
    } else if (this.state === GAME_STATES.BATTLE && this.activeStratagem && this.engine) {
      const ok = this.engine.stratagems.activate(
        this.activeStratagem,
        { x: tile.col + 0.5, y: tile.row + 0.5 },
        this.engine
      );
      if (ok) {
        this.activeStratagem = null;
        this._updateBattleUI();
      }
    }
  }

  _onCanvasUp(e) {
    if (!this.draggingUnit || this.state !== GAME_STATES.DEPLOYMENT) return;
    const tile = this._eventToTile(e);
    const unit = this.draggingUnit;
    this.draggingUnit = null;

    if (tile && this._isValidHanDeployTile(tile.col, tile.row, unit.id)) {
      unit.col = tile.col;
      unit.row = tile.row;
      unit.deathGround = isDeathGroundTile(this.stage, unit.col, unit.row);
      soundEngine.playTokenPlace();
      if (unit.deathGround) {
        this.fx.spawnCallout('callout.death_ground', unit.col + 0.5, unit.row + 0.15, PALETTE.deathGroundGlow);
      }
    }
    unit.x = unit.col + 0.5;
    unit.y = unit.row + 0.5;
    this._updateHoverInspector();
  }

  _updateHoverInspector() {
    const el = document.getElementById('hover-inspector');
    if (!this.stage || !this.hoverTile) {
      el.innerHTML = `<span>${t('deploy.hover_prompt')}</span>`;
      return;
    }

    const { col, row } = this.hoverTile;
    const terrain = this.stage.grid[row][col];
    const cfg = TERRAIN_CONFIG[terrain];
    const parts = [`<strong>${t(cfg.nameKey)}</strong>: ${t(cfg.descKey)}`];

    if (terrain === TERRAIN.GATE) {
      const activeGates = this.engine ? this.engine.stage.gates : this.stage.gates;
      const gate = activeGates.find((g) => g.col === col && g.row === row);
      if (gate) {
        parts.push(`• ${t('deploy.gate_hp', { hp: Math.ceil(gate.hp), maxHp: gate.maxHp })}`);
      }
    }

    if (this.stage.flagPos.col === col && this.stage.flagPos.row === row) {
      parts.push(`• <strong>${t('deploy.enemy_flag')}</strong>`);
    }

    if (this.state === GAME_STATES.DEPLOYMENT && !this.scouted) {
      const hiddenChu = this.chuPlan.placements.find(
        (p) => p.col === col && p.row === row && p.concealedInPrep
      );
      if (hiddenChu) {
        parts.push(`• <em>${t('deploy.fog_label')}</em>`);
      }
    }

    let badge = '';
    if (col <= HAN_DEPLOY_MAX_COL && isDeathGroundTile(this.stage, col, row)) {
      badge = `<span class="death-ground-pill">${t('deploy.death_ground_badge')}</span>`;
    }

    el.innerHTML = `<span>${parts.join(' ')}</span>${badge}`;
  }

  // Rendering & DPR scaling
  _resizeCanvas() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const width = Math.max(320, Math.floor(rect.width));
    const height = Math.max(240, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.metrics = computeBoardMetrics(width, height);
  }

  _loop(ts) {
    const rawDt = this.lastFrameTs ? Math.min(0.05, (ts - this.lastFrameTs) / 1000) : 0.016;
    this.lastFrameTs = ts;
    this.time += rawDt;

    if (this.state === GAME_STATES.BATTLE && this.engine && !this.engine.finished && !this.battlePaused) {
      const simDt = rawDt * this.battleSpeed;
      const steps = this.battleSpeed > 1 ? 2 : 1;
      for (let i = 0; i < steps; i++) {
        this.engine.step(simDt / steps);
      }
      this.fx.update(simDt);
      this._updateBattleUI();
    } else {
      this.fx.update(rawDt);
    }

    this._renderFrame();
    requestAnimationFrame((nextTs) => this._loop(nextTs));
  }

  _renderFrame() {
    if (!this.stage || this.state === GAME_STATES.MENU) return;
    const ctx = this.ctx;
    const width = this.canvas.clientWidth || 800;
    const height = this.canvas.clientHeight || 520;

    ctx.clearRect(0, 0, width, height);
    const shake = this.fx.getShakeOffset();

    ctx.save();
    ctx.translate(shake.x, shake.y);

    const activeGates = this.engine ? this.engine.stage.gates : this.stage.gates;
    const reserves = this._getReserveCounts();
    const previewType =
      this.state === GAME_STATES.DEPLOYMENT && reserves[this.selectedReserveType] > 0
        ? this.selectedReserveType
        : null;

    renderBoard(ctx, this.stage, this.metrics, this.state, {
      time: this.time,
      hoverTile: this.hoverTile,
      selectedUnitType: previewType,
      activeStratagem: this.activeStratagem,
      gates: activeGates,
    });

    if (this.state === GAME_STATES.BATTLE || this.state === GAME_STATES.RESULT) {
      renderStratagemEffects(ctx, this.engine.stratagems, this.metrics, this.time);
      renderUnits(ctx, this.engine.units, this.metrics, this.time, {
        scouted: true,
        isPrepPhase: false,
      });
    } else {
      const prepChuUnits = this.chuPlan.placements.map((p) => ({
        ...p,
        x: p.col + 0.5,
        y: p.row + 0.5,
        facing: Math.PI,
      }));
      renderUnits(ctx, [...this.hanDeployments, ...prepChuUnits], this.metrics, this.time, {
        scouted: this.scouted,
        isPrepPhase: true,
        draggingUnitId: this.draggingUnit ? this.draggingUnit.id : null,
      });
    }

    this.fx.render(ctx, this.metrics.tileSize, this.metrics.offsetX, this.metrics.offsetY);
    ctx.restore();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__warTableApp = new WarTableApp();
});
