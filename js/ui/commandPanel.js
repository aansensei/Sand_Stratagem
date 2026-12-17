import { soundEngine } from '../audio/soundEngine.js';
// Editable war plans and large column controls share the same plan objects as the simulation.
import { t, i18n } from '../core/i18n.js';
import { ORDER_KINDS, STANCES, TRIGGERS, TARGET_KINDS } from '../sim/commands.js';

function node(tag, text = '', className = '') {
  const el = document.createElement(tag); el.textContent = text; el.className = className; return el;
}
function select(values, prefix, value, change) {
  const el = node('select');
  for (const id of values) { const opt = node('option', t(`${prefix}.${id}`)); opt.value = id; el.append(opt); }
  el.value = value; el.addEventListener('change', () => { soundEngine.play(prefix === 'stance' ? 'order.stance' : 'ui.tab'); change(el.value); }); return el;
}
function button(label, action) {
  const el = node('button', t(label), 'ink-btn'); el.type = 'button'; el.addEventListener('click', action); return el;
}
function labeled(label, input) { const el = node('label', t(label)); el.append(input); return el; }

export class CommandPanel {
  constructor(app, host, prep) { this.app = app; this.host = host; this.prep = prep; this.key = ''; }

  sync() {
    const app = this.app; const draft = app.warPlanDraft;
    if (!draft) return;
    const column = draft.columns.find((c) => c.id === app.selectedColumn) || draft.columns[0];
    const key = `${i18n.getLang()}|${column.id}|${this.prep ? column.steps.length : 'live'}`;
    if (key !== this.key) {
      this.key = key; this.host.replaceChildren();
      this.host.append(node('h3', t(this.prep ? 'command.plan' : 'command.columns'), 'section-label'));
      const row = node('div', '', 'column-buttons');
      this.buttons = new Map();
      for (const c of draft.columns) {
        const btn = button('command.column', () => app._selectColumn(c.id));
        btn.style.borderColor = c.color; btn.dataset.column = c.id; row.append(btn); this.buttons.set(c.id, btn);
      }
      this.host.append(row);
      if (this.prep) this.buildPlan(column);
      else {
        this.host.append(button('command.box', () => { app.commandSelection = app.commandSelection === 'box' ? null : 'box'; }));
        const kind = select(ORDER_KINDS, 'order', app.commandKind || 'ATTACK_MOVE', (value) => { app.commandKind = value; });
        kind.setAttribute('aria-label', t('command.order'));
        this.host.append(labeled('command.order', kind));
        const guard = node('input'); guard.type = 'number'; guard.min = '1'; guard.max = '5'; guard.value = String(app.guardColumn || 1);
        guard.addEventListener('change', () => { app.guardColumn = Math.max(1, Math.min(5, Number(guard.value) || 1)); });
        this.host.append(labeled('command.guard_column', guard));
        this.host.append(button('command.send', () => app._commandOrder(app.commandKind || 'ATTACK_MOVE')));
        this.host.append(button('command.horn', () => app._signalColumn()));
        this.status = node('p', '', 'small-note'); this.host.append(this.status);
      }
    }
    for (const c of draft.columns) {
      const btn = this.buttons.get(c.id); if (!btn) continue;
      const label = `${c.id}. ${c.name || t(`column.${c.id}`)} (${c.unitIds.length})`;
      if (btn.textContent !== label) btn.textContent = label;
      const pressed = String(c.id === app.selectedColumn);
      if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed);
    }
    if (!this.prep && this.status && app.engine) {
      const live = app.engine.commandSystem.column(column.id);
      const message = live?.steps.length ? t('command.step_status', { n: (live?.cursor || 0) + 1, total: live.steps.length }) : t('command.free');
      if (this.status.textContent !== message) this.status.textContent = message;
    }
  }

  buildPlan(column) {
    const app = this.app;
    const name = node('input'); name.type = 'text'; name.maxLength = 24; name.value = column.name; name.placeholder = t(`column.${column.id}`);
    name.addEventListener('input', () => { column.name = name.value; });
    this.host.append(labeled('command.name', name));
    const modes = node('div', '', 'pair');
    modes.append(button('command.box', () => { app.commandSelection = app.commandSelection === 'box' ? null : 'box'; }));
    modes.append(button('command.paint', () => { app.commandSelection = app.commandSelection === 'paint' ? null : 'paint'; }));
    this.host.append(modes, node('p', t('command.assign_hint'), 'small-note'));
    for (const [index, step] of column.steps.entries()) {
      const row = node('fieldset', '', 'plan-step'); row.append(node('legend', `${t('command.step')} ${index + 1}`));
      const setTarget = (kind) => { step.target.kind = kind; step.target.columnId ||= 1; };
      row.append(labeled('command.target', select(TARGET_KINDS, 'target', step.target.kind, setTarget)));
      const coords = node('div', '', 'pair');
      for (const [axis, max] of [['x', 24], ['y', 14]]) {
        const input = node('input'); input.type = 'number'; input.min = '1'; input.max = String(max); input.value = String(Math.floor(step.target[axis]) + 1);
        input.addEventListener('change', () => { step.target[axis] = Math.max(.5, Math.min(max - .5, (Number(input.value) || 1) - .5)); });
        coords.append(labeled(`command.${axis}`, input));
      }
      row.append(coords);
      const guard = node('input'); guard.type = 'number'; guard.min = '1'; guard.max = '5'; guard.value = String(step.target.columnId || 1);
      guard.addEventListener('change', () => { step.target.columnId = Math.max(1, Math.min(5, Number(guard.value) || 1)); });
      row.append(labeled('command.guard_column', guard));
      row.append(button('command.pick', () => { app.commandSelection = null; app.pendingPlanTarget = index; app._showBanner('command.pick_target'); }));
      row.append(labeled('command.stance', select(STANCES, 'stance', step.stance, (value) => { step.stance = value; })));
      row.append(labeled('command.trigger', select(TRIGGERS, 'trigger', step.trigger.kind, (value) => { step.trigger.kind = value; })));
      const triggerCoords = node('div', '', 'pair');
      for (const [axis, max] of [['x', 24], ['y', 14]]) {
        const input = node('input'); input.type = 'number'; input.min = '1'; input.max = String(max); input.value = String(Math.floor(step.trigger[axis] ?? step.target[axis]) + 1);
        input.addEventListener('change', () => { step.trigger[axis] = Math.max(.5, Math.min(max - .5, (Number(input.value) || 1) - .5)); });
        triggerCoords.append(labeled(`command.trigger_${axis}`, input));
      }
      row.append(triggerCoords);
      row.append(button('command.pick_trigger', () => { app.commandSelection = null; app.pendingPlanTarget = { index, trigger: true }; app._showBanner('command.pick_target'); }));
      const seconds = node('input'); seconds.type = 'number'; seconds.min = '0'; seconds.max = '600'; seconds.value = String(step.trigger.seconds || 0);
      seconds.addEventListener('change', () => { step.trigger.seconds = Math.max(0, Math.min(600, Number(seconds.value) || 0)); });
      row.append(labeled('command.seconds', seconds));
      row.append(button('command.remove_step', () => { column.steps.splice(index, 1); this.key = ''; this.sync(); }));
      this.host.append(row);
    }
    if (column.steps.length < 3) this.host.append(button('command.add_step', () => {
      column.steps.push({ target: { kind: 'TILE', x: app.stage.flagPos.col + .5, y: app.stage.flagPos.row + .5, columnId: 1 }, stance: 'STEADY', trigger: { kind: 'IMMEDIATE', seconds: 0 } });
      this.key = ''; this.sync();
    }));
    const saves = node('div', '', 'pair');
    saves.append(button('command.save', () => app._saveWarPlan()), button('command.load', () => app._loadWarPlan()));
    this.host.append(saves);
  }
}
