// Ink painting primitives: paper, wet washes, dry-brush strokes and landscape motifs.
// Every feature reseeds the generator first, so a repaint at any resolution gives identical strokes.

export const INK = '20,17,16';
export const CHU = '184,48,37';
export const HAN = '36,122,104';
export const GOLD = '184,144,47';
export const OCHRE = '176,134,82';
export const SLATE = '92,116,128';
export const MOSS = '96,108,84';
export const PAPER = '241,233,214';

let seed = 1;

export function reseed(...parts) {
  let h = 2166136261;
  for (const part of parts) {
    const text = String(part);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    h = Math.imul(h ^ 31, 16777619);
  }
  seed = h | 0;
}

export function rand() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const between = (a, b) => a + rand() * (b - a);

function deform(points, depth, spread) {
  let poly = points;
  for (let d = 0; d < depth; d++) {
    const next = [];
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[(i + 1) % poly.length];
      const len = Math.hypot(bx - ax, by - ay);
      const push = (rand() - 0.5) * len * spread;
      const nx = -(by - ay) / (len || 1);
      const ny = (bx - ax) / (len || 1);
      next.push(poly[i], [(ax + bx) / 2 + nx * push, (ay + by) / 2 + ny * push]);
    }
    poly = next;
  }
  return poly;
}

// Layered translucent polygons give a wet wash with a ragged, pooled edge.
export function wash(g, points, color, alpha, layers = 9, spread = 0.45) {
  const base = deform(points, 3, spread);
  g.fillStyle = `rgba(${color},${alpha / layers})`;
  for (let i = 0; i < layers; i++) {
    const p = deform(base, 2, spread * 0.8);
    g.beginPath();
    p.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  }
}

export const oval = (cx, cy, rx, ry, n = 9) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx * between(0.82, 1.18), cy + Math.sin(a) * ry * between(0.82, 1.18)];
  });

