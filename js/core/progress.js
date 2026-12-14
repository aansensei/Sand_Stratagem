// Story campaign progress kept in localStorage, and the rules that award the three seals of a battle.

import { FACTIONS, UNIT_TYPES } from './constants.js';
import { CAMPAIGN_STAGES } from '../data/campaign.js';

const KEY = 'sand_stratagem_campaign_v1';
const PRESERVED_RATIO = 0.6;

const fresh = () => ({ version: 1, highestUnlockedIndex: 0, records: {} });

export function loadProgress() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    if (data?.version === 1 && Number.isInteger(data.highestUnlockedIndex) && data.records && typeof data.records === 'object') return data;
  } catch {
    // Storage can be unavailable or hold damaged text.
  }
  return fresh();
}

function save(progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Private windows keep progress for the current visit only.
  }
}

export function resetProgress() {
  const progress = fresh();
  save(progress);
  return progress;
}

export const stageIndex = (id) => CAMPAIGN_STAGES.findIndex((s) => s.id === id);

export const isUnlocked = (progress, id) => {
  const index = stageIndex(id);
  return index >= 0 && index <= progress.highestUnlockedIndex;
};

export const earnedSeals = (progress, id) => progress.records[id]?.seals ?? [false, false, false];

// Each test reads the finished battle: summary, engine tallies and the choices made before it.
const SEAL_TESTS = {
  NO_ARCHER_LOSSES: ({ han }) => han.every((u) => u.type !== UNIT_TYPES.ARCHER || (u.alive && !u.routed)),
  USE_DECOY_FAST_90: ({ used, summary }) => used.has('DECOY') && summary.elapsed <= 90,
  CAVALRY_AMBUSH_WIN: ({ used, han }) => used.has('AMBUSH') && han.filter((u) => u.type === UNIT_TYPES.CAVALRY).length >= 2,
  CAPTURE_FLAG: ({ summary, engine }) =>
    summary.victoryReason === 'FLAG' &&
    (!engine.mechanics.some((m) => m.type === 'REINFORCEMENTS') || engine.tally.reinforcementTick !== null),
  NO_BESIEGE_WIN: ({ engine }) => engine.besiegeDays === 0,
  DEATH_GROUND_2: ({ han }) => han.filter((u) => u.deathGround).length >= 2,
  DEATH_GROUND_4: ({ han }) => han.filter((u) => u.deathGround).length >= 4,
  NO_SIEGE_RAM: ({ han }) => han.every((u) => u.type !== UNIT_TYPES.SIEGE_RAM),
  FAST_WIN_75: ({ summary }) => summary.elapsed <= 75,
  FAST_WIN_85: ({ summary }) => summary.elapsed <= 85,
  WIN_BEFORE_RELIEF_45: ({ engine }) => engine.tally.reinforcementTick === null,
  NO_FIRE_DEATHS_70: ({ engine, survival }) => engine.tally.fireDeaths === 0 && survival >= 0.7,
  CHU_SONGS_ROUT_2: ({ engine }) => engine.tally.songsRouts >= 2,
  DESTROY_ALL_TOWERS: ({ engine }) => engine.watchtowers.every((tw) => !tw.alive),
  CLEAR_2_CALTROPS_NO_CAV_HIT: ({ engine }) => engine.tally.caltropsCleared >= 2 && engine.tally.cavalryCaltropHits === 0,
  FLOOD_2_CHU: ({ engine }) => engine.tally.floodChuHits >= 2,
  POSITIVE_PROV_65_SURVIVAL: ({ provisionsLeft, survival }) => provisionsLeft >= 0 && survival >= 0.65,
  WEISHUI_FLOOD_3_CHU: ({ engine }) => engine.tally.floodChuHits >= 3,
  NO_SCOUTS_FAST_80: ({ scouted, summary }) => !scouted && summary.elapsed <= 80,
  ZERO_ARCHER_LOSS_TO_FLANK: ({ engine }) => engine.tally.archersLostToRelief === 0,
  AMBUSH_AND_MAX_3_LOSSES: ({ used, summary }) => used.has('AMBUSH') && summary.hanCasualties <= 3,
  CHU_SONGS_AFTER_BREACH: ({ engine }) => engine.tally.songsAfterBreach,
};

export function judgeSeals(stage, { engine, summary, scouted, provisionsLeft }) {
  if (summary.winner !== FACTIONS.HAN) return [false, false, false];
  const survival = summary.hanSurvivors / Math.max(1, summary.hanTotal);
  const context = {
    engine,
    summary,
    scouted,
    provisionsLeft,
    survival,
    han: engine.units.filter((u) => u.faction === FACTIONS.HAN),
    used: new Set(summary.stratagemInputs.map((entry) => entry.id)),
  };
  return [true, survival >= PRESERVED_RATIO, Boolean(SEAL_TESTS[stage.campaign.seal3.id]?.(context))];
}

// Stores a victory: seals accumulate across replays and the next battle opens.
export function recordVictory(progress, stage, summary, seals) {
  const index = stageIndex(stage.id);
  const previous = progress.records[stage.id];
  const survivalPct = Math.round((100 * summary.hanSurvivors) / Math.max(1, summary.hanTotal));
  progress.records[stage.id] = {
    cleared: true,
    seals: seals.map((earned, i) => earned || Boolean(previous?.seals?.[i])),
    bestElapsed: Math.min(summary.elapsed, previous?.bestElapsed ?? Infinity),
    bestSurvivalPct: Math.max(survivalPct, previous?.bestSurvivalPct ?? 0),
    plays: (previous?.plays ?? 0) + 1,
  };
  progress.highestUnlockedIndex = Math.max(progress.highestUnlockedIndex, Math.min(CAMPAIGN_STAGES.length - 1, index + 1));
  save(progress);
}
