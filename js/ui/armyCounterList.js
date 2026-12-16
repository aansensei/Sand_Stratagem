// Reusable per-unit army counter list shared by campaign, custom battle, and both sides of watch mode.
import { FACTIONS, UNIT_COUNTERS, UNIT_ORDER, UNIT_STATS } from '../core/constants.js';
import { t } from '../core/i18n.js';
import { ARMY_PRESETS, draftArmy } from '../data/armyPresets.js';
import { unitPortrait } from '../render/figures.js';

const MAX_SQUADS_DEFAULT = 48;

export function emptyUnitCounts() {
  const counts = {};
  for (const type of UNIT_ORDER) counts[type] = 0;
  return counts;
}

export function computeArmyTotals(counts, { goldBudget = 1400, foodBudget = 650, maxSquads = MAX_SQUADS_DEFAULT, foodEnabled = true } = {}) {
  let spentGold = 0;
  let spentFood = 0;
  let totalSquads = 0;
  for (const type of UNIT_ORDER) {
    const n = Math.max(0, Math.floor(counts?.[type] || 0));
    if (!n) continue;
    const st = UNIT_STATS[type];
    spentGold += st.goldCost * n;
    spentFood += st.provisionsCost * n;
    totalSquads += n;
  }
  return {
    spentGold,
    spentFood,
    goldLeft: Math.max(0, goldBudget - spentGold),
    foodLeft: foodEnabled ? Math.max(0, foodBudget - spentFood) : foodBudget,
    totalSquads,
    maxSquads,
  };
}

export function plusBlockReason(type, counts, opts) {
  const { allowed = UNIT_ORDER, goldBudget = 1400, foodBudget = 650, maxSquads = MAX_SQUADS_DEFAULT, foodEnabled = true } = opts;
  if (!allowed.includes(type)) return 'army.reason.locked';
  const totals = computeArmyTotals(counts, { goldBudget, foodBudget, maxSquads, foodEnabled });
  if (totals.totalSquads >= maxSquads) return 'army.reason.cap';
  const st = UNIT_STATS[type];
  if (totals.goldLeft < st.goldCost) return 'army.reason.gold';
  if (foodEnabled && totals.foodLeft < st.provisionsCost) return 'army.reason.food';
  return null;
}

export function clampUnitCount(type, desired, counts, opts) {
  const { allowed = UNIT_ORDER, goldBudget = 1400, foodBudget = 650, maxSquads = MAX_SQUADS_DEFAULT, foodEnabled = true } = opts;
  if (!allowed.includes(type)) return 0;
  const target = Math.max(0, Math.floor(Number(desired) || 0));
  const others = { ...counts, [type]: 0 };
  const totals = computeArmyTotals(others, { goldBudget, foodBudget, maxSquads, foodEnabled });
  const st = UNIT_STATS[type];
  const byGold = st.goldCost > 0 ? Math.floor(totals.goldLeft / st.goldCost) : maxSquads;
  const byFood = foodEnabled && st.provisionsCost > 0 ? Math.floor(totals.foodLeft / st.provisionsCost) : maxSquads;
  const byCap = Math.max(0, maxSquads - totals.totalSquads);
  return Math.min(target, byGold, byFood, byCap);
}

function bindHoldRepeat(button, action) {
  let delayTimer = null;
  let repeatTimer = null;
  let active = false;
  const stop = () => {
    active = false;
    clearTimeout(delayTimer);
    clearInterval(repeatTimer);
    delayTimer = null;
    repeatTimer = null;
  };
  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (button.disabled) return;
    e.preventDefault();
    active = true;
    action();
    delayTimer = setTimeout(() => {
      if (!active) return;
      repeatTimer = setInterval(() => {
        if (!active || button.disabled) { stop(); return; }
        action();
      }, 95);
    }, 360);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
    button.addEventListener(ev, stop);
  }
  button.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!button.disabled) action();
    }
  });
}

export class ArmyCounterList {
  constructor(container, {
    faction = FACTIONS.HAN,
    onChange,
    onPreset,
    onClear,
    showTotalsBar = true,
  } = {}) {
    this.container = container;
    this.faction = faction;
    this.onChange = onChange || (() => {});
    this.onPreset = onPreset || null;
    this.onClear = onClear || null;
    this.showTotalsBar = showTotalsBar;
    this.state = {
      counts: emptyUnitCounts(),
      allowed: UNIT_ORDER.slice(),
      goldBudget: 1400,
      foodBudget: 650,
      maxSquads: MAX_SQUADS_DEFAULT,
      foodEnabled: true,
      activePreset: null,
    };
    this.rows = new Map();
    this._build();
  }

