// Which learned brain commands each side of a battle.
import { FACTIONS } from '../core/constants.js';
import { makeBrain } from './squadBrain.js';
import { COMMON_BRAIN, GENERAL_BRAINS } from './weights.js';
import { CAMPAIGN_BRAINS } from './campaignWeights.js';

// The generals picked in watch mode by side and temper. Campaign generals are named by their stage.
const WATCH_GENERALS = { HAN: { BALANCED: 'han_xin', SENSEI: 'aansensei' }, CHU: { BALANCED: 'long_ju', AGGRESSIVE: 'xiang_yu', SENSEI: 'aansensei' } };

export function generalOf(faction, stage, watchCommanders) {
  if (watchCommanders) return WATCH_GENERALS[faction]?.[watchCommanders[faction]?.temper || 'BALANCED'] || null;
  return faction === FACTIONS.CHU ? stage.campaign?.commanderKey?.split('.')[1] || null : null;
}

export function brainsFor(stage, watchCommanders) {
  // Watch mode plays the newest brains, the campaign the ones its difficulty was set with
  const generals = watchCommanders ? GENERAL_BRAINS : CAMPAIGN_BRAINS;
  const pick = (faction) => {
    const genome = generals[generalOf(faction, stage, watchCommanders)] || COMMON_BRAIN;
    return genome ? makeBrain(genome) : null;
  };
  return { [FACTIONS.HAN]: pick(FACTIONS.HAN), [FACTIONS.CHU]: pick(FACTIONS.CHU) };
}
