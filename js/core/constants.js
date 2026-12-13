/**
 * Core game constants, unit archetypes, terrain modifiers, colors, and stratagem definitions.
 * All display labels are referenced via i18n keys (zero hardcoded UI strings).
 */

export const GRID_COLS = 14;
export const GRID_ROWS = 9;
export const HAN_DEPLOY_MAX_COL = 5; // Columns 0..5 for Han deployment

export const SIM_TICK_RATE = 30;
export const SIM_FIXED_DT = 1 / SIM_TICK_RATE;
export const MAX_BATTLE_TICKS = 150 * SIM_TICK_RATE;

export const GAME_STATES = Object.freeze({
  MENU: 'MENU',
  LOGISTICS: 'LOGISTICS',
  DEPLOYMENT: 'DEPLOYMENT',
  BATTLE: 'BATTLE',
  RESULT: 'RESULT',
});

export const FACTIONS = Object.freeze({
  HAN: 'HAN',
  CHU: 'CHU',
});

export const TERRAIN = Object.freeze({
  PLAIN: 'PLAIN',
  RIVER: 'RIVER',
  FORD: 'FORD',
  FOREST: 'FOREST',
  HILL: 'HILL',
  WALL: 'WALL',
  GATE: 'GATE',
});

export const TERRAIN_CONFIG = Object.freeze({
  [TERRAIN.PLAIN]: {
    id: TERRAIN.PLAIN,
    nameKey: 'terrain.plain.name',
    descKey: 'terrain.plain.desc',
    walkable: true,
    blocksVision: false,
    conceals: false,
    arrowDmgMult: 1.0,
    archerRangeBonus: 0,
    archerDmgMult: 1.0,
    moveSpeedMult: { INFANTRY: 1.0, CAVALRY: 1.0, ARCHER: 1.0, SIEGE_RAM: 1.0 },
    color: '#c9b896',
    accent: '#b6a37e',
  },
  [TERRAIN.RIVER]: {
    id: TERRAIN.RIVER,
    nameKey: 'terrain.river.name',
    descKey: 'terrain.river.desc',
    walkable: false,
    blocksVision: false,
    conceals: false,
    arrowDmgMult: 1.0,
    archerRangeBonus: 0,
    archerDmgMult: 1.0,
    moveSpeedMult: { INFANTRY: 0, CAVALRY: 0, ARCHER: 0, SIEGE_RAM: 0 },
    color: '#345863',
    accent: '#4d7c8a',
  },
  [TERRAIN.FORD]: {
    id: TERRAIN.FORD,
    nameKey: 'terrain.ford.name',
    descKey: 'terrain.ford.desc',
    walkable: true,
    blocksVision: false,
    conceals: false,
    arrowDmgMult: 1.1,
    archerRangeBonus: 0,
    archerDmgMult: 1.0,
    moveSpeedMult: { INFANTRY: 0.78, CAVALRY: 0.7, ARCHER: 0.78, SIEGE_RAM: 0.65 },
    color: '#6b8685',
    accent: '#91a69b',
  },
  [TERRAIN.FOREST]: {
    id: TERRAIN.FOREST,
    nameKey: 'terrain.forest.name',
    descKey: 'terrain.forest.desc',
    walkable: true,
    blocksVision: true,
    conceals: true,
    arrowDmgMult: 0.7, // 30% arrow damage reduction
    archerRangeBonus: 0,
    archerDmgMult: 0.95,
    moveSpeedMult: { INFANTRY: 0.9, CAVALRY: 0.58, ARCHER: 0.92, SIEGE_RAM: 0.55 },
    color: '#4f6348',
    accent: '#344730',
  },
  [TERRAIN.HILL]: {
    id: TERRAIN.HILL,
    nameKey: 'terrain.hill.name',
    descKey: 'terrain.hill.desc',
    walkable: true,
    blocksVision: false,
    conceals: false,
    arrowDmgMult: 0.9,
    archerRangeBonus: 0.25, // +25% range
    archerDmgMult: 1.2, // +20% damage
    downhillChargeBonus: 0.2,
    moveSpeedMult: { INFANTRY: 0.88, CAVALRY: 0.85, ARCHER: 0.88, SIEGE_RAM: 0.68 },
    color: '#a89268',
    accent: '#8a744d',
  },
  [TERRAIN.WALL]: {
    id: TERRAIN.WALL,
    nameKey: 'terrain.wall.name',
    descKey: 'terrain.wall.desc',
    walkable: false,
    archerWalkable: true, // Archers can stand on walls
    blocksVision: true,
    conceals: false,
    arrowDmgMult: 0.65,
    archerRangeBonus: 0.25,
    archerDmgMult: 1.2,
    moveSpeedMult: { INFANTRY: 0, CAVALRY: 0, ARCHER: 0.7, SIEGE_RAM: 0 },
    color: '#5a5149',
    accent: '#3c342e',
  },
  [TERRAIN.GATE]: {
    id: TERRAIN.GATE,
    nameKey: 'terrain.gate.name',
    descKey: 'terrain.gate.desc',
    walkable: false, // Becomes walkable once breached
    blocksVision: true,
    conceals: false,
    arrowDmgMult: 0.8,
    archerRangeBonus: 0,
    archerDmgMult: 1.0,
    moveSpeedMult: { INFANTRY: 0.85, CAVALRY: 0.85, ARCHER: 0.85, SIEGE_RAM: 0.85 },
    color: '#6e452d',
    accent: '#462a1b',
    baseHp: 320,
  },
});

