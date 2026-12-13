/**
 * Carved Wooden/Jade Military Token & Stratagem Overlay Renderer (unitRenderer.js).
 * Reads simulation state with render interpolation (alpha in [0, 1]) without mutating it.
 */

import { FACTIONS, PALETTE, UNIT_STATS } from '../core/constants.js';
import { drawIcon } from './icons.js';

function lerpAngle(from, to, alpha) {
  let diff = ((to - from + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return from + diff * alpha;
}

export function renderStratagemEffects(ctx, stratagems, metrics, time, alpha = 1) {
  if (!stratagems) return;
  const { tileSize, offsetX, offsetY } = metrics;

  // 1. Active Decoy Banner
  if (stratagems.activeDecoy) {
    const d = stratagems.activeDecoy;
    const cx = offsetX + d.x * tileSize;
    const cy = offsetY + d.y * tileSize;
    const pulse = 0.75 + Math.sin(time * 6) * 0.25;

    ctx.save();
    ctx.strokeStyle = `rgba(212, 168, 67, ${0.42 * pulse})`;
    ctx.fillStyle = 'rgba(212, 168, 67, 0.08)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(cx, cy, d.radius * tileSize, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(42, 143, 123, 0.85)';
    ctx.strokeStyle = PALETTE.hanAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, tileSize * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    drawIcon(ctx, 'DECOY', cx, cy, tileSize * 0.34, '#fff5db');
    ctx.restore();
  }

  // 2. Songs of Chu expanding shockwaves
  for (const wave of stratagems.chuSongsWaves) {
    const elapsed =
      wave.prevElapsed !== undefined
        ? wave.prevElapsed + (wave.elapsed - wave.prevElapsed) * alpha
        : wave.elapsed;
    const progress = Math.min(1, elapsed / wave.duration);
    const cx = offsetX + wave.x * tileSize;
    const cy = offsetY + wave.y * tileSize;
    const radius = wave.radius * tileSize * (0.25 + 0.75 * progress);
    const waveAlpha = Math.max(0, 1 - progress);

    ctx.save();
    ctx.strokeStyle = `rgba(201, 76, 62, ${waveAlpha * 0.85})`;
    ctx.fillStyle = `rgba(201, 76, 62, ${waveAlpha * 0.14})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Renders either live battle units (interpolated between previous and current tick)
 * or pre-battle deployment tokens.
 */
export function renderUnits(ctx, units, metrics, time, options = {}) {
  const { tileSize, offsetX, offsetY } = metrics;
  const {
    scouted = false,
    isPrepPhase = false,
    draggingUnitId = null,
    alpha = 1,
  } = options;

  const drawItems = [];
  for (const u of units) {
    if (u.alive === false || u.fled) continue;
    const useInterp = !isPrepPhase && u.prevX !== undefined && u.prevY !== undefined;
    const x = useInterp ? u.prevX + (u.x - u.prevX) * alpha : u.x;
    const y = useInterp ? u.prevY + (u.y - u.prevY) * alpha : u.y;
    const facing =
      useInterp && u.prevFacing !== undefined
        ? lerpAngle(u.prevFacing, u.facing, alpha)
        : u.facing;
    const animPhase =
      useInterp && u.prevAnimPhase !== undefined
        ? u.prevAnimPhase + (u.animPhase - u.prevAnimPhase) * alpha
        : u.animPhase;
    drawItems.push({ u, x, y, facing, animPhase });
  }

  // Sort by Y so southern tokens overlap slightly over northern tokens
  drawItems.sort((a, b) => a.y - b.y);

  for (const item of drawItems) {
    const { u, x, y, facing, animPhase } = item;
    const px = offsetX + x * tileSize;
    const py = offsetY + y * tileSize;

    // During prep phase, mask hidden Chu units as `?` unless Scouted
    if (isPrepPhase && u.faction === FACTIONS.CHU && u.concealedInPrep && !scouted) {
      drawFogMysteryToken(ctx, px, py, tileSize, time);
      continue;
    }

    drawUnitToken(ctx, u, px, py, facing, animPhase, tileSize, time, u.id === draggingUnitId);
  }
}

function drawFogMysteryToken(ctx, px, py, tileSize, time) {
  const r = tileSize * 0.32;
  const pulse = 0.82 + Math.sin(time * 3.2) * 0.18;

  ctx.save();
  ctx.globalAlpha = 0.88 * pulse;
  ctx.fillStyle = '#2a1d1b';
  ctx.beginPath();
  ctx.arc(px, py, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#9e4338';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#e6d7bd';
  ctx.font = `700 ${Math.max(13, Math.round(tileSize * 0.34))}px "Noto Serif", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', px, py + 1);
  ctx.restore();
}

function drawUnitToken(ctx, u, px, py, facingVal, animPhaseVal, tileSize, time, isDragging) {
  const stats = UNIT_STATS[u.type];
  const r = tileSize * (stats.radius || 0.34);
  const isHan = u.faction === FACTIONS.HAN;
  const bob = u.isMoving ? Math.sin(animPhaseVal ?? time * 6) * 2.2 : 0;
  const cy = py + bob;

  ctx.save();
  if (u.concealed) {
    ctx.globalAlpha = isHan ? 0.72 : 0.38;
  } else if (u.routed) {
    ctx.globalAlpha = 0.68;
  }
  if (isDragging) {
    ctx.globalAlpha = 0.85;
  }

  // Death Ground golden aura
  if (u.deathGround && !u.routed) {
    const glow = 0.55 + Math.sin(time * 5.5) * 0.25;
    ctx.save();
    ctx.strokeStyle = `rgba(242, 193, 78, ${glow})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(px, cy, r + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Ambush surge ring
  if (u.ambushBuffTimer > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(89, 201, 165, 0.9)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(px, cy, r + 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Token drop shadow
  ctx.fillStyle = 'rgba(15, 11, 9, 0.45)';
  ctx.beginPath();
  ctx.ellipse(px, py + r * 0.85, r * 0.92, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  // Directional facing wedge
  const facing = facingVal ?? (isHan ? 0 : Math.PI);
  const tipX = px + Math.cos(facing) * (r + 5);
  const tipY = cy + Math.sin(facing) * (r + 5);
  ctx.fillStyle = isHan ? PALETTE.hanAccent : PALETTE.chuAccent;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(
    px + Math.cos(facing + 0.42) * (r - 1),
    cy + Math.sin(facing + 0.42) * (r - 1)
  );
  ctx.lineTo(
    px + Math.cos(facing - 0.42) * (r - 1),
    cy + Math.sin(facing - 0.42) * (r - 1)
  );
  ctx.closePath();
  ctx.fill();

  // Carved wooden/jade circular token body
  ctx.fillStyle = u.hitFlash > 0 ? '#fff2d6' : isHan ? PALETTE.hanPrimary : PALETTE.chuPrimary;
  ctx.beginPath();
  ctx.arc(px, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Inner carved ring
  ctx.strokeStyle = isHan ? PALETTE.hanSecondary : PALETTE.chuSecondary;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Circular Morale ring around outer perimeter
  const moraleRatio = Math.max(0, Math.min(1, (u.morale ?? stats.morale) / (u.maxMorale || stats.morale)));
  const moraleColor =
    u.deathGround
      ? PALETTE.deathGroundGlow
      : moraleRatio > 0.6
      ? PALETTE.moraleHigh
      : moraleRatio > 0.3
      ? PALETTE.moraleMid
      : PALETTE.moraleLow;

  ctx.beginPath();
  ctx.strokeStyle = moraleColor;
  ctx.lineWidth = 2.6;
  ctx.arc(px, cy, r + 1.8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * moraleRatio);
  ctx.stroke();

  // Unit type emblem
  drawIcon(ctx, u.type, px, cy, r * 1.35, u.hitFlash > 0 ? PALETTE.ink : '#f8ecd4');

  // Miniature banner (dropped when routed)
  if (!u.routed) {
    const bx = px + r * 0.72;
    const by = cy - r * 0.92;
    const flutter = Math.sin(time * 7 + px * 0.05) * 2.2;
    ctx.strokeStyle = '#2b231d';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(bx, cy - r * 0.2);
    ctx.lineTo(bx, by);
    ctx.stroke();

    ctx.fillStyle = isHan ? PALETTE.hanAccent : '#e05144';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + (isHan ? 9 : -9), by + 3 + flutter * 0.5);
    ctx.lineTo(bx, by + 7);
    ctx.closePath();
    ctx.fill();
  }

  // HP Bar below token
  const hpRatio = Math.max(0, Math.min(1, (u.hp ?? stats.maxHp) / (u.maxHp || stats.maxHp)));
  const barW = r * 1.85;
  const barH = Math.max(3.5, tileSize * 0.075);
  const barX = px - barW * 0.5;
  const barY = cy + r + 4;
  ctx.fillStyle = 'rgba(20, 15, 12, 0.85)';
  ctx.fillRect(barX, barY, barW, barH);
  ctx.fillStyle = isHan ? '#59d9b9' : '#e85b4c';
  ctx.fillRect(barX + 0.8, barY + 0.8, Math.max(0, (barW - 1.6) * hpRatio), barH - 1.6);

  ctx.restore();
}
