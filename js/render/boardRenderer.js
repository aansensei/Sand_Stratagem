/**
 * Ink-Wash & Carved Wood War Table Board Renderer (boardRenderer.js).
 * Renders terrain tiles, rivers, fords, pine forests, elevation hills,
 * fortress walls, destructible city gates, the Chu Command Flag (Soái Kỳ),
 * and deployment / stratagem targeting overlays.
 */

import {
  GAME_STATES,
  GRID_COLS,
  GRID_ROWS,
  HAN_DEPLOY_MAX_COL,
  PALETTE,
  STRATAGEMS,
  TERRAIN,
  TERRAIN_CONFIG,
  UNIT_STATS,
} from '../core/constants.js';
import { isDeathGroundTile } from '../sim/battleEngine.js';

export function computeBoardMetrics(canvasWidth, canvasHeight) {
  const padX = 24;
  const padY = 20;
  const availW = Math.max(280, canvasWidth - padX * 2);
  const availH = Math.max(180, canvasHeight - padY * 2);
  const tileSize = Math.floor(Math.min(availW / GRID_COLS, availH / GRID_ROWS));
  const boardW = tileSize * GRID_COLS;
  const boardH = tileSize * GRID_ROWS;
  const offsetX = Math.floor((canvasWidth - boardW) / 2);
  const offsetY = Math.floor((canvasHeight - boardH) / 2);
  return { tileSize, boardW, boardH, offsetX, offsetY };
}