export function curve(points, steps = 14) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const at = (k) =>
        0.5 *
        (2 * p1[k] +
          (p2[k] - p0[k]) * t +
          (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t +
          (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

// A stroke is a bundle of bristles. Bristles drop out toward the tail for dry brush.
export function brush(g, points, width, { color = INK, alpha = 0.85, dry = 0.25, taper = 0.75 } = {}) {
  const path = curve(points);
  const bristles = Math.max(2, Math.ceil(width * 0.9));
  const weight = Math.min(1.7, Math.max(0.6, width / bristles + 0.5));
  g.lineCap = 'round';
  for (let b = 0; b < bristles; b++) {
    const offset = (b / (bristles - 1) - 0.5) * width;
    const edge = Math.abs(offset) / (width / 2 || 1);
    let down = false;
    g.beginPath();
    for (let i = 0; i < path.length; i++) {
      const t = i / (path.length - 1);
      const [x, y] = path[i];
      const [px, py] = path[Math.max(0, i - 1)];
      const [nx, ny] = path[Math.min(path.length - 1, i + 1)];
      const len = Math.hypot(nx - px, ny - py) || 1;
      const swell = 1 - taper * Math.pow(t, 1.6);
      const ox = (-(ny - py) / len) * offset * swell;
      const oy = ((nx - px) / len) * offset * swell;
      const lifted = rand() < dry * edge * t * 0.55;
      if (lifted) down = false;
      else if (!down) {
        g.moveTo(x + ox, y + oy);
        down = true;
      } else g.lineTo(x + ox, y + oy);
    }
    g.strokeStyle = `rgba(${color},${alpha * between(0.65, 1)})`;
    g.lineWidth = weight * between(0.75, 1.25);
    g.stroke();
  }
}

export function paper(g, w, h) {
  g.fillStyle = '#e9dfc9';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) {
    wash(g, oval(rand() * w, rand() * h, between(60, 240), between(40, 150)), i % 3 ? OCHRE : '120,104,82', between(0.04, 0.09), 5, 0.6);
  }
  const fibres = Math.min(12000, (w * h) / 130);
  for (let i = 0; i < fibres; i++) {
    g.strokeStyle = `rgba(${rand() < 0.5 ? '110,92,68' : '255,250,235'},${between(0.05, 0.2)})`;
    g.lineWidth = 0.7;
    const x = rand() * w;
    const y = rand() * h;
    const a = between(-0.7, 0.7);
    const l = between(2, 9);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
}

// Soft darkening toward the edges, like a sheet handled for years.
export function vignette(g, w, h, strength = 0.2) {
  const r = Math.hypot(w, h) / 2;
  const gradient = g.createRadialGradient(w / 2, h / 2, r * 0.45, w / 2, h / 2, r);
  gradient.addColorStop(0, 'rgba(120,92,58,0)');
  gradient.addColorStop(1, `rgba(94,70,44,${strength})`);
  g.fillStyle = gradient;
  g.fillRect(0, 0, w, h);
}

function jagged(points, amp) {
  let line = points;
  for (let depth = 0; depth < 3; depth++) {
    const next = [line[0]];
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1];
      const [bx, by] = line[i];
      next.push([(ax + bx) / 2 + between(-amp, amp) * 0.5, (ay + by) / 2 + between(-amp, amp)], line[i]);
    }
    line = next;
    amp *= 0.55;
  }
  return line;
}

function trace(g, points) {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

// A mountain in the shuimo manner: a graded wash that fades into mist at the foot, a tapering
// ridge line per flank, hemp fibre strokes running down the slopes and moss dots on the crest.
function mountain(g, cx, base, w, h, { color, alpha, foot, strokes, dots }) {
  const summit = [cx + w * between(-0.03, 0.08), base - h];
  const left = jagged(
    [summit, [cx - w * 0.1, base - h * between(0.64, 0.78)], [cx - w * 0.2, base - h * between(0.6, 0.72)], [cx - w * 0.32, base - h * between(0.28, 0.42)], [cx - w / 2, base]],
    h * 0.055
  );
  const right = jagged([summit, [cx + w * 0.15, base - h * between(0.66, 0.82)], [cx + w * 0.26, base - h * between(0.36, 0.52)], [cx + w / 2, base]], h * 0.055);
  const outline = [...[...left].reverse(), ...right.slice(1)];

  g.save();
  trace(g, outline);
  g.clip();
  const fade = g.createLinearGradient(0, base - h, 0, base);
  fade.addColorStop(0, `rgba(${color},${alpha * 0.82})`);
  fade.addColorStop(0.55, `rgba(${color},${alpha * 0.46})`);
  fade.addColorStop(1, `rgba(${color},${alpha * foot})`);
  g.fillStyle = fade;
  g.fillRect(cx - w / 2, base - h * 1.1, w, h * 1.1);
  wash(g, [summit, right[Math.floor(right.length * 0.55)], [cx + w * 0.2, base - h * 0.12], [cx + w * 0.02, base - h * 0.42]], color, alpha * 0.36, 7, 0.4);
  wash(g, [[cx - w * 0.14, base - h * 0.62], [cx - w * 0.02, base - h * 0.5], [cx - w * 0.2, base - h * 0.2], [cx - w * 0.3, base - h * 0.28]], color, alpha * 0.26, 6, 0.45);
  for (let i = 0; i < strokes; i++) {
    const flank = rand() < 0.62 ? right : left;
    const dir = flank === right ? 1 : -1;
    const [px, py] = flank[Math.floor(rand() * flank.length * 0.7)];
    const drop = h * between(0.02, 0.2);
    const run = h * between(0.09, 0.22);
    const sx = px - dir * w * between(0, 0.07);
    const sy = py + drop;
    brush(g, [[sx, sy], [sx + dir * run * 0.22, sy + run * 0.55], [sx + dir * run * 0.62, sy + run]], between(1, Math.max(1.5, w * 0.005)), {
      alpha: Math.min(0.9, alpha * between(0.45, 0.95)),
      dry: 0.55,
    });
  }
  g.restore();

  const ridge = { alpha: Math.min(0.95, alpha * 1.25), dry: 0.45, taper: 0.85 };
  const width = Math.max(1.6, w * 0.009);
  brush(g, left.slice(0, Math.ceil(left.length * 0.72)), width, ridge);
  brush(g, right.slice(0, Math.ceil(right.length * 0.8)), width * 1.2, ridge);

  for (let i = 0; i < dots; i++) {
    const flank = i % 2 ? left : right;
    const [px, py] = flank[Math.floor(rand() * flank.length * 0.55)];
    const size = Math.max(1, w * 0.0042);
    g.fillStyle = `rgba(${INK},${Math.min(0.9, alpha * between(0.7, 1.3))})`;
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.ellipse(px + between(-size, size) * 3, py + between(0, size * 3), size * between(0.7, 1.5), size * between(0.4, 0.9), between(-0.5, 0.5), 0, Math.PI * 2);
      g.fill();
    }
  }
}

export function peak(g, cx, base, w, h, alpha, color = SLATE) {
  mountain(g, cx, base, w, h, { color, alpha, foot: 0, strokes: 46, dots: 12 });
}

export function pine(g, x, y, s) {
  brush(g, [[x, y], [x - s * 0.05, y - s * 0.45], [x + s * 0.08, y - s * 0.9]], s * 0.085, { alpha: 0.92, dry: 0.1, taper: 0.6 });
  for (let tier = 0; tier < 4; tier++) {
    const ty = y - s * (0.38 + tier * 0.18);
    const span = s * (0.44 - tier * 0.075);
    const tx = x + (tier % 2 ? s * 0.09 : -s * 0.08);
    brush(g, [[x, ty + s * 0.07], [tx, ty + s * 0.02], [tx + (tier % 2 ? span : -span) * 0.8, ty + s * 0.01]], s * 0.028, { alpha: 0.85, taper: 0.8 });
    wash(g, oval(tx, ty, span, s * 0.07, 12), MOSS, 0.62, 6);
    wash(g, oval(tx + span * 0.1, ty + s * 0.02, span * 0.72, s * 0.04, 10), INK, 0.3, 5);
    const clusters = Math.max(4, Math.round((span / s) * 26));
    g.lineWidth = Math.max(0.7, s * 0.006);
    for (let i = 0; i < clusters; i++) {
      const nx = tx + between(-0.95, 0.95) * span;
      const ny = ty + between(-0.04, 0.03) * s;
      g.strokeStyle = `rgba(${INK},${between(0.5, 0.9)})`;
      g.beginPath();
      for (let k = 0; k <= 7; k++) {
        const a = -Math.PI + (k / 7) * Math.PI + between(-0.15, 0.15);
        const r = s * between(0.04, 0.07);
        g.moveTo(nx, ny);
        g.lineTo(nx + Math.cos(a) * r, ny + Math.sin(a) * r * 0.7);
      }
      g.stroke();
    }
  }
}

export function hill(g, x, y, c) {
  const style = { color: '138,108,74', foot: 0.3, strokes: 14, dots: 5 };
  const lean = between(-0.14, 0.14) * c;
  mountain(g, x - c * 0.22 + lean, y + c * 0.22, c * between(0.62, 0.8), c * between(0.34, 0.46), { ...style, alpha: 0.72 });
  mountain(g, x + c * 0.12 + lean, y + c * 0.4, c * between(0.8, 0.98), c * between(0.55, 0.7), { ...style, alpha: 0.92 });
  brush(g, [[x - c * 0.52, y + c * 0.42], [x - c * 0.1, y + c * 0.38], [x + c * 0.5, y + c * 0.43]], c * 0.035, { alpha: 0.45, dry: 0.7 });
}

export function rock(g, x, y, s) {
  const shape = [[x - s * 0.5, y], [x - s * 0.3, y - s * 0.34], [x + s * 0.08, y - s * 0.44], [x + s * 0.46, y - s * 0.16], [x + s * 0.5, y]];
  wash(g, shape, '104,94,80', 0.75, 6, 0.18);
  brush(g, shape.slice(0, 4), Math.max(1.4, s * 0.09), { alpha: 0.85, dry: 0.5 });
}

export function tuft(g, x, y, s) {
  const blades = 2 + Math.floor(rand() * 4);
  for (let k = 0; k < blades; k++) {
    brush(g, [[x + k * between(2, 4), y + between(-2, 2)], [x + k * between(2, 5) + between(-5, 5), y - between(s * 0.4, s)]], 1, {
      alpha: between(0.18, 0.4),
      dry: 0,
    });
  }
}

const shift = (points, normals, d) => points.map(([x, y], i) => [x + normals[i][0] * d, y + normals[i][1] * d]);

// Unit normals of a polyline, all turned to the same side as `toward`.
function normalsOf(points, toward) {
  return points.map((_, i) => {
    const [ax, ay] = points[Math.max(0, i - 1)];
    const [bx, by] = points[Math.min(points.length - 1, i + 1)];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const n = [-(by - ay) / len, (bx - ax) / len];
    return n[0] * toward[0] + n[1] * toward[1] < 0 ? [-n[0], -n[1]] : n;
  });
}

export function river(g, spine, c, toward) {
  const line = curve(spine, 3);
  const normals = normalsOf(line, toward);
  const last = line.length - 1;
  const width = line.map((_, i) => c * between(0.38, 0.52) * (i === 0 || i === last ? 0.55 : 1));
  const bank = (side, inset = 0) =>
    line.map(([x, y], i) => [x + normals[i][0] * side * (width[i] - inset), y + normals[i][1] * side * (width[i] - inset)]);
  const near = bank(1);
  const far = bank(-1);
  const half = Math.floor(last / 2);
  wash(g, [...far, ...[...near].reverse()], SLATE, 0.66, 14, 0.24);
  wash(g, [...bank(-1, c * 0.22), ...bank(1, c * 0.3).reverse()], '64,86,100', 0.38, 8, 0.36);
  brush(g, far.slice(0, half + 1), c * 0.08, { alpha: 0.8, dry: 0.75, taper: 0.7 });
  brush(g, far.slice(half), c * 0.06, { alpha: 0.7, dry: 0.7 });
  brush(g, near.slice(Math.floor(last / 3)), c * 0.07, { alpha: 0.75, dry: 0.75, taper: 0.6 });
  const ripples = Math.min(60, last * 2);
  for (let i = 0; i < ripples; i++) {
    const k = 1 + Math.floor(rand() * Math.max(1, last - 2));
    const [x, y] = line[k];
    const [tx, ty] = [line[k + 1][0] - x, line[k + 1][1] - y];
    const len = Math.hypot(tx, ty) || 1;
    const off = between(-0.28, 0.28) * c;
    const run = c * between(0.12, 0.34);
    const sx = x + normals[k][0] * off;
    const sy = y + normals[k][1] * off;
    brush(
      g,
      [[sx, sy], [sx + (tx / len) * run * 0.5 + between(-2, 2), sy + (ty / len) * run * 0.5 - between(0, 3)], [sx + (tx / len) * run, sy + (ty / len) * run]],
      between(1.2, 2.4),
      { color: i % 3 ? INK : '255,250,238', alpha: between(0.3, 0.7), dry: 0.4 }
    );
  }
  near
    .filter((_, i) => i % 4 === 2)
    .forEach(([bx, by]) => {
      for (let k = 0; k < 6; k++) {
        brush(g, [[bx + between(-5, 6), by + between(-4, 8)], [bx + between(-3, 12), by - between(c * 0.1, c * 0.28)]], 1.3, {
          alpha: 0.75,
          dry: 0,
        });
      }
    });
}

export function rampart(g, points, c, toward) {
  const normals = normalsOf(points, toward);
  const side = (d) => shift(points, normals, d);
  const shadow = (d) => side(d).map(([x, y]) => [x + c * 0.22, y + c * 0.18]);
  wash(g, [...shadow(c * 0.3), ...shadow(-c * 0.3).reverse()], INK, 0.28, 7, 0.14);
  wash(g, [...side(c * 0.3), ...side(-c * 0.3).reverse()], '122,108,90', 0.94, 9, 0.05);
  wash(g, [...side(c * 0.12), ...side(-c * 0.22).reverse()], '186,170,142', 0.6, 6, 0.06);
  brush(g, side(c * 0.32), c * 0.085, { alpha: 0.95, dry: 0.2, taper: 0.15 });
  brush(g, side(-c * 0.32), c * 0.06, { alpha: 0.85, dry: 0.35, taper: 0.2 });
  const line = curve(points, 30);
  const across = normalsOf(line, toward);
  for (let i = 4; i < line.length - 3; i += 9) {
    const [x, y] = line[i];
    const [nx, ny] = across[i];
    brush(g, [[x - nx * c * 0.24, y - ny * c * 0.24], [x + nx * c * 0.24, y + ny * c * 0.24]], 1.4, { alpha: 0.45, dry: 0.4 });
    brush(g, [[x, y], [x - ny * c * 0.16, y + nx * c * 0.16]], 1.3, { alpha: 0.38 });
    g.fillStyle = `rgba(${INK},0.92)`;
    g.fillRect(x + nx * c * 0.355 - c * 0.075, y + ny * c * 0.355 - c * 0.075, c * 0.15, c * 0.15);
    g.fillStyle = `rgba(${PAPER},0.55)`;
    g.fillRect(x + nx * c * 0.355 - c * 0.05, y + ny * c * 0.355 - c * 0.075, c * 0.1, c * 0.035);
  }
}

export function roof(g, x, y, w, h) {
  const shape = [
    [x - w / 2, y],
    [x - w * 0.3, y - h * 0.3],
    [x - w * 0.2, y - h],
    [x + w * 0.2, y - h],
    [x + w * 0.3, y - h * 0.3],
    [x + w / 2, y],
    [x + w * 0.3, y + h * 0.08],
    [x - w * 0.3, y + h * 0.08],
  ];
  wash(g, shape, '34,40,42', 0.95, 7, 0.05);
  brush(g, [[x - w * 0.56, y - h * 0.18], [x - w * 0.36, y + h * 0.04], [x, y + h * 0.08], [x + w * 0.36, y + h * 0.04], [x + w * 0.56, y - h * 0.18]], h * 0.16, {
    alpha: 0.95,
    taper: 0,
  });
  for (let i = -3; i <= 3; i++) {
    brush(g, [[x + i * w * 0.055, y - h * 0.9], [x + i * w * 0.095, y - h * 0.02]], 1.2, { color: '233,223,201', alpha: 0.42 });
  }
  brush(g, [[x - w * 0.22, y - h], [x, y - h * 1.08], [x + w * 0.22, y - h]], h * 0.12, { alpha: 0.95, taper: 0 });
}

function stoneBlock(g, x, y, w, h) {
  wash(g, [[x - w / 2, y], [x + w / 2, y], [x + w * 0.55, y + h], [x - w * 0.55, y + h]], '126,112,94', 0.96, 8, 0.04);
  brush(g, [[x - w / 2, y], [x - w * 0.55, y + h]], Math.max(1.4, w * 0.05), { alpha: 0.95 });
  brush(g, [[x + w / 2, y], [x + w * 0.55, y + h]], Math.max(1.4, w * 0.05), { alpha: 0.95 });
  brush(g, [[x - w * 0.56, y + h], [x + w * 0.56, y + h]], Math.max(1.6, h * 0.1), { alpha: 0.9, dry: 0.4 });
  for (let row = 1; row < 3; row++) {
    brush(g, [[x - w * 0.5, y + (h * row) / 3], [x + w * 0.5, y + (h * row) / 3]], 1, { alpha: 0.35, dry: 0.6 });
  }
}

export function gate(g, x, y, c, { breached = false } = {}) {
  wash(g, oval(x + c * 0.24, y + c * 0.5, c * 0.8, c * 0.2), INK, 0.3, 6);
  if (breached) {
    stoneBlock(g, x - c * 0.42, y + c * 0.04, c * 0.3, c * 0.5);
    stoneBlock(g, x + c * 0.42, y + c * 0.12, c * 0.3, c * 0.42);
    for (let i = 0; i < 9; i++) rock(g, x + between(-0.42, 0.42) * c, y + between(0.22, 0.6) * c, between(0.1, 0.24) * c);
    brush(g, [[x - c * 0.3, y + c * 0.5], [x + c * 0.12, y + c * 0.18], [x + c * 0.36, y + c * 0.44]], c * 0.07, { color: '96,66,40', alpha: 0.95, dry: 0.5 });
    return;
  }
  stoneBlock(g, x, y - c * 0.1, c * 1.12, c * 0.65);
  g.fillStyle = `rgba(${INK},0.93)`;
  g.beginPath();
  g.moveTo(x - c * 0.2, y + c * 0.55);
  g.lineTo(x - c * 0.2, y + c * 0.24);
  g.quadraticCurveTo(x, y + c * 0.02, x + c * 0.2, y + c * 0.24);
  g.lineTo(x + c * 0.2, y + c * 0.55);
  g.fill();
  g.fillStyle = `rgba(${GOLD},0.85)`;
  for (const dx of [-0.1, 0.1]) {
    for (const dy of [0.3, 0.42]) {
      g.beginPath();
      g.arc(x + dx * c, y + dy * c, c * 0.018, 0, Math.PI * 2);
      g.fill();
    }
  }
  roof(g, x, y - c * 0.06, c * 1.46, c * 0.34);
  wash(g, [[x - c * 0.3, y - c * 0.62], [x + c * 0.3, y - c * 0.62], [x + c * 0.3, y - c * 0.36], [x - c * 0.3, y - c * 0.36]], '146,52,40', 0.95, 6, 0.03);
  for (let i = -2; i <= 2; i++) brush(g, [[x + i * c * 0.12, y - c * 0.6], [x + i * c * 0.12, y - c * 0.38]], Math.max(1.2, c * 0.035), { alpha: 0.85 });
  roof(g, x, y - c * 0.6, c * 1.06, c * 0.3);
}

export function tower(g, x, y, c) {
  wash(g, oval(x + c * 0.2, y + c * 0.36, c * 0.55, c * 0.14), INK, 0.3, 5);
  stoneBlock(g, x, y - c * 0.1, c * 0.66, c * 0.46);
  g.fillStyle = `rgba(${INK},0.9)`;
  g.fillRect(x - c * 0.07, y + c * 0.07, c * 0.14, c * 0.14);
  roof(g, x, y - c * 0.08, c * 0.98, c * 0.28);
}

export function tent(g, x, y, c) {
  wash(g, oval(x, y + c * 0.34, c * 0.6, c * 0.16), CHU, 0.45, 7);
  wash(g, [[x - c * 0.5, y + c * 0.3], [x - c * 0.1, y - c * 0.14], [x + c * 0.32, y + c * 0.3]], '214,198,168', 0.98, 7, 0.05);
  wash(g, [[x - c * 0.14, y + c * 0.3], [x - c * 0.1, y + c * 0.02], [x + c * 0.02, y + c * 0.3]], INK, 0.75, 5, 0.05);
  brush(g, [[x - c * 0.52, y + c * 0.32], [x - c * 0.1, y - c * 0.16], [x + c * 0.34, y + c * 0.32]], c * 0.06, { alpha: 0.92 });
  brush(g, [[x - c * 0.52, y + c * 0.32], [x + c * 0.34, y + c * 0.32]], c * 0.04, { alpha: 0.8, dry: 0.4 });
}
