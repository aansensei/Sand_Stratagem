// Keep the first choices small while retaining the full editor in closed drawers.
import { t, i18n } from '../core/i18n.js';
import { ARMY_PRESETS, FORMATIONS, formationPicture } from '../data/armyPresets.js';
import { STRATAGEMS } from '../core/constants.js';
import { unitPortrait } from '../render/figures.js';

const $ = (id) => document.getElementById(id);
function el(tag, key, className = '') {
  const node = document.createElement(tag); node.className = className;
  if (key) { node.dataset.i18n = key; node.textContent = t(key); }
  return node;
}
function drawer(parent, nodes, key = 'simple.advanced') {
  const details = el('details', null, 'advanced-drawer');
  details.append(el('summary', key));
  const body = el('div', null, 'drawer-body');
  body.append(...nodes.filter(Boolean)); details.append(body); parent.append(details);
  return details;
}
function choice(label, values, keyFor, change) {
  const host = el('label', null, 'simple-choice'); host.append(el('span', label));
  const select = el('select', null, 'custom-select');
  for (const id of values) { const option = el('option', keyFor(id)); option.value = id; select.append(option); }
  select.addEventListener('change', () => change(select.value)); host.append(select);
  return { host, select };
}
function formationCards(onPick) {
  const cards = el('div', null, 'formation-cards');
  for (const id of FORMATIONS) {
    const button = el('button', null, 'formation-card'); button.type = 'button'; button.dataset.formation = id;
    const img = el('img'); img.src = formationPicture(id); img.alt = ''; img.width = 100; img.height = 80;
    button.append(img, el('strong', `formation.${id}`), el('small', `formation.${id}.desc`));
    button.addEventListener('click', () => {
      onPick(id);
      for (const b of cards.children) b.setAttribute('aria-pressed', String(b === button));
    });
    cards.append(button);
  }
  return cards;
}

export class SimpleSetup {
  constructor(app) {
    this.app = app;
    this.buildMenu(); this.buildCustom(); this.buildWar(); this.buildGuide(); this.installTips();
  }

  buildMenu() {
    const nav = document.querySelector('.menu-nav');
    drawer(nav, ['skirmish', 'guide', 'settings'].map((id) => nav.querySelector(`[data-go="${id}"]`)));
    nav.querySelector('[data-go="campaign"]').classList.add('primary-next');
    for (const name of ['guide', 'settings']) {
      const sheet = document.querySelector(`[data-screen="${name}"] .ink-sheet`);
      const done = el('button', 'simple.done', 'cta-brush simple-primary');
      done.addEventListener('click', () => appBack(this.app)); sheet.append(done);
    }
  }

