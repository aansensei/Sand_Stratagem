/**
 * 3 Historical Campaign Maps (14x9 tactical grid) + 1 Seeded Procedural Skirmish Generator.
 * Legend for compact ASCII map strings:
 *  '.' = PLAIN
 *  '~' = RIVER
 *  '=' = FORD
 *  'T' = FOREST
 *  '^' = HILL
 *  '#' = WALL
 *  'G' = GATE
 */

import { GRID_COLS, GRID_ROWS, TERRAIN, TERRAIN_CONFIG } from '../core/constants.js';

const CHAR_TO_TERRAIN = {
  '.': TERRAIN.PLAIN,
  '~': TERRAIN.RIVER,
  '=': TERRAIN.FORD,
  'T': TERRAIN.FOREST,
  '^': TERRAIN.HILL,
  '#': TERRAIN.WALL,
  'G': TERRAIN.GATE,
};

function parseMap(rows) {
  const grid = [];
  const gates = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    const rowStr = rows[r] || '.'.repeat(GRID_COLS);
    const rowArr = [];
    for (let c = 0; c < GRID_COLS; c++) {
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

export const STAGES = [
  {
    id: 'chencang',
    nameKey: 'stage.chencang.name',
    subtitleKey: 'stage.chencang.subtitle',
    briefKey: 'stage.chencang.brief',
    playerGold: 260,
    playerProvisions: 115,
    enemyBudget: 255,
    allowedDoctrines: ['IRON_WALL', 'KILL_ZONE', 'HAMMER_AND_ANVIL', 'DECEPTIVE_TRAP'],
    flagPos: { col: 12, row: 4 },
    mapRows: [
      '..TT....T##...',
      '.TT..^..T#....',
      '~....^...#....',
      '~........#..^.',
      '~.....T..G....',
      '~........#..^.',
      '~....^...#....',
      '.TT..^..T#....',
      '..TT....T##...',
    ],
  },
  {
    id: 'jingxing',
    nameKey: 'stage.jingxing.name',
    subtitleKey: 'stage.jingxing.subtitle',
    briefKey: 'stage.jingxing.brief',
    playerGold: 295,
    playerProvisions: 125,
    enemyBudget: 295,
    allowedDoctrines: ['HAMMER_AND_ANVIL', 'XIANG_YU_VANGUARD', 'IRON_WALL', 'KILL_ZONE'],
    flagPos: { col: 12, row: 4 },
    mapRows: [
      '~...TT~..##...',
      '~..T..~..#....',
      '~....^=..#..^.',
      '~.....~..#....',
      '~..^..~..G....',
      '~.....~..#....',
      '~....^=..#..^.',
      '~..T..~..#....',
      '~...TT~..##...',
    ],
  },
  {
    id: 'gaixia',
    nameKey: 'stage.gaixia.name',
    subtitleKey: 'stage.gaixia.subtitle',
    briefKey: 'stage.gaixia.brief',
    playerGold: 355,
    playerProvisions: 150,
    enemyBudget: 360,
    allowedDoctrines: ['XIANG_YU_VANGUARD', 'IRON_WALL', 'KILL_ZONE', 'HAMMER_AND_ANVIL', 'DECEPTIVE_TRAP'],
    flagPos: { col: 12, row: 4 },
    mapRows: [
      '.TTT...T###...',
      '.TT..^..#.....',
      '.....^..G..^..',
      '~..T....#.....',
      '~....^..#.....',
      '~..T....#.....',
      '.....^..G..^..',
      '.TT..^..#.....',
      '.TTT...T###...',
    ],
  },
  {
    id: 'skirmish',
    nameKey: 'stage.skirmish.name',
    subtitleKey: 'stage.skirmish.subtitle',
    briefKey: 'stage.skirmish.brief',
    playerGold: 310,
    playerProvisions: 135,
    enemyBudget: 315,
    allowedDoctrines: ['IRON_WALL', 'HAMMER_AND_ANVIL', 'KILL_ZONE', 'XIANG_YU_VANGUARD', 'DECEPTIVE_TRAP'],
    procedural: true,
  },
];

/**
 * Procedurally generates a balanced 14x9 Chu-Han war table map from a SeededRNG.
 */
function generateProceduralMap(rng) {
  const grid = Array.from({ length: GRID_ROWS }, () =>
    Array.from({ length: GRID_COLS }, () => TERRAIN.PLAIN)
  );

  // Fortress wall line at col 9 or 10
  const wallCol = rng.int(9, 10);
  const twoGates = rng.next() < 0.5;
  const gateRows = twoGates ? [2, 6] : [rng.int(3, 5)];

  for (let r = 0; r < GRID_ROWS; r++) {
    if (gateRows.includes(r)) {
      grid[r][wallCol] = TERRAIN.GATE;
    } else {
      grid[r][wallCol] = TERRAIN.WALL;
    }
  }
  // Corner bastions
  if (wallCol + 1 < GRID_COLS) {
    grid[0][wallCol + 1] = TERRAIN.WALL;
    grid[GRID_ROWS - 1][wallCol + 1] = TERRAIN.WALL;
  }

  // Optional back-to-the-river western edge on col 0
  if (rng.next() < 0.72) {
    const startR = rng.int(0, 2);
    const endR = rng.int(6, 8);
    for (let r = startR; r <= endR; r++) {
      grid[r][0] = TERRAIN.RIVER;
    }
  }

  // Optional mid-field stream with 2 fords
  if (rng.next() < 0.45) {
    const riverCol = rng.int(6, 7);
    const ford1 = rng.int(1, 3);
    const ford2 = rng.int(5, 7);
    for (let r = 0; r < GRID_ROWS; r++) {
      grid[r][riverCol] = r === ford1 || r === ford2 ? TERRAIN.FORD : TERRAIN.RIVER;
    }
  }

  // Scatter flanking forests (top & bottom bands)
  const forestCount = rng.int(8, 13);
  for (let i = 0; i < forestCount; i++) {
    const c = rng.int(1, wallCol - 1);
    const r = rng.next() < 0.5 ? rng.int(0, 2) : rng.int(6, 8);
    if (grid[r][c] === TERRAIN.PLAIN) {
      grid[r][c] = TERRAIN.FOREST;
    }
  }

  // Scatter high ground hills
  const hillCount = rng.int(5, 8);
  for (let i = 0; i < hillCount; i++) {
    const c = rng.int(2, GRID_COLS - 2);
    const r = rng.int(1, GRID_ROWS - 2);
    if (grid[r][c] === TERRAIN.PLAIN && !(c === GRID_COLS - 2 && r === 4)) {
      grid[r][c] = TERRAIN.HILL;
    }
  }

  const gates = gateRows.map((r) => ({
    col: wallCol,
    row: r,
    maxHp: TERRAIN_CONFIG[TERRAIN.GATE].baseHp,
    hp: TERRAIN_CONFIG[TERRAIN.GATE].baseHp,
    breached: false,
  }));

  const flagPos = { col: Math.min(GRID_COLS - 2, wallCol + 2), row: 4 };
  grid[flagPos.row][flagPos.col] = TERRAIN.PLAIN;

  return { grid, gates, flagPos };
}

/**
 * Instantiates a fresh stage state (cloned grid, gates, and flag position) for a given Battle Seed.
 */
export function buildStageInstance(stageId, rng) {
  const stageDef = STAGES.find((s) => s.id === stageId) || STAGES[0];
  let grid;
  let gates;
  let flagPos;

  if (stageDef.procedural) {
    const generated = generateProceduralMap(rng.fork('map'));
    grid = generated.grid;
    gates = generated.gates;
    flagPos = generated.flagPos;
  } else {
    const parsed = parseMap(stageDef.mapRows);
    grid = parsed.grid;
    gates = parsed.gates;
    flagPos = { ...stageDef.flagPos };
  }

  return {
    ...stageDef,
    grid,
    gates,
    flagPos,
  };
}

export function getStageById(stageId) {
  return STAGES.find((s) => s.id === stageId) || STAGES[0];
}
