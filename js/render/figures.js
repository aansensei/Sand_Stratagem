// Painted soldiers. Each squad is a formation whose silhouette identifies the unit type,
// with armour and banners carrying the faction colour.

import { CHU, GOLD, HAN, INK, PAPER, brush, between, oval, reseed, wash } from './ink.js';

const factionColor = (faction) => (faction === 'HAN' ? HAN : CHU);

export function pennant(g, x, y, h, color) {
  brush(g, [[x, y], [x + 0.6, y - h]], Math.max(1.4, h * 0.035), { alpha: 0.95, dry: 0, taper: 0 });
  const flag = [[x + 1, y - h], [x + h * 0.56, y - h * 0.93], [x + h * 0.38, y - h * 0.8], [x + h * 0.52, y - h * 0.64], [x + 1, y - h * 0.66]];
  wash(g, flag, color, 0.98, 6, 0.08);
  brush(g, [flag[0], flag[1], flag[2], flag[3], flag[4]], 1.2, { alpha: 0.7, dry: 0.2, taper: 0 });
  g.fillStyle = `rgba(${GOLD},0.95)`;
  g.beginPath();
  g.arc(x + 0.6, y - h, Math.max(1.2, h * 0.04), 0, Math.PI * 2);
  g.fill();
}

function soldier(g, x, y, s, color) {
  brush(g, [[x - s * 0.1, y - s * 0.26], [x - s * 0.18, y]], s * 0.1, { dry: 0 });
  brush(g, [[x + s * 0.1, y - s * 0.26], [x + s * 0.17, y]], s * 0.1, { dry: 0 });

  g.beginPath();
  g.moveTo(x - s * 0.19, y - s * 0.66);
  g.quadraticCurveTo(x, y - s * 0.76, x + s * 0.19, y - s * 0.66);
  g.lineTo(x + s * 0.27, y - s * 0.22);
  g.lineTo(x - s * 0.27, y - s * 0.22);
  g.closePath();
  g.fillStyle = `rgb(${color})`;
  g.fill();
  g.strokeStyle = `rgb(${INK})`;
  g.lineWidth = Math.max(1, s * 0.05);
  g.stroke();
  brush(g, [[x - s * 0.22, y - s * 0.46], [x + s * 0.22, y - s * 0.46]], s * 0.05, { alpha: 0.75, dry: 0, taper: 0 });

  g.fillStyle = 'rgb(214,178,138)';
  g.beginPath();
  g.arc(x, y - s * 0.8, s * 0.13, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = `rgb(${INK})`;
  g.beginPath();
  g.moveTo(x - s * 0.2, y - s * 0.8);
  g.quadraticCurveTo(x, y - s * 1.14, x + s * 0.2, y - s * 0.8);
  g.closePath();
  g.fill();
  brush(g, [[x, y - s * 0.99], [x - s * 0.02, y - s * 1.1], [x - s * 0.14, y - s * 1.08]], s * 0.08, { color, alpha: 0.98, dry: 0 });
}

function spear(g, x, y, s) {
  brush(g, [[x, y], [x + s * 0.04, y - s * 1.45]], Math.max(1.1, s * 0.045), { color: '74,50,30', dry: 0, taper: 0 });
  g.fillStyle = `rgb(${INK})`;
  g.beginPath();
  g.moveTo(x + s * 0.05, y - s * 1.66);
  g.lineTo(x + s * 0.11, y - s * 1.45);
  g.lineTo(x - s * 0.03, y - s * 1.45);
  g.fill();
}

function shield(g, x, y, s, color) {
  g.fillStyle = `rgb(${color})`;
  g.strokeStyle = `rgb(${INK})`;
  g.lineWidth = Math.max(1.2, s * 0.07);
  g.beginPath();
  g.ellipse(x, y, s * 0.17, s * 0.27, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = `rgb(${GOLD})`;
  g.beginPath();
  g.arc(x, y, s * 0.055, 0, Math.PI * 2);
  g.fill();
}

function crossbow(g, x, y, s) {
  brush(g, [[x - s * 0.06, y - s * 0.52], [x + s * 0.5, y - s * 0.52]], s * 0.08, { color: '74,50,30', alpha: 0.98, dry: 0, taper: 0 });
  brush(g, [[x + s * 0.34, y - s * 0.86], [x + s * 0.52, y - s * 0.52], [x + s * 0.34, y - s * 0.18]], s * 0.06, { dry: 0, taper: 0 });
  brush(g, [[x + s * 0.34, y - s * 0.86], [x + s * 0.12, y - s * 0.52], [x + s * 0.34, y - s * 0.18]], 0.9, { dry: 0, taper: 0 });
}

function horseman(g, x, y, s, color, coat) {
  const legs = [
    [[-0.3, -0.42], [-0.44, -0.18], [-0.4, 0]],
    [[-0.18, -0.4], [-0.14, -0.2], [-0.24, 0]],
    [[0.24, -0.4], [0.3, -0.2], [0.27, 0]],
    [[0.36, -0.44], [0.58, -0.3], [0.54, -0.1]],
  ];
  for (const leg of legs) brush(g, leg.map(([a, b]) => [x + a * s, y + b * s]), s * 0.08, { color: coat, alpha: 0.98, dry: 0, taper: 0.3 });
  g.fillStyle = `rgb(${coat})`;
  g.beginPath();
  g.ellipse(x, y - s * 0.5, s * 0.46, s * 0.22, -0.06, 0, Math.PI * 2);
  g.fill();
  brush(g, [[x + s * 0.3, y - s * 0.55], [x + s * 0.55, y - s * 0.92], [x + s * 0.78, y - s * 0.84]], s * 0.21, { color: coat, alpha: 0.98, dry: 0, taper: 0.45 });
  brush(g, [[x + s * 0.53, y - s * 0.93], [x + s * 0.5, y - s * 1.1]], s * 0.07, { dry: 0 });
  brush(g, [[x + s * 0.34, y - s * 0.72], [x + s * 0.5, y - s * 0.96]], s * 0.08, { dry: 0.6 });
  brush(g, [[x - s * 0.4, y - s * 0.56], [x - s * 0.68, y - s * 0.5], [x - s * 0.74, y - s * 0.14]], s * 0.14, { dry: 0.7 });
  wash(g, [[x - s * 0.24, y - s * 0.62], [x + s * 0.18, y - s * 0.64], [x + s * 0.2, y - s * 0.34], [x - s * 0.26, y - s * 0.34]], color, 0.98, 5, 0.06);
  soldier(g, x - s * 0.02, y - s * 0.44, s * 0.66, color);
  brush(g, [[x - s * 0.3, y - s * 0.56], [x + s * 0.66, y - s * 1.36]], Math.max(1.1, s * 0.045), { color: '74,50,30', dry: 0, taper: 0 });
}

function ram(g, x, y, c, color) {
  const base = y + c * 0.22;
  soldier(g, x - c * 0.47, base + c * 0.1, c * 0.3, color);
  brush(g, [[x - c * 0.3, base - c * 0.22], [x - c * 0.32, base]], c * 0.06, { color: '74,50,30', alpha: 0.98 });
  brush(g, [[x + c * 0.3, base - c * 0.22], [x + c * 0.32, base]], c * 0.06, { color: '74,50,30', alpha: 0.98 });
  brush(g, [[x - c * 0.36, base - c * 0.13], [x + c * 0.52, base - c * 0.15]], c * 0.13, { color: '112,76,44', alpha: 0.99, dry: 0, taper: 0 });
  g.fillStyle = `rgb(${INK})`;
  g.beginPath();
  g.moveTo(x + c * 0.48, base - c * 0.25);
  g.lineTo(x + c * 0.63, base - c * 0.15);
  g.lineTo(x + c * 0.48, base - c * 0.05);
  g.fill();
  const hide = [[x - c * 0.42, base - c * 0.2], [x - c * 0.14, base - c * 0.52], [x + c * 0.14, base - c * 0.52], [x + c * 0.42, base - c * 0.2]];
  wash(g, hide, '138,100,62', 0.99, 7, 0.06);
  brush(g, hide, c * 0.07, { alpha: 0.95, dry: 0.2, taper: 0.15 });
  for (let i = -1; i <= 1; i++) brush(g, [[x + i * c * 0.11, base - c * 0.5], [x + i * c * 0.2, base - c * 0.23]], 1.1, { alpha: 0.55, dry: 0.3 });
  for (const dx of [-0.22, 0.22]) {
    const wx = x + dx * c;
    const wy = base + c * 0.03;
    g.fillStyle = 'rgb(120,86,52)';
    g.strokeStyle = `rgb(${INK})`;
    g.lineWidth = Math.max(1.6, c * 0.045);
    g.beginPath();
    g.arc(wx, wy, c * 0.11, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.lineWidth = Math.max(0.8, c * 0.018);
    g.beginPath();
    for (let a = 0; a < 4; a++) {
      const ang = (a * Math.PI) / 4;
      g.moveTo(wx - Math.cos(ang) * c * 0.11, wy - Math.sin(ang) * c * 0.11);
      g.lineTo(wx + Math.cos(ang) * c * 0.11, wy + Math.sin(ang) * c * 0.11);
    }
    g.stroke();
  }
  soldier(g, x + c * 0.02, base + c * 0.2, c * 0.3, color);
  pennant(g, x, base - c * 0.5, c * 0.34, color);
}

function towerShield(g, x, y, s, color) {
  g.fillStyle = `rgb(${color})`;
  g.strokeStyle = `rgb(${INK})`;
  g.lineWidth = Math.max(1.4, s * 0.08);
  g.fillRect(x - s * 0.2, y - s * 0.34, s * 0.4, s * 0.56);
  g.strokeRect(x - s * 0.2, y - s * 0.34, s * 0.4, s * 0.56);
  g.fillStyle = `rgb(${GOLD})`;
  g.fillRect(x - s * 0.06, y - s * 0.14, s * 0.12, s * 0.18);
}

function bow(g, x, y, s) {
  g.strokeStyle = `rgb(${INK})`;
  g.lineWidth = Math.max(1.2, s * 0.06);
  g.beginPath();
  g.arc(x + s * 0.14, y - s * 0.5, s * 0.34, -Math.PI * 0.42, Math.PI * 0.42);
  g.stroke();
  brush(g, [[x - s * 0.04, y - s * 0.5], [x + s * 0.5, y - s * 0.5]], 1.1, { dry: 0, taper: 0 });
}

function siegeTowerArt(g, x, y, c, color) {
  const base = y + c * 0.26;
  const w = c * 0.56;
  const h = c * 0.96;
  wash(g, [[x - w * 0.5, base], [x - w * 0.42, base - h], [x + w * 0.42, base - h], [x + w * 0.5, base]], '124,90,56', 0.98, 7, 0.04);
  brush(g, [[x - w * 0.5, base], [x - w * 0.42, base - h], [x + w * 0.42, base - h], [x + w * 0.5, base], [x - w * 0.5, base]], c * 0.06, { alpha: 0.96, dry: 0.15, taper: 0 });
  for (let i = 1; i <= 2; i++) {
    const ty = base - (h * i) / 3;
    brush(g, [[x - w * 0.46, ty], [x + w * 0.46, ty]], c * 0.05, { alpha: 0.85, dry: 0.1, taper: 0 });
  }
  brush(g, [[x + w * 0.42, base - h * 0.65], [x + w * 0.84, base - h * 0.72]], c * 0.07, { color: '92,62,36', alpha: 0.95, dry: 0, taper: 0 });
  pennant(g, x - w * 0.1, base - h, c * 0.45, color);
  soldier(g, x - c * 0.36, base + c * 0.04, c * 0.28, color);
}

function trebuchetArt(g, x, y, c, color) {
  const base = y + c * 0.24;
  brush(g, [[x - c * 0.42, base], [x + c * 0.42, base]], c * 0.08, { color: '90,62,38', alpha: 0.98, dry: 0, taper: 0 });
  brush(g, [[x - c * 0.24, base], [x, base - c * 0.62], [x + c * 0.24, base]], c * 0.07, { color: '90,62,38', alpha: 0.98, dry: 0.1, taper: 0 });
  brush(g, [[x - c * 0.44, base - c * 0.28], [x + c * 0.36, base - c * 0.88]], c * 0.065, { color: '116,80,46', alpha: 0.98, dry: 0, taper: 0.2 });
  g.fillStyle = `rgb(${INK})`;
  g.fillRect(x - c * 0.48, base - c * 0.3, c * 0.18, c * 0.2);
  g.fillStyle = 'rgb(110,104,96)';
  g.beginPath();
  g.arc(x + c * 0.38, base - c * 0.9, c * 0.08, 0, Math.PI * 2);
  g.fill();
  soldier(g, x - c * 0.34, base + c * 0.05, c * 0.28, color);
  pennant(g, x + c * 0.18, base, c * 0.38, color);
}

function greatCrossbowArt(g, x, y, c, color) {
  const base = y + c * 0.22;
  brush(g, [[x - c * 0.36, base - c * 0.18], [x + c * 0.5, base - c * 0.22]], c * 0.09, { color: '96,64,36', alpha: 0.98, dry: 0, taper: 0 });
  brush(g, [[x + c * 0.14, base - c * 0.56], [x + c * 0.36, base - c * 0.2], [x + c * 0.14, base + c * 0.14]], c * 0.075, { color: INK, alpha: 0.98, dry: 0, taper: 0 });
  brush(g, [[x - c * 0.18, base - c * 0.2], [x + c * 0.62, base - c * 0.22]], c * 0.04, { color: GOLD, alpha: 0.98, dry: 0, taper: 0 });
  for (const dx of [-0.18, 0.14]) {
    g.fillStyle = 'rgb(110,78,48)';
    g.strokeStyle = `rgb(${INK})`;
    g.lineWidth = Math.max(1.4, c * 0.04);
    g.beginPath();
    g.arc(x + dx * c, base + c * 0.02, c * 0.1, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  soldier(g, x - c * 0.34, base + c * 0.05, c * 0.28, color);
  pennant(g, x - c * 0.42, base, c * 0.38, color);
}

function squadBody(g, type, x, y, c, color) {
  if (type === 'INFANTRY') {
    pennant(g, x - c * 0.34, y + c * 0.14, c * 0.78, color);
    for (const [dx, dy] of [[-0.18, 0.06], [0.08, 0.02], [0.32, 0.06]]) spear(g, x + dx * c + c * 0.08, y + dy * c, c * 0.36);
    for (const [dx, dy] of [[-0.18, 0.06], [0.08, 0.02], [0.32, 0.06], [-0.06, 0.3], [0.2, 0.3]]) {
      const px = x + dx * c;
      const py = y + dy * c;
      soldier(g, px, py, c * 0.38, color);
      shield(g, px - c * 0.04, py - c * 0.12, c * 0.3, color);
    }
  } else if (type === 'SPEARMEN') {
    pennant(g, x - c * 0.36, y + c * 0.14, c * 0.78, color);
    for (const [dx, dy] of [[-0.2, 0.06], [0.02, 0.02], [0.22, 0.06], [-0.08, 0.28], [0.16, 0.28]]) {
      const px = x + dx * c;
      const py = y + dy * c;
      spear(g, px + c * 0.1, py, c * 0.46);
      soldier(g, px, py, c * 0.36, color);
    }
  } else if (type === 'HEAVY_SHIELD') {
    pennant(g, x - c * 0.38, y + c * 0.12, c * 0.82, color);
    for (const [dx, dy] of [[-0.18, 0.06], [0.08, 0.04], [0.32, 0.08], [-0.06, 0.29], [0.2, 0.3]]) {
      const px = x + dx * c;
      const py = y + dy * c;
      soldier(g, px, py, c * 0.39, color);
      towerShield(g, px + c * 0.02, py - c * 0.12, c * 0.36, color);
    }
  } else if (type === 'SHOCK_SWORDS') {
    pennant(g, x - c * 0.36, y + c * 0.14, c * 0.76, color);
    for (const [dx, dy] of [[-0.18, 0.06], [0.08, 0.02], [-0.04, 0.28], [0.22, 0.26]]) {
      const px = x + dx * c;
      const py = y + dy * c;
      soldier(g, px, py, c * 0.38, color);
      brush(g, [[px + c * 0.04, py - c * 0.16], [px + c * 0.28, py - c * 0.42]], c * 0.045, { color: INK, alpha: 0.98, dry: 0, taper: 0.5 });
      brush(g, [[px - c * 0.08, py - c * 0.14], [px + c * 0.16, py - c * 0.38]], c * 0.04, { color: GOLD, alpha: 0.9, dry: 0, taper: 0.5 });
    }
  } else if (type === 'ENGINEER') {
    pennant(g, x - c * 0.36, y + c * 0.14, c * 0.68, color);
    for (const [dx, dy] of [[-0.16, 0.08], [0.16, 0.06], [0.0, 0.28]]) {
      const px = x + dx * c;
      const py = y + dy * c;
      soldier(g, px, py, c * 0.37, color);
      brush(g, [[px - c * 0.12, py - c * 0.22], [px + c * 0.2, py - c * 0.36]], c * 0.04, { color: '84,56,34', alpha: 0.98, dry: 0, taper: 0 });
      brush(g, [[px + c * 0.14, py - c * 0.42], [px + c * 0.24, py - c * 0.28]], c * 0.045, { color: INK, alpha: 0.95, dry: 0, taper: 0 });
    }
  } else if (type === 'GENERAL') {
    pennant(g, x - c * 0.42, y + c * 0.14, c * 0.96, GOLD);
    pennant(g, x + c * 0.24, y + c * 0.12, c * 0.88, color);
    horseman(g, x, y + c * 0.24, c * 0.54, color, '34,24,20');
    g.fillStyle = `rgb(${GOLD})`;
    g.beginPath();
    g.arc(x, y - c * 0.44, c * 0.09, 0, Math.PI * 2);
    g.fill();
  } else if (type === 'ARCHER') {
    pennant(g, x - c * 0.36, y + c * 0.14, c * 0.72, color);
    for (const [dx, dy] of [[-0.16, 0.06], [0.18, 0.02], [-0.04, 0.3], [0.28, 0.27]]) {
      const px = x + dx * c;
      const py = y + dy * c;
      soldier(g, px, py, c * 0.38, color);
      crossbow(g, px, py, c * 0.36);
    }
  } else if (type === 'HORSE_ARCHER') {
    pennant(g, x - c * 0.4, y + c * 0.12, c * 0.76, color);
    for (const [hx, hy, coat] of [[-0.14, 0.14, '108,70,42'], [0.18, 0.28, '62,44,32']]) {
      horseman(g, x + hx * c, y + hy * c, c * 0.4, color, coat);
      bow(g, x + hx * c + c * 0.06, y + hy * c - c * 0.04, c * 0.38);
    }
  } else if (type === 'CAVALRY') {
    pennant(g, x - c * 0.4, y + c * 0.12, c * 0.8, color);
    horseman(g, x - c * 0.02, y + c * 0.08, c * 0.42, color, '40,30,24');
    horseman(g, x + c * 0.2, y + c * 0.31, c * 0.42, color, '108,70,42');
    horseman(g, x - c * 0.24, y + c * 0.34, c * 0.42, color, '20,17,16');
  } else if (type === 'SIEGE_TOWER') {
    siegeTowerArt(g, x, y, c, color);
  } else if (type === 'TREBUCHET') {
    trebuchetArt(g, x, y, c, color);
  } else if (type === 'GREAT_CROSSBOW') {
    greatCrossbowArt(g, x, y, c, color);
  } else {
    ram(g, x, y, c, color);
  }
}

// Draws one squad centred on (x, y) for a cell of size c.
export function squad(g, type, faction, x, y, c, variant = 0) {
  reseed('squad', type, faction, variant);
  const color = factionColor(faction);
  wash(g, oval(x, y + c * 0.28, c * 0.47, c * 0.14), color, 0.62, 7);
  squadBody(g, type, x, y, c, color);
}

// An unscouted enemy: a blot of ink with flecks around it.
export function hiddenBlot(g, x, y, c) {
  reseed('hidden', Math.round(x), Math.round(y));
  wash(g, oval(x, y, c * 0.38, c * 0.32), INK, 0.66, 14, 0.75);
  wash(g, oval(x + c * 0.04, y + c * 0.03, c * 0.22, c * 0.19), INK, 0.6, 8, 0.6);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = `rgba(${INK},${between(0.3, 0.7)})`;
    g.beginPath();
    g.arc(x + between(-0.46, 0.46) * c, y + between(-0.38, 0.38) * c, between(0.8, c * 0.04), 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = `rgba(${PAPER},0.92)`;
  g.font = `800 ${Math.round(c * 0.38)}px 'Alegreya SC', Georgia, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('?', x, y + c * 0.01);
}

// Offscreen sprite with a paper halo so figures stay readable over trees, walls and water.
export function makeSprite(size, density, paint, { halo = true } = {}) {
  const create = () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.max(1, Math.ceil(size * density));
    return canvas;
  };
  const art = create();
  const g = art.getContext('2d');
  g.scale(density, density);
  paint(g, size);
  if (!halo) return art;
  const framed = create();
  const f = framed.getContext('2d');
  f.shadowColor = `rgba(${PAPER},1)`;
  f.shadowBlur = size * density * 0.035;
  f.drawImage(art, 0, 0);
  f.drawImage(art, 0, 0);
  f.shadowColor = 'transparent';
  f.drawImage(art, 0, 0);
  return framed;
}

const portraits = new Map();

// Small painted squad used as the unit portrait in the ledger.
export function unitPortrait(type, faction = 'HAN') {
  const key = `${faction}:${type}`;
  if (!portraits.has(key)) {
    const size = 72;
    const canvas = makeSprite(size, 2, (g) => squad(g, type, faction, size * 0.5, size * 0.6, size * 0.82), { halo: false });
    portraits.set(key, canvas.toDataURL('image/png'));
  }
  return portraits.get(key);
}
