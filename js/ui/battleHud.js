// Battle HUD controller with stable stratagem button nodes and dirty-checked DOM writes.
// Stratagem buttons are created once and updated in place so pointer presses are never lost
// between animation frames.

import { STRATAGEMS } from '../core/constants.js';

export class BattleHud {
  constructor(elements, { translate, renderIcon, onStratagemClick }) {
    this.el = elements;
    this.translate = translate;
    this.renderIcon = renderIcon;
    this.onStratagemClick = onStratagemClick;

    this.stratagemNodes = new Map();
    this.cache = {
      hanCount: null,
      chuCount: null,
      gateText: null,
      pauseText: null,
      pauseActive: null,
      speed1Active: null,
      speed2Active: null,
      bannerHidden: null,
      bannerText: null,
    };

    this._mountStratagemButtons();
  }

  _mountStratagemButtons() {
    const list = this.el.stratagemList;
    list.innerHTML = '';
    this.stratagemNodes.clear();

    const doc = list.ownerDocument || document;
    for (const def of Object.values(STRATAGEMS)) {
      const card = doc.createElement('button');
      card.type = 'button';
      card.className = 'stratagem-card';
      card.dataset.stratagemId = def.id;

      const seal = doc.createElement('div');
      seal.className = 'stratagem-seal';
      seal.style.background = def.color;
      seal.innerHTML = this.renderIcon(def.id);

      const body = doc.createElement('div');
      body.style.flex = '1';

      const head = doc.createElement('div');
      head.className = 'stratagem-head';

      const titleEl = doc.createElement('strong');
      const statusEl = doc.createElement('span');
      statusEl.className = 'stratagem-status';
      head.appendChild(titleEl);
      head.appendChild(statusEl);

      const descEl = doc.createElement('p');
      body.appendChild(head);
      body.appendChild(descEl);

      card.appendChild(seal);
      card.appendChild(body);

      card.addEventListener('click', () => {
        if (!card.disabled) {
          this.onStratagemClick(def.id);
        }
      });

      list.appendChild(card);
      this.stratagemNodes.set(def.id, {
        button: card,
        titleEl,
        statusEl,
        descEl,
        prevDisabled: null,
        prevTargeting: null,
        prevTitle: null,
        prevStatus: null,
        prevDesc: null,
      });
    }
  }

  // Shows only the stratagems the current stage has unlocked.
  setAllowed(ids) {
    for (const [id, node] of this.stratagemNodes) node.button.classList?.toggle('hidden', !ids.includes(id));
  }

  sync({ engine, battlePaused, battleSpeed, activeStratagem }) {
    if (!engine) return;
    const t = this.translate;

    const counts = engine.getLiveCounts();
    const hanText = `${counts.hanActive} / ${counts.hanTotal}`;
    if (this.cache.hanCount !== hanText) {
      this.el.hanCount.textContent = hanText;
      this.cache.hanCount = hanText;
    }

    const chuText = `${counts.chuActive} / ${counts.chuTotal}`;
    if (this.cache.chuCount !== chuText) {
      this.el.chuCount.textContent = chuText;
      this.cache.chuCount = chuText;
    }

    const gates = engine.stage.gates;
    let gateText;
    if (gates.length === 0 || gates.some((g) => g.breached)) {
      gateText = t('battle.gate_breached');
    } else {
      const lowest = gates.reduce((min, g) => Math.min(min, g.hp), Infinity);
      gateText = `${Math.ceil(lowest)} HP`;
    }
    if (this.cache.gateText !== gateText) {
      this.el.gateHp.textContent = gateText;
      this.cache.gateText = gateText;
    }

    const pauseText = t(battlePaused ? 'battle.resume' : 'battle.pause');
    if (this.cache.pauseText !== pauseText) {
      this.el.pauseBtn.textContent = pauseText;
      this.cache.pauseText = pauseText;
    }
    if (this.cache.pauseActive !== battlePaused) {
      this.el.pauseBtn.classList.toggle('active', battlePaused);
      this.cache.pauseActive = battlePaused;
    }

    const speed1Active = !battlePaused && battleSpeed === 1;
    if (this.cache.speed1Active !== speed1Active) {
      this.el.speed1Btn.classList.toggle('active', speed1Active);
      this.cache.speed1Active = speed1Active;
    }

    const speed2Active = !battlePaused && battleSpeed === 2;
    if (this.cache.speed2Active !== speed2Active) {
      this.el.speed2Btn.classList.toggle('active', speed2Active);
      this.cache.speed2Active = speed2Active;
    }

    const bannerHidden = !activeStratagem;
    if (this.cache.bannerHidden !== bannerHidden) {
      this.el.targetingBanner.classList.toggle('hidden', bannerHidden);
      this.cache.bannerHidden = bannerHidden;
    }
    if (!bannerHidden) {
      const bannerText = t('battle.stratagem_target', {
        name: t(STRATAGEMS[activeStratagem].nameKey),
      });
      if (this.cache.bannerText !== bannerText) {
        this.el.targetingBanner.textContent = bannerText;
        this.cache.bannerText = bannerText;
      }
    }

    for (const def of Object.values(STRATAGEMS)) {
      const node = this.stratagemNodes.get(def.id);
      if (!node) continue;

      const used = !engine.stratagems.canUse(def.id);
      const disabled = used || engine.finished;
      const isTargeting = activeStratagem === def.id;
      const titleText = t(def.nameKey);
      const statusText = t(used ? 'battle.stratagem_used' : 'battle.stratagem_ready');
      const descText = t(def.descKey);

      if (node.prevDisabled !== disabled) {
        node.button.disabled = disabled;
        node.prevDisabled = disabled;
      }
      if (node.prevTargeting !== isTargeting) {
        node.button.classList.toggle('active-target', isTargeting);
        node.prevTargeting = isTargeting;
      }
      if (node.prevTitle !== titleText) {
        node.titleEl.textContent = titleText;
        node.prevTitle = titleText;
      }
      if (node.prevStatus !== statusText) {
        node.statusEl.textContent = statusText;
        node.prevStatus = statusText;
      }
      if (node.prevDesc !== descText) {
        node.descEl.textContent = descText;
        node.prevDesc = descText;
      }
    }
  }
}
