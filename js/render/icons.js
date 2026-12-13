// Line icons on a 24x24 grid, shared by canvas drawing (Path2D) and DOM markup (inline SVG).

export const ICON_PATHS = Object.freeze({
  INFANTRY: 'M12 3 L19 6 V11 C19 16 16 19.5 12 21 C8 19.5 5 16 5 11 V6 Z M12 7 V17',
  CAVALRY: 'M7 21 L9 14 L4 12 L6 8 L11 6 L12 2 L15 6 C19 8 20 13 18 21 Z',
  ARCHER: 'M8 3 C19 7 19 17 8 21 M8 3 V21 M3 12 H21 M18 9 L21 12 L18 15',
  SIEGE_RAM: 'M3 11 H18 L22 14 L18 17 H3 Z M5 11 L11 5 L17 11 M7 20 h1 M15 20 h1',
  DECOY: 'M6 22 V3 L19 6 L15 9 L19 12 L6 13',
  AMBUSH: 'M3 3 L9 9 M9 4 V9 H4 M21 3 L15 9 M15 4 V9 H20 M3 21 L9 15 M4 15 H9 V20 M21 21 L15 15 M20 15 H15 V20',
  CHU_SONGS: 'M9 18 V6 L19 4 V16 M9 18 C9 21 3 21 3 18 C3 15 9 15 9 18 M19 16 C19 19 13 19 13 16 C13 13 19 13 19 16',
  COMMANDER: 'M12 3 L14.6 9 L21 9.5 L16 13.8 L17.6 20 L12 16.6 L6.4 20 L8 13.8 L3 9.5 L9.4 9 Z',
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