  _build() {
    const doc = this.container.ownerDocument || document;
    this.container.innerHTML = '';
    this.container.classList.add('army-counter-root');

    // Sticky resource totals header
    this.totalsEl = doc.createElement('div');
    this.totalsEl.className = 'acl-totals';
    if (!this.showTotalsBar) this.totalsEl.classList.add('hidden');
    this.goldVal = doc.createElement('strong');
    this.foodVal = doc.createElement('strong');
    this.squadsVal = doc.createElement('strong');
    this.goldLabel = doc.createElement('span');
    this.foodLabel = doc.createElement('span');
    this.squadsLabel = doc.createElement('span');
    this.foodCell = doc.createElement('div');
    this.foodCell.className = 'acl-stat';
    this.foodCell.append(this.foodLabel, this.foodVal);
    const goldCell = doc.createElement('div');
    goldCell.className = 'acl-stat';
    goldCell.append(this.goldLabel, this.goldVal);
    const sqCell = doc.createElement('div');
    sqCell.className = 'acl-stat';
    sqCell.append(this.squadsLabel, this.squadsVal);
    this.totalsEl.append(goldCell, this.foodCell, sqCell);

    // Preset row + Clear all button
    this.presetsEl = doc.createElement('div');
    this.presetsEl.className = 'acl-presets';
    this.presetButtons = new Map();
    for (const presetId of Object.keys(ARMY_PRESETS)) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'acl-preset-btn';
      btn.dataset.preset = presetId;
      btn.addEventListener('click', () => this.applyPreset(presetId));
      this.presetsEl.appendChild(btn);
      this.presetButtons.set(presetId, btn);
    }
    this.clearBtn = doc.createElement('button');
    this.clearBtn.type = 'button';
    this.clearBtn.className = 'acl-preset-btn acl-clear-btn';
    this.clearBtn.addEventListener('click', () => this.clearAll());
    this.presetsEl.appendChild(this.clearBtn);

    // Unit counter list
    this.listEl = doc.createElement('div');
    this.listEl.className = 'acl-list';

    for (const type of UNIT_ORDER) {
      const row = doc.createElement('div');
      row.className = 'acl-row';
      row.dataset.unitType = type;

      const pic = doc.createElement('img');
      pic.className = 'acl-pic';
      pic.alt = '';
      pic.src = unitPortrait(type, this.faction);

      const info = doc.createElement('div');
      info.className = 'acl-info';

      const nameRow = doc.createElement('div');
      nameRow.className = 'acl-name-row';
      const nameEl = doc.createElement('strong');
      nameEl.className = 'acl-name';
      const priceEl = doc.createElement('span');
      priceEl.className = 'acl-price';
      nameRow.append(nameEl, priceEl);

      const matchRow = doc.createElement('div');
      matchRow.className = 'acl-matchups';
      const beatsWrap = doc.createElement('span');
      beatsWrap.className = 'acl-match acl-beats';
      const fearsWrap = doc.createElement('span');
      fearsWrap.className = 'acl-match acl-fears';
      matchRow.append(beatsWrap, fearsWrap);

      const reasonEl = doc.createElement('span');
      reasonEl.className = 'acl-reason hidden';

      info.append(nameRow, matchRow, reasonEl);

      const controls = doc.createElement('div');
      controls.className = 'acl-controls';
      const minusBtn = doc.createElement('button');
      minusBtn.type = 'button';
      minusBtn.className = 'acl-step acl-minus';
      minusBtn.textContent = '−';
      const countBtn = doc.createElement('button');
      countBtn.type = 'button';
      countBtn.className = 'acl-count';
      countBtn.textContent = '0';
      const plusBtn = doc.createElement('button');
      plusBtn.type = 'button';
      plusBtn.className = 'acl-step acl-plus';
      plusBtn.textContent = '+';

      bindHoldRepeat(minusBtn, () => this._step(type, -1));
      bindHoldRepeat(plusBtn, () => this._step(type, 1));
      countBtn.addEventListener('click', () => this._openInlineEditor(type, countBtn));

      controls.append(minusBtn, countBtn, plusBtn);
      row.append(pic, info, controls);
      this.listEl.appendChild(row);

      this.rows.set(type, {
        row,
        nameEl,
        priceEl,
        beatsWrap,
        fearsWrap,
        reasonEl,
        minusBtn,
        countBtn,
        plusBtn,
      });
    }

