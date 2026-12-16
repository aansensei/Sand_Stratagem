// Shared bounds keep the editor, share codes and headless custom scenarios consistent.
import { OBJECTIVE_TYPES, TERRAIN, UNIT_ORDER, STRATAGEMS } from '../core/constants.js';
import { AMBUSH_KINDS } from '../sim/ambush.js';
import { ARMY_PRESETS, FORMATIONS } from './armyPresets.js';

export const CUSTOM_PRESETS = ['FORTRESS', 'OPEN', 'RIVER', 'RUINS'];
export const CUSTOM_WEATHER = ['RANDOM', 'CLEAR', 'RAIN', 'STORM'];
export const CUSTOM_TIMES = ['DAY', 'DAWN', 'DUSK', 'NIGHT'];
export const COMMAND_TEMPER = ['BALANCED', 'AGGRESSIVE', 'CAUTIOUS', 'SENSEI'];
export const CUSTOM_OBJECTIVES = ['AUTO', ...Object.values(OBJECTIVE_TYPES)];

export function normalizeCustomOptions(cfg) {
  const values = {};
  for (const key of ['armyPreset', 'hanArmy', 'chuArmy']) {
    values[key] = cfg[key] ?? (key === 'armyPreset' ? 'BALANCED' : 'AUTO');
    if (!['AUTO', ...Object.keys(ARMY_PRESETS)].includes(values[key])) return null;
  }
  for (const key of ['hanFormation', 'chuFormation']) {
    values[key] = cfg[key] ?? 'AUTO';
    if (!['AUTO', ...FORMATIONS].includes(values[key])) return null;
  }
  for (const key of ['hanSkills', 'chuSkills']) {
    values[key] = cfg[key] ?? null;
    if (values[key] !== null && (!Array.isArray(values[key]) || values[key].length !== 5 || new Set(values[key]).size !== 5 || values[key].some((id) => !STRATAGEMS[id]))) return null;
    if (values[key]) values[key] = values[key].slice();
  }
  if (cfg.mirror !== undefined && typeof cfg.mirror !== 'boolean') return null;
  values.mirror = Boolean(cfg.mirror);
  for (const [key, allowed, fallback] of [['preset', CUSTOM_PRESETS, 'FORTRESS'], ['weather', CUSTOM_WEATHER, 'RANDOM'], ['timeOfDay', CUSTOM_TIMES, 'DAY'], ['objective', CUSTOM_OBJECTIVES, 'AUTO'], ['enemyTemper', COMMAND_TEMPER, 'BALANCED'], ['attackerTemper', COMMAND_TEMPER, 'BALANCED']]) {
    values[key] = cfg[key] ?? fallback;
    if (!allowed.includes(values[key])) return null;
  }
  for (const key of ['hanReserveGroups', 'chuReserveGroups']) {
    const n = Number(cfg[key] ?? 0);
    if (!Number.isInteger(n) || n < 0 || n > 2) return null;
    values[key] = n;
  }
  values.ambushSpots = null;
  if (cfg.ambushSpots != null) {
    if (!Array.isArray(cfg.ambushSpots) || cfg.ambushSpots.length > 24) return null;
    if (cfg.ambushSpots.some((s) => !AMBUSH_KINDS.includes(s.kind) || !Number.isInteger(s.col) || !Number.isInteger(s.row) || s.col < 0 || s.col >= 24 || s.row < 0 || s.row >= 14)) return null;
    values.ambushSpots = cfg.ambushSpots.map((s, i) => ({ id: `custom_${i}`, kind: s.kind, col: s.col, row: s.row, capacity: s.kind === 'RUINS' ? 2 : 3, sight: s.kind === 'RUINS' || s.kind === 'RAVINE' ? 4.5 : 6, radius: 1.25 }));
  }
  return values;
}

export function mirrorStage(stage) {
  const reflect = (value) => {
    if (Array.isArray(value)) return value.map(reflect);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === 'row' && Number.isFinite(item) ? 13 - item : reflect(item)]));
  };
  const mirrored = reflect(stage);
  mirrored.grid = stage.grid.slice().reverse().map((row) => row.slice());
  return mirrored;
}

export function applyCustomMapOptions(stage, options, source) {
  if (source !== 'SEEDED' || options.preset === 'FORTRESS') return;
  if (options.preset === 'OPEN') stage.grid = stage.grid.map((row) => row.map((tile) => [TERRAIN.WALL, TERRAIN.GATE, TERRAIN.MOAT].includes(tile) ? TERRAIN.PLAIN : tile));
  if (options.preset === 'RIVER') for (let row = 0; row < 14; row++) stage.grid[row][11] = row === 5 || row === 8 ? TERRAIN.FORD : TERRAIN.RIVER;
  if (options.preset === 'RUINS') for (let row = 3; row < 11; row++) for (let col = 10; col < 17; col++) if (stage.grid[row][col] === TERRAIN.WALL || stage.grid[row][col] === TERRAIN.PLAIN) stage.grid[row][col] = TERRAIN.RUBBLE;
}

export function applyCustomRules(stage, options) {
  const previous = stage.campaign || {};
  const type = options.objective === 'AUTO' ? previous.objective?.type || 'TAKE_TENT' : options.objective;
  let objective = type === previous.objective?.type ? { ...previous.objective } : { type };
  if (type === 'HOLD_POINT' && !objective.point) objective.point = { ...stage.flagPos, radius: 1.8, seconds: 30 };
  if (type === 'ESCORT_TRAIN' && !objective.targetPos) objective.targetPos = { ...stage.flagPos, radius: 1.8 };
  if (type === 'SURVIVE_RELIEF') objective.surviveSeconds ||= 180;
  if (type === 'BURN_GRANARIES' && !objective.granaries) objective.granaries = [{ col: 20, row: 4, hp: 180 }, { col: 21, row: 9, hp: 180 }];
  const mechanics = (previous.mechanics || []).filter((m) => !['REINFORCEMENTS', 'NIGHT_MIST'].includes(m.type));
  if (options.timeOfDay === 'NIGHT') mechanics.push({ type: 'NIGHT_MIST', sightRadius: 3.5, rangedRangeMult: .8 });
  stage.campaign = { ...previous, mechanics, objective, aiProfile: { ...(previous.aiProfile || {}), commanderStyle: `CUSTOM_${options.enemyTemper}`, sallyDelaySec: options.enemyTemper === 'AGGRESSIVE' ? 6 : options.enemyTemper === 'CAUTIOUS' ? 20 : 12 }, unlocks: { units: UNIT_ORDER, stratagems: [], scouts: true, besiege: true } };
  stage.reserveConfig = { han: options.hanReserveGroups, chu: options.chuReserveGroups };
  stage.timeOfDay = options.timeOfDay;
  stage.customBattle = true;
  if (options.weather === 'CLEAR') stage.weatherForecast = [];
  if (options.weather === 'RAIN' || options.weather === 'STORM') {
    const forecast = [{ kind: 'RAIN', tick: 900, duration: options.weather === 'STORM' ? 120 : 60, col: 12, row: 7, radius: 50 }];
    if (options.weather === 'STORM') {
      const ford = stage.grid.flatMap((row, r) => row.flatMap((tile, c) => tile === TERRAIN.FORD ? [{ col: c, row: r }] : []))[0];
      if (ford) forecast.push({ kind: 'FLOOD', tick: 1200, duration: 45, radius: 2.4, ...ford });
    }
    stage.weatherForecast = forecast;
  }
}