  buildCustom() {
    const app = this.app;
    const sheet = document.querySelector('.custom-sheet');
    const launch = $('btn-custom-launch');
    const old = [...sheet.children].filter((node) => node !== launch);
    this.customAdvanced = drawer(sheet, old);
    const view = el('div', null, 'pair');
    view.append($('custom-zoom-in'), $('custom-zoom-out'), $('custom-zoom-fit'));
    this.customAdvanced.querySelector('.drawer-body').append(view);
    $('custom-toggle-controls').classList.add('hidden');
    sheet.prepend(this.customMain = el('div', null, 'simple-custom'));
    const maps = el('fieldset', null, 'simple-maps'); maps.append(el('legend', 'simple.map'));
    const row = el('div', null, 'map-cards');
    const mapImages = {
      FORTRESS: '<path d="M20 18h55v40H20zM17 18v-6m20 6v-6m20 6v-6m20 6v-6" stroke="#564e46" stroke-width="8" fill="none"/><path d="M45 60V40h10v20" stroke="#b83025" stroke-width="7"/>',
      OPEN: '<path d="M0 55Q30 24 60 49T100 38V80H0" fill="#a89268"/><path d="M0 64Q30 45 65 60T100 58V80H0" fill="#4f6348"/>',
      RIVER: '<path d="M48 0Q10 30 56 44T45 80" stroke="#4d7c8a" stroke-width="18" fill="none"/><path d="M22 37h52" stroke="#b8902f" stroke-width="8"/>',
      RUINS: '<path d="M16 57V27h16v14h13V20h12v37m10 0V36h14v21" fill="#887b69"/><path d="M0 62h100" stroke="#4f6348" stroke-width="8"/>',
    };
    for (const id of Object.keys(mapImages)) {
      const b = el('button', null, 'map-card'); b.type = 'button'; b.dataset.mapPreset = id;
      const img = el('img'); img.alt = ''; img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80"><rect width="100" height="80" fill="#e9dfc9"/>${mapImages[id]}</svg>`)}`;
      b.append(img, el('span', `customChoice.${id}`));
      b.addEventListener('click', () => { app.customCfg.source = 'SEEDED'; app.customCfg.preset = id; app._renderCustom(); }); row.append(b);
    }
    const dice = el('button', null, 'ink-btn map-dice'); dice.textContent = '⚄'; dice.dataset.i18nTitle = 'hud.new_seed';
    dice.addEventListener('click', () => $('btn-custom-reroll').click()); row.append(dice); maps.append(row);
    const difficulty = $('custom-ai-diff').closest('label');
    difficulty.querySelector('span').dataset.i18n = 'simple.difficulty';
    this.army = choice('simple.army', Object.keys(ARMY_PRESETS), (id) => `army.${id}`, (value) => { app.customCfg.armyPreset = value; app._renderCustom(); });
    this.customMain.append(maps, difficulty, this.army.host);
    const edit = el('button', 'simple.editArmy', 'ink-btn');
    edit.addEventListener('click', () => app._startCustomBattle(null, true));
    this.customAdvanced.querySelector('.drawer-body').prepend(edit);
    this.customEdit = edit;
    this.watchMain = el('div', null, 'watch-columns');
    this.watchSides = {};
    for (const side of ['HAN', 'CHU']) {
      const column = el('fieldset', null, 'watch-column'); column.append(el('legend', `simple.side.${side}`));
      const commander = choice('watch.commander', ['BALANCED', 'AGGRESSIVE', 'CAUTIOUS'], (id) => `commander.${side}.${id}`, (value) => {
        app.customCfg[side === 'HAN' ? 'attackerTemper' : 'enemyTemper'] = value; app._renderCustom();
      });
      const portrait = el('img', null, 'commander-picture'); portrait.alt = ''; portrait.src = unitPortrait('GENERAL', side);
      const temper = el('p', null, 'small-note');
      const army = choice('watch.army', ['AUTO', ...Object.keys(ARMY_PRESETS)], (id) => id === 'AUTO' ? 'simple.auto' : `army.${id}`, (value) => { app.customCfg[`${side.toLowerCase()}Army`] = value; app._renderCustom(); });
      const formation = choice('simple.formation', ['AUTO', ...FORMATIONS], (id) => id === 'AUTO' ? 'simple.auto' : `formation.${id}`, (value) => { app.customCfg[`${side.toLowerCase()}Formation`] = value; app._renderCustom(); });
      const skills = choice('simple.skills', ['AUTO', 'CHOOSE'], (id) => id === 'AUTO' ? 'simple.auto' : 'simple.skills', (value) => {
        app.customCfg[`${side.toLowerCase()}Skills`] = value === 'AUTO' ? null : Object.keys(STRATAGEMS).slice(0, 5); app._renderCustom();
      });
      const slots = el('div', null, 'watch-skill-slots');
      for (let slot = 0; slot < 5; slot++) {
        const item = choice('simple.skills', Object.keys(STRATAGEMS), (id) => STRATAGEMS[id].nameKey, (value) => {
          const loadout = app.customCfg[`${side.toLowerCase()}Skills`];
          if (!loadout || loadout.includes(value) && loadout[slot] !== value) { app._renderCustom(); return; }
          loadout[slot] = value; app._renderCustom();
        }); slots.append(item.host);
      }
      column.append(portrait, commander.host, temper, army.host, formation.host, skills.host, slots);
      this.watchMain.append(column); this.watchSides[side] = { commander, temper, army, formation, skills, slots };
    }
    sheet.insertBefore(this.watchMain, this.customAdvanced); sheet.append(launch);
    const scroll = el('div', null, 'setup-scroll');
    scroll.append(this.customMain, this.watchMain, this.customAdvanced);
    sheet.replaceChildren(scroll, launch);
    launch.classList.add('simple-primary');
  }

  buildWar() {
    const app = this.app;
    const logistics = $('panel-logistics').querySelector('.ledger-scroll');
    const loadout = $('loadout-list').closest('fieldset');
    const advanced = drawer(logistics, [...logistics.children].filter((node) => node !== loadout));
    const army = choice('simple.army', ['AUTO', ...Object.keys(ARMY_PRESETS)], (id) => id === 'AUTO' ? 'simple.recommended' : `army.${id}`, (value) => {
      if (value === 'AUTO') { app.hanReserveRosters = []; app.recruited = app._emptyCounts(); app._seedDefaultStarterRoster(); app.hanDeployments = []; app.armyPreset = value; app._updateLogisticsUI(); }
      else app._useArmyPreset(value);
    });
    this.logisticsArmy = army;
    const formations = el('details', null, 'formation-picker'); formations.append(el('summary', 'simple.formation'), formationCards((id) => { app.formation = id; }));
    const skills = el('details', null, 'formation-picker'); skills.append(el('summary', 'simple.skills'), el('p', 'simple.chooseSkills', 'small-note'), loadout);
    logistics.prepend(army.host, formations, skills);
    advanced.addEventListener('toggle', () => { app.board.needsLayout = true; });
    const deploy = $('panel-deployment');
    const scroll = deploy.querySelector('.ledger-scroll');
    drawer(scroll, [...scroll.children]);
    const deployFormations = el('details', null, 'formation-picker');
    deployFormations.append(el('summary', 'simple.formation'), formationCards((id) => app._useFormation(id)));
    scroll.prepend(deployFormations);
    const place = $('btn-auto-deploy'); place.dataset.i18n = 'simple.deploy'; scroll.prepend(place);
    const modes = $('deploy-modes'); scroll.querySelector('.drawer-body').prepend(modes);
    deploy.querySelector('h3').classList.add('hidden');
    const battle = $('panel-battle'); const battleScroll = battle.querySelector('.ledger-scroll');
    const stratagems = $('stratagem-list');
    const details = drawer(battleScroll, [...battleScroll.children].filter((n) => n !== stratagems && n !== $('battle-stratagem-title')));
    details.querySelector('.drawer-body').prepend($('reserve-status'), $('reserve-call-buttons'), $('battle-gate-hp').closest('.stat-item'));
    details.querySelector('.drawer-body').append(battle.querySelector('.ledger-bottom'));
    battleScroll.prepend(stratagems); $('battle-stratagem-title').classList.add('hidden');
    $('btn-start-battle').classList.add('simple-primary'); $('btn-to-deploy').classList.add('simple-primary');
    this.warDrawers = [advanced, ...scroll.querySelectorAll('details'), details];
  }

