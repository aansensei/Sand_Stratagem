/**
 * 5 Chu Tactical Doctrines governing army composition weights,
 * spatial placement utility modifiers, and localized scout intelligence keys.
 */

import { UNIT_TYPES } from '../core/constants.js';

export const DOCTRINE_IDS = [
  'IRON_WALL',
  'HAMMER_AND_ANVIL',
  'KILL_ZONE',
  'XIANG_YU_VANGUARD',
  'DECEPTIVE_TRAP',
];

export const DOCTRINES = Object.freeze({
  IRON_WALL: {
    id: 'IRON_WALL',
    nameKey: 'doctrine.IRON_WALL.name',
    descKey: 'doctrine.IRON_WALL.desc',
    scoutNorthKey: 'scout.IRON_WALL.north',
    scoutSouthKey: 'scout.IRON_WALL.south',
    composition: {
      [UNIT_TYPES.INFANTRY]: 0.50,
      [UNIT_TYPES.ARCHER]: 0.34,
      [UNIT_TYPES.CAVALRY]: 0.16,
      [UNIT_TYPES.SIEGE_RAM]: 0.0,
    },
    behavior: {
      aggression: 0.35,
      holdChoke: 1.5,
      flankBias: 0.3,
      forwardDeploy: 0.2,
      ambushBias: 0.3,
      temperature: 0.75,
    },
  },

  HAMMER_AND_ANVIL: {
    id: 'HAMMER_AND_ANVIL',
    nameKey: 'doctrine.HAMMER_AND_ANVIL.name',
    descKey: 'doctrine.HAMMER_AND_ANVIL.desc',
    scoutNorthKey: 'scout.HAMMER_AND_ANVIL.north',
    scoutSouthKey: 'scout.HAMMER_AND_ANVIL.south',
    composition: {
      [UNIT_TYPES.INFANTRY]: 0.30,
      [UNIT_TYPES.CAVALRY]: 0.44,
      [UNIT_TYPES.ARCHER]: 0.26,
      [UNIT_TYPES.SIEGE_RAM]: 0.0,
    },
    behavior: {
      aggression: 0.72,
      holdChoke: 0.75,
      flankBias: 1.65,
      forwardDeploy: 0.8,
      ambushBias: 1.45,
      temperature: 0.9,
    },
  },

  KILL_ZONE: {
    id: 'KILL_ZONE',
    nameKey: 'doctrine.KILL_ZONE.name',
    descKey: 'doctrine.KILL_ZONE.desc',
    scoutNorthKey: 'scout.KILL_ZONE.north',
    scoutSouthKey: 'scout.KILL_ZONE.south',
    composition: {
      [UNIT_TYPES.ARCHER]: 0.54,
      [UNIT_TYPES.INFANTRY]: 0.34,
      [UNIT_TYPES.CAVALRY]: 0.12,
      [UNIT_TYPES.SIEGE_RAM]: 0.0,
    },
    behavior: {
      aggression: 0.3,
      holdChoke: 1.15,
      flankBias: 0.45,
      forwardDeploy: 0.3,
      ambushBias: 0.5,
      temperature: 0.7,
    },
  },

  XIANG_YU_VANGUARD: {
    id: 'XIANG_YU_VANGUARD',
    nameKey: 'doctrine.XIANG_YU_VANGUARD.name',
    descKey: 'doctrine.XIANG_YU_VANGUARD.desc',
    scoutNorthKey: 'scout.XIANG_YU_VANGUARD.north',
    scoutSouthKey: 'scout.XIANG_YU_VANGUARD.south',
    composition: {
      [UNIT_TYPES.CAVALRY]: 0.48,
      [UNIT_TYPES.INFANTRY]: 0.36,
      [UNIT_TYPES.ARCHER]: 0.16,
      [UNIT_TYPES.SIEGE_RAM]: 0.0,
    },
    behavior: {
      aggression: 1.0,
      holdChoke: 0.4,
      flankBias: 0.95,
      forwardDeploy: 1.8,
      ambushBias: 0.5,
      temperature: 0.95,
    },
  },

  DECEPTIVE_TRAP: {
    id: 'DECEPTIVE_TRAP',
    nameKey: 'doctrine.DECEPTIVE_TRAP.name',
    descKey: 'doctrine.DECEPTIVE_TRAP.desc',
    scoutNorthKey: 'scout.DECEPTIVE_TRAP.north',
    scoutSouthKey: 'scout.DECEPTIVE_TRAP.south',
    composition: {
      [UNIT_TYPES.INFANTRY]: 0.36,
      [UNIT_TYPES.ARCHER]: 0.32,
      [UNIT_TYPES.CAVALRY]: 0.32,
      [UNIT_TYPES.SIEGE_RAM]: 0.0,
    },
    behavior: {
      aggression: 0.65,
      holdChoke: 0.95,
      flankBias: 1.2,
      forwardDeploy: 0.5,
      ambushBias: 1.75,
      temperature: 1.0,
    },
  },
});

export function selectDoctrineForStage(stage, rng) {
  const pool =
    stage.allowedDoctrines && stage.allowedDoctrines.length > 0
      ? stage.allowedDoctrines
      : DOCTRINE_IDS;
  const chosenId = rng.pick(pool);
  return DOCTRINES[chosenId] || DOCTRINES.IRON_WALL;
}