export const UNIT_TYPES = Object.freeze({
  INFANTRY: 'INFANTRY',
  CAVALRY: 'CAVALRY',
  ARCHER: 'ARCHER',
  SIEGE_RAM: 'SIEGE_RAM',
});

export const UNIT_STATS = Object.freeze({
  [UNIT_TYPES.INFANTRY]: {
    type: UNIT_TYPES.INFANTRY,
    nameKey: 'unit.infantry.name',
    roleKey: 'unit.infantry.role',
    goldCost: 25,
    provisionsCost: 10,
    maxHp: 170,
    atk: 18,
    armor: 8,
    frontalArrowReduction: 0.45,
    allyArrowCoverRadius: 1.35,
    allyArrowCoverReduction: 0.25,
    range: 1.05,
    attackCooldown: 1.05,
    speed: 1.25, // tiles per second
    morale: 100,
    moraleShock: 8,
    antiCavalryBracedMult: 1.45,
    gateDamageMult: 0.7,
    isRanged: false,
    radius: 0.34,
  },
  [UNIT_TYPES.CAVALRY]: {
    type: UNIT_TYPES.CAVALRY,
    nameKey: 'unit.cavalry.name',
    roleKey: 'unit.cavalry.role',
    goldCost: 50,
    provisionsCost: 20, // 2x provisions upkeep
    maxHp: 140,
    atk: 26,
    armor: 4,
    frontalArrowReduction: 0.12,
    range: 1.1,
    attackCooldown: 0.95,
    speed: 2.35,
    morale: 100,
    moraleShock: 14,
    flankMoraleShockMult: 1.6, // +60% morale shock on flank/rear charge
    flankDamageMult: 1.45,
    frontalInfantryPenalty: 0.65, // Weak charging head-on into braced infantry
    gateDamageMult: 0.45,
    isRanged: false,
    radius: 0.36,
  },
  [UNIT_TYPES.ARCHER]: {
    type: UNIT_TYPES.ARCHER,
    nameKey: 'unit.archer.name',
    roleKey: 'unit.archer.role',
    goldCost: 35,
    provisionsCost: 10,
    maxHp: 90,
    atk: 17,
    armor: 1,
    frontalArrowReduction: 0.0,
    range: 4.3,
    minRange: 0.0,
    attackCooldown: 1.3,
    speed: 1.3,
    morale: 90,
    moraleShock: 6,
    meleePenalty: 0.5, // Fragile in melee
    gateDamageMult: 0.35,
    isRanged: true,
    radius: 0.31,
  },
  [UNIT_TYPES.SIEGE_RAM]: {
    type: UNIT_TYPES.SIEGE_RAM,
    nameKey: 'unit.siege_ram.name',
    roleKey: 'unit.siege_ram.role',
    goldCost: 75,
    provisionsCost: 15,
    maxHp: 260,
    atk: 14,
    armor: 10,
    frontalArrowReduction: 0.55,
    range: 1.15,
    attackCooldown: 1.65,
    speed: 0.82,
    morale: 110,
    moraleShock: 10,
    gateDamageMult: 4.5, // Massive bonus vs City Gates & Walls
    isRanged: false,
    radius: 0.4,
  },
});

