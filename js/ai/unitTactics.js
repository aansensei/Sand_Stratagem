// Shared deterministic squad tactics for both armies.
import { FACTIONS, getCounterMultiplier, UNIT_STATS, UNIT_TYPES } from '../core/constants.js';
import { targetUtility } from './commandUtility.js';
import { BRAIN_SCALE, brainScore } from '../ml/squadBrain.js';

const MEMORY = 75;
const REPLAN = 18;
const SUPPORT_REPLAN = 10;
const SUPPORT_RADIUS = 5;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lookup = (engine, id) => engine._unitById?.get(id) || (engine._unitById ? null : engine.units.find(u => u.id === id));
export const unitTarget = (u, e) => ({ kind: 'UNIT', unit: e, x: e.x, y: e.y, dist: distance(u, e) });
export function visible(engine, u, e) {
  return e && e.alive && !e.routed && !e.concealed && e.faction !== u.faction &&
    (!engine.watchMode || engine.ambushSystem.canSee(u.faction, e));
}
export function canEngage(engine, u, e) {
  if (!visible(engine, u, e)) return false;
  if ((!engine.stage.campaign || engine.watchMode) && u._unreachable?.id === e.id && engine.tick < u._unreachable.until && u._unreachable.connectivity === engine._connectivityKey) return false;
  if (UNIT_STATS[u.type].isRanged) {
    if (engine.stage.campaign && !engine.watchMode) return true;
    if (inReach(engine, u, e)) return true;
    // The flow field searches reachable firing cells instead of requiring entry into the enemy tile.
    if (engine.canUnitReach(u, e.x, e.y, u.faction === FACTIONS.CHU)) return true;
    const paths = u._firingPaths || (u._firingPaths = new Map());
    const cache = paths.get(e.id);
    if (cache && engine.tick - cache.tick < REPLAN && cache.connectivity === engine._connectivityKey) return cache.ok;
    const ok = Boolean(engine.findNextWaypoint(u.x, u.y, e.x, e.y, u.type, false, u.faction === FACTIONS.CHU, engine.getUnitEffectiveRange(u)));
    paths.set(e.id, { tick: engine.tick, connectivity: engine._connectivityKey, ok });
    return ok;
  }
  return engine.canUnitReach(u, e.x, e.y, u.faction === FACTIONS.CHU);
}
export function inReach(engine, u, e, d = distance(u, e)) {
  const stats = UNIT_STATS[u.type];
  return d <= engine.getUnitEffectiveRange(u) && d >= (stats.minRange || 0) &&
    (stats.isRanged || !engine.isMeleeBlocked(u, e));
}
export function recordThreat(engine, attacker, defender) {
  if (!attacker || !defender?.type || attacker.faction === defender.faction || attacker.id == null) return;
  defender._threatId = attacker.id;
  defender._threatTick = engine.tick;
}
function recentThreat(engine, u) {
  return engine.tick - (u._threatTick ?? -999) <= MEMORY ? lookup(engine, u._threatId) : null;
}
function flankBonus(u, e) {
  const angle = Math.atan2(u.y - e.y, u.x - e.x);
  return Number.isFinite(e.facing) ? (1 - Math.cos(angle - e.facing)) * 0.9 : 0;
}

// Local help is based on observed damage, not knowledge of unseen enemies.
export function supportTargets(engine, u) {
  const cached = u._supportCache;
  if (cached && engine.tick - cached.tick < SUPPORT_REPLAN) return cached.targets;
  const found = new Map();
  engine._forEachNearbyUnit(u.x, u.y, SUPPORT_RADIUS, ally => {
    if (ally === u || !ally.alive || ally.routed || ally.faction !== u.faction || distance(ally, u) > SUPPORT_RADIUS) return;
    const foe = recentThreat(engine, ally);
    if (!canEngage(engine, u, foe) || distance(u, foe) > Math.max(6.5, engine.getUnitEffectiveRange(u) + 1.5)) return;
    const fragile = UNIT_STATS[ally.type].isEngine || UNIT_STATS[ally.type].isRanged;
    const urgency = 2.1 + (fragile ? 1.7 : 0) + (1 - ally.hp / ally.maxHp) * 1.8 + flankBonus(u, foe);
    if (urgency > (found.get(foe.id)?.urgency ?? 0)) found.set(foe.id, { foe, urgency });
  });
  const targets = [...found.values()].sort((a, b) => b.urgency - a.urgency);
  u._supportCache = { tick: engine.tick, targets };
  return targets;
}

// Relief is bounded by the caller's role leash and by actual engagement distance.
export function reliefTarget(engine, u, allowed = () => true, continuing = null) {
  if (u.holdFire || u.withdrawal || u.isCommander || UNIT_STATS[u.type].isEngine ||
    (!continuing && engine.tick - (u.lastStrikeTick ?? -999) < 45)) return null;
  let best = null, bestScore = -Infinity;
  for (const { foe, urgency } of supportTargets(engine, u)) {
    if (!canEngage(engine, u, foe) || !allowed(foe) || ((foe._aimedBy || 0) >= 4 && foe !== continuing)) continue;
    const d = distance(u, foe);
    if (d > 6.5) continue;
    const score = urgency + targetUtility(u, foe, d) - d * .65 - (foe._aimedBy || 0) * .8 + (u._aimId === foe.id ? 1.8 : 0);
    if (foe === continuing) return foe;
    if (score > bestScore) { bestScore = score; best = foe; }
  }
  return best;
}

