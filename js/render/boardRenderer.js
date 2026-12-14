// War table renderer: projects the 14x9 grid onto the view (turned a quarter in tall views),
// paints the static landscape from the stage map, and draws the live gate, flag and markers.

import { GRID_COLS, GRID_ROWS, HAN_DEPLOY_MAX_COL, TERRAIN } from '../core/constants.js';
import {
  CHU,
  GOLD,
  HAN,
  INK,
  OCHRE,
  PAPER,
  between,
  brush,
  gate,
  hill,
  oval,
  paper,
  peak,
  pine,
  rampart,
  rand,
  reseed,
  river,
  rock,
  tent,
  tower,
  tuft,
  vignette,
  wash,
} from './ink.js';
import { makeSprite } from './figures.js';

export function createProjection(width, height) {
  const narrow = Math.min(width, height) < 520;
  const margin = narrow ? { x: 4, top: 8, bottom: 8 } : { x: 20, top: Math.min(96, height * 0.12), bottom: 28 };
  const usableH = height - margin.top - margin.bottom;
  const fit = (across, down) => Math.min((width - margin.x * 2) / across, usableH / down);
  const portrait = fit(GRID_ROWS, GRID_COLS) > fit(GRID_COLS, GRID_ROWS) * 1.04;
  const across = portrait ? GRID_ROWS : GRID_COLS;
  const down = portrait ? GRID_COLS : GRID_ROWS;
  const c = Math.max(8, fit(across, down));
  const ox = (width - c * across) / 2;
  const oy = margin.top + (usableH - c * down) / 2;

  const point = (x, y) => (portrait ? [ox + y * c, oy + (GRID_COLS - x) * c] : [ox + x * c, oy + y * c]);
  const toGrid = (px, py) =>
    portrait ? { x: GRID_COLS - (py - oy) / c, y: (px - ox) / c } : { x: (px - ox) / c, y: (py - oy) / c };
  const cellAt = (px, py) => {
    const { x, y } = toGrid(px, py);
    const col = Math.floor(x);
    const row = Math.floor(y);
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return null;
    return { col, row, x, y };
  };

  return {
    width,
    height,
    portrait,
    compact: narrow,
    c,
    point,
    toGrid,
    cellAt,
    center: (col, row) => point(col + 0.5, row + 0.5),
    // Horizontal screen component of a grid heading, used to mirror figures.
    screenX: (angle) => (portrait ? Math.sin(angle) : Math.cos(angle)),
    corners: (c0, r0, c1, r1) => [point(c0, r0), point(c1, r0), point(c1, r1), point(c0, r1)],
  };
}

const isWallish = (grid, col, row) => grid[row]?.[col] === TERRAIN.WALL;

// Orders wall cells into polylines so each stretch of rampart is one continuous stroke.
function wallChains(grid) {
  const key = (col, row) => `${col},${row}`;
  const cells = new Map();
  grid.forEach((line, row) => line.forEach((terrain, col) => terrain === TERRAIN.WALL && cells.set(key(col, row), { col, row, links: [] })));

  const link = (a, b) => {
    a.links.push(b);
    b.links.push(a);
  };
  for (const cell of cells.values()) {
    const { col, row } = cell;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const next = cells.get(key(col + dx, row + dy));
      if (next) link(cell, next);
    }
    for (const dx of [1, -1]) {
      const next = cells.get(key(col + dx, row + 1));
      if (next && !isWallish(grid, col + dx, row) && !isWallish(grid, col, row + 1)) link(cell, next);
    }
  }

  const used = new Set();
  const edge = (a, b) => [key(a.col, a.row), key(b.col, b.row)].sort().join('|');
  const walk = (start) => {
    const chain = [start];
    let current = start;
    for (;;) {
      const next = current.links.find((n) => !used.has(edge(current, n)));
      if (!next) return chain;
      used.add(edge(current, next));
      chain.push(next);
      current = next;
    }
  };

  const chains = [];
  const ordered = [...cells.values()].sort((a, b) => a.links.length - b.links.length);
  for (const cell of ordered) {
    if (!cell.links.length) chains.push([cell]);
    while (cell.links.some((n) => !used.has(edge(cell, n)))) chains.push(walk(cell));
  }
  return chains;
}

