import test from 'node:test';
import assert from 'node:assert/strict';
import { WarTableApp } from '../js/main.js';
import { createWarPlan } from '../js/sim/commands.js';
import { buildCustomScenario } from '../js/data/customBattle.js';

test('painting and box selection assign squads to one named column without duplicate membership', () => {
  const units = [{ id: 'h1', type: 'INFANTRY', faction: 'HAN', col: 2, row: 4, x: 2.5, y: 4.5 }, { id: 'h2', type: 'ARCHER', faction: 'HAN', col: 3, row: 4, x: 3.5, y: 4.5 }];
  const app = Object.assign(Object.create(WarTableApp.prototype), { state: 'DEPLOYMENT', hanDeployments: units, selectedColumn: 2, warPlanDraft: createWarPlan(units), commandPrep: { sync() {} } });
  app.warPlanDraft.columns[1].name = 'Left';
  app._boxSelect({ x: 2, y: 4 }, { x: 4, y: 5 });
  assert.deepEqual(app.warPlanDraft.columns[1].unitIds, ['h1', 'h2']);
  app.selectedColumn = 4; app._paintColumn({ col: 2, row: 4 }, { col: 3, row: 4 });
  assert.deepEqual(app.warPlanDraft.columns[3].unitIds, ['h1', 'h2']);
  assert.deepEqual(app.warPlanDraft.columns[1].unitIds, []);
  assert.equal(new Set(app.warPlanDraft.columns.flatMap((c) => c.unitIds)).size, 2);
});

test('painting the mirrored custom table edits the touched cell and preserves ambush share metadata', () => {
  const app = Object.assign(Object.create(WarTableApp.prototype), { customCfg: { source: 'EDITOR', seed: 'MIRROR-1', mirror: true, grid: Array.from({ length: 14 }, () => Array(24).fill('PLAIN')), flagPos: { col: 21, row: 6 } }, customBrush: 'HILL', _renderCustom() {} });
  app._paintCustomStroke({ col: 12, row: 2 }, { col: 14, row: 2 });
  assert.equal(app.customCfg.grid[11][13], 'HILL');
  assert.equal(buildCustomScenario(app.customCfg).stage.grid[2][13], 'HILL');
  app.customBrush = 'AMBUSH:REEDS'; app._paintCustomStroke({ col: 12, row: 2 }, { col: 12, row: 2 });
  const scene = buildCustomScenario(app.customCfg);
  assert.equal(scene.stage.ambushSpots[0].row, 2); assert.equal(scene.stage.ambushSpots[0].kind, 'REEDS');
  app.customBrush = 'AMBUSH:ERASE'; app._paintCustomStroke({ col: 12, row: 2 }, { col: 12, row: 2 });
  assert.deepEqual(app.customCfg.ambushSpots, []);
});
