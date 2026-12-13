/**
 * Terrain-Aware Influence Map & Utility-Scoring Spatial Placement Engine (aiDeployer.js).
 * Evaluates every valid defender tile with:
 *   score = w_terrain + w_chokepoint + w_elevation + w_doctrine + w_synergy - w_crowding
 * and selects positions via Top-K Softmax sampling for coherent, non-repetitive formations.
 */

import {
  FACTIONS,
  GRID_COLS,
  GRID_ROWS,
  HAN_DEPLOY_MAX_COL,
  TERRAIN,
  UNIT_TYPES,
} from '../core/constants.js';
import { topKSoftmaxSample } from '../core/rng.js';

function manhattan(c1, r1, c2, r2) {
  return Math.abs(c1 - c2) + Math.abs(r1 - r2);
}

function euclidean(c1, r1, c2, r2) {
  return Math.hypot(c1 - c2, r1 - r2);
}

/**
 * Finds the wall column(s), gates, fords, and defensive perimeter metadata.
 */
function analyzeBattlefield(stage) {
  const { grid, gates, flagPos } = stage;
  const fords = [];
  const forests = [];
  const walls = [];
  let minWallCol = GRID_COLS - 1;

  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const t = grid[r][c];
      if (t === TERRAIN.FORD) fords.push({ col: c, row: r });
      if (t === TERRAIN.FOREST) forests.push({ col: c, row: r });
      if (t === TERRAIN.WALL || t === TERRAIN.GATE) {
        walls.push({ col: c, row: r });
        if (c < minWallCol) minWallCol = c;
      }
    }
  }

  const chokepoints = [...gates.map((g) => ({ col: g.col, row: g.row, weight: 1.4 })), ...fords.map((f) => ({ col: f.col, row: f.row, weight: 1.0 }))];
  return { gates, fords, forests, walls, chokepoints, minWallCol, flagPos };
}

function isTileValidForDefender(stage, col, row, unitType, occupiedSet) {
  // Defender deploys strictly outside Han's deployment zone (col > HAN_DEPLOY_MAX_COL)
  if (col <= HAN_DEPLOY_MAX_COL || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) {
    return false;
  }
  if (stage.flagPos && col === stage.flagPos.col && row === stage.flagPos.row) {
    return false;
  }
  if (occupiedSet.has(`${col},${row}`)) return false;

  const terrain = stage.grid[row][col];
  if (terrain === TERRAIN.RIVER || terrain === TERRAIN.GATE) return false;
  if (terrain === TERRAIN.WALL) {
    return unitType === UNIT_TYPES.ARCHER;
  }
  return true;
}

/**
 * Computes the utility score for placing `unitType` at `(col, row)`.
 */
