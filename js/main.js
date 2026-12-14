// Main entry point and game controller.
// Screens: menu, campaign, skirmish, guide, settings, war table and result.
// War table phases: LOGISTICS, DEPLOYMENT, BATTLE, RESULT, stepped at a fixed 30 Hz with render interpolation.

import {
  FACTIONS,
  GAME_STATES,
  GRID_COLS,
  GRID_ROWS,
  HAN_DEPLOY_MAX_COL,
  PALETTE,
  SIEGE_CONSTANTS,
  SIM_FIXED_DT,
  STRATAGEMS,
  TERRAIN,
  TERRAIN_CONFIG,
  UNIT_ORDER,
  UNIT_STATS,
  UNIT_TYPES,
} from './core/constants.js';
import { i18n, t } from './core/i18n.js';
import { createSeedCode } from './core/rng.js';
import { CAMPAIGN_STAGES } from './data/campaign.js';
import { DOCTRINES } from './ai/aiDoctrine.js';
import { isDeathGroundTile } from './sim/battleEngine.js';
import { buildScenario, createEngine } from './sim/scenario.js';
import { isUnlocked, judgeSeals, loadProgress, recordVictory, resetProgress, stageIndex } from './core/progress.js';
import { renderBriefing, renderCampaign } from './ui/campaignScreen.js';
import { drawMechanics, drawNight } from './render/mechanics.js';
import {
  createProjection,
  drawCellMark,
  drawDeployZone,
  drawFlag,
  drawGates,
  drawTargetArea,
  paintTerrain,
} from './render/boardRenderer.js';
import { renderStratagemEffects, renderUnits } from './render/unitRenderer.js';
import { unitPortrait } from './render/figures.js';
import { CHU, GOLD, HAN, INK } from './render/ink.js';
import { FxPool } from './render/fxPool.js';
import { MenuScene } from './render/menuScene.js';
import { soundEngine } from './audio/soundEngine.js';
import { iconSvg } from './render/icons.js';
import { BattleHud } from './ui/battleHud.js';
import { BoardView } from './ui/boardView.js';

const MAX_SIM_STEPS_PER_FRAME = 6;
const RESULT_DELAY_MS = 1100;
const PEEK_MS = 2400;
const SETTINGS_KEY = 'sand_stratagem_settings';
const SEED_PATTERN = /^[A-Z0-9-]{3,12}$/;
const FULL_UNLOCKS = { units: UNIT_ORDER, stratagems: Object.keys(STRATAGEMS), scouts: true, besiege: true };
const GUIDE_TERRAIN = [TERRAIN.FOREST, TERRAIN.HILL, TERRAIN.RIVER, TERRAIN.FORD, TERRAIN.WALL, TERRAIN.GATE];

const $ = (id) => document.getElementById(id);
const coarsePointer = () => window.matchMedia('(pointer: coarse)').matches;

function loadSettings() {
  const settings = { volume: 80, quality: 'high' };
  try {
    Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {});
  } catch {
    // Storage can be unavailable in private windows.
  }
  return settings;
}

function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be unavailable in private windows.
  }
}

class WarTableApp {
  constructor() {
    this.screen = 'menu';
    this.state = GAME_STATES.MENU;
    this.stageId = CAMPAIGN_STAGES[0].id;
    this.progress = loadProgress();
    this.unlocks = FULL_UNLOCKS;
    this.pendingStage = null;
    this.lastSeals = null;
    this.seed = createSeedCode('CHU');
    this.skirmishSeed = createSeedCode('CHU');

    this.stage = null;
    this.doctrine = null;
    this.chuPlan = null;
    this.scouted = false;
    this.besiegeDays = 0;

    this.recruited = this._emptyCounts();
    this.hanDeployments = [];
    this.selectedReserveType = UNIT_TYPES.INFANTRY;
    this.selectedUnitId = null;
    this.dragging = null;
    this.nextHanId = 1;

    this.engine = null;
    this.battlePaused = false;
    this.battleSpeed = 1;
    this.activeStratagem = null;
    this.lastResult = null;
    this.simAccumulator = 0;
    this.renderAlpha = 1;

    this.fx = new FxPool();
    this.cursor = { col: 3, row: 4 };
    this.keyboardCursor = false;
    this.hover = null;
    this.peek = null;
    this.ledgerHidden = false;
    this.returnToPause = false;
    this.onConfirm = null;
    this.onCancel = null;
    this.time = 0;
    this.lastFrameTs = 0;
    this.padReady = 0;
    this.settings = loadSettings();

    this.boardStage = $('board-stage');
    this.pauseDialog = $('pause-dialog');
    this.confirmDialog = $('confirm-dialog');
    this.briefingDialog = $('briefing-dialog');

    this.board = new BoardView(this.boardStage, $('war-canvas'), {
      onTap: (cell) => this._tapCell(cell),
      onSecondary: (cell) => this._secondaryCell(cell),
      onGrab: (cell) => this._grabUnit(cell),
      onDrag: (at) => this._dragUnit(at),
      onDrop: (cell) => this._dropUnit(cell),
      onHover: (cell) => this._hoverCell(cell),
      onZoom: (zoom) => {
        $('zoom-readout').textContent = `${Math.round(zoom * 100)}%`;
      },
    });
    this.scene = new MenuScene($('bg-canvas'));

    this.battleHud = new BattleHud(
      {
        hanCount: $('battle-han-count'),
        chuCount: $('battle-chu-count'),
        gateHp: $('battle-gate-hp'),
        pauseBtn: $('btn-pause'),
        speed1Btn: $('btn-speed-1x'),
        speed2Btn: $('btn-speed-2x'),
        targetingBanner: $('targeting-banner'),
        stratagemList: $('stratagem-list'),
      },
      {
        translate: t,
        renderIcon: iconSvg,
        onStratagemClick: (id) => this._onStratagemClick(id),
      }
    );

    this._buildUnitLists();
    this._bindScreens();
    this._bindWarTable();
    this._bindInput();

    soundEngine.setVolume(this.settings.volume / 100);
    this.board.setQuality(this.settings.quality);

    i18n.onChange(() => this._translate());
    i18n.applyToDOM();
    this._translate();
    this.show('menu');
    requestAnimationFrame((ts) => this._loop(ts));
  }

  // Screens

  show(name) {
    this.screen = name;
    document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('active', el.dataset.screen === name));
    const war = name === 'war';
    $('bg-canvas').classList.toggle('hidden', war);
    if (war) this.scene.stop();
    else this.scene.start();

    if (name === 'skirmish') this._renderSkirmish();
    if (name === 'campaign') this._renderCampaign();
    if (name === 'settings') this._syncSettings();

