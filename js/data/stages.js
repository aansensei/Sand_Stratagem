// Campaign maps and seeded procedural 24x14 fortress generator.
// Legend for compact ASCII map strings:
//  '.' = PLAIN
//  '~' = RIVER
//  '=' = FORD
//  'T' = FOREST
//  '^' = HILL
//  '#' = WALL
//  'G' = GATE

import { GRID_COLS, GRID_ROWS, HAN_DEPLOY_MAX_COL, TERRAIN, TERRAIN_CONFIG } from '../core/constants.js';
import { CAMPAIGN_STAGES } from './campaign.js';

const CHAR_TO_TERRAIN = {
  '.': TERRAIN.PLAIN,
  '~': TERRAIN.RIVER,
  '=': TERRAIN.FORD,
  'T': TERRAIN.FOREST,
  '^': TERRAIN.HILL,
  '#': TERRAIN.WALL,
  'G': TERRAIN.GATE,
  'M': TERRAIN.MOAT,
  'S': TERRAIN.STAIRS,
  'R': TERRAIN.RUBBLE,
};

function parseMap(rows, cols = GRID_COLS, rowCount = GRID_ROWS) {
  const grid = [];
  const gates = [];
  for (let r = 0; r < rowCount; r++) {
    const rowStr = rows[r] || '.'.repeat(cols);
    const rowArr = [];
    for (let c = 0; c < cols; c++) {
      const ch = rowStr[c] || '.';
      const terrain = CHAR_TO_TERRAIN[ch] || TERRAIN.PLAIN;
      rowArr.push(terrain);
      if (terrain === TERRAIN.GATE) {
        gates.push({
          col: c,
          row: r,
          maxHp: TERRAIN_CONFIG[TERRAIN.GATE].baseHp,
          hp: TERRAIN_CONFIG[TERRAIN.GATE].baseHp,
          breached: false,
        });
      }
    }
    grid.push(rowArr);
  }
  return { grid, gates };
}

function mapLegacyCol(c) {
  if (c <= 0) return 0;
  if (c <= 5) return 1 + Math.round(((c - 1) * (HAN_DEPLOY_MAX_COL - 1)) / 4);
  if (c <= 8) return HAN_DEPLOY_MAX_COL + 1 + Math.round(((c - 6) * 4) / 2);
  return 14 + Math.round(((c - 9) * (GRID_COLS - 1 - 14)) / 4);
}

function mapLegacyRow(r) {
  return Math.round((r * (GRID_ROWS - 1)) / 8);
}

