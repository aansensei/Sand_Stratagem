// Deterministic formation slot planner for group orders and drag facing.
import { FACTIONS, GRID_COLS, GRID_ROWS, UNIT_STATS, UNIT_TYPES } from '../core/constants.js';

const FRONT_PRIORITY = new Set([UNIT_TYPES.HEAVY_SHIELD, UNIT_TYPES.SPEARMEN]);
const WING_TYPES = new Set([UNIT_TYPES.CAVALRY, UNIT_TYPES.HORSE_ARCHER]);
const ENGINE_TYPES = new Set([UNIT_TYPES.TREBUCHET, UNIT_TYPES.SIEGE_RAM, UNIT_TYPES.SIEGE_TOWER]);

export function classifyFormationRole(type) {
  if (WING_TYPES.has(type)) return 'WING';
  if (ENGINE_TYPES.has(type)) return 'ENGINE';
  const stats = UNIT_STATS[type];
  if (stats?.isRanged) return 'ARCHER';
  if (FRONT_PRIORITY.has(type)) return 'FRONT_PRIME';
  return 'FRONT_MELEE';
}

export function computeDragFormation(startPt, endPt) {
  const dx = endPt.x - startPt.x;
  const dy = endPt.y - startPt.y;
  const width = Math.hypot(dx, dy);
  const x = (startPt.x + endPt.x) * 0.5;
  const y = (startPt.y + endPt.y) * 0.5;
  const facing = width > 0.25 ? Math.atan2(dy, dx) - Math.PI * 0.5 : null;
  return { x, y, width, facing };
}

function clampCoord(val, max) {
  return Math.max(0.55, Math.min(max - 0.55, val));
}

function snapSlotToPassable(rawX, rawY, unit, occupied, isTilePassable, minDist = 0.74) {
  const bx = clampCoord(rawX, GRID_COLS);
  const by = clampCoord(rawY, GRID_ROWS);
  const okAt = (px, py) => {
    if (px < 0.45 || px > GRID_COLS - 0.45 || py < 0.45 || py > GRID_ROWS - 0.45) return false;
    const col = Math.floor(px);
    const row = Math.floor(py);
    if (isTilePassable && !isTilePassable(col, row, unit.type, unit.faction)) return false;
    for (let i = 0; i < occupied.length; i++) {
      if (Math.hypot(px - occupied[i].x, py - occupied[i].y) < minDist) return false;
    }
    return true;
  };
  if (okAt(bx, by)) return { x: bx, y: by };

  const rings = 12;
  const step = 0.46;
  for (let ring = 1; ring <= rings; ring++) {
    const r = ring * step;
    const samples = Math.max(8, ring * 8);
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < samples; i++) {
      const ang = (i / samples) * Math.PI * 2;
      const px = clampCoord(bx + Math.cos(ang) * r, GRID_COLS);
      const py = clampCoord(by + Math.sin(ang) * r, GRID_ROWS);
      if (!okAt(px, py)) continue;
      const score = Math.hypot(px - bx, py - by);
      if (score < bestScore) {
        bestScore = score;
        best = { x: px, y: py };
      }
    }
    if (best) return best;
  }

  // Fallback with slightly relaxed separation if terrain is very tight
  for (let ring = 1; ring <= 8; ring++) {
    const r = ring * 0.45;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const px = clampCoord(bx + Math.cos(ang) * r, GRID_COLS);
      const py = clampCoord(by + Math.sin(ang) * r, GRID_ROWS);
      const col = Math.floor(px);
      const row = Math.floor(py);
      if (isTilePassable && !isTilePassable(col, row, unit.type, unit.faction)) continue;
      let tooClose = false;
      for (let j = 0; j < occupied.length; j++) {
        if (Math.hypot(px - occupied[j].x, py - occupied[j].y) < 0.56) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) return { x: px, y: py };
    }
  }
  return { x: bx, y: by };
}

function buildRows(count, maxCols, startDepth, colSpacing, rowSpacing) {
  const slots = [];
  let idx = 0;
  let row = 0;
  while (idx < count) {
    const inRow = Math.min(maxCols, count - idx);
    const depth = startDepth - row * rowSpacing;
    for (let c = 0; c < inRow; c++) {
      const lateral = (c - (inRow - 1) * 0.5) * colSpacing;
      slots.push({ depth, lateral });
    }
    idx += inRow;
    row++;
  }
  return { slots, rows: row };
}

function assignByLateral(units, localSlots, originX, originY, fx, fy, rx, ry) {
  if (!units.length) return [];
  const worldSlots = localSlots.map((s) => ({
    ...s,
    x: originX + fx * s.depth + rx * s.lateral,
    y: originY + fy * s.depth + ry * s.lateral,
  }));
  const sortedUnits = units.slice().sort((a, b) => {
    const pa = a.x * rx + a.y * ry;
    const pb = b.x * rx + b.y * ry;
    return pa - pb || String(a.id).localeCompare(String(b.id));
  });
  const sortedSlots = worldSlots.slice().sort((a, b) => a.lateral - b.lateral || b.depth - a.depth);
  const pairs = [];
  for (let i = 0; i < sortedUnits.length; i++) {
    pairs.push({ unit: sortedUnits[i], raw: sortedSlots[i] });
  }
  return pairs;
}

