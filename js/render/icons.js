// Line icons on a 24x24 grid, shared by canvas drawing (Path2D) and DOM markup (inline SVG).

export const ICON_PATHS = Object.freeze({
  INFANTRY: 'M12 3 L19 6 V11 C19 16 16 19.5 12 21 C8 19.5 5 16 5 11 V6 Z M12 7 V17',
  SPEARMEN: 'M12 2 V22 M9 6 L12 2 L15 6 M6 22 L10 8 M18 22 L14 8',
  HEAVY_SHIELD: 'M5 4 H19 V14 C19 18 12 21 12 21 C12 21 5 18 5 14 Z M9 9 H15 M12 7 V15',
  SHOCK_SWORDS: 'M4 20 L19 5 M15 5 H19 V9 M20 20 L5 5 M9 5 H5 V9',
  CAVALRY: 'M7 21 L9 14 L4 12 L6 8 L11 6 L12 2 L15 6 C19 8 20 13 18 21 Z',
  HORSE_ARCHER: 'M6 20 L8 13 L4 11 L9 6 L14 7 M15 4 C20 8 20 14 15 18 M12 11 H21',
  ARCHER: 'M8 3 C19 7 19 17 8 21 M8 3 V21 M3 12 H21 M18 9 L21 12 L18 15',
  ENGINEER: 'M4 19 L14 9 M11 6 C14 4 18 6 20 10 M14 9 L18 13',
  GENERAL: 'M12 3 L14.6 9 L21 9.5 L16 13.8 L17.6 20 L12 16.6 L6.4 20 L8 13.8 L3 9.5 L9.4 9 Z',
  SIEGE_RAM: 'M3 11 H18 L22 14 L18 17 H3 Z M5 11 L11 5 L17 11 M7 20 h1 M15 20 h1',
  SIEGE_TOWER: 'M6 21 V5 H15 V21 M6 11 H15 M15 8 L21 7 M6 21 H16',
  TREBUCHET: 'M4 20 H20 M7 20 L12 8 L17 20 M5 12 L19 5 M19 5 V8',
  GREAT_CROSSBOW: 'M3 12 H21 M14 5 C19 9 19 15 14 19 M18 9 L21 12 L18 15 M7 17 h1 M13 17 h1',
  DECOY: 'M6 22 V3 L19 6 L15 9 L19 12 L6 13',
  AMBUSH: 'M3 3 L9 9 M9 4 V9 H4 M21 3 L15 9 M15 4 V9 H20 M3 21 L9 15 M4 15 H9 V20 M21 21 L15 15 M20 15 H15 V20',
  CHU_SONGS: 'M9 18 V6 L19 4 V16 M9 18 C9 21 3 21 3 18 C3 15 9 15 9 18 M19 16 C19 19 13 19 13 16 C13 13 19 13 19 16',
  FIRE_ATTACK: 'M12 2 C15 7 18 10 18 14 A6 6 0 1 1 6 14 C6 10 9 8 12 2 M12 11 C13 13 14 14 14 16 A2 2 0 1 1 10 16 C10 14 11 13 12 11',
  NIGHT_RAID: 'M16 4 A8 8 0 1 0 20 15 A6 6 0 1 1 16 4 M4 19 L9 14',
  FEIGNED_RETREAT: 'M19 12 H5 M10 7 L5 12 L10 17 M15 8 L20 12 L15 16',
  CUT_WATER: 'M4 8 C7 5 10 11 13 8 C16 5 18 9 20 8 M4 15 C7 12 10 18 13 15 C16 12 18 16 20 15',
  COMMANDER: 'M12 3 L14.6 9 L21 9.5 L16 13.8 L17.6 20 L12 16.6 L6.4 20 L8 13.8 L3 9.5 L9.4 9 Z',
  WALLS: 'M3 20 H21 M4 20 V9 H8 V13 H12 V9 H16 V13 H20 V20',
  GATES: 'M4 20 V6 H20 V20 M9 20 V12 A3 3 0 0 1 15 12 V20',
});

export function iconSvg(name, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON_PATHS[name]}"/></svg>`;
}

const pathCache = new Map();

export function drawIcon(ctx, name, cx, cy, size, color) {
  if (!pathCache.has(name)) pathCache.set(name, new Path2D(ICON_PATHS[name]));
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(pathCache.get(name));
  ctx.restore();
}