function scaleLegacyStage(stageDef) {
  const srcCols = stageDef.mapRows[0].length;
  const srcRows = stageDef.mapRows.length;
  const { grid: srcGrid } = parseMap(stageDef.mapRows, srcCols, srcRows);

  const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(TERRAIN.PLAIN));
  const colToSrc = new Map();
  for (let c = 0; c < srcCols; c++) colToSrc.set(mapLegacyCol(c), c);
  const rowToSrc = new Map();
  for (let r = 0; r < srcRows; r++) rowToSrc.set(mapLegacyRow(r), r);

  const colStrips = Array.from({ length: GRID_COLS }, () => Array(srcRows).fill(TERRAIN.PLAIN));
  for (let c = 0; c < GRID_COLS; c++) {
    if (colToSrc.has(c)) {
      const sc = colToSrc.get(c);
      for (let sr = 0; sr < srcRows; sr++) colStrips[c][sr] = srcGrid[sr][sc];
    } else {
      let leftC = c - 1;
      while (leftC >= 0 && !colToSrc.has(leftC)) leftC--;
      let rightC = c + 1;
      while (rightC < GRID_COLS && !colToSrc.has(rightC)) rightC++;
      if (leftC >= 0 && rightC < GRID_COLS) {
        const sl = colToSrc.get(leftC);
        const srIdx = colToSrc.get(rightC);
        for (let sr = 0; sr < srcRows; sr++) {
          const tl = srcGrid[sr][sl];
          const tr = srcGrid[sr][srIdx];
          if (tl === TERRAIN.RIVER && tr === TERRAIN.RIVER) colStrips[c][sr] = TERRAIN.RIVER;
          else if ((tl === TERRAIN.RIVER || tl === TERRAIN.FORD) && (tr === TERRAIN.RIVER || tr === TERRAIN.FORD)) {
            colStrips[c][sr] = TERRAIN.FORD;
          } else if (tl === TERRAIN.WALL && tr === TERRAIN.WALL) colStrips[c][sr] = TERRAIN.WALL;
          else if (tl === TERRAIN.FOREST && tr === TERRAIN.FOREST) colStrips[c][sr] = TERRAIN.FOREST;
        }
      }
    }
  }

  for (let r = 0; r < GRID_ROWS; r++) {
    if (rowToSrc.has(r)) {
      const sr = rowToSrc.get(r);
      for (let c = 0; c < GRID_COLS; c++) grid[r][c] = colStrips[c][sr];
    } else {
      let upR = r - 1;
      while (upR >= 0 && !rowToSrc.has(upR)) upR--;
      let downR = r + 1;
      while (downR < GRID_ROWS && !rowToSrc.has(downR)) downR++;
      if (upR >= 0 && downR < GRID_ROWS) {
        const su = rowToSrc.get(upR);
        const sd = rowToSrc.get(downR);
        for (let c = 0; c < GRID_COLS; c++) {
          const tu = colStrips[c][su];
          const td = colStrips[c][sd];
          if ((tu === TERRAIN.WALL || tu === TERRAIN.GATE) && (td === TERRAIN.WALL || td === TERRAIN.GATE)) {
            grid[r][c] = TERRAIN.WALL;
          } else if ((tu === TERRAIN.RIVER || tu === TERRAIN.FORD) && (td === TERRAIN.RIVER || td === TERRAIN.FORD)) {
            grid[r][c] = TERRAIN.RIVER;
          } else if (tu === TERRAIN.FOREST && td === TERRAIN.FOREST) {
            grid[r][c] = TERRAIN.FOREST;
          }
        }
      }
    }
  }

  const order = stageDef.campaign?.order || 0;
  const isFinale = order === 5 || order === 10 || order === 15 || order === 20 || order === 24;
  if (isFinale) {
    for (let r = 3; r <= 10; r++) {
      if (grid[r][19] === TERRAIN.PLAIN || grid[r][19] === TERRAIN.HILL) {
        grid[r][19] = r === 6 ? TERRAIN.GATE : TERRAIN.WALL;
      }
    }
    grid[3][20] = TERRAIN.WALL;
    grid[10][20] = TERRAIN.WALL;
  }

  // Place stairs behind outer walls so defenders move between courtyard and parapet
  for (let r = 1; r < GRID_ROWS - 1; r += 4) {
    for (let c = 10; c < GRID_COLS - 2; c++) {
      if (grid[r][c] === TERRAIN.WALL && grid[r][c + 1] === TERRAIN.PLAIN) {
        grid[r][c + 1] = TERRAIN.STAIRS;
      }
    }
  }

  // Add moat strips in front of outer walls on major fortresses
  if (isFinale) {
    for (let r = 1; r < GRID_ROWS - 1; r++) {
      if (grid[r][14] === TERRAIN.WALL && grid[r][13] === TERRAIN.PLAIN) {
        grid[r][13] = TERRAIN.MOAT;
      }
    }
  }

  const gates = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      if (grid[r][c] === TERRAIN.GATE) {
        gates.push({
          col: c,
          row: r,
          maxHp: TERRAIN_CONFIG[TERRAIN.GATE].baseHp,
          hp: TERRAIN_CONFIG[TERRAIN.GATE].baseHp,
          breached: false,
        });
      }
    }
  }

  const flagPos = {
    col: Math.min(GRID_COLS - 2, mapLegacyCol(stageDef.flagPos.col)),
    row: mapLegacyRow(stageDef.flagPos.row),
  };
  grid[flagPos.row][flagPos.col] = TERRAIN.PLAIN;

  const scaleMechanics = (stageDef.campaign?.mechanics || []).map((m) => {
    if (m.type === 'REINFORCEMENTS') {
      return {
        ...m,
        spawns: m.spawns.map((sp) => ({
          ...sp,
          col: Math.min(GRID_COLS - 1, mapLegacyCol(sp.col)),
          row: mapLegacyRow(sp.row),
        })),
      };
    }
    if (m.type === 'FIRE_ZONE') {
      return {
        ...m,
        tiles: m.tiles.map((t) => ({ col: mapLegacyCol(t.col), row: mapLegacyRow(t.row) })),
      };
    }
    if (m.type === 'WATCHTOWER') {
      return {
        ...m,
        towers: m.towers.map((tw) => ({
          ...tw,
          col: mapLegacyCol(tw.col),
          row: mapLegacyRow(tw.row),
          revealRadius: (tw.revealRadius || 4.0) * 1.4,
        })),
      };
    }
    if (m.type === 'CALTROPS') {
      return {
        ...m,
        tiles: m.tiles.map((t) => ({ col: mapLegacyCol(t.col), row: mapLegacyRow(t.row) })),
      };
    }
    if (m.type === 'FLOOD_SLUICE') {
      const mappedLane = [];
      const seen = new Set();
      for (const lt of m.laneTiles) {
        const mc = Math.max(HAN_DEPLOY_MAX_COL + 1, mapLegacyCol(lt.col));
        const mr = mapLegacyRow(lt.row);
        for (const [dc, dr] of [[0, 0], [1, 0], [0, 1]]) {
          const nc = Math.min(13, mc + dc);
          const nr = Math.min(GRID_ROWS - 2, mr + dr);
          const key = `${nc},${nr}`;
          if (!seen.has(key) && grid[nr][nc] !== TERRAIN.WALL && grid[nr][nc] !== TERRAIN.GATE) {
            seen.add(key);
            mappedLane.push({ col: nc, row: nr });
          }
        }
      }
      return {
        ...m,
        sluicePos: { col: mapLegacyCol(m.sluicePos.col), row: mapLegacyRow(m.sluicePos.row) },
        laneTiles: mappedLane,
      };
    }
    return { ...m };
  });

  const playerGold = isFinale ? 2620 : Math.max(1050, Math.round(stageDef.playerGold * 3.7));
  const playerProvisions = isFinale ? 1120 : Math.max(440, Math.round(stageDef.playerProvisions * 3.7));
  const enemyBudget = isFinale ? 2600 : Math.max(1020, Math.round(stageDef.enemyBudget * 3.7));

  return {
    ...stageDef,
    playerGold,
    playerProvisions,
    enemyBudget,
    campaign: stageDef.campaign ? { ...stageDef.campaign, mechanics: scaleMechanics } : undefined,
    grid,
    gates,
    flagPos,
  };
}