    const focus = {
      menu: '.menu-item.on',
      campaign: '.camp-node.open, .camp-node:not(:disabled)',
      skirmish: '#btn-skirmish-enter',
      guide: '.back-btn',
      settings: '.back-btn',
      war: '#board-stage',
      result: '#btn-next-stage',
    }[name];
    document.querySelector(`[data-screen="${name}"] ${focus}`)?.focus({ preventScroll: true });
  }

  goBack() {
    if (this.confirmDialog.open) return this._answerConfirm(false);
    if (this.briefingDialog.open) return this.briefingDialog.close();
    if (this.pauseDialog.open) return this._resume();

    if (this.screen === 'war') {
      const panel = $('panel-logistics');
      if (panel.classList.contains('more-open')) return panel.classList.remove('more-open');
      if (this.activeStratagem) {
        this.activeStratagem = null;
        return this._updateBattleUI();
      }
      if (this.state === GAME_STATES.BATTLE) return this._openPause();
      if (this.state === GAME_STATES.DEPLOYMENT) return this._setState(GAME_STATES.LOGISTICS);
      if (this.state === GAME_STATES.LOGISTICS) {
        return this._confirm('confirm.leave', () => this._leaveWar(this.stageId === 'skirmish' ? 'skirmish' : 'campaign'));
      }
      return undefined;
    }

    if (this.returnToPause) {
      this.returnToPause = false;
      this.show('war');
      return this._openPause();
    }
    if (this.screen === 'result') return this._leaveWar('menu');
    if (this.screen !== 'menu') return this.show('menu');
    return undefined;
  }

  _leaveWar(screen) {
    this.engine = null;
    this.activeStratagem = null;
    this.lastResult = null;
    this.state = GAME_STATES.MENU;
    this.returnToPause = false;
    this.show(screen);
  }

  _confirm(key, onConfirm, onCancel = null) {
    this.onConfirm = onConfirm;
    this.onCancel = onCancel;
    $('confirm-message').textContent = t(key);
    this.confirmDialog.showModal();
    $('btn-confirm-cancel').focus();
  }

  _answerConfirm(yes) {
    const action = yes ? this.onConfirm : this.onCancel;
    this.onConfirm = this.onCancel = null;
    this.confirmDialog.close();
    action?.();
  }

  _openPause() {
    this.battlePaused = true;
    this._updateBattleUI();
    this.pauseDialog.showModal();
    $('btn-p-resume').focus();
  }

  _resume() {
    this.pauseDialog.close();
    this.battlePaused = false;
    this._updateBattleUI();
    this.boardStage.focus({ preventScroll: true });
  }

  _retreat() {
    if (this.engine && !this.engine.finished) this.engine._finishBattle(FACTIONS.CHU, 'DEFEAT');
  }

  _bindScreens() {
    const menu = document.querySelectorAll('.menu-item');
    menu.forEach((item) => {
      const highlight = () => {
        menu.forEach((other) => other.classList.toggle('on', other === item));
        const desc = $('menu-desc');
        desc.dataset.i18n = item.dataset.desc;
        desc.textContent = t(item.dataset.desc);
      };
      item.addEventListener('focus', highlight);
      item.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse') item.focus({ preventScroll: true });
      });
      item.addEventListener('click', () => {
        highlight();
        this.show(item.dataset.go);
      });
    });

    document.querySelectorAll('.back-btn').forEach((btn) => btn.addEventListener('click', () => this.goBack()));

    const seedInput = $('seed-input');
    seedInput.addEventListener('input', () => {
      this.skirmishSeed = seedInput.value.trim().toUpperCase();
      clearTimeout(this.previewTimer);
      this.previewTimer = setTimeout(() => this._renderSkirmish(), 220);
    });
    seedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('btn-skirmish-enter').click();
    });
    $('btn-reroll').addEventListener('click', () => {
      this.skirmishSeed = createSeedCode('CHU');
      this._renderSkirmish();
    });
    $('btn-skirmish-enter').addEventListener('click', () => {
      if (!SEED_PATTERN.test(this.skirmishSeed)) return this._renderSkirmish();
      soundEngine.playGong();
      return this._startStage('skirmish', this.skirmishSeed);
    });

    document.querySelectorAll('[data-lang]').forEach((btn) => btn.addEventListener('click', () => i18n.setLang(btn.dataset.lang)));
    document.querySelectorAll('[data-quality]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.settings.quality = btn.dataset.quality;
        this.board.setQuality(this.settings.quality);
        saveSettings(this.settings);
        this._syncSettings();
      })
    );
    $('range-volume').addEventListener('input', (e) => {
      this.settings.volume = Number(e.target.value);
      soundEngine.setVolume(this.settings.volume / 100);
      saveSettings(this.settings);
      this._syncSettings();
    });
    $('range-volume').addEventListener('change', () => soundEngine.playWarDrum(1));

    $('btn-replay-same').addEventListener('click', () => this._startStage(this.stageId, this.seed));
    $('btn-replay-new').addEventListener('click', () => this._startStage(this.stageId, createSeedCode('CHU')));
    $('btn-next-stage').addEventListener('click', () => {
      const next = CAMPAIGN_STAGES[stageIndex(this.stageId) + 1];
      if (!next) return;
      this._leaveWar('campaign');
      this._openBriefing(next.id);
    });
    $('btn-brief-enter').addEventListener('click', () => {
      this.briefingDialog.close();
      soundEngine.playGong();
      this._startStage(this.pendingStage, createSeedCode('CHU'));
    });
    $('btn-brief-close').addEventListener('click', () => this.briefingDialog.close());
    $('btn-result-menu').addEventListener('click', () => this._leaveWar('menu'));

    $('btn-confirm-ok').addEventListener('click', () => this._answerConfirm(true));
    $('btn-confirm-cancel').addEventListener('click', () => this._answerConfirm(false));

    $('btn-p-resume').addEventListener('click', () => this._resume());
    for (const [id, screen] of [['btn-p-guide', 'guide'], ['btn-p-settings', 'settings']]) {
      $(id).addEventListener('click', () => {
        this.pauseDialog.close();
        this.returnToPause = true;
        this.show(screen);
      });
    }
    $('btn-p-retreat').addEventListener('click', () => {
      this.pauseDialog.close();
      this._confirm('confirm.retreat', () => this._retreat(), () => this._openPause());
    });
    $('btn-p-menu').addEventListener('click', () => {
      this.pauseDialog.close();
      this._confirm('confirm.leave', () => this._leaveWar('menu'), () => this._openPause());
    });

    // Back gestures that arrive as a dialog cancel follow the same path as Escape.
    for (const dialog of [this.pauseDialog, this.confirmDialog, this.briefingDialog]) {
      dialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        this.goBack();
      });
    }
  }

  _bindWarTable() {
    $('btn-zoom-in').addEventListener('click', () => this.board.zoomBy(1.3));
    $('btn-zoom-out').addEventListener('click', () => this.board.zoomBy(1 / 1.3));
    $('btn-zoom-fit').addEventListener('click', () => this.board.fit());
    $('btn-toggle-ledger').addEventListener('click', () => this._toggleLedger());

    $('btn-more').addEventListener('click', () => $('panel-logistics').classList.add('more-open'));
    document.querySelector('.more-close').addEventListener('click', () => $('panel-logistics').classList.remove('more-open'));

    $('btn-new-seed').addEventListener('click', () => {
      soundEngine.playGong();
      this._startStage(this.stageId, createSeedCode('CHU'));
    });
    $('btn-scout').addEventListener('click', () => this._buyScouts());
    $('btn-reset-army').addEventListener('click', () => {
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
    $('btn-dam').addEventListener('click', () => {
      if (this.engine?.activateStratagem('DAM')) {
        soundEngine.playGateBreach();
        this._updateBattleUI();
      }
    });
    $('btn-to-deploy').addEventListener('click', () => {
      if (this._getTotalRecruited() === 0) return;
      this._reconcileDeploymentsWithRoster();
      this._setState(GAME_STATES.DEPLOYMENT);
      soundEngine.playWarDrum(0.95);
    });

    $('btn-auto-deploy').addEventListener('click', () => {
      this._autoDeployHan();
      soundEngine.playTokenPlace();
    });
    $('btn-clear-deploy').addEventListener('click', () => {
      this.hanDeployments = [];
      this.selectedUnitId = null;
      this._updateDeploymentUI();
    });
    $('btn-take-back').addEventListener('click', () => {
      const unit = this.hanDeployments.find((u) => u.id === this.selectedUnitId);
      if (unit) this._removeDeploymentAt(unit.col, unit.row);
    });
    $('btn-start-battle').addEventListener('click', () => {
      if (this.hanDeployments.length > 0) this._launchBattle();
    });

    $('btn-pause').addEventListener('click', () => this._togglePause());
    for (const [id, speed] of [['btn-speed-1x', 1], ['btn-speed-2x', 2]]) {
      $(id).addEventListener('click', () => {
        this.battleSpeed = speed;
        this.battlePaused = false;
        this._updateBattleUI();
      });
    }
    $('btn-retreat').addEventListener('click', () => this._confirm('confirm.retreat', () => this._retreat()));
    $('targeting-banner').addEventListener('click', () => {
      this.activeStratagem = null;
      this._updateBattleUI();
    });
  }

  _togglePause() {
    this.battlePaused = !this.battlePaused;
    this._updateBattleUI();
  }

  _toggleLedger() {
    this.ledgerHidden = !this.ledgerHidden;
    document.querySelector('.war-layout').classList.toggle('ledger-hidden', this.ledgerHidden);
    $('btn-toggle-ledger').textContent = t(this.ledgerHidden ? 'war.show_ledger' : 'war.hide_ledger');
  }

  // Keyboard, right click and gamepad

  _bindInput() {
    window.addEventListener('keydown', (e) => this._onKey(e));
    this.boardStage.addEventListener('blur', () => {
      this.keyboardCursor = false;
    });
    // A long press on a touch screen also fires contextmenu, which must not act as Back.
    document.addEventListener('pointerdown', (e) => {
      this.lastPointerType = e.pointerType;
    }, true);
    document.addEventListener('contextmenu', (e) => {
      if (e.target.tagName === 'INPUT') return;
      e.preventDefault();
      if (e.target.closest('#board-stage') || this.lastPointerType === 'touch') return;
      if (this.screen !== 'menu') this.goBack();
    });
  }

  _focusables() {
    const root = document.querySelector('dialog[open]') || document.querySelector('.screen.active');
    return [...root.querySelectorAll('button:not(:disabled), input, [tabindex="0"]')].filter((el) => el.getClientRects().length);
  }

  _onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.goBack();
      return undefined;
    }
    if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return undefined;

    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const step = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      w: [0, -1],
      s: [0, 1],
      a: [-1, 0],
      d: [1, 0],
    }[key];
    const inWar = this.screen === 'war' && !document.querySelector('dialog[open]');

    if (inWar) {
      if (key === '+' || key === '=') return this.board.zoomBy(1.25);
      if (key === '-') return this.board.zoomBy(1 / 1.25);
      if (key === '0') return this.board.fit();
      if (key === 'l') return this._toggleLedger();
      if (key === ' ' && this.state === GAME_STATES.BATTLE && e.target.tagName !== 'BUTTON') {
        e.preventDefault();
        return this._togglePause();
      }
      if (document.activeElement === this.boardStage) {
        if (step) {
          e.preventDefault();
          return this._moveCursor(step[0], step[1]);
        }
        if (key === 'Enter' || key === ' ') {
          e.preventDefault();
          this.keyboardCursor = true;
          return this._tapCell(this.cursor);
        }
        if (key === 'Delete' || key === 'Backspace') {
          e.preventDefault();
          if (this.state === GAME_STATES.DEPLOYMENT) this._removeDeploymentAt(this.cursor.col, this.cursor.row);
          return undefined;
        }
      }
    }

    if (step) {
      e.preventDefault();
      const items = this._focusables();
      if (!items.length) return undefined;
      const index = items.indexOf(document.activeElement);
      const next = index === -1 ? 0 : index + (step[0] + step[1] > 0 ? 1 : -1);
      items[(next + items.length) % items.length].focus();
    }
    return undefined;
  }

  // Arrows follow the screen, so they turn with the table in a tall view.
  _moveCursor(dx, dy) {
    const portrait = this.board.proj?.portrait;
    const dcol = portrait ? -dy : dx;
    const drow = portrait ? dx : dy;
    this.cursor = {
      col: Math.max(0, Math.min(GRID_COLS - 1, this.cursor.col + dcol)),
      row: Math.max(0, Math.min(GRID_ROWS - 1, this.cursor.row + drow)),
    };
    this.keyboardCursor = true;
    this.hover = null;
    this._peekAt(this.cursor);
    this.board.reveal(this.cursor.col, this.cursor.row);
  }

  _pollGamepad(now) {
    const pad = navigator.getGamepads?.()[0];
    if (!pad || now < this.padReady) return;
    const down = (i) => pad.buttons[i]?.pressed;
    const [ax = 0, ay = 0] = pad.axes;
    let arrow = null;
    if (down(12) || ay < -0.6) arrow = 'ArrowUp';
    else if (down(13) || ay > 0.6) arrow = 'ArrowDown';
    else if (down(14) || ax < -0.6) arrow = 'ArrowLeft';
    else if (down(15) || ax > 0.6) arrow = 'ArrowRight';

    if (arrow) (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: arrow, bubbles: true }));
    else if (down(0)) {
      if (document.activeElement === this.boardStage) {
        this.keyboardCursor = true;
        this._tapCell(this.cursor);
      } else document.activeElement?.click();
    } else if (down(1)) this.goBack();
    else if (down(9) && this.screen === 'war' && this.state === GAME_STATES.BATTLE) {
      if (this.pauseDialog.open) this._resume();
      else this._openPause();
    } else if (down(4)) this.board.zoomBy(1 / 1.25);
    else if (down(5)) this.board.zoomBy(1.25);
    else return;
    this.padReady = now + 190;
  }

  // Board gestures

  _unitAt(col, row) {
    return this.hanDeployments.find((u) => u.col === col && u.row === row);
  }

  _peekAt(cell) {
    this.peek = cell;
    clearTimeout(this.peekTimer);
    if (coarsePointer()) {
      this.peekTimer = setTimeout(() => {
        this.peek = null;
        this._updateInspector();
      }, PEEK_MS);
    }
    this._updateInspector();
  }

  _hoverCell(cell) {
    this.hover = cell;
    if (!cell) this.peek = null;
    this._updateInspector();
  }

  _tapCell({ col, row }) {
    this.cursor = { col, row };
    this._peekAt(this.cursor);

    if (this.state === GAME_STATES.DEPLOYMENT) {
      const existing = this._unitAt(col, row);
      if (existing) {
        this.selectedUnitId = this.selectedUnitId === existing.id ? null : existing.id;
        this._updateDeploymentUI();
        return;
      }
      const selected = this.hanDeployments.find((u) => u.id === this.selectedUnitId);
      if (selected && this._isValidHanDeployTile(col, row, selected.id)) {
        this._moveUnit(selected, col, row);
        this.selectedUnitId = null;
        this._updateDeploymentUI();
        return;
      }
      this.selectedUnitId = null;
      if (!this._placeReserveAt(col, row)) this._updateDeploymentUI();
    } else if (this.state === GAME_STATES.BATTLE && this.activeStratagem && this.engine) {
      if (this.engine.activateStratagem(this.activeStratagem, { x: col + 0.5, y: row + 0.5 })) {
        this.activeStratagem = null;
        this._updateBattleUI();
      }
    }
  }

  _secondaryCell(cell) {
    if (this.state === GAME_STATES.DEPLOYMENT && cell && this._unitAt(cell.col, cell.row)) {
      this._removeDeploymentAt(cell.col, cell.row);
      return;
    }
    this.goBack();
  }

  _grabUnit({ col, row }) {
    if (this.state !== GAME_STATES.DEPLOYMENT) return false;
    this.dragging = this._unitAt(col, row) || null;
    return Boolean(this.dragging);
  }

  _dragUnit({ x, y }) {
    if (!this.dragging) return;
    this.dragging.x = Math.max(0.4, Math.min(HAN_DEPLOY_MAX_COL + 0.6, x));
    this.dragging.y = Math.max(0.4, Math.min(GRID_ROWS - 0.4, y));
  }

  _dropUnit(cell) {
    const unit = this.dragging;
    this.dragging = null;
    if (!unit) return;
    if (cell && (cell.col !== unit.col || cell.row !== unit.row) && this._isValidHanDeployTile(cell.col, cell.row, unit.id)) {
      this._moveUnit(unit, cell.col, cell.row);
      this.selectedUnitId = null;
      this._updateDeploymentUI();
      return;
    }
    unit.x = unit.col + 0.5;
    unit.y = unit.row + 0.5;
  }

  _moveUnit(unit, col, row) {
    Object.assign(unit, { col, row, x: col + 0.5, y: row + 0.5, deathGround: isDeathGroundTile(this.stage, col, row) });
    soundEngine.playTokenPlace();
    if (unit.deathGround) this.fx.spawnCallout('callout.death_ground', unit.x, unit.y - 0.35, PALETTE.deathGroundGlow);
  }

  // Lists and texts

  _emptyCounts() {
    return {
      [UNIT_TYPES.INFANTRY]: 0,
      [UNIT_TYPES.CAVALRY]: 0,
      [UNIT_TYPES.ARCHER]: 0,
      [UNIT_TYPES.SIEGE_RAM]: 0,
    };
  }

  // Rows are built once and updated in place, so focus stays on the button being pressed.
  _buildUnitLists() {
    this.recruitRows = {};
    this.reserveChips = {};

    for (const type of UNIT_ORDER) {
      const portrait = unitPortrait(type);
      const row = document.createElement('div');
      row.className = 'unit-row';
      row.innerHTML = `
        <img class="unit-portrait" src="${portrait}" alt="">
        <div class="unit-info">
          <div class="unit-name"></div>
          <div class="unit-cost"></div>
          <div class="unit-role"></div>
        </div>
        <div class="stepper">
          <button class="step-btn step-minus">−</button>
          <span class="step-count"></span>
          <button class="step-btn step-plus">+</button>
        </div>`;
      const refs = {
        root: row,
        name: row.querySelector('.unit-name'),
        cost: row.querySelector('.unit-cost'),
        role: row.querySelector('.unit-role'),
        count: row.querySelector('.step-count'),
        minus: row.querySelector('.step-minus'),
        plus: row.querySelector('.step-plus'),
      };
      refs.minus.addEventListener('click', () => {
        if (this.recruited[type] <= 0) return;
        this.recruited[type]--;
        soundEngine.playTokenPlace();
        this._updateLogisticsUI();
      });
      refs.plus.addEventListener('click', () => {
        if (this._getRemainingGold() < UNIT_STATS[type].goldCost) return;
        this.recruited[type]++;
        soundEngine.playTokenPlace();
        this._updateLogisticsUI();
      });
      $('recruit-list').appendChild(row);
      this.recruitRows[type] = refs;

      const chip = document.createElement('button');
      chip.className = 'reserve-item';
      chip.innerHTML = `<img class="unit-portrait" src="${portrait}" alt=""><span class="unit-name"></span><strong></strong>`;
      chip.addEventListener('click', () => {
        this.selectedReserveType = type;
        this.selectedUnitId = null;
        this._updateDeploymentUI();
      });
      $('reserve-tray').appendChild(chip);
      this.reserveChips[type] = { button: chip, name: chip.querySelector('.unit-name'), count: chip.querySelector('strong') };
    }
  }

  _translate() {
    for (const type of UNIT_ORDER) {
      const s = UNIT_STATS[type];
      this.recruitRows[type].name.textContent = t(s.nameKey);
      this.recruitRows[type].role.textContent = t(s.roleKey);
      this.recruitRows[type].cost.textContent = `${s.goldCost} ${t('logistics.gold_short')} · ${s.provisionsCost} ${t('logistics.prov_short')}`;
      this.reserveChips[type].name.textContent = t(s.nameKey);
    }
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const label = t(el.dataset.i18nTitle);
      el.title = label;
      el.setAttribute('aria-label', label);
    });
    this.boardStage.setAttribute('aria-label', t('war.board_label'));
    $('btn-toggle-ledger').textContent = t(this.ledgerHidden ? 'war.show_ledger' : 'war.hide_ledger');
    $('menu-seed').textContent = this.skirmishSeed;
    this._renderCampaign();
    if (this.briefingDialog.open) this._fillBriefing();
    this._renderGuide();
    this._syncSettings();
    this._syncHeader();
    if (this.screen === 'skirmish') this._renderSkirmish();
    if (this.state === GAME_STATES.LOGISTICS) this._updateLogisticsUI();
    if (this.state === GAME_STATES.DEPLOYMENT) this._updateDeploymentUI();
    if (this.state === GAME_STATES.BATTLE) this._updateBattleUI();
    if (this.screen === 'result' && this.lastResult) this._renderResult(this.lastResult);
    this._updateInspector();
  }

  _renderCampaign() {
    renderCampaign($('campaign-board'), this.progress, {
      onPick: (id) => this._openBriefing(id),
      onReset: () =>
        this._confirm('confirm.reset_campaign', () => {
          this.progress = resetProgress();
          this._renderCampaign();
        }),
    });
  }

  _openBriefing(id) {
    if (!isUnlocked(this.progress, id)) return;
    this.pendingStage = id;
    this._fillBriefing();
    this.briefingDialog.showModal();
    $('briefing-body').scrollTop = 0;
    $('btn-brief-enter').focus({ preventScroll: true });
  }

  _fillBriefing() {
    renderBriefing($('briefing-body'), CAMPAIGN_STAGES[stageIndex(this.pendingStage)], this.progress);
  }

  _renderGuide() {
    $('terrain-list').innerHTML = GUIDE_TERRAIN.map(
      (terrain) => `<div><dt>${t(TERRAIN_CONFIG[terrain].nameKey)}</dt><dd>${t(TERRAIN_CONFIG[terrain].descKey)}</dd></div>`
    ).join('');
  }

  _syncSettings() {
    document.querySelectorAll('[data-lang]').forEach((btn) => btn.classList.toggle('on', btn.dataset.lang === i18n.getLang()));
    document.querySelectorAll('[data-quality]').forEach((btn) => btn.classList.toggle('on', btn.dataset.quality === this.settings.quality));
    $('range-volume').value = this.settings.volume;
    $('range-volume').setAttribute('aria-label', t('settings.volume'));
    $('volume-value').textContent = `${this.settings.volume}%`;
  }

  _renderSkirmish() {
    const valid = SEED_PATTERN.test(this.skirmishSeed);
    const input = $('seed-input');
    if (input.value.trim().toUpperCase() !== this.skirmishSeed) input.value = this.skirmishSeed;
    input.setAttribute('aria-invalid', String(!valid));
    $('seed-error').textContent = valid ? '' : t('skirmish.seed_error');
    $('btn-skirmish-enter').disabled = !valid;
    if (!valid) return;
    $('menu-seed').textContent = this.skirmishSeed;
    if (this.screen !== 'skirmish') return;

    const canvas = $('skirmish-mini');
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * density;
    canvas.height = height * density;
    const g = canvas.getContext('2d');
    g.setTransform(density, 0, 0, density, 0, 0);
    const { stage } = buildScenario('skirmish', this.skirmishSeed);
    const proj = createProjection(width, height);
    paintTerrain(g, stage, proj, `preview|${this.skirmishSeed}`);
    drawGates(g, stage.gates, proj, density);
    drawFlag(g, stage, proj, 0);
  }

  // War table flow

  _startStage(stageId, seed) {
    this.stageId = stageId;
    this.seed = seed;

    const scenario = buildScenario(stageId, seed);
    this.stage = scenario.stage;
    this.doctrine = scenario.doctrine;
    this.chuPlan = scenario.chuPlan;

    this.scouted = false;
    this.besiegeDays = 0;
    this.recruited = this._emptyCounts();
    this.hanDeployments = [];
    this.engine = null;
    this.activeStratagem = null;
    this.lastResult = null;
    this.simAccumulator = 0;
    this.renderAlpha = 1;
    this.fx.reset();
    this.hover = null;
    this.peek = null;
    this.cursor = { col: 3, row: 4 };
    this.returnToPause = false;
    this.lastSeals = null;
    this.unlocks = this.stage.campaign?.unlocks ?? FULL_UNLOCKS;
    this.battleHud.setAllowed(this.unlocks.stratagems);

    this._seedDefaultStarterRoster();
    this._applyBesiegePreviewToGates();
    this.show('war');
    this.board.setStage(this.stage, `${stageId}|${seed}`);
    this._setState(GAME_STATES.LOGISTICS);
  }

  _seedDefaultStarterRoster() {
    const starter = [
      UNIT_TYPES.INFANTRY,
      UNIT_TYPES.INFANTRY,
      UNIT_TYPES.ARCHER,
      UNIT_TYPES.SIEGE_RAM,
      UNIT_TYPES.CAVALRY,
    ];
    // Campaign battles also spend the spare gold on foot and crossbow while the grain lasts.
    if (this.stage.campaign) starter.push(UNIT_TYPES.ARCHER, UNIT_TYPES.INFANTRY, UNIT_TYPES.INFANTRY);
    for (const type of starter) {
      const { goldCost, provisionsCost } = UNIT_STATS[type];
      if (!this.unlocks.units.includes(type) || this._getRemainingGold() < goldCost) continue;
      if (this.stage.campaign && this._getRemainingProvisions() < provisionsCost) continue;
      this.recruited[type]++;
    }
  }

  _setState(nextState) {
    this.state = nextState;
    this.selectedUnitId = null;
    this.dragging = null;

    $('panel-logistics').classList.toggle('hidden', nextState !== GAME_STATES.LOGISTICS);
    $('panel-logistics').classList.remove('more-open');
    $('panel-deployment').classList.toggle('hidden', nextState !== GAME_STATES.DEPLOYMENT);
    $('panel-battle').classList.toggle('hidden', nextState !== GAME_STATES.BATTLE && nextState !== GAME_STATES.RESULT);
    if (nextState !== GAME_STATES.BATTLE) $('targeting-banner').classList.add('hidden');

    this._syncHeader();
    if (nextState === GAME_STATES.LOGISTICS) this._updateLogisticsUI();
    if (nextState === GAME_STATES.DEPLOYMENT) this._updateDeploymentUI();
    if (nextState === GAME_STATES.BATTLE) this._updateBattleUI();
    this._updateInspector();
  }

  _syncHeader() {
    $('phase-badge').textContent = t(`hud.phase.${this.state}`);
    $('seed-value').textContent = this.seed;
    if (this.stage) $('stage-title-bar').textContent = t(this.stage.nameKey);
  }

  // Logistics calculations

  _getTotalRecruited() {
    return Object.values(this.recruited).reduce((sum, n) => sum + n, 0);
  }

  _getSpentGold() {
    let gold = this.scouted ? SIEGE_CONSTANTS.SCOUT_GOLD_COST : 0;
    for (const type of UNIT_ORDER) gold += this.recruited[type] * UNIT_STATS[type].goldCost;
    return gold;
  }

  _getRemainingGold() {
    return (this.stage ? this.stage.playerGold : 0) - this._getSpentGold();
  }

  _getBaseProvisionsUpkeep() {
    let prov = 0;
    for (const type of UNIT_ORDER) prov += this.recruited[type] * UNIT_STATS[type].provisionsCost;
    return prov;
  }

  _getBesiegeProvisionsCost() {
    if (this.besiegeDays <= 0) return 0;
    return Math.ceil(this._getBaseProvisionsUpkeep() * SIEGE_CONSTANTS.PROVISIONS_PER_DAY_RATE * this.besiegeDays);
  }

  _getRemainingProvisions() {
    return (this.stage ? this.stage.playerProvisions : 0) - this._getBaseProvisionsUpkeep() - this._getBesiegeProvisionsCost();
  }

  _applyBesiegePreviewToGates() {
    if (!this.stage) return;
    const mult = Math.max(0.35, 1 - this.besiegeDays * SIEGE_CONSTANTS.GATE_HP_REDUCTION_PER_DAY);
    for (const g of this.stage.gates) {
      g.hp = Math.round(g.maxHp * mult);
      g.breached = false;
    }
  }

  _buyScouts() {
    if (this.scouted || this._getRemainingGold() < SIEGE_CONSTANTS.SCOUT_GOLD_COST) return;
    this.scouted = true;
    soundEngine.playGong();
    this._updateLogisticsUI();
  }

  _updateLogisticsUI() {
    if (!this.stage) return;
    const remGold = this._getRemainingGold();
    const remProv = this._getRemainingProvisions();
    const totalUnits = this._getTotalRecruited();

    $('logistics-brief').textContent = t(this.stage.briefKey);
    $('res-gold').textContent = remGold;
    $('res-provisions').textContent = remProv;
    $('res-army-count').textContent = totalUnits;
    $('res-prov-pill').classList.toggle('starving', remProv < 0);
    $('starving-warning').classList.toggle('hidden', remProv >= 0);

    $('siege-block').classList.toggle('hidden', !this.unlocks.besiege);
    $('btn-scout').classList.toggle('hidden', !this.unlocks.scouts);
    $('scout-intel-text').textContent = t(this.chuPlan.scoutHintKey);
    const scoutBtn = $('btn-scout');
    scoutBtn.textContent = this.scouted
      ? t('logistics.scout_done')
      : t('logistics.scout_btn', { cost: SIEGE_CONSTANTS.SCOUT_GOLD_COST });
    scoutBtn.disabled = this.scouted || remGold < SIEGE_CONSTANTS.SCOUT_GOLD_COST;

    for (const type of UNIT_ORDER) {
      const row = this.recruitRows[type];
      const available = this.unlocks.units.includes(type);
      row.root.classList.toggle('hidden', !available);
      this.reserveChips[type].button.classList.toggle('hidden', !available);
      row.count.textContent = this.recruited[type];
      row.minus.disabled = this.recruited[type] <= 0;
      row.plus.disabled = remGold < UNIT_STATS[type].goldCost;
    }

    $('besiege-days-label').textContent = `${this.besiegeDays} ${t('hud.day_unit')}`;
    document.querySelectorAll('.day-btn').forEach((btn) => btn.classList.toggle('active', Number(btn.dataset.days) === this.besiegeDays));
    $('besiege-effect-text').textContent = t('logistics.besiege_effect', {
      gatePct: Math.round(this.besiegeDays * SIEGE_CONSTANTS.GATE_HP_REDUCTION_PER_DAY * 100),
      moraleLoss: this.besiegeDays * SIEGE_CONSTANTS.ENEMY_MORALE_REDUCTION_PER_DAY,
      cost: this._getBesiegeProvisionsCost(),
    });

    $('btn-to-deploy').disabled = totalUnits === 0;
    $('need-unit-note').classList.toggle('hidden', totalUnits > 0);
  }

  // Deployment

  _getDeployedCounts() {
    const counts = this._emptyCounts();
    for (const d of this.hanDeployments) counts[d.type]++;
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

    const remaining = this._getReserveCounts();
    const firstAvail = UNIT_ORDER.find((type) => remaining[type] > 0);
    if (firstAvail) this.selectedReserveType = firstAvail;
  }

  _getReserveCounts() {
    const deployed = this._getDeployedCounts();
    const res = this._emptyCounts();
    for (const type of UNIT_ORDER) res[type] = Math.max(0, this.recruited[type] - deployed[type]);
    return res;
  }

  _isValidHanDeployTile(col, row, ignoreUnitId = null) {
    if (col < 0 || col > HAN_DEPLOY_MAX_COL || row < 0 || row >= GRID_ROWS) return false;
    const terrain = this.stage.grid[row][col];
    if (terrain === TERRAIN.RIVER || terrain === TERRAIN.WALL || terrain === TERRAIN.GATE) return false;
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

  _placeReserveAt(col, row) {
    if (!this._isValidHanDeployTile(col, row)) return false;
    const reserves = this._getReserveCounts();
    let type = this.selectedReserveType;
    if (!type || reserves[type] <= 0) type = UNIT_ORDER.find((uType) => reserves[uType] > 0);
    if (!type) return false;

    const unit = this._createHanUnit(type, col, row);
    this.hanDeployments.push(unit);
    soundEngine.playTokenPlace();
    if (unit.deathGround) this.fx.spawnCallout('callout.death_ground', unit.x, unit.y - 0.35, PALETTE.deathGroundGlow);
    if (reserves[type] === 1) {
      this.selectedReserveType = UNIT_ORDER.find((uType) => uType !== type && reserves[uType] > 0) || type;
    }
    this._updateDeploymentUI();
    return true;
  }

  _removeDeploymentAt(col, row) {
    const idx = this.hanDeployments.findIndex((u) => u.col === col && u.row === row);
    if (idx === -1) return false;
    const removed = this.hanDeployments.splice(idx, 1)[0];
    this.selectedReserveType = removed.type;
    this.selectedUnitId = null;
    soundEngine.playTokenPlace();
    this._updateDeploymentUI();
    return true;
  }

  _autoDeployHan() {
    this.hanDeployments = [];
    this.selectedUnitId = null;
    const queue = [];
    for (const type of [UNIT_TYPES.INFANTRY, UNIT_TYPES.SIEGE_RAM, UNIT_TYPES.CAVALRY, UNIT_TYPES.ARCHER]) {
      for (let i = 0; i < this.recruited[type]; i++) queue.push(type);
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
      if (best) this.hanDeployments.push(this._createHanUnit(type, best.col, best.row));
    }
    this._updateDeploymentUI();
  }

  _updateDeploymentUI() {
    if (!this.stage) return;
    $('deploy-scout-text').textContent = t(this.chuPlan.scoutHintKey);

    const reserves = this._getReserveCounts();
    let totalLeft = 0;
    for (const type of UNIT_ORDER) {
      const left = reserves[type];
      totalLeft += left;
      const chip = this.reserveChips[type];
      chip.count.textContent = `×${left}`;
      chip.button.disabled = left <= 0;
      chip.button.classList.toggle('on', this.selectedReserveType === type && left > 0);
    }

    const placed = this.hanDeployments.length;
    $('all-deployed').classList.toggle('hidden', totalLeft > 0 || placed === 0);
    $('btn-clear-deploy').disabled = placed === 0;
    $('btn-take-back').classList.toggle('hidden', !this.selectedUnitId);
    $('btn-start-battle').disabled = placed === 0;
    $('need-deploy-note').classList.toggle('hidden', placed > 0);
  }

  // Battle

  _launchBattle() {
    this.fx.reset();
    this.battlePaused = false;
    this.battleSpeed = 1;
    this.activeStratagem = null;
    this.selectedUnitId = null;
    this.simAccumulator = 0;
    this.renderAlpha = 1;

    const starving = this._getRemainingProvisions() < 0;

    this.engine = createEngine({
      stage: this.stage,
      hanDeployments: this.hanDeployments,
      chuDeployments: this.chuPlan.placements,
      doctrine: this.doctrine,
      besiegeDays: this.besiegeDays,
      starving,
      seed: this.seed,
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
        flood: ({ tiles }) => {
          for (const { col, row } of tiles) this.fx.spawnSmoke(col + 0.5, row + 0.5, 3, false);
          this.fx.triggerShake(9, 0.5);
        },
        battleEnd: (summary) => {
          this.lastResult = summary;
          this._judgeCampaign(summary);
          this.activeStratagem = null;
          this._updateBattleUI();
          this.state = GAME_STATES.RESULT;
          this._syncHeader();
          $('targeting-banner').classList.add('hidden');
          soundEngine.playGong();
          setTimeout(() => {
            if (this.lastResult !== summary) return;
            if (this.pauseDialog.open) this.pauseDialog.close();
            if (this.confirmDialog.open) this._answerConfirm(false);
            this._renderResult(summary);
            this.show('result');
          }, RESULT_DELAY_MS);
        },
      },
    });

    soundEngine.playWarDrum(1.2);
    setTimeout(() => soundEngine.playWarDrum(1.0), 160);
    this._setState(GAME_STATES.BATTLE);
    this.boardStage.focus({ preventScroll: true });
  }

  // Seals and unlocks are decided the moment the battle ends, so leaving early keeps them.
  _judgeCampaign(summary) {
    this.lastSeals = null;
    if (!this.stage.campaign) return;
    this.lastSeals = judgeSeals(this.stage, {
      engine: this.engine,
      summary,
      scouted: this.scouted,
      provisionsLeft: this._getRemainingProvisions(),
    });
    if (summary.winner === FACTIONS.HAN) recordVictory(this.progress, this.stage, summary, this.lastSeals);
  }

  _onStratagemClick(id) {
    if (!this.engine || this.engine.finished || !this.engine.stratagems.canUse(id)) return;
    const def = STRATAGEMS[id];
    if (!def) return;

    if (!def.requiresTarget) {
      this.engine.activateStratagem(def.id, null);
      this.activeStratagem = null;
    } else {
      this.activeStratagem = this.activeStratagem === def.id ? null : def.id;
    }
    this._updateBattleUI();
  }

  _updateBattleUI() {
    if (!this.engine) return;
    this.battleHud.sync({
      engine: this.engine,
      battlePaused: this.battlePaused,
      battleSpeed: this.battleSpeed,
      activeStratagem: this.activeStratagem,
    });
    const dam = this.engine.sluice?.mode === 'PLAYER_DAM';
    $('btn-dam').classList.toggle('hidden', !dam);
    if (dam) {
      $('btn-dam').disabled = !this.engine.damReady;
      $('btn-dam').textContent = t(this.engine.sluice.released ? 'battle.sluice_done' : 'battle.sluice_btn');
    }
  }

  _computeRankKey(summary) {
    if (summary.winner !== FACTIONS.HAN) return 'result.rank.defeated';
    const survivalRatio = summary.hanSurvivors / Math.max(1, summary.hanTotal);
    const goldRatio = this._getRemainingGold() / Math.max(1, this.stage.playerGold);
    const provOk = this._getRemainingProvisions() >= 0;
    if (survivalRatio >= 0.65 && (goldRatio >= 0.08 || provOk)) return 'result.rank.god_of_war';
    if (survivalRatio >= 0.35) return 'result.rank.grand_general';
    return 'result.rank.strategist';
  }

  _renderResult(summary) {
    const isWin = summary.winner === FACTIONS.HAN;
    const banner = $('result-banner');
    banner.className = `result-banner ${isWin ? 'victory' : 'defeat'}`;
    banner.textContent = t(isWin ? 'result.victory' : 'result.defeat');

    let reasonKey = 'result.defeat_msg';
    if (isWin) reasonKey = summary.victoryReason === 'FLAG' ? 'result.victory_flag' : 'result.victory_rout';
    if (summary.victoryReason === 'TIMEOUT') reasonKey = 'result.timeout_reason';
    $('result-reason').textContent = t(reasonKey);
    this._renderCampaignResult(isWin);
    $('result-rank').textContent = t(this._computeRankKey(summary));

    const doc = DOCTRINES[summary.doctrineId] || this.doctrine;
    $('result-doctrine-name').textContent = t(doc.nameKey);
    $('result-doctrine-desc').textContent = t(doc.descKey);

    const rows = [
      [t('hud.seed'), this.seed],
      [t('result.stat.duration'), `${summary.elapsed.toFixed(1)}s`],
      [t('result.stat.gold_eff'), `${this._getRemainingGold()} / ${this.stage.playerGold}`],
      [t('result.stat.prov_eff'), `${this._getRemainingProvisions()}`],
      [t('result.stat.han_loss'), `${summary.hanCasualties} / ${summary.hanTotal}`],
      [t('result.stat.chu_loss'), `${summary.chuDefeated} / ${summary.chuTotal}`],
    ];
    $('result-stats').innerHTML = rows.map(([k, v]) => `<div class="stat-tile"><span>${k}</span><strong>${v}</strong></div>`).join('');
  }

  _renderCampaignResult(isWin) {
    const story = this.stage.campaign;
    const line = $('result-line');
    const list = $('result-seals');
    const next = story ? CAMPAIGN_STAGES[stageIndex(this.stage.id) + 1] : null;
    line.classList.toggle('hidden', !story);
    list.classList.toggle('hidden', !story || !isWin);
    $('btn-next-stage').classList.toggle('hidden', !story || !isWin || !next);
    if (!story) return;
    line.textContent = t(isWin ? story.winKey : story.lossKey);
    const goals = ['seal.1.desc', 'seal.2.desc', story.seal3.descKey];
    list.innerHTML = goals
      .map((key, i) => {
        const on = this.lastSeals?.[i];
        return `<li class="${on ? 'on' : ''}"><svg class="seal-pip${on ? ' on' : ''}" viewBox="0 0 32 32" aria-hidden="true"><use href="#seal"/></svg><span>${t(key)}</span></li>`;
      })
      .join('');
  }

  // Inspector

  _updateInspector() {
    const el = $('hover-inspector');
    const cell = this.hover || this.peek;
    el.classList.toggle('hidden', !this.stage || !cell);
    if (!this.stage || !cell) return;

    const { col, row } = cell;
    const terrain = this.stage.grid[row][col];
    const cfg = TERRAIN_CONFIG[terrain];
    const parts = [`<strong>${t(cfg.nameKey)}</strong>: ${t(cfg.descKey)}`];

    if (terrain === TERRAIN.GATE) {
      const gates = this.engine ? this.engine.stage.gates : this.stage.gates;
      const gate = gates.find((g) => g.col === col && g.row === row);
      if (gate) parts.push(`• ${t('deploy.gate_hp', { hp: Math.ceil(gate.hp), maxHp: gate.maxHp })}`);
    }
    if (this.stage.flagPos.col === col && this.stage.flagPos.row === row) parts.push(`• <strong>${t('deploy.enemy_flag')}</strong>`);

    const units = this.engine
      ? this.engine.units.filter((u) => u.alive !== false && !u.fled && Math.floor(u.x) === col && Math.floor(u.y) === row)
      : this.hanDeployments.filter((u) => u.col === col && u.row === row);
    for (const u of units.slice(0, 2)) {
      const health = u.maxHp ? ` ${Math.ceil(u.hp)}/${u.maxHp}` : '';
      parts.push(`• <strong>${t(UNIT_STATS[u.type].nameKey)}</strong>${health}`);
    }

    if (this.state === GAME_STATES.DEPLOYMENT && !this.scouted) {
      const hidden = this.chuPlan.placements.some((p) => p.col === col && p.row === row && p.concealedInPrep);
      if (hidden) parts.push(`• <em>${t('deploy.fog_label')}</em>`);
    }

    const badge =
      col <= HAN_DEPLOY_MAX_COL && isDeathGroundTile(this.stage, col, row)
        ? `<span class="death-ground-pill">${t('deploy.death_ground_badge')}</span>`
        : '';
    el.innerHTML = `${parts.join(' ')}${badge}`;
  }

  // Loop and drawing

  _loop(ts) {
    const rawDt = this.lastFrameTs ? Math.min(0.1, Math.max(0, (ts - this.lastFrameTs) / 1000)) : 0;
    this.lastFrameTs = ts;
    this.time += rawDt;

    const onTable = this.screen === 'war' && !this.confirmDialog.open && !this.pauseDialog.open;
    if (onTable && this.state === GAME_STATES.BATTLE && this.engine && !this.engine.finished && !this.battlePaused) {
      const simDelta = rawDt * this.battleSpeed;
      this.simAccumulator = Math.min(this.simAccumulator + simDelta, SIM_FIXED_DT * MAX_SIM_STEPS_PER_FRAME);
      while (this.simAccumulator >= SIM_FIXED_DT && !this.engine.finished) {
        this.engine.stepTick();
        this.simAccumulator -= SIM_FIXED_DT;
      }
      this.renderAlpha = this.engine.finished ? 1 : this.simAccumulator / SIM_FIXED_DT;
      this.fx.update(simDelta);
      this._updateBattleUI();
    } else if (onTable && !this.battlePaused) {
      this.fx.update(rawDt);
    }

    if (this.screen === 'war') this.board.frame(this.time, this.fx.getShakeOffset(), (g, proj, density) => this._paintBoard(g, proj, density));
    this._pollGamepad(ts);
    requestAnimationFrame((next) => this._loop(next));
  }

  _paintBoard(g, proj, density) {
    const fighting = this.state === GAME_STATES.BATTLE || this.state === GAME_STATES.RESULT;
    const stage = fighting && this.engine ? this.engine.stage : this.stage;
    drawMechanics(g, stage, fighting ? this.engine : null, proj, this.time);
    drawGates(g, stage.gates, proj, density);
    drawFlag(g, stage, proj, this.time);

    if (this.state === GAME_STATES.DEPLOYMENT) {
      const reserves = this._getReserveCounts();
      if (this.dragging || this.selectedUnitId || UNIT_ORDER.some((type) => reserves[type] > 0)) {
        const cells = [];
        for (let row = 0; row < GRID_ROWS; row++) {
          for (let col = 0; col <= HAN_DEPLOY_MAX_COL; col++) {
            if (this._isValidHanDeployTile(col, row)) cells.push({ col, row, deathGround: isDeathGroundTile(this.stage, col, row) });
          }
        }
        drawDeployZone(g, proj, cells, this.time);
      }
      const selected = this.hanDeployments.find((u) => u.id === this.selectedUnitId);
      if (selected) drawCellMark(g, proj, selected.col, selected.row, GOLD, { fill: 0.22 });
    }

    const pointed = this.hover || (this.keyboardCursor ? this.cursor : null);
    if (pointed) {
      let color = INK;
      if (this.state === GAME_STATES.DEPLOYMENT) {
        const usable = this._unitAt(pointed.col, pointed.row) || this._isValidHanDeployTile(pointed.col, pointed.row);
        color = usable ? HAN : CHU;
      }
      drawCellMark(g, proj, pointed.col, pointed.row, color, { fill: 0.1 });
    }

    if (fighting && this.engine) {
      const alpha = this.state === GAME_STATES.RESULT ? 1 : this.renderAlpha;
      const target = this.hover || this.peek || (this.keyboardCursor ? this.cursor : null);
      const def = this.activeStratagem ? STRATAGEMS[this.activeStratagem] : null;
      if (def?.radius && target) drawTargetArea(g, proj, target.col + 0.5, target.row + 0.5, def.radius, CHU);
      renderStratagemEffects(g, this.engine.stratagems, proj, this.time, alpha);
      drawNight(g, stage, this.engine.units, proj);
      renderUnits(g, this.engine.units, proj, this.time, { scouted: true, alpha, density });
    } else {
      const enemies = this.chuPlan.placements.map((p, i) => ({
        ...p,
        id: p.id ?? `chu_prep_${i}`,
        faction: FACTIONS.CHU,
        x: p.col + 0.5,
        y: p.row + 0.5,
        facing: Math.PI,
      }));
      renderUnits(g, [...this.hanDeployments, ...enemies], proj, this.time, {
        scouted: this.scouted,
        isPrepPhase: true,
        draggingUnitId: this.dragging?.id ?? null,
        density,
      });
    }

    this.fx.render(g, proj);
  }
}

window.__warTableApp = new WarTableApp();