// Chain ends reach toward an adjacent gate or the map edge; free ends receive a watchtower.
function rampartPath(grid, chain) {
  const points = chain.map(({ col, row }) => [col + 0.5, row + 0.5]);
  const towers = [];
  const reach = (cell, index) => {
    const { col, row } = cell;
    const gateSide = [[0, -1], [0, 1], [-1, 0], [1, 0]].find(([dx, dy]) => grid[row + dy]?.[col + dx] === TERRAIN.GATE);
    let extension = null;
    if (gateSide) extension = [col + 0.5 + gateSide[0] * 0.55, row + 0.5 + gateSide[1] * 0.55];
    else if (row === 0 && chain.length > 1 && chain[index === 0 ? 1 : chain.length - 2].row !== row) extension = [col + 0.5, -0.1];
    else if (row === GRID_ROWS - 1 && chain.length > 1 && chain[index === 0 ? 1 : chain.length - 2].row !== row) extension = [col + 0.5, GRID_ROWS + 0.1];
    else if (chain[index].links.length === 1) towers.push({ col, row });
    if (extension) index === 0 ? points.unshift(extension) : points.push(extension);
  };
  const first = chain[0];
  const last = chain[chain.length - 1];
  reach(last, chain.length - 1);
  if (chain.length > 1) reach(first, 0);
  if (points.length === 1) points.push([points[0][0] + 0.01, points[0][1] + 0.4]);
  return { points, towers };
}

// Groups touching water cells and traces one spine through each body of water.
function waterSpines(grid) {
  const wet = (col, row) => grid[row]?.[col] === TERRAIN.RIVER || grid[row]?.[col] === TERRAIN.FORD;
  const seen = new Set();
  const spines = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (!wet(col, row) || seen.has(`${col},${row}`)) continue;
      const body = [];
      const queue = [[col, row]];
      seen.add(`${col},${row}`);
      while (queue.length) {
        const [x, y] = queue.pop();
        body.push([x, y]);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const nx = x + dx;
            const ny = y + dy;
            if (wet(nx, ny) && !seen.has(`${nx},${ny}`)) {
              seen.add(`${nx},${ny}`);
              queue.push([nx, ny]);
            }
          }
        }
      }
      const xs = body.map((p) => p[0]);
      const ys = body.map((p) => p[1]);
      const tall = Math.max(...ys) - Math.min(...ys) >= Math.max(...xs) - Math.min(...xs);
      const main = tall ? 1 : 0;
      const cross = tall ? 0 : 1;
      const from = Math.min(...body.map((p) => p[main]));
      const to = Math.max(...body.map((p) => p[main]));
      const spine = [];
      for (let k = from; k <= to; k++) {
        const slice = body.filter((p) => p[main] === k);
        if (!slice.length) continue;
        const mean = slice.reduce((sum, p) => sum + p[cross], 0) / slice.length + 0.5 + between(-0.12, 0.12);
        spine.push(tall ? [mean, k + 0.5] : [k + 0.5, mean]);
      }
      const extend = (point, delta) => (tall ? [point[0] + between(-0.15, 0.15), point[1] + delta] : [point[0] + delta, point[1] + between(-0.15, 0.15)]);
      spine.unshift(extend(spine[0], -0.62));
      spine.push(extend(spine[spine.length - 1], 0.62));
      spines.push(spine);
    }
  }
  return spines;
}