export function renderBoard(ctx, stage, metrics, state, options = {}) {
  const { tileSize, boardW, boardH, offsetX, offsetY } = metrics;
  const {
    time = 0,
    hoverTile = null,
    selectedUnitType = null,
    activeStratagem = null,
    gates = stage.gates,
  } = options;

  // Outer carved lacquer frame
  ctx.save();
  ctx.fillStyle = PALETTE.woodFrame;
  ctx.fillRect(offsetX - 10, offsetY - 10, boardW + 20, boardH + 20);
  ctx.strokeStyle = '#5c4632';
  ctx.lineWidth = 2;
  ctx.strokeRect(offsetX - 10, offsetY - 10, boardW + 20, boardH + 20);

  // Parchment base
  ctx.fillStyle = PALETTE.parchment;
  ctx.fillRect(offsetX, offsetY, boardW, boardH);

  // Render each tile
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const terrain = stage.grid[r][c];
      const tx = offsetX + c * tileSize;
      const ty = offsetY + r * tileSize;
      drawTerrainTile(ctx, terrain, tx, ty, tileSize, c, r, time, gates);
    }
  }

  // Subtle carved grid lines
  ctx.strokeStyle = 'rgba(28, 23, 20, 0.18)';
  ctx.lineWidth = 1;
  for (let c = 0; c <= GRID_COLS; c++) {
    const x = offsetX + c * tileSize;
    ctx.beginPath();
    ctx.moveTo(x, offsetY);
    ctx.lineTo(x, offsetY + boardH);
    ctx.stroke();
  }
  for (let r = 0; r <= GRID_ROWS; r++) {
    const y = offsetY + r * tileSize;
    ctx.beginPath();
    ctx.moveTo(offsetX, y);
    ctx.lineTo(offsetX + boardW, y);
    ctx.stroke();
  }

  // Deployment zone & Death Ground highlights during DEPLOYMENT / LOGISTICS
  if (state === GAME_STATES.DEPLOYMENT || state === GAME_STATES.LOGISTICS) {
    const splitX = offsetX + (HAN_DEPLOY_MAX_COL + 1) * tileSize;
    ctx.save();
    ctx.fillStyle = 'rgba(42, 143, 123, 0.08)';
    ctx.fillRect(offsetX, offsetY, (HAN_DEPLOY_MAX_COL + 1) * tileSize, boardH);

    // Highlight Death Ground tiles (Bối Thủy)
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c <= HAN_DEPLOY_MAX_COL; c++) {
        if (isDeathGroundTile(stage, c, r)) {
          const tx = offsetX + c * tileSize;
          const ty = offsetY + r * tileSize;
          ctx.fillStyle = 'rgba(242, 193, 78, 0.16)';
          ctx.fillRect(tx + 1, ty + 1, tileSize - 2, tileSize - 2);
          ctx.strokeStyle = 'rgba(212, 168, 67, 0.65)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(tx + 2, ty + 2, tileSize - 4, tileSize - 4);
        }
      }
    }

    // Dashed division line
    ctx.strokeStyle = 'rgba(212, 168, 67, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(splitX, offsetY);
    ctx.lineTo(splitX, offsetY + boardH);
    ctx.stroke();
    ctx.restore();
  }

  // Draw Chu Command Flag (Soái Kỳ)
  if (stage.flagPos) {
    drawCommandFlag(
      ctx,
      offsetX + (stage.flagPos.col + 0.5) * tileSize,
      offsetY + (stage.flagPos.row + 0.5) * tileSize,
      tileSize,
      time
    );
  }

  // Hover tile feedback + unit range / stratagem radius preview
  if (hoverTile && hoverTile.col >= 0 && hoverTile.col < GRID_COLS && hoverTile.row >= 0 && hoverTile.row < GRID_ROWS) {
    const hx = offsetX + hoverTile.col * tileSize;
    const hy = offsetY + hoverTile.row * tileSize;

    if (state === GAME_STATES.DEPLOYMENT) {
      const validCol = hoverTile.col <= HAN_DEPLOY_MAX_COL;
      const terrain = stage.grid[hoverTile.row][hoverTile.col];
      const walkable = terrain !== TERRAIN.RIVER && terrain !== TERRAIN.WALL && terrain !== TERRAIN.GATE;
      ctx.save();
      ctx.strokeStyle = validCol && walkable ? PALETTE.hanAccent : PALETTE.chuPrimary;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(hx + 2, hy + 2, tileSize - 4, tileSize - 4);

      if (selectedUnitType && validCol && walkable) {
        const stats = UNIT_STATS[selectedUnitType];
        let range = stats.range;
        if (stats.isRanged && TERRAIN_CONFIG[terrain].archerRangeBonus) {
          range *= 1 + TERRAIN_CONFIG[terrain].archerRangeBonus;
        }
        ctx.fillStyle = 'rgba(42, 143, 123, 0.12)';
        ctx.strokeStyle = 'rgba(42, 143, 123, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(hx + tileSize * 0.5, hy + tileSize * 0.5, range * tileSize, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    } else if (state === GAME_STATES.BATTLE && activeStratagem) {
      const def = STRATAGEMS[activeStratagem];
      if (def && def.requiresTarget) {
        ctx.save();
        ctx.fillStyle = 'rgba(212, 168, 67, 0.16)';
        ctx.strokeStyle = def.color;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(hx + tileSize * 0.5, hy + tileSize * 0.5, def.radius * tileSize, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  ctx.restore();
}

function drawTerrainTile(ctx, terrain, x, y, s, col, row, time, gates) {
  const cfg = TERRAIN_CONFIG[terrain] || TERRAIN_CONFIG[TERRAIN.PLAIN];
  const checker = (col + row) % 2 === 0;

  // Base fill with subtle warm parchment tonal variation
  ctx.fillStyle = cfg.color;
  ctx.fillRect(x, y, s, s);
  if (checker && terrain === TERRAIN.PLAIN) {
    ctx.fillStyle = 'rgba(28, 23, 20, 0.035)';
    ctx.fillRect(x, y, s, s);
  }

  if (terrain === TERRAIN.RIVER) {
    // Ink-wash flowing water ripples
    ctx.save();
    ctx.strokeStyle = 'rgba(170, 210, 216, 0.35)';
    ctx.lineWidth = Math.max(1.2, s * 0.03);
    const waveShift = Math.sin(time * 2.0 + row * 0.8 + col) * s * 0.06;
    for (let i = 0; i < 3; i++) {
      const wy = y + s * (0.24 + i * 0.26);
      ctx.beginPath();
      ctx.moveTo(x + s * 0.15, wy + waveShift);
      ctx.quadraticCurveTo(x + s * 0.5, wy - waveShift, x + s * 0.85, wy + waveShift);
      ctx.stroke();
    }
    ctx.restore();
  } else if (terrain === TERRAIN.FORD) {
    // Shallow stepping stones over river
    ctx.save();
    ctx.fillStyle = 'rgba(220, 205, 174, 0.55)';
    const stones = [
      [0.26, 0.3, 0.16, 0.11],
      [0.64, 0.36, 0.18, 0.12],
      [0.36, 0.68, 0.19, 0.12],
      [0.72, 0.72, 0.15, 0.11],
    ];
    for (const [rx, ry, rw, rh] of stones) {
      ctx.beginPath();
      ctx.ellipse(x + s * rx, y + s * ry, s * rw, s * rh, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (terrain === TERRAIN.FOREST) {
    // Layered ink-wash pine canopy silhouettes
    ctx.save();
    const trees = [
      [0.32, 0.38, 0.22],
      [0.68, 0.34, 0.2],
      [0.5, 0.65, 0.25],
    ];
    for (const [rx, ry, rr] of trees) {
      ctx.fillStyle = 'rgba(28, 43, 26, 0.72)';
      ctx.beginPath();
      ctx.arc(x + s * rx, y + s * ry, s * rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(92, 120, 78, 0.55)';
      ctx.beginPath();
      ctx.arc(x + s * (rx - 0.04), y + s * (ry - 0.05), s * rr * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (terrain === TERRAIN.HILL) {
    // Topographic ink contour curves
    ctx.save();
    ctx.strokeStyle = 'rgba(72, 54, 33, 0.55)';
    ctx.lineWidth = Math.max(1.2, s * 0.03);
    ctx.beginPath();
    ctx.ellipse(x + s * 0.5, y + s * 0.54, s * 0.36, s * 0.25, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x + s * 0.5, y + s * 0.52, s * 0.2, s * 0.13, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (terrain === TERRAIN.WALL) {
    // Carved fortress stone blocks & crenelations
    ctx.save();
    ctx.fillStyle = '#4c443d';
    ctx.fillRect(x + 2, y + 2, s - 4, s - 4);
    ctx.strokeStyle = '#29231e';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 2, y + 2, s - 4, s - 4);

    // Battlement merlons along the west edge
    ctx.fillStyle = '#6c6258';
    const merlonH = s * 0.22;
    ctx.fillRect(x + 2, y + s * 0.1, s * 0.22, merlonH);
    ctx.fillRect(x + 2, y + s * 0.68, s * 0.22, merlonH);
    ctx.restore();
  } else if (terrain === TERRAIN.GATE) {
    const gate = gates ? gates.find((g) => g.col === col && g.row === row) : null;
    const breached = gate ? gate.breached : false;

    ctx.save();
    if (breached) {
      // Shattered timber & scorched archway
      ctx.fillStyle = '#8b775b';
      ctx.fillRect(x, y, s, s);
      ctx.fillStyle = '#33251c';
      ctx.fillRect(x + s * 0.1, y + s * 0.08, s * 0.8, s * 0.14);
      ctx.fillRect(x + s * 0.1, y + s * 0.78, s * 0.8, s * 0.14);
    } else {
      // Reinforced crimson-and-timber fortress gate
      ctx.fillStyle = '#6d3926';
      ctx.fillRect(x + 3, y + 3, s - 6, s - 6);
      ctx.strokeStyle = '#d4a843';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 4, y + 4, s - 8, s - 8);

      // Gate studs
      ctx.fillStyle = '#d4a843';
      for (const ry of [0.3, 0.5, 0.7]) {
        ctx.beginPath();
        ctx.arc(x + s * 0.35, y + s * ry, s * 0.04, 0, Math.PI * 2);
        ctx.arc(x + s * 0.65, y + s * ry, s * 0.04, 0, Math.PI * 2);
        ctx.fill();
      }

      // Gate HP bar
      if (gate) {
        const hpRatio = Math.max(0, gate.hp / gate.maxHp);
        const bw = s * 0.78;
        const bh = Math.max(4, s * 0.1);
        const bx = x + (s - bw) * 0.5;
        const by = y + s - bh - 3;
        ctx.fillStyle = 'rgba(20, 15, 12, 0.85)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = hpRatio > 0.45 ? '#e0a943' : '#d9483b';
        ctx.fillRect(bx + 1, by + 1, (bw - 2) * hpRatio, bh - 2);
      }
    }
    ctx.restore();
  }
}

function drawCommandFlag(ctx, cx, cy, tileSize, time) {
  ctx.save();
  // Carved pedestal ring
  ctx.fillStyle = 'rgba(184, 48, 37, 0.18)';
  ctx.beginPath();
  ctx.arc(cx, cy, tileSize * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(184, 48, 37, 0.72)';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Flag pole
  const poleX = cx - tileSize * 0.14;
  ctx.strokeStyle = '#2b231d';
  ctx.lineWidth = Math.max(2.5, tileSize * 0.055);
  ctx.beginPath();
  ctx.moveTo(poleX, cy + tileSize * 0.32);
  ctx.lineTo(poleX, cy - tileSize * 0.36);
  ctx.stroke();

  // Fluttering crimson banner
  const wave = Math.sin(time * 5.2) * tileSize * 0.05;
  ctx.fillStyle = PALETTE.chuPrimary;
  ctx.beginPath();
  ctx.moveTo(poleX, cy - tileSize * 0.34);
  ctx.quadraticCurveTo(cx + tileSize * 0.12, cy - tileSize * 0.36 + wave, cx + tileSize * 0.34, cy - tileSize * 0.28 - wave);
  ctx.lineTo(cx + tileSize * 0.28, cy + tileSize * 0.02 - wave);
  ctx.quadraticCurveTo(cx + tileSize * 0.1, cy + tileSize * 0.06 + wave, poleX, cy + tileSize * 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#e2a354';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Hanzi '帥' (Commander)
  ctx.fillStyle = '#f6e7c7';
  ctx.font = `700 ${Math.max(10, Math.round(tileSize * 0.24))}px "Noto Serif", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('帥', cx + tileSize * 0.08, cy - tileSize * 0.15);
  ctx.restore();
}