export const UNIT_ORDER = [
  UNIT_TYPES.INFANTRY,
  UNIT_TYPES.CAVALRY,
  UNIT_TYPES.ARCHER,
  UNIT_TYPES.SIEGE_RAM,
];

export const STRATAGEMS = Object.freeze({
  DECOY: {
    id: 'DECOY',
    nameKey: 'stratagem.decoy.name',
    shortKey: 'stratagem.decoy.short',
    descKey: 'stratagem.decoy.desc',
    duration: 6.0,
    radius: 4.0,
    requiresTarget: true,
    color: '#d4a843',
  },
  AMBUSH: {
    id: 'AMBUSH',
    nameKey: 'stratagem.ambush.name',
    shortKey: 'stratagem.ambush.short',
    descKey: 'stratagem.ambush.desc',
    duration: 5.0,
    speedBonus: 0.5, // +50% movement speed
    moraleShockBonus: 18,
    requiresTarget: false,
    color: '#2a8f7b',
  },
  CHU_SONGS: {
    id: 'CHU_SONGS',
    nameKey: 'stratagem.chu_songs.name',
    shortKey: 'stratagem.chu_songs.short',
    descKey: 'stratagem.chu_songs.desc',
    duration: 2.8,
    radius: 3.6,
    moraleDrain: 25,
    extraDrainLowHp: 12,
    requiresTarget: true,
    color: '#c94c3e',
  },
});

export const SIEGE_CONSTANTS = Object.freeze({
  MAX_BESIEGE_DAYS: 3,
  PROVISIONS_PER_DAY_RATE: 0.35, // Fraction of total army provisions upkeep per siege day
  GATE_HP_REDUCTION_PER_DAY: 0.15, // -15% Gate HP per day
  ENEMY_MORALE_REDUCTION_PER_DAY: 10, // -10 starting morale per day
  STARVATION_MORALE_PENALTY: 20, // -20% morale if provisions < 0
  SCOUT_GOLD_COST: 25,
});

export const DEATH_GROUND_BUFF = Object.freeze({
  atkMult: 1.35, // +35% ATK
  dmgTakenMult: 1.15, // +15% damage taken
  immuneToRout: true,
});

export const PALETTE = Object.freeze({
  boardDark: '#1c1714',
  woodFrame: '#2b231d',
  parchment: '#e6d7bd',
  parchmentDark: '#cbb895',
  ink: '#1a1512',
  hanPrimary: '#2a8f7b', // Imperial jade-cyan
  hanSecondary: '#1c5e52',
  hanAccent: '#d4a843', // Brushed gold
  chuPrimary: '#b83025', // Vermilion crimson
  chuSecondary: '#2a1d1b', // Charcoal
  chuAccent: '#e2a354',
  moraleHigh: '#59c9a5',
  moraleMid: '#e0b341',
  moraleLow: '#d9483b',
  deathGroundGlow: '#f2c14e',
  fogFill: 'rgba(28, 23, 20, 0.56)',
});