// Paints everything that never changes during a battle.
export function paintTerrain(g, stage, proj, key) {
  const { width: w, height: h, c, portrait, compact } = proj;
  const { grid } = stage;
  const towardHan = portrait ? [0, 1] : [-1, 0];
  const top = Math.min(proj.point(0, 0)[1], proj.point(GRID_COLS, 0)[1]);

  reseed(key, 'paper');
  paper(g, w, h);

  reseed(key, 'zones');
  const firstWall = Math.min(GRID_COLS - 3, ...stage.gates.map((gt) => gt.col));
  wash(g, proj.corners(0, 0.05, HAN_DEPLOY_MAX_COL + 1, GRID_ROWS - 0.05), HAN, 0.1, 6, 0.08);
  wash(g, proj.corners(firstWall + 0.6, 0.1, GRID_COLS, GRID_ROWS - 0.1), OCHRE, 0.24, 8, 0.1);
  for (let i = 0; i < 26; i++) {
    const [x, y] = proj.point(between(0.5, GRID_COLS - 0.5), between(0.5, GRID_ROWS - 0.5));
    wash(g, oval(x, y, c * between(0.5, 1.5), c * between(0.25, 0.7)), i % 2 ? OCHRE : '122,126,92', between(0.05, 0.12), 6, 0.6);
  }

  if (!compact && top > 48) {
    reseed(key, 'peaks');
    peak(g, w * 0.34, top + c * 0.1, c * 3.4, c * 0.9, 0.26);
    peak(g, w * 0.66, top + c * 0.06, c * 3.2, c * 0.85, 0.24);
    peak(g, w * 0.14, top + c * 0.3, c * 4.4, c * 1.4, 0.46);
    peak(g, w * 0.87, top + c * 0.34, c * 4.8, c * 1.55, 0.5);
    wash(g, oval(w / 2, top + c * 0.16, w * 0.55, c * 0.4), '238,230,210', 0.92, 10, 0.3);
  }

  reseed(key, 'grass');
  for (let i = 0; i < 90; i++) {
    const [x, y] = proj.point(rand() * GRID_COLS, rand() * GRID_ROWS);
    tuft(g, x, y, c * 0.2);
  }
  for (let i = 0; i < 14; i++) {
    const col = Math.floor(rand() * GRID_COLS);
    const row = Math.floor(rand() * GRID_ROWS);
    if (grid[row][col] !== TERRAIN.PLAIN) continue;
    const [x, y] = proj.center(col, row);
    rock(g, x + between(-0.4, 0.4) * c, y + between(0.2, 0.45) * c, c * between(0.12, 0.22));
  }

  reseed(key, 'water');
  for (const spine of waterSpines(grid)) river(g, spine.map(([x, y]) => proj.point(x, y)), c, towardHan);
  grid.forEach((line, row) =>
    line.forEach((terrain, col) => {
      if (terrain !== TERRAIN.FORD) return;
      reseed(key, 'ford', col, row);
      const [x, y] = proj.center(col, row);
      wash(g, oval(x, y, c * 0.52, c * 0.34), '206,190,156', 0.82, 8, 0.4);
      for (let i = 0; i < 4; i++) {
        const step = (i - 1.5) * c * 0.3;
        const [sx, sy] = portrait ? [x + between(-0.08, 0.08) * c, y - step] : [x + step, y + between(-0.08, 0.08) * c];
        rock(g, sx, sy + c * 0.08, c * between(0.2, 0.28));
      }
    })
  );

  // Faint corner ticks mark the cells without boxing them in.
  g.strokeStyle = `rgba(${INK},0.16)`;
  g.lineWidth = 1;
  g.beginPath();
  for (let col = 0; col <= GRID_COLS; col++) {
    for (let row = 0; row <= GRID_ROWS; row++) {
      const [x, y] = proj.point(col, row);
      g.moveTo(x - 3, y);
      g.lineTo(x + 3, y);
      g.moveTo(x, y - 3);
      g.lineTo(x, y + 3);
    }
  }
  g.stroke();

  const towers = [];
  reseed(key, 'walls');
  for (const chain of wallChains(grid)) {
    const path = rampartPath(grid, chain);
    towers.push(...path.towers);
    rampart(g, path.points.map(([x, y]) => proj.point(x, y)), c, towardHan);
  }

  const cover = [];
  grid.forEach((line, row) =>
    line.forEach((terrain, col) => {
      if (terrain === TERRAIN.FOREST || terrain === TERRAIN.HILL) cover.push({ terrain, col, row });
    })
  );
  cover.push(...towers.map(({ col, row }) => ({ terrain: 'TOWER', col, row })));
  cover.sort((a, b) => proj.center(a.col, a.row)[1] - proj.center(b.col, b.row)[1]);

  for (const { terrain, col, row } of cover) {
    reseed(key, terrain, col, row);
    const [x, y] = proj.center(col, row);
    if (terrain === TERRAIN.HILL) hill(g, x, y, c);
    else if (terrain === 'TOWER') tower(g, x, y, c);
    else {
      wash(g, oval(x, y + c * 0.18, c * 0.52, c * 0.34), '96,108,84', 0.26, 6, 0.5);
      pine(g, x - c * between(0.24, 0.34), y + c * between(0.02, 0.16), c * between(0.52, 0.74));
      pine(g, x + c * between(0.22, 0.34), y + c * between(-0.08, 0.08), c * between(0.44, 0.64));
      pine(g, x + c * between(-0.06, 0.12), y + c * between(0.4, 0.48), c * between(0.46, 0.6));
    }
  }

  const flag = stage.flagPos;
  reseed(key, 'camp');
  const [fx, fy] = proj.center(flag.col, flag.row);
  tent(g, fx, fy, c);

  vignette(g, w, h, 0.22);
}