export const STAGES = [
  ...CAMPAIGN_STAGES,
  {
    id: 'skirmish',
    nameKey: 'stage.skirmish.name',
    subtitleKey: 'stage.skirmish.subtitle',
    briefKey: 'stage.skirmish.brief',
    playerGold: 1200,
    playerProvisions: 520,
    enemyBudget: 1220,
    allowedDoctrines: ['IRON_WALL', 'HAMMER_AND_ANVIL', 'KILL_ZONE', 'XIANG_YU_VANGUARD', 'DECEPTIVE_TRAP'],
    procedural: true,
  },
];

// Procedurally generates a balanced 24x14 fortress war table map from a SeededRNG.
function generateProceduralMap(rng) {
  const grid = Array.from({ length: GRID_ROWS }, () =>
    Array.from({ length: GRID_COLS }, () => TERRAIN.PLAIN)
  );

  // Outer curtain wall with 2 or 3 gates, stairs behind wall, and optional moat
  const outerCol = rng.int(14, 15);
  const outerGates = rng.next() < 0.5 ? [3, 10] : [2, 7, 11];
  const hasMoat = rng.next() < 0.6;
  for (let r = 0; r < GRID_ROWS; r++) {
    grid[r][outerCol] = outerGates.includes(r) ? TERRAIN.GATE : TERRAIN.WALL;
    if (hasMoat && !outerGates.includes(r) && r > 0 && r < GRID_ROWS - 1) {
      grid[r][outerCol - 1] = TERRAIN.MOAT;
    }
    if ((r === 1 || r === 5 || r === 9 || r === 12) && !outerGates.includes(r)) {
      grid[r][outerCol + 1] = TERRAIN.STAIRS;
    }
  }
  grid[0][outerCol + 1] = TERRAIN.WALL;
  grid[GRID_ROWS - 1][outerCol + 1] = TERRAIN.WALL;

  // Inner keep enclosing the command flag
  const keepCol = rng.int(19, 20);
  const keepTop = 3;
  const keepBottom = 10;
  const keepGates = rng.next() < 0.5 ? [6] : [5, 8];
  for (let r = keepTop; r <= keepBottom; r++) {
    grid[r][keepCol] = keepGates.includes(r) ? TERRAIN.GATE : TERRAIN.WALL;
  }
  for (let c = keepCol; c <= GRID_COLS - 2; c++) {
    grid[keepTop][c] = TERRAIN.WALL;
    grid[keepBottom][c] = TERRAIN.WALL;
  }
  for (let r = keepTop; r <= keepBottom; r++) {
    grid[r][GRID_COLS - 2] = TERRAIN.WALL;
  }

  // Optional western river edge on col 0
  if (rng.next() < 0.65) {
    const startR = rng.int(0, 2);
    const endR = rng.int(11, 13);
    for (let r = startR; r <= endR; r++) {
      grid[r][0] = TERRAIN.RIVER;
    }
  }

  // Optional mid-field river with 3 fords
  if (rng.next() < 0.55) {
    const riverCol = rng.int(10, 11);
    const fords = new Set([rng.int(2, 4), rng.int(6, 8), rng.int(10, 12)]);
    for (let r = 0; r < GRID_ROWS; r++) {
      grid[r][riverCol] = fords.has(r) ? TERRAIN.FORD : TERRAIN.RIVER;
    }
  }

  // Flanking woods
  const forestCount = rng.int(16, 26);
  for (let i = 0; i < forestCount; i++) {
    const c = rng.int(1, outerCol - 2);
    const r = rng.next() < 0.5 ? rng.int(0, 3) : rng.int(10, 13);
    if (grid[r][c] === TERRAIN.PLAIN) {
      grid[r][c] = TERRAIN.FOREST;
    }
  }

  // Elevated hills
  const hillCount = rng.int(10, 16);
  for (let i = 0; i < hillCount; i++) {
    const c = rng.int(2, keepCol - 1);
    const r = rng.int(1, GRID_ROWS - 2);
    if (grid[r][c] === TERRAIN.PLAIN) {
      grid[r][c] = TERRAIN.HILL;
    }
  }

  // Place stairs behind outer walls so defenders move between courtyard and parapet
  for (let r = 1; r < GRID_ROWS - 1; r += 4) {
    for (let c = 10; c < GRID_COLS - 2; c++) {
      if (grid[r][c] === TERRAIN.WALL && grid[r][c + 1] === TERRAIN.PLAIN) {
        grid[r][c + 1] = TERRAIN.STAIRS;
      }
    }
  }

  // Add moat strips in front of outer walls on half of generated fortresses
  if (rng.next() < 0.55) {
    for (let r = 1; r < GRID_ROWS - 1; r++) {
      if (grid[r][outerCol] === TERRAIN.WALL && grid[r][outerCol - 1] === TERRAIN.PLAIN) {
        grid[r][outerCol - 1] = TERRAIN.MOAT;
      }
    }
  }

  const gates = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      if (grid[r][c] === TERRAIN.GATE) {
        gates.push({
          col: c,
          row: r,
          maxHp: TERRAIN_CONFIG[TERRAIN.GATE].baseHp,
          hp: TERRAIN_CONFIG[TERRAIN.GATE].baseHp,
          breached: false,
        });
      }
    }
  }

  const flagPos = { col: Math.min(GRID_COLS - 3, keepCol + 2), row: 6 };
  grid[flagPos.row][flagPos.col] = TERRAIN.PLAIN;

  return { grid, gates, flagPos };
}

// Instantiates a fresh stage state (cloned grid, gates, and flag position) for a given Battle Seed.
export function buildStageInstance(stageId, rng) {
  const stageDef = STAGES.find((s) => s.id === stageId) || STAGES[0];
  if (stageDef.procedural) {
    const generated = generateProceduralMap(rng.fork('map'));
    return {
      ...stageDef,
      grid: generated.grid,
      gates: generated.gates,
      flagPos: generated.flagPos,
    };
  }

  if (stageDef.mapRows && stageDef.mapRows.length !== GRID_ROWS) {
    return scaleLegacyStage(stageDef);
  }

  const parsed = parseMap(stageDef.mapRows);
  return {
    ...stageDef,
    grid: parsed.grid,
    gates: parsed.gates,
    flagPos: { ...stageDef.flagPos },
  };
}

export function getStageById(stageId) {
  return STAGES.find((s) => s.id === stageId) || STAGES[0];
}
