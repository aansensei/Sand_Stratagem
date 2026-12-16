// A small neural network that adds its opinion to how good each foe looks, plus how close a shooter lets melee come.
// The weights are learned offline by train.mjs.
import { UNIT_STATS } from '../core/constants.js';

export const BRAIN_INPUTS = ['hurt', 'crowd', 'shooter', 'engine', 'rider', 'attacker', 'distance', 'wavering', 'selfShooter', 'selfRider', 'selfHurt'];
const INPUTS = BRAIN_INPUTS.length;
const HIDDEN = 8;
const OUTPUT_AT = (INPUTS + 1) * HIDDEN;
const NET_SIZE = OUTPUT_AT + HIDDEN + 1;
// The network raises or lowers the hand written score of a foe by at most this much
export const BRAIN_SCALE = 8;

// A genome is the network weights followed by the two kiting distances, foot shooters then horse archers
export const BRAIN_LIMITS = [...Array(NET_SIZE).fill([-4, 4]), [0, 2.6], [1.2, 3]];

// Hidden weights start random and output weights at zero, so an untrained brain plays exactly like the hand written rules
export function startGenome(gauss) {
  return [...Array.from({ length: OUTPUT_AT }, () => gauss() * 0.7), ...Array(HIDDEN + 1).fill(0), 1.65, 2.1];
}

export function makeBrain(genome) {
  const v = BRAIN_LIMITS.map(([lo, hi], i) => Math.max(lo, Math.min(hi, genome[i] ?? 0)));
  return { net: Float64Array.from(v.slice(0, NET_SIZE)), footKite: v[NET_SIZE], horseKite: v[NET_SIZE + 1] };
}

const input = new Float64Array(INPUTS);

export function brainScore(brain, u, e, dist) {
  const self = UNIT_STATS[u.type];
  const foe = UNIT_STATS[e.type];
  input[0] = 1 - e.hp / e.maxHp;
  input[1] = Math.min(3, (e._aimedBy || 0) - (u._aimId === e.id ? 1 : 0)) / 3;
  input[2] = foe.isRanged ? 1 : 0;
  input[3] = foe.isEngine || foe.isArtillery ? 1 : 0;
  input[4] = foe.isMounted ? 1 : 0;
  input[5] = e._aimId === u.id ? 1 : 0;
  input[6] = Math.min(1, dist / 8);
  input[7] = e.wavering ? 1 : 0;
  input[8] = self.isRanged ? 1 : 0;
  input[9] = self.isMounted ? 1 : 0;
  input[10] = 1 - u.hp / u.maxHp;

  const net = brain.net;
  let out = net[NET_SIZE - 1];
  for (let h = 0, at = 0; h < HIDDEN; h++, at += INPUTS + 1) {
    let sum = net[at + INPUTS];
    for (let i = 0; i < INPUTS; i++) sum += net[at + i] * input[i];
    out += net[OUTPUT_AT + h] * Math.tanh(sum);
  }
  return BRAIN_SCALE * Math.tanh(out);
}
