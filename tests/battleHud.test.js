import test from 'node:test';
import assert from 'node:assert/strict';
import { FACTIONS, STRATAGEMS, UNIT_TYPES } from '../js/core/constants.js';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { buildScenario } from '../js/sim/scenario.js';
import { BattleHud } from '../js/ui/battleHud.js';

class FakeClassList {
  constructor(owner) {
    this.owner = owner;
    this.set = new Set();
  }
  add(name) {
    this.set.add(name);
  }
  remove(name) {
    this.set.delete(name);
  }
  toggle(name, force) {
    this.owner.writeCount++;
    if (force === undefined) {
      if (this.set.has(name)) {
        this.set.delete(name);
        return false;
      }
      this.set.add(name);
      return true;
    }
    if (force) this.set.add(name);
    else this.set.delete(name);
    return Boolean(force);
  }
  contains(name) {
    return this.set.has(name);
  }
}

class FakeElement {
  constructor(tagName, ownerDocument) {
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.parentNode = null;
    this.dataset = {};
    this.style = {};
    this.listeners = new Map();
    this.classList = new FakeClassList(this);
    this._textContent = '';
    this._innerHTML = '';
    this._disabled = false;
    this.writeCount = 0;
  }

  get isConnected() {
    let cur = this;
    while (cur) {
      if (cur === this.ownerDocument.root) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  get textContent() {
    return this._textContent;
  }
  set textContent(v) {
    this.writeCount++;
    this._textContent = String(v);
  }

  get innerHTML() {
    return this._innerHTML;
  }
  set innerHTML(v) {
    this.writeCount++;
    this._innerHTML = String(v);
    for (const child of this.children) {
      child.parentNode = null;
    }
    this.children = [];
  }

  get disabled() {
    return this._disabled;
  }
  set disabled(v) {
    this.writeCount++;
    this._disabled = Boolean(v);
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  dispatchEvent(type) {
    const fns = this.listeners.get(type) || [];
    for (const fn of fns) fn();
  }
}

class FakeDocument {
  constructor() {
    this.root = new FakeElement('div', this);
  }
  createElement(tag) {
    return new FakeElement(tag, this);
  }
}

/**
 * Models browser click synthesis: a click fires on a button only if the mousedown target
 * is still connected to the document and matches the mouseup target.
 */
function simulateDelayedMouseClick(getTargetAtPointer, betweenFramesFn) {
  const downTarget = getTargetAtPointer();
  betweenFramesFn();
  const upTarget = getTargetAtPointer();
  if (downTarget && downTarget === upTarget && downTarget.isConnected) {
    downTarget.dispatchEvent('click');
    return true;
  }
  return false;
}

function makeHudHarness() {
  const doc = new FakeDocument();
  const els = {
    hanCount: doc.root.appendChild(doc.createElement('strong')),
    chuCount: doc.root.appendChild(doc.createElement('strong')),
    gateHp: doc.root.appendChild(doc.createElement('strong')),
    pauseBtn: doc.root.appendChild(doc.createElement('button')),
    speed1Btn: doc.root.appendChild(doc.createElement('button')),
    speed2Btn: doc.root.appendChild(doc.createElement('button')),
    targetingBanner: doc.root.appendChild(doc.createElement('div')),
    stratagemList: doc.root.appendChild(doc.createElement('div')),
  };
  return { doc, els };
}

test('reproduces Bug #2: rebuilding innerHTML between mousedown and mouseup loses the click', () => {
  const { doc, els } = makeHudHarness();
  let clicked = 0;

  const rebuildEveryFrame = () => {
    els.stratagemList.innerHTML = '';
    for (const def of Object.values(STRATAGEMS)) {
      const btn = doc.createElement('button');
      btn.dataset.stratagemId = def.id;
      btn.addEventListener('click', () => {
        clicked++;
      });
      els.stratagemList.appendChild(btn);
    }
  };

  rebuildEveryFrame();
  const delivered = simulateDelayedMouseClick(
    () => els.stratagemList.children[1],
    () => {
      // Simulate frames firing while the mouse button is held down
      rebuildEveryFrame();
      rebuildEveryFrame();
    }
  );

  assert.equal(delivered, false);
  assert.equal(clicked, 0);
});

test('BattleHud preserves stratagem button nodes across frames so real mouse clicks succeed', () => {
  const { els } = makeHudHarness();
  const { stage, doctrine, chuPlan } = buildScenario('chencang', 'CHU-7492');
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'han_1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 4 },
    ],
    chuDeployments: chuPlan.placements,
    doctrine,
    seed: 'CHU-7492',
  });

  const clickedIds = [];
  const hud = new BattleHud(els, {
    translate: (key) => key,
    renderIcon: (id) => `<svg data-id="${id}"></svg>`,
    onStratagemClick: (id) => {
      clickedIds.push(id);
      engine.activateStratagem(id, null);
    },
  });

  const state = {
    engine,
    battlePaused: false,
    battleSpeed: 1,
    activeStratagem: null,
  };

  hud.sync(state);
  const ambushBtnBefore = els.stratagemList.children[1];

  const delivered = simulateDelayedMouseClick(
    () => els.stratagemList.children[1],
    () => {
      for (let f = 0; f < 60; f++) {
        engine.stepTick();
        hud.sync(state);
      }
    }
  );

  assert.equal(delivered, true);
  assert.equal(els.stratagemList.children[1], ambushBtnBefore);
  assert.equal(ambushBtnBefore.isConnected, true);
  assert.deepEqual(clickedIds, ['AMBUSH']);
  assert.equal(engine.stratagems.used.AMBUSH, true);
});

test('BattleHud skips redundant DOM writes when state is unchanged and updates labels on language switch', () => {
  const { els } = makeHudHarness();
  const { stage, doctrine, chuPlan } = buildScenario('chencang', 'CHU-7492');
  const engine = new BattleEngine({
    stage,
    hanDeployments: [
      { id: 'han_1', faction: FACTIONS.HAN, type: UNIT_TYPES.INFANTRY, col: 4, row: 4 },
    ],
    chuDeployments: chuPlan.placements,
    doctrine,
    seed: 'CHU-7492',
  });

  let lang = 'vi';
  const hud = new BattleHud(els, {
    translate: (key) => `${lang}:${key}`,
    renderIcon: () => '<svg></svg>',
    onStratagemClick: () => {},
  });

  const state = {
    engine,
    battlePaused: false,
    battleSpeed: 1,
    activeStratagem: null,
  };

  hud.sync(state);
  const firstBtn = els.stratagemList.children[0];
  const writesAfterFirstSync = els.hanCount.writeCount + firstBtn.writeCount;

  // Repeated sync with identical state performs zero DOM writes
  hud.sync(state);
  hud.sync(state);
  assert.equal(els.hanCount.writeCount + firstBtn.writeCount, writesAfterFirstSync);

  // Switching language updates text in place without replacing the button element
  lang = 'en';
  hud.sync(state);
  assert.equal(els.stratagemList.children[0], firstBtn);
  assert.equal(hud.stratagemNodes.get('DECOY').titleEl.textContent, 'en:stratagem.decoy.name');
});