    this.container.append(this.totalsEl, this.presetsEl, this.listEl);
  }

  _step(type, delta) {
    const cur = this.state.counts[type] || 0;
    const next = clampUnitCount(type, cur + delta, this.state.counts, this.state);
    if (next === cur) return;
    this.state.counts = { ...this.state.counts, [type]: next };
    this.state.activePreset = null;
    this.render();
    this.onChange({ ...this.state.counts }, type, next);
  }

  _openInlineEditor(type, countBtn) {
    const doc = this.container.ownerDocument || document;
    const input = doc.createElement('input');
    input.type = 'number';
    input.inputMode = 'numeric';
    input.min = '0';
    input.max = String(this.state.maxSquads);
    input.className = 'acl-count-input';
    input.value = String(this.state.counts[type] || 0);
    countBtn.replaceWith(input);
    input.focus();
    input.select();

    let committed = false;
    const finish = (save) => {
      if (committed) return;
      committed = true;
      if (save) {
        const next = clampUnitCount(type, input.value, this.state.counts, this.state);
        if (next !== (this.state.counts[type] || 0)) {
          this.state.counts = { ...this.state.counts, [type]: next };
          this.state.activePreset = null;
          this.onChange({ ...this.state.counts }, type, next);
        }
      }
      input.replaceWith(countBtn);
      this.render();
    };
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
  }

  applyPreset(presetId) {
    const foodCap = this.state.foodEnabled ? this.state.foodBudget : 99999;
    const drafted = draftArmy(this.state.goldBudget, foodCap, this.state.allowed, presetId);
    const next = emptyUnitCounts();
    for (const type of UNIT_ORDER) next[type] = drafted[type] || 0;
    this.state.counts = next;
    this.state.activePreset = presetId;
    this.render();
    if (this.onPreset) this.onPreset(presetId, { ...next });
    this.onChange({ ...next }, null, null);
  }

  clearAll() {
    const next = emptyUnitCounts();
    this.state.counts = next;
    this.state.activePreset = null;
    this.render();
    if (this.onClear) this.onClear({ ...next });
    this.onChange({ ...next }, null, null);
  }

  sync(nextState = {}) {
    if (nextState.counts) {
      const merged = emptyUnitCounts();
      for (const type of UNIT_ORDER) merged[type] = Math.max(0, Math.floor(nextState.counts[type] || 0));
      this.state.counts = merged;
    }
    if (nextState.allowed) this.state.allowed = nextState.allowed.slice();
    if (Number.isFinite(nextState.goldBudget)) this.state.goldBudget = nextState.goldBudget;
    if (Number.isFinite(nextState.foodBudget)) this.state.foodBudget = nextState.foodBudget;
    if (Number.isFinite(nextState.maxSquads)) this.state.maxSquads = nextState.maxSquads;
    if (typeof nextState.foodEnabled === 'boolean') this.state.foodEnabled = nextState.foodEnabled;
    if ('activePreset' in nextState) this.state.activePreset = nextState.activePreset;
    this.render();
  }

  _fillMatchIcons(container, list, symbol, labelKey) {
    const doc = this.container.ownerDocument || document;
    container.innerHTML = '';
    if (!list || !list.length) {
      container.classList.add('hidden');
      return;
    }
    container.classList.remove('hidden');
    const tag = doc.createElement('span');
    tag.className = 'acl-match-tag';
    tag.textContent = symbol;
    container.appendChild(tag);
    const names = [];
    for (const enemyType of list.slice(0, 3)) {
      const img = doc.createElement('img');
      img.className = 'acl-mini-icon';
      img.alt = t(UNIT_STATS[enemyType]?.nameKey || enemyType);
      img.src = unitPortrait(enemyType, this.faction === FACTIONS.HAN ? FACTIONS.CHU : FACTIONS.HAN);
      container.appendChild(img);
      names.push(img.alt);
    }
    container.title = `${t(labelKey)}: ${names.join(', ')}`;
  }

  render() {
    const totals = computeArmyTotals(this.state.counts, this.state);
    this.goldLabel.textContent = t('hud.gold');
    this.goldVal.textContent = String(totals.goldLeft);
    this.foodLabel.textContent = t('army.food');
    this.foodVal.textContent = String(totals.foodLeft);
    this.foodCell.classList.toggle('hidden', !this.state.foodEnabled);
    this.squadsLabel.textContent = t('army.squads');
    this.squadsVal.textContent = `${totals.totalSquads} / ${totals.maxSquads}`;

    for (const [presetId, btn] of this.presetButtons) {
      btn.textContent = t(`army.${presetId}`);
      btn.setAttribute('aria-pressed', String(this.state.activePreset === presetId));
    }
    this.clearBtn.textContent = t('army.clearAll');

    for (const type of UNIT_ORDER) {
      const refs = this.rows.get(type);
      const allowed = this.state.allowed.includes(type);
      refs.row.classList.toggle('hidden', !allowed);
      if (!allowed) continue;

      const st = UNIT_STATS[type];
      const count = this.state.counts[type] || 0;
      const reason = plusBlockReason(type, this.state.counts, this.state);
      const counters = UNIT_COUNTERS[type] || { beats: [], fears: [] };

      refs.nameEl.textContent = t(st.nameKey);
      refs.priceEl.textContent = this.state.foodEnabled
        ? `${st.goldCost}G · ${st.provisionsCost}F`
        : `${st.goldCost}G`;

      this._fillMatchIcons(refs.beatsWrap, counters.beats, '▲', 'army.beats');
      this._fillMatchIcons(refs.fearsWrap, counters.fears, '▼', 'army.fears');

      refs.countBtn.textContent = String(count);
      refs.countBtn.title = t('army.tapType');
      refs.minusBtn.disabled = count <= 0;
      refs.plusBtn.disabled = Boolean(reason);
      refs.row.classList.toggle('has-units', count > 0);

      if (reason) {
        refs.reasonEl.textContent = t(reason);
        refs.reasonEl.classList.remove('hidden');
        refs.plusBtn.title = t(reason);
      } else {
        refs.reasonEl.classList.add('hidden');
        refs.plusBtn.title = '+';
      }
    }
  }
}