export function computeFormationSlots(units, target, options = {}) {
  if (!Array.isArray(units) || units.length === 0 || !target) return [];
  const colSpacing = Math.max(0.78, Math.min(1.35, options.spacing || 0.92));
  const rowSpacing = Math.max(0.82, Math.min(1.35, options.rowSpacing || 0.94));
  const isTilePassable = options.isTilePassable || null;

  let cx = 0;
  let cy = 0;
  for (let i = 0; i < units.length; i++) {
    cx += units[i].x;
    cy += units[i].y;
  }
  cx /= units.length;
  cy /= units.length;

  let facing = Number.isFinite(options.facing) ? options.facing : null;
  if (facing === null) {
    const dist = Math.hypot(target.x - cx, target.y - cy);
    if (dist > 0.25) facing = Math.atan2(target.y - cy, target.x - cx);
    else facing = units[0].faction === FACTIONS.CHU ? Math.PI : 0;
  }

  if (units.length === 1) {
    const u = units[0];
    const snapped = snapSlotToPassable(target.x, target.y, u, [], isTilePassable, 0.74);
    return [{ unitId: u.id, type: u.type, x: snapped.x, y: snapped.y, facing }];
  }

  const fx = Math.cos(facing);
  const fy = Math.sin(facing);
  const rx = -Math.sin(facing);
  const ry = Math.cos(facing);

  const frontPrime = [];
  const frontMelee = [];
  const wings = [];
  const archers = [];
  const engines = [];

  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    const role = classifyFormationRole(u.type);
    if (role === 'FRONT_PRIME') frontPrime.push(u);
    else if (role === 'FRONT_MELEE') frontMelee.push(u);
    else if (role === 'WING') wings.push(u);
    else if (role === 'ARCHER') archers.push(u);
    else engines.push(u);
  }

  const coreCount = frontPrime.length + frontMelee.length + archers.length + engines.length;
  let lineCols;
  if (Number.isFinite(options.width) && options.width > 0.6) {
    lineCols = Math.max(1, Math.min(Math.max(1, coreCount || units.length), Math.round(options.width / colSpacing) + 1));
  } else {
    const base = coreCount > 0 ? coreCount : units.length;
    lineCols = Math.max(2, Math.min(7, Math.ceil(Math.sqrt(base * 1.9))));
  }

  const frontAll = [...frontPrime, ...frontMelee];
  const rearAll = [...archers, ...engines];
  const totalCoreRows = Math.ceil(frontAll.length / lineCols) + Math.ceil(rearAll.length / lineCols);
  const startDepth = ((Math.max(1, totalCoreRows) - 1) * 0.5) * rowSpacing;

  const assignments = [];
  let cursorDepth = startDepth;

  // Front rank: shields and spears lead, other infantry follow immediately behind
  if (frontAll.length > 0) {
    const frontBuild = buildRows(frontAll.length, lineCols, cursorDepth, colSpacing, rowSpacing);
    const orderedFrontSlots = frontBuild.slots.slice().sort((a, b) => b.depth - a.depth || a.lateral - b.lateral);
    const primeSlots = orderedFrontSlots.slice(0, frontPrime.length);
    const meleeSlots = orderedFrontSlots.slice(frontPrime.length);
    assignments.push(...assignByLateral(frontPrime, primeSlots, target.x, target.y, fx, fy, rx, ry));
    assignments.push(...assignByLateral(frontMelee, meleeSlots, target.x, target.y, fx, fy, rx, ry));
    cursorDepth -= frontBuild.rows * rowSpacing;
  }

  // Rear rank: archers behind melee, siege engines behind archers
  if (rearAll.length > 0) {
    const rearBuild = buildRows(rearAll.length, lineCols, cursorDepth, colSpacing, rowSpacing);
    const orderedRearSlots = rearBuild.slots.slice().sort((a, b) => b.depth - a.depth || a.lateral - b.lateral);
    const archerSlots = orderedRearSlots.slice(0, archers.length);
    const engineSlots = orderedRearSlots.slice(archers.length);
    assignments.push(...assignByLateral(archers, archerSlots, target.x, target.y, fx, fy, rx, ry));
    assignments.push(...assignByLateral(engines, engineSlots, target.x, target.y, fx, fy, rx, ry));
  }

  // Wings: cavalry and horse archers placed symmetrically outside the core line
  if (wings.length > 0) {
    const coreCols = coreCount > 0 ? Math.min(lineCols, Math.max(frontAll.length, rearAll.length, 1)) : 0;
    const wingBaseLateral = coreCols > 0 ? ((coreCols - 1) * 0.5) * colSpacing + colSpacing * 1.1 : colSpacing * 0.5;
    const wingSlots = [];
    for (let i = 0; i < wings.length; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(i / 2);
      const colOut = tier % 2;
      const rowBack = Math.floor(tier / 2);
      const lateral = side * (wingBaseLateral + colOut * colSpacing * 0.95);
      const depth = startDepth - 0.15 * rowSpacing - rowBack * rowSpacing;
      wingSlots.push({ depth, lateral });
    }
    assignments.push(...assignByLateral(wings, wingSlots, target.x, target.y, fx, fy, rx, ry));
  }

  const occupied = [];
  const results = [];
  for (let i = 0; i < assignments.length; i++) {
    const { unit, raw } = assignments[i];
    const snapped = snapSlotToPassable(raw.x, raw.y, unit, occupied, isTilePassable, 0.74);
    occupied.push(snapped);
    results.push({ unitId: unit.id, type: unit.type, x: snapped.x, y: snapped.y, facing });
  }
  return results;
}