const gateSprites = new Map();

function gateSprite(c, density, breached) {
  const id = `${Math.round(c)}|${density.toFixed(2)}|${breached}`;
  if (!gateSprites.has(id)) {
    if (gateSprites.size > 8) gateSprites.clear();
    gateSprites.set(
      id,
      makeSprite(c * 2.4, density, (g) => {
        reseed('gate', breached);
        gate(g, c * 1.2, c * 1.4, c, { breached });
      })
    );
  }
  return gateSprites.get(id);
}

// Gates stand above the cached terrain so their state and health stay live.
export function drawGates(g, gates, proj, density) {
  const { c } = proj;
  for (const gt of gates) {
    const [x, y] = proj.center(gt.col, gt.row);
    // A gate swung open for a sally is drawn faint, with a gold arc that shrinks until it shuts.
    const open = !gt.breached && gt.sallyOpenTimer > 0;
    g.globalAlpha = open ? 0.45 : 1;
    g.drawImage(gateSprite(c, density, gt.breached), x - c * 1.2, y - c * 1.4, c * 2.4, c * 2.4);
    g.globalAlpha = 1;
    if (gt.breached) continue;
    if (open) {
      g.strokeStyle = `rgb(${GOLD})`;
      g.lineWidth = Math.max(2.5, c * 0.07);
      g.beginPath();
      g.arc(x, y, c * 0.56, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * gt.sallyOpenTimer) / 3);
      g.stroke();
    }
    const ratio = Math.max(0, Math.min(1, gt.hp / gt.maxHp));
    g.lineCap = 'round';
    g.lineWidth = Math.max(4, c * 0.11);
    g.strokeStyle = `rgba(${INK},0.75)`;
    g.beginPath();
    g.moveTo(x - c * 0.5, y + c * 0.72);
    g.lineTo(x + c * 0.5, y + c * 0.72);
    g.stroke();
    if (ratio > 0) {
      g.lineWidth = Math.max(2.5, c * 0.07);
      g.strokeStyle = `rgb(${CHU})`;
      g.beginPath();
      g.moveTo(x - c * 0.5, y + c * 0.72);
      g.lineTo(x - c * 0.5 + c * ratio, y + c * 0.72);
      g.stroke();
    }
  }
}

export function drawFlag(g, stage, proj, time) {
  const { c } = proj;
  const [fx, fy] = proj.center(stage.flagPos.col, stage.flagPos.row);
  const x = fx + c * 0.3;
  const base = fy + c * 0.34;
  const height = c * 1.2;
  g.strokeStyle = `rgb(${INK})`;
  g.lineCap = 'round';
  g.lineWidth = Math.max(2, c * 0.05);
  g.beginPath();
  g.moveTo(x, base);
  g.lineTo(x, base - height);
  g.stroke();

  const wave = (t) => Math.sin(time * 4 - t * 4.5) * c * 0.06 * t;
  const length = c * 0.72;
  g.beginPath();
  g.moveTo(x, base - height);
  for (let i = 1; i <= 8; i++) g.lineTo(x + (length * i) / 8, base - height + c * 0.04 * (i / 8) + wave(i / 8));
  g.lineTo(x + length * 0.72, base - height + c * 0.22 + wave(0.72));
  for (let i = 8; i >= 1; i--) g.lineTo(x + (length * i) / 8, base - height + c * 0.44 - c * 0.03 * (i / 8) + wave(i / 8));
  g.lineTo(x, base - height + c * 0.44);
  g.closePath();
  g.fillStyle = `rgb(${CHU})`;
  g.fill();
  g.lineWidth = Math.max(1, c * 0.028);
  g.stroke();
  g.fillStyle = `rgb(${GOLD})`;
  g.beginPath();
  g.arc(x, base - height, c * 0.055, 0, Math.PI * 2);
  g.fill();
}