function scoreTile(col, row, unitType, stage, analysis, doctrine, placedUnits, focusFlank) {
  const terrain = stage.grid[row][col];
  const beh = doctrine.behavior;
  const isNorth = row < GRID_ROWS / 2;
  const matchesFocusFlank = (focusFlank === 'north' && isNorth) || (focusFlank === 'south' && !isNorth);

  let wTerrain = 0;
  let wChokepoint = 0;
  let wElevation = 0;
  let wDoctrine = 0;
  let wSynergy = 0;
  let wCrowding = 0;

  // Closest gate / choke distance
  let minGateDist = 99;
  for (const g of analysis.gates) {
    minGateDist = Math.min(minGateDist, euclidean(col, row, g.col, g.row));
  }
  let minChokeDist = 99;
  for (const ch of analysis.chokepoints) {
    minChokeDist = Math.min(minChokeDist, euclidean(col, row, ch.col, ch.row));
  }
  const flagDist = euclidean(col, row, analysis.flagPos.col, analysis.flagPos.row);
  const isOutsideWall = col < analysis.minWallCol;
  const isBehindWall = col > analysis.minWallCol;

  // 1. Terrain & Elevation Utility
  if (unitType === UNIT_TYPES.ARCHER) {
    if (terrain === TERRAIN.WALL) {
      wTerrain += 5.4;
      wElevation += 2.6;
    } else if (terrain === TERRAIN.HILL) {
      wTerrain += 4.2;
      wElevation += 2.2;
    } else if (terrain === TERRAIN.FOREST) {
      wTerrain += 1.6;
    } else {
      wTerrain += 0.6;
    }

    // Archers want firing lines covering gates / chokepoints (2..4 tiles away)
    if (minChokeDist >= 1.4 && minChokeDist <= 4.2) {
      wChokepoint += 3.2 - Math.abs(minChokeDist - 2.6) * 0.55;
    }
    if (isOutsideWall && terrain !== TERRAIN.HILL && terrain !== TERRAIN.FOREST) {
      wTerrain -= 2.2; // Avoid exposing archers on open plains outside walls
    }
  } else if (unitType === UNIT_TYPES.INFANTRY) {
    if (terrain === TERRAIN.PLAIN) wTerrain += 1.5;
    if (terrain === TERRAIN.HILL) wTerrain += 2.0;
    if (terrain === TERRAIN.FOREST) wTerrain += 1.3;
    if (terrain === TERRAIN.FORD) wTerrain += 1.8;

    // Infantry strongly prefer sealing gates and fords
    wChokepoint += Math.max(0, 4.4 - minChokeDist * 1.1) * beh.holdChoke;
    if (minGateDist <= 1.6) {
      wChokepoint += 2.2 * beh.holdChoke;
    }
    // Protecting the Command Flag
    if (flagDist <= 2.4) {
      wSynergy += 1.2;
    }
  } else if (unitType === UNIT_TYPES.CAVALRY) {
    if (terrain === TERRAIN.PLAIN) wTerrain += 2.6;
    if (terrain === TERRAIN.FOREST) {
      // Cavalry use forests as ambush staging edges in Hammer/Trap doctrines
      wTerrain += 1.2 + beh.ambushBias * 2.1;
    }
    if (terrain === TERRAIN.HILL) wTerrain += 1.8;
    if (terrain === TERRAIN.FORD) wTerrain -= 0.8;

    // Cavalry prefer flanks (top rows 0..2 or bottom rows 6..8)
    const edgeProximity = Math.min(row, GRID_ROWS - 1 - row);
    if (edgeProximity <= 2) {
      wDoctrine += (2.8 - edgeProximity * 0.6) * beh.flankBias;
    }
  }

  // 2. Doctrine Spatial Modifiers
  if (doctrine.id === 'XIANG_YU_VANGUARD') {
    if (isOutsideWall && (unitType === UNIT_TYPES.CAVALRY || unitType === UNIT_TYPES.INFANTRY)) {
      wDoctrine += 4.2 * beh.forwardDeploy;
      // Push closer to center-left to threaten siege rams early
      wDoctrine += Math.max(0, (analysis.minWallCol - col) * 0.9);
    }
  } else if (doctrine.id === 'IRON_WALL') {
    if (unitType === UNIT_TYPES.INFANTRY && (minGateDist <= 2.2 || terrain === TERRAIN.FORD)) {
      wDoctrine += 3.0;
    }
    if (unitType === UNIT_TYPES.CAVALRY && isBehindWall) {
      wDoctrine += 2.4; // Reserve behind the gate
    }
  } else if (doctrine.id === 'HAMMER_AND_ANVIL') {
    if (unitType === UNIT_TYPES.CAVALRY && matchesFocusFlank) {
      wDoctrine += 3.6;
      if (isOutsideWall) wDoctrine += 1.4;
    }
    if (unitType === UNIT_TYPES.INFANTRY && Math.abs(row - 4) <= 2) {
      wDoctrine += 1.6;
    }
  } else if (doctrine.id === 'KILL_ZONE') {
    if (unitType === UNIT_TYPES.ARCHER && (terrain === TERRAIN.WALL || terrain === TERRAIN.HILL)) {
      wDoctrine += 3.4;
    }
    if (unitType === UNIT_TYPES.INFANTRY && col === analysis.minWallCol - 1) {
      wDoctrine += 2.2; // Screening delay line
    }
  } else if (doctrine.id === 'DECEPTIVE_TRAP') {
    // Leave one lane light and pack ambushers directly behind the choke or in focus flank
    if (matchesFocusFlank && (isBehindWall || terrain === TERRAIN.FOREST)) {
      wDoctrine += 3.8;
    } else if (!matchesFocusFlank && isOutsideWall) {
      wDoctrine -= 1.8;
    }
  }

  // Slight flank bias so scout intelligence matches actual density
  if (matchesFocusFlank) {
    wDoctrine += 0.9;
  }

  // 3. Synergy & Crowding
  for (const ally of placedUnits) {
    const d = manhattan(col, row, ally.col, ally.row);
    // Infantry like standing directly in front of Archers (1..2 tiles west of archer)
    if (
      unitType === UNIT_TYPES.INFANTRY &&
      ally.type === UNIT_TYPES.ARCHER &&
      col < ally.col &&
      d <= 2.5
    ) {
      wSynergy += 2.4;
    }
    // Cavalry like wolf-packing loosely near 1 fellow cavalry (dist 1..2)
    if (
      unitType === UNIT_TYPES.CAVALRY &&
      ally.type === UNIT_TYPES.CAVALRY &&
      d >= 1 &&
      d <= 2
    ) {
      wSynergy += 1.1;
    }
    // Crowding penalty if stacking too tightly on same unit type or immediate neighbor
    if (d === 1) {
      wCrowding += ally.type === unitType ? 2.0 : 0.7;
    } else if (d === 2 && ally.type === unitType) {
      wCrowding += 0.55;
    }
  }

  return wTerrain + wChokepoint + wElevation + wDoctrine + wSynergy - wCrowding;
}