// Only re-score nearby opponents on a fixed tick interval. Fall back to the army
// list when no local opponent can be reached, so empty wings still advance.
export function chooseTarget(engine, u, { key = 'field', eligible = () => true, bonus = () => 0, hold = false } = {}) {
  engine._ensureConnectivity();
  const stats = UNIT_STATS[u.type];
  const threat = recentThreat(engine, u);
  const accept = (e, d) => canEngage(engine, u, e) && eligible(e, d) && (!hold || inReach(engine, u, e, d));
  const cache = u._tacticsChoice;
  const crossbowContact = (u.type === UNIT_TYPES.CAVALRY && cache?.foe?.type === UNIT_TYPES.GREAT_CROSSBOW) ||
    (u.type === UNIT_TYPES.GREAT_CROSSBOW && cache?.foe?.type === UNIT_TYPES.CAVALRY);
  const interval = crossbowContact ? 3 : REPLAN;
  if (cache && cache.key === key && engine.tick - cache.tick < interval && cache.connectivity === engine._connectivityKey &&
      cache.foe && accept(cache.foe, distance(u, cache.foe)) &&
      !(threat && threat !== cache.foe && visible(engine, u, threat) && inReach(engine, u, threat) && !inReach(engine, u, cache.foe))) return unitTarget(u, cache.foe);
  if (cache && cache.key === key && engine.tick - cache.tick < interval && cache.connectivity === engine._connectivityKey &&
      cache.threat === threat?.id && !cache.foe) return null;
  const support = new Map(supportTargets(engine, u).map(({ foe, urgency }) => [foe.id, urgency]));
  const brain = engine.brains[u.faction];
  let best = null, bestScore = -Infinity;
  const scoreEnemy = e => {
    if (!visible(engine, u, e)) return;
    const d = distance(u, e);
    if (!accept(e, d)) return;
    let score = -d * 2.2 + targetUtility(u, e, d) + bonus(e, d);
    // Cavalry must close on the nearest crossbow file rather than follow a distant ally's attacker.
    if ((u.type === UNIT_TYPES.CAVALRY && e.type === UNIT_TYPES.GREAT_CROSSBOW) ||
        (u.type === UNIT_TYPES.GREAT_CROSSBOW && e.type === UNIT_TYPES.CAVALRY)) {
      if (brain && score + BRAIN_SCALE > bestScore) score += brainScore(brain, u, e, d);
      if (score > bestScore) { best = e; bestScore = score; }
      return;
    }
    score += Math.max(-2, Math.min(4, (getCounterMultiplier(u.type, e.type, { dist: d }) - 1) * 2.6));
    score += (1 - e.hp / e.maxHp) * 1.7;
    if (inReach(engine, u, e, d)) score += 1.8;
    if (threat === e && (inReach(engine, u, e, d) || d < 3.5 || stats.isRanged)) score += 5.5;
    if (threat === e && inReach(engine, u, e, d) && cache?.foe && !inReach(engine, u, cache.foe)) score += 3;
    score += (support.get(e.id) || 0) * .8;
    score -= Math.min(5.0, Math.max(0, (e._aimedBy || 0) - (u._aimId === e.id ? 2 : 1)) * 1.35);
    if (u._aimId === e.id) score += 6.3;
    if (brain && score + BRAIN_SCALE > bestScore) score += brainScore(brain, u, e, d);
    if (score > bestScore) { best = e; bestScore = score; }
  };
  const localRadius = hold ? engine.getUnitEffectiveRange(u) : Math.max(7, engine.getUnitEffectiveRange(u) + 3);
  engine._forEachNearbyUnit(u.x, u.y, localRadius, e => {
    if (distance(u, e) <= localRadius) scoreEnemy(e);
  });
  // Keep a valid distant commitment in the comparison rather than dropping it at the local radius.
  if (cache?.foe && distance(u, cache.foe) > localRadius && !hold) scoreEnemy(cache.foe);
  if (!hold && !best) {
    const enemies = u.faction === FACTIONS.HAN ? engine._activeChu : engine._activeHan;
    for (const e of enemies) scoreEnemy(e);
  }
  u._tacticsChoice = { key, tick: engine.tick, connectivity: engine._connectivityKey, threat: threat?.id, foe: best };
  return best ? unitTarget(u, best) : null;
}

export function fieldBonus(engine, u, e) {
  const stats = UNIT_STATS[u.type];
  let score = 0;
  if (stats.isMounted && !stats.isRanged) {
    if (e.type === UNIT_TYPES.ARCHER || UNIT_STATS[e.type].isArtillery || e.type === UNIT_TYPES.SIEGE_RAM) score += 3.6;
    if (e.type === UNIT_TYPES.SPEARMEN) score -= 7.5;
  }
  if (!stats.isRanged && !stats.isMounted && !stats.isEngine &&
    (u.faction === FACTIONS.HAN ? e._threatensHanBackline : e._threatensChuBackline)) score += 3.6;
  if (stats.isRanged && UNIT_STATS[e.type].isMounted) score += 1.4;
  if (stats.isFoot && u._isOnWall === e._isOnWall) score += .8;
  if (u.faction === FACTIONS.CHU && engine.doctrine.id === 'XIANG_YU_VANGUARD' && e.type === UNIT_TYPES.SIEGE_RAM) score += 3.5;
  if (u.faction === FACTIONS.HAN && e.isCommander) score += 4.5;
  return score;
}