  buildGuide() {
    const app = this.app;
    this.guide = el('dialog'); this.guide.id = 'first-guide';
    this.guide.setAttribute('aria-labelledby', 'first-guide-title');
    const title = el('h2', null, 'dialog-title'); title.id = 'first-guide-title';
    const text = el('p'); const count = el('p', null, 'small-note');
    const next = el('button', 'simple.next', 'cta-brush simple-primary');
    const skip = el('button', 'simple.skip', 'ink-btn');
    this.guide.append(count, title, text, next, skip); document.body.append(this.guide);
    this.guideStep = 1;
    const update = () => {
      count.textContent = `${this.guideStep} / 3`; title.textContent = t(`simple.guide.${this.guideStep}`);
      text.textContent = t(`simple.guide.${this.guideStep}.desc`); next.textContent = t(this.guideStep === 3 ? 'simple.done' : 'simple.next');
    };
    const finish = () => { this.guide.close(); app.settings.guideDone = true; try { localStorage.setItem('sand_stratagem_settings', JSON.stringify(app.settings)); } catch {} app.boardStage.focus({ preventScroll: true }); };
    next.addEventListener('click', () => { if (this.guideStep === 3) finish(); else { this.guideStep++; update(); } });
    skip.addEventListener('click', finish); this.guide.addEventListener('cancel', (event) => { event.preventDefault(); finish(); });
    this.showGuide = () => { if (!app.settings.guideDone && !this.guide.open) { this.guideStep = 1; update(); this.guide.showModal(); next.focus(); } };
  }

  installTips() {
    this.tip = el('div', null, 'simple-tip hidden'); this.tip.setAttribute('role', 'status'); document.body.append(this.tip);
    const hide = () => { clearTimeout(this.tipTimer); this.tip.classList.add('hidden'); };
    document.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'touch') return;
      const target = event.target.closest('[title]'); if (!target?.title) return;
      this.tipTimer = setTimeout(() => { this.tip.textContent = target.title; this.tip.classList.remove('hidden'); }, 500);
    }, true);
    for (const type of ['pointerup', 'pointercancel', 'pointermove']) document.addEventListener(type, hide, true);
  }

  sync() {
    const app = this.app;
    this.customMain.classList.toggle('hidden', Boolean(app.watchSetup));
    this.customEdit.classList.toggle('hidden', Boolean(app.watchSetup));
    this.watchMain.classList.toggle('hidden', !app.watchSetup);
    this.army.select.value = app.customCfg.armyPreset || 'BALANCED';
    for (const button of this.customMain.querySelectorAll('[data-map-preset]')) button.setAttribute('aria-pressed', String(button.dataset.mapPreset === (app.customCfg.preset || 'FORTRESS')));
    for (const [side, refs] of Object.entries(this.watchSides)) {
      const temper = app.customCfg[side === 'HAN' ? 'attackerTemper' : 'enemyTemper'] || 'BALANCED';
      refs.commander.select.value = temper; refs.temper.textContent = t(`temper.${temper}`);
      refs.army.select.value = app.customCfg[`${side.toLowerCase()}Army`] || 'AUTO';
      refs.formation.select.value = app.customCfg[`${side.toLowerCase()}Formation`] || 'AUTO';
      const loadout = app.customCfg[`${side.toLowerCase()}Skills`];
      refs.skills.select.value = loadout ? 'CHOOSE' : 'AUTO'; refs.slots.classList.toggle('hidden', !loadout);
      for (const [i, label] of [...refs.slots.children].entries()) {
        const select = label.querySelector('select'); select.value = loadout?.[i] || '';
        for (const opt of select.options) opt.disabled = Boolean(loadout?.includes(opt.value) && opt.value !== loadout[i]);
      }
    }
    i18n.applyToDOM(this.customMain); i18n.applyToDOM(this.watchMain);
  }

  resetWar() { for (const drawer of this.warDrawers) drawer.open = false; }
}

function appBack(app) { app.goBack(); }