/**
 * Procedurally deploys the enemy Chu roster using Utility AI + Top-K Softmax.
 * Also flags Fog-of-War concealed units (in FOREST or behind WALL tiles).
 */
export function deployEnemyArmy(stage, roster, doctrine, rng) {
  const analysis = analyzeBattlefield(stage);
  const focusFlank = rng.next() < 0.5 ? 'north' : 'south';
  const occupied = new Set();
  const placements = [];

  for (let i = 0; i < roster.length; i++) {
    const unitType = roster[i];
    const candidates = [];

    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = HAN_DEPLOY_MAX_COL + 1; c < GRID_COLS; c++) {
        if (!isTileValidForDefender(stage, c, r, unitType, occupied)) continue;
        const score = scoreTile(
          c,
          r,
          unitType,
          stage,
          analysis,
          doctrine,
          placements,
          focusFlank
        );
        candidates.push({ item: { col: c, row: r }, score });
      }
    }

    if (candidates.length === 0) continue;

    const chosen = topKSoftmaxSample(
      candidates,
      rng,
      5,
      doctrine.behavior.temperature
    );

    occupied.add(`${chosen.col},${chosen.row}`);
    const terrain = stage.grid[chosen.row][chosen.col];
    const isConcealedByFog =
      terrain === TERRAIN.FOREST || chosen.col > analysis.minWallCol;

    placements.push({
      id: `chu_${i + 1}`,
      faction: FACTIONS.CHU,
      type: unitType,
      col: chosen.col,
      row: chosen.row,
      concealedInPrep: isConcealedByFog,
    });
  }

  // Determine actual dominant flank from placements so Scout Intel is always truthful
  let northWeight = 0;
  let southWeight = 0;
  for (const p of placements) {
    const w = p.type === UNIT_TYPES.CAVALRY ? 1.5 : 1.0;
    if (p.row < GRID_ROWS / 2) northWeight += w;
    else southWeight += w;
  }
  const actualFlank = northWeight >= southWeight ? 'north' : 'south';
  const scoutHintKey =
    actualFlank === 'north' ? doctrine.scoutNorthKey : doctrine.scoutSouthKey;

  return {
    placements,
    focusFlank: actualFlank,
    scoutHintKey,
    minWallCol: analysis.minWallCol,
  };
}