// Corner brackets brushed around one cell.
export function drawCellMark(g, proj, col, row, color, { fill = 0, alpha = 0.95, inset = 0.04 } = {}) {
  const corners = proj.corners(col + inset, row + inset, col + 1 - inset, row + 1 - inset);
  if (fill > 0) {
    g.fillStyle = `rgba(${color},${fill})`;
    g.beginPath();
    corners.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
  }
  g.strokeStyle = `rgba(${color},${alpha})`;
  g.lineWidth = Math.max(2, proj.c * 0.055);
  g.lineCap = 'round';
  g.beginPath();
  corners.forEach(([x, y], i) => {
    const [ax, ay] = corners[(i + 1) % 4];
    const [bx, by] = corners[(i + 3) % 4];
    g.moveTo(x + (ax - x) * 0.3, y + (ay - y) * 0.3);
    g.lineTo(x, y);
    g.lineTo(x + (bx - x) * 0.3, y + (by - y) * 0.3);
  });
  g.stroke();
}

// Deployment aids: valid cells, the Han boundary and cells that grant death ground.
export function drawDeployZone(g, proj, cells, time) {
  const pulse = 0.5 + Math.sin(time * 3) * 0.12;
  for (const { col, row, deathGround } of cells) {
    const [x, y] = proj.center(col, row);
    g.fillStyle = deathGround ? `rgba(${GOLD},${pulse})` : `rgba(${HAN},0.36)`;
    g.beginPath();
    g.arc(x, y, proj.c * (deathGround ? 0.1 : 0.06), 0, Math.PI * 2);
    g.fill();
  }
  reseed('deploy-line');
  for (let row = 0; row < GRID_ROWS; row++) {
    brush(g, [proj.point(HAN_DEPLOY_MAX_COL + 1, row + 0.14), proj.point(HAN_DEPLOY_MAX_COL + 1, row + 0.72)], Math.max(3, proj.c * 0.07), {
      color: HAN,
      alpha: 0.85,
      dry: 0.45,
    });
  }
}

export function drawTargetArea(g, proj, x, y, radius, color) {
  const [px, py] = proj.point(x, y);
  const r = radius * proj.c;
  g.save();
  g.fillStyle = `rgba(${color},0.1)`;
  g.strokeStyle = `rgba(${color},0.85)`;
  g.lineWidth = Math.max(2, proj.c * 0.05);
  g.setLineDash([proj.c * 0.24, proj.c * 0.16]);
  g.beginPath();
  g.arc(px, py, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.restore();
}

// Soft banks of mist that drift slowly over the table.
export function makeMist(width, height, density) {
  return makeSprite(
    Math.max(width, height) * 0.55,
    Math.min(1, density),
    (g, size) => {
      reseed('mist');
      for (let i = 0; i < 9; i++) wash(g, oval(size * between(0.25, 0.75), size * between(0.4, 0.6), size * between(0.16, 0.3), size * between(0.04, 0.09)), PAPER, 0.3, 7, 0.5);
    },
    { halo: false }
  );
}

export function drawMist(g, sprite, proj, time) {
  const { width: w, height: h } = proj;
  const size = Math.max(w, h) * 0.55;
  [
    [0.18, 9, 0.9],
    [0.66, -6, 0.6],
  ].forEach(([level, speed, alpha], i) => {
    const span = w + size;
    const x = ((((time * speed + i * span * 0.45) % span) + span) % span) - size;
    g.globalAlpha = alpha * 0.5;
    g.drawImage(sprite, x, h * level - size / 2, size, size);
    g.globalAlpha = 1;
  });
}
