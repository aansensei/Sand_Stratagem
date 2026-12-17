// Living ink wash painting behind the menu screens.
// Heavy landscape layers are painted once per viewport size, then animated in WebGL:
// parallax from pointer or tilt, drifting mist banks, rippling banners, rising smoke,
// flickering lantern glow and occasional birds. Without WebGL the painting stays still.

import {
  CHU,
  GOLD,
  HAN,
  INK,
  MOSS,
  OCHRE,
  PAPER,
  SLATE,
  between,
  campfire,
  commandTent,
  dryRidge,
  foldedPennant,
  fortressGate,
  fortressTower,
  horizonBleed,
  inkFrame,
  marchingColumn,
  oval,
  paper,
  pine,
  rampart,
  reseed,
  river,
  rock,
  siegeScaffold,
  skyFlecks,
  tuft,
  vignette,
  wash,
} from './ink.js';
import { squad } from './figures.js';

const FRAME_MS = 1000 / 30;

const TIME_PALETTES = {
  dawn: {
    skyTop: 'rgba(184,144,47,0.22)',
    skyMid: 'rgba(184,48,37,0.12)',
    skyLow: 'rgba(233,223,201,0)',
    bleedColor: '164,124,96',
    bleedAlpha: 0.17,
    sunColor: '196,92,54',
    sunHalo: GOLD,
    sunAlpha: 0.78,
    sunSize: 0.25,
    sunY: 0.24,
    sunYPortrait: 0.27,
    mist: [0.935, 0.912, 0.852],
    shadowDir: -0.34,
    glow: 0.72,
    vignette: 0.22,
  },
  day: {
    skyTop: 'rgba(176,134,82,0.28)',
    skyMid: 'rgba(184,144,47,0.08)',
    skyLow: 'rgba(233,223,201,0)',
    bleedColor: SLATE,
    bleedAlpha: 0.13,
    sunColor: CHU,
    sunHalo: OCHRE,
    sunAlpha: 0.84,
    sunSize: 0.2,
    sunY: 0.16,
    sunYPortrait: 0.23,
    mist: [0.945, 0.914, 0.839],
    shadowDir: 0.24,
    glow: 0.42,
    vignette: 0.2,
  },
  dusk: {
    skyTop: 'rgba(146,84,48,0.34)',
    skyMid: 'rgba(184,48,37,0.16)',
    skyLow: 'rgba(184,144,47,0.04)',
    bleedColor: '154,88,54',
    bleedAlpha: 0.22,
    sunColor: CHU,
    sunHalo: CHU,
    sunAlpha: 0.88,
    sunSize: 0.27,
    sunY: 0.26,
    sunYPortrait: 0.28,
    mist: [0.912, 0.854, 0.742],
    shadowDir: 0.4,
    glow: 1.0,
    vignette: 0.28,
  },
};

function pickTimeOfDay() {
  try {
    const param = new URLSearchParams(window.location.search).get('tod');
    if (param && TIME_PALETTES[param]) return param;
  } catch {
    // Ignore restricted location access.
  }
  const list = ['dawn', 'day', 'dusk'];
  return list[Math.floor(Math.random() * list.length)];
}

function drawDistantOutpost(g, x, y, s) {
  // Pale ink silhouette of a secondary pass watchtower in the far mist.
  wash(g, [[x - s * 1.4, y + s * 0.28], [x - s * 0.5, y + s * 0.18], [x + s * 0.6, y + s * 0.2], [x + s * 1.45, y + s * 0.3], [x + s * 1.45, y + s * 0.52], [x - s * 1.4, y + s * 0.52]], SLATE, 0.34, 4, 0.08);
  wash(g, [[x - s * 0.32, y - s * 0.18], [x + s * 0.32, y - s * 0.18], [x + s * 0.36, y + s * 0.22], [x - s * 0.36, y + s * 0.22]], INK, 0.26, 4, 0.05);
  wash(g, [[x - s * 0.52, y - s * 0.16], [x - s * 0.16, y - s * 0.44], [x + s * 0.16, y - s * 0.44], [x + s * 0.52, y - s * 0.16]], INK, 0.32, 4, 0.04);
  // Secondary flanking turret silhouette.
  wash(g, [[x - s * 0.95, y - s * 0.02], [x - s * 0.62, y - s * 0.02], [x - s * 0.6, y + s * 0.22], [x - s * 0.97, y + s * 0.22]], INK, 0.22, 3, 0.05);
  wash(g, [[x - s * 1.06, y - s * 0.01], [x - s * 0.78, y - s * 0.22], [x - s * 0.51, y - s * 0.01]], INK, 0.26, 3, 0.04);
  // Faint Chu banner silhouette atop the distant watchtower.
  g.strokeStyle = `rgba(${INK},0.28)`;
  g.lineWidth = Math.max(0.8, s * 0.03);
  g.beginPath();
  g.moveTo(x, y - s * 0.42);
  g.lineTo(x, y - s * 0.85);
  g.stroke();
  g.fillStyle = `rgba(${CHU},0.32)`;
  g.beginPath();
  g.moveTo(x, y - s * 0.84);
  g.lineTo(x + s * 0.32, y - s * 0.76);
  g.lineTo(x, y - s * 0.66);
  g.closePath();
  g.fill();
}

function paintLayers(width, height, density, timeOfDay) {
  const pal = TIME_PALETTES[timeOfDay] || TIME_PALETTES.day;
  const portrait = height > width;
  const shortLandscape = !portrait && height <= 460;
  const c = portrait
    ? Math.min(width * 0.33, height * 0.145)
    : shortLandscape
      ? Math.min(height * 0.25, width * 0.15)
      : Math.min(height * 0.26, width * 0.165);
  const fx = portrait ? width * 0.53 : width * 0.66;
  const ground = height * (portrait ? 0.39 : shortLandscape ? 0.53 : 0.56);

  const layer = (name, draw) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    const g = canvas.getContext('2d');
    g.scale(density, density);
    reseed('menu', name);
    draw(g);
    return canvas;
  };

  const sky = layer('sky', (g) => {
    paper(g, width, height);
    const glow = g.createLinearGradient(0, 0, 0, ground * 1.05);
    glow.addColorStop(0, pal.skyTop);
    glow.addColorStop(0.58, pal.skyMid);
    glow.addColorStop(1, pal.skyLow);
    g.fillStyle = glow;
    g.fillRect(0, 0, width, ground * 1.05);

    skyFlecks(g, width, ground * 0.92, portrait ? 55 : 95);

    const sunX = portrait ? width * 0.82 : width * 0.87;
    const sunY = height * (portrait ? pal.sunYPortrait : pal.sunY);
    const sunR = c * pal.sunSize;
    wash(g, oval(sunX, sunY, sunR * 1.65, sunR * 1.65, 16), pal.sunHalo, 0.16, 6, 0.18);
    const disc = Array.from({ length: 28 }, (_, i) => [
      sunX + Math.cos((i / 28) * Math.PI * 2) * sunR,
      sunY + Math.sin((i / 28) * Math.PI * 2) * sunR,
    ]);
    wash(g, disc, pal.sunColor, pal.sunAlpha, 9, 0.05);

    // Horizon ink bleed and barely visible distant ridge line.
    horizonBleed(g, width, ground - c * 0.5, c * 0.55, pal.bleedColor, pal.bleedAlpha);
    for (const [dx, h, alpha] of [
      [-3.4, 1.05, 0.09],
      [-1.7, 1.35, 0.11],
      [0.15, 0.95, 0.08],
      [1.85, 1.4, 0.12],
      [3.3, 1.05, 0.09],
    ]) {
      dryRidge(g, fx + dx * c, ground - c * 0.42, c * 3.4, c * h, alpha, SLATE, { strokes: 10, dots: 0, dryEdge: 0.4, ridgeScale: 0.7 });
    }
  });

  const far = layer('far', (g) => {
    for (const [dx, h, alpha] of [
      [-2.8, 1.45, 0.24],
      [-1.05, 1.12, 0.2],
      [0.88, 1.6, 0.27],
      [2.55, 1.28, 0.22],
    ]) {
      dryRidge(g, fx + dx * c, ground - c * 0.18, c * 3.1, c * h, alpha, SLATE, { strokes: 22, dots: 5, dryEdge: 0.62, ridgeScale: 0.9 });
    }
    // Second fortress watchtower silhouette perched on a misty pass ridge.
    const outpostX = portrait ? fx - c * 0.96 : fx - c * 1.04;
    const outpostY = ground - c * (portrait ? 0.62 : 0.68);
    drawDistantOutpost(g, outpostX, outpostY, c * 0.34);

    // Mist bank hiding the feet of the far range.
    wash(g, oval(fx - c * 1.2, ground - c * 0.2, c * 2.9, c * 0.28), PAPER, 0.82, 8, 0.42);
    wash(g, oval(fx + c * 1.5, ground - c * 0.22, c * 2.4, c * 0.25), PAPER, 0.78, 7, 0.42);
  });

  const mid = layer('mid', (g) => {
    dryRidge(g, fx - c * 1.85, ground + c * 0.12, c * 3.15, c * 1.82, 0.64, SLATE, { strokes: 42, dots: 12, dryEdge: 0.74, ridgeScale: 1.15 });
    dryRidge(g, fx + c * 1.72, ground + c * 0.06, c * 3.45, c * 2.04, 0.72, SLATE, { strokes: 46, dots: 14, dryEdge: 0.76, ridgeScale: 1.2 });
    dryRidge(g, fx + c * 0.22, ground - c * 0.02, c * 2.55, c * 1.15, 0.34, SLATE, { strokes: 24, dots: 6, dryEdge: 0.65, ridgeScale: 0.95 });
    dryRidge(g, fx - c * 3.65, ground + c * 0.3, c * 2.85, c * 1.18, 0.42, SLATE, { strokes: 26, dots: 7, dryEdge: 0.68, ridgeScale: 1.0 });

    // Distant pine groves along the misty foothills for spatial scale.
    for (const [dx, dy, s] of [
      [-2.5, 0.06, 0.24],
      [-2.25, 0.1, 0.19],
      [-1.18, 0.08, 0.22],
      [1.25, 0.04, 0.23],
      [2.12, 0.1, 0.28],
    ]) {
      pine(g, fx + dx * c, ground + dy * c, s * c);
    }

    // Winding midground river and shallow ford.
    const riverSpine = [
      [fx - c * 2.55, ground + c * 0.16],
      [fx - c * 1.82, ground + c * 0.22],
      [fx - c * 1.08, ground + c * 0.26],
      [fx - c * 0.36, ground + c * 0.32],
      [fx + c * 0.45, ground + c * 0.36],
    ];
    river(g, riverSpine, c * 0.32, [0, 1]);

    // Winding dirt road and small distant column of Han soldiers marching across the ford.
    const roadPoints = [
      [fx - c * 2.35, ground + c * 0.32],
      [fx - c * 1.66, ground + c * 0.24],
      [fx - c * 1.15, ground + c * 0.3],
      [fx - c * 0.68, ground + c * 0.4],
    ];
    marchingColumn(g, roadPoints, 11, c * 0.095, HAN);

    // Midground mist banks sitting between the peaks, river and fortress base.
    wash(g, oval(fx - c * 0.65, ground - c * 0.02, c * 2.45, c * 0.24), PAPER, 0.88, 9, 0.4);
    wash(g, oval(fx + c * 1.82, ground - c * 0.1, c * 1.85, c * 0.2), PAPER, 0.8, 8, 0.4);
  });

  const fort = layer('fort', (g) => {
    wash(g, oval(fx, ground + c * 0.72, c * 3.3, c * 0.48), OCHRE, 0.54, 9, 0.3);
    const wall = c * 0.62;
    rampart(g, [[fx - c * 2.52, ground + c * 0.62], [fx - c * 1.62, ground + c * 0.34], [fx - c * 0.6, ground + c * 0.3]], wall, [0, 1]);
    rampart(g, [[fx + c * 0.6, ground + c * 0.3], [fx + c * 1.62, ground + c * 0.32], [fx + c * 2.72, ground + c * 0.56]], wall, [0, 1]);

    // Moss and rock washes grounding the curtain walls into the hillside.
    for (const [dx, dy, s] of [[-2.1, 0.64, 0.22], [-1.25, 0.54, 0.18], [1.22, 0.54, 0.18], [2.15, 0.62, 0.24]]) {
      wash(g, oval(fx + dx * c, ground + dy * c, s * c * 1.3, s * c * 0.42), MOSS, 0.48, 4, 0.35);
      rock(g, fx + dx * c, ground + dy * c, s * c);
    }

    fortressGate(g, fx, ground, c, { shadowDir: pal.shadowDir });
    fortressTower(g, fx - c * 1.65, ground + c * 0.1, c * 0.6, { shadowDir: pal.shadowDir });
    fortressTower(g, fx + c * 1.65, ground + c * 0.08, c * 0.6, { shadowDir: pal.shadowDir });

    for (const [dx, dy, s] of [
      [-2.58, 0.62, 0.74],
      [-2.24, 0.78, 0.5],
      [2.62, 0.66, 0.82],
      [2.28, 0.82, 0.52],
      [-1.04, 0.56, 0.32],
      [1.12, 0.58, 0.35],
    ]) {
      pine(g, fx + dx * c, ground + dy * c, s * c);
    }
  });

  const chuBanners = [
    [fx - c * 0.02, ground - c * 0.94, c * 0.6],
    [fx - c * 1.66, ground - c * 0.19, c * 0.47],
    [fx + c * 1.66, ground - c * 0.21, c * 0.47],
  ];
  const flags = layer('flags', (g) => {
    for (const [x, y, h] of chuBanners) foldedPennant(g, x, y, h, CHU);
  });

  const line = ground + c * 0.88;
  const tentX = fx - c * (portrait ? 1.04 : 1.62);
  const tentY = line + c * (portrait ? 0.3 : 0.08);
  const scaffoldX = fx + c * (portrait ? 1.02 : 1.18);
  const scaffoldY = line - c * 0.04;
  const campFire1 = [tentX + c * 0.52, tentY + c * 0.34];
  const campFire2 = [scaffoldX - c * 0.46, scaffoldY + c * 0.34];
  const gateLantern = [fx + c * 0.44, ground];
  const gateBrazier = [fx - c * 0.46, ground + c * 0.46];

  const hanBanners = [
    [tentX - c * (portrait ? 0.82 : 1.4), tentY + c * 0.3, c * 0.46],
    [fx - c * (portrait ? 1.55 : 3.7), line + c * 0.16, c * 0.42],
  ];

  const fore = layer('fore', (g) => {
    wash(g, oval(fx - c * 0.7, line + c * 0.26, c * 2.1, c * 0.26), INK, 0.18, 7, 0.4);

    // Han command tent and flanking campfires.
    commandTent(g, tentX, tentY, c * 0.56, HAN);
    campfire(g, campFire1[0], campFire1[1], c * 0.34);

    // Siege tower under construction on the right flank.
    siegeScaffold(g, scaffoldX, scaffoldY, c * 0.64);
    campfire(g, campFire2[0], campFire2[1], c * 0.3);

    // Han banners stand behind the army so the soldiers in front hide their poles.
    for (const [x, y, h] of hanBanners) foldedPennant(g, x, y, h, HAN);

    // Besieging Han army in varied formations and poses.
    const army = [
      ['CAVALRY', -2.2, 0.02],
      ['HEAVY_SHIELD', -1.58, -0.09],
      ['ARCHER', -1.12, 0.06],
      ['INFANTRY', -0.62, -0.07],
      ['SIEGE_RAM', -0.06, -0.15],
      ['SPEARMEN', 0.48, 0.04],
      ['ENGINEER', 0.86, 0.2],
      ['GENERAL', -1.35, 0.32],
    ];
    for (const [type, dx, dy] of army) {
      squad(g, type, 'HAN', fx + dx * c, line + dy * c, c * 0.45, Math.round(dx * 10 + dy * 5));
    }

    for (const [dx, dy, s] of [
      [1.42, 0.42, 0.3],
      [1.82, 0.32, 0.22],
      [-2.85, 0.34, 0.34],
      [2.32, 0.5, 0.26],
      [-0.62, 0.48, 0.2],
    ]) {
      wash(g, oval(fx + dx * c, line + dy * c + s * c * 0.05, s * c * 0.7, s * c * 0.22), MOSS, 0.4, 4, 0.3);
      rock(g, fx + dx * c, line + dy * c, s * c);
    }
    for (let i = 0; i < 75; i++) tuft(g, fx + between(-3.1, 3.1) * c, line + between(0.08, 0.72) * c, c * 0.08);

    if (portrait) {
      pine(g, width - c * 0.08, height * 0.72, c * 1.12);
    } else {
      pine(g, width - c * 0.2, height * 0.96, c * 1.52);
      pine(g, width - c * 0.74, height * 0.99, c * 0.92);
    }
    vignette(g, width, height, pal.vignette);
    inkFrame(g, width, height, 0.2);
  });

  const toRect = ([x, y, h]) => [x / width, (y - h) / height, (x + h * 0.64) / width, (y - h * 0.6) / height];
  const chuRects = chuBanners.map(toRect);
  const hanRects = hanBanners.map(toRect);
  const smokePts = [
    [campFire1[0] / width, campFire1[1] / height],
    [campFire2[0] / width, campFire2[1] / height],
    [gateBrazier[0] / width, gateBrazier[1] / height],
  ];
  const glowPts = [
    [gateLantern[0] / width, gateLantern[1] / height],
    [gateBrazier[0] / width, gateBrazier[1] / height],
    [campFire1[0] / width, campFire1[1] / height],
    [campFire2[0] / width, campFire2[1] / height],
  ];

  return {
    layers: [sky, far, mid, fort, flags, fore],
    chuRects,
    hanRects,
    smokePts,
    glowPts,
    mistColor: pal.mist,
    glowStrength: pal.glow,
  };
}

const VERTEX = `
attribute vec2 p;
varying vec2 uv;
void main() {
  uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
varying vec2 uv;
uniform sampler2D sky, farLayer, mid, fort, flags, fore;
uniform float time, reveal, glowStrength;
uniform vec2 pointer, res;
uniform vec3 mistColor;
uniform vec4 chuBanner[3];
uniform vec4 hanBanner[2];
uniform vec2 smokeAt[3];
uniform vec2 glowAt[4];

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.55;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
vec2 depth(vec2 p, float d) {
  return (p - 0.5) * 0.974 + 0.5 + vec2(pointer.x + sin(time * 0.1) * 0.42, pointer.y * 0.48) * d;
}
vec3 over(vec3 base, vec4 top) { return top.rgb + base * (1.0 - top.a); }

vec3 mist(vec3 c, float level, float spread, float speed, float amount) {
  float band = smoothstep(spread, 0.0, abs(uv.y - level));
  float cloud = smoothstep(0.34, 0.84, fbm(vec2(uv.x * res.x / res.y * 2.1 - time * speed, uv.y * 6.5 + level * 4.0)));
  return mix(c, mistColor, band * cloud * amount);
}

vec2 rippleBanner(vec2 coord, vec4 r, float phase) {
  float h = r.w - r.y;
  float k = (coord.x - r.x) / max(0.0001, r.z - r.x);
  if (k > 0.0 && k < 1.45 && coord.y > r.y - h * 0.5 && coord.y < r.w + h * 0.5) {
    coord.y += sin(k * 6.2 - time * 3.8 + phase) * h * 0.13 * min(k, 1.0);
  }
  return coord;
}

vec3 addSmoke(vec3 c, vec2 p, vec2 origin, float phase) {
  float ratio = res.x / res.y;
  vec2 d = p - origin;
  float rise = -d.y;
  if (rise < 0.0 || rise > 0.22 || abs(d.x) > 0.12) return c;
  float sway = sin(rise * 26.0 - time * 1.4 + phase) * (0.004 + rise * 0.12) + rise * 0.16;
  float dx = (d.x - sway) * ratio;
  float width = 0.008 + rise * 0.26;
  float col = exp(-(dx * dx) / max(0.00004, width * width));
  float wisp = smoothstep(0.32, 0.82, fbm(vec2(dx * 22.0 + phase, rise * 18.0 + time * 0.55)));
  float fade = smoothstep(0.0, 0.025, rise) * smoothstep(0.22, 0.04, rise);
  vec3 tint = mix(vec3(0.42, 0.38, 0.34), mistColor, 0.52);
  return mix(c, tint, col * wisp * fade * 0.42);
}

void main() {
  float ratio = res.x / res.y;
  vec2 breathe = vec2(noise(uv * 5.0 + time * 0.06), noise(uv * 5.0 - time * 0.05)) - 0.5;

  vec3 c = texture2D(sky, depth(uv, 0.0018) + breathe * 0.0012).rgb;
  c = over(c, texture2D(farLayer, depth(uv, 0.0042) + breathe * 0.0018));
  c = mist(c, 0.42, 0.18, 0.016, 0.62);
  c = over(c, texture2D(mid, depth(uv, 0.0072) + breathe * 0.0022));
  c = mist(c, 0.54, 0.19, 0.03, 0.78);

  vec2 fortUv = depth(uv, 0.0105);
  c = over(c, texture2D(fort, fortUv));

  vec2 flagUv = fortUv;
  for (int i = 0; i < 3; i++) {
    flagUv = rippleBanner(flagUv, chuBanner[i], float(i) * 2.1);
  }
  c = over(c, texture2D(flags, flagUv));
  c = mist(c, 0.71, 0.18, -0.02, 0.54);

  vec2 foreUv = depth(uv, 0.0155);
  vec2 foreWaved = foreUv;
  for (int i = 0; i < 2; i++) {
    foreWaved = rippleBanner(foreWaved, hanBanner[i], 4.2 + float(i) * 1.9);
  }
  c = over(c, texture2D(fore, foreWaved));

  // Rising campfire and gate brazier smoke wisps.
  for (int i = 0; i < 3; i++) {
    vec2 sp = i == 2 ? fortUv : foreUv;
    c = addSmoke(c, sp, smokeAt[i], float(i) * 2.7);
  }

  // Soft flickering warm glow on gate lantern, brazier and campfires.
  for (int i = 0; i < 4; i++) {
    vec2 gp = i < 2 ? fortUv : foreUv;
    vec2 d = (gp - glowAt[i]) * vec2(ratio, 1.0);
    float flick = 0.82 + 0.18 * sin(time * (4.6 + float(i) * 1.3) + float(i) * 2.4) * sin(time * 2.1 + float(i));
    float rad = i == 0 ? 0.036 : 0.03;
    float halo = exp(-dot(d, d) / (rad * rad));
    vec3 flame = mix(vec3(0.72, 0.19, 0.145), vec3(0.72, 0.565, 0.184), 0.65);
    c += flame * halo * glowStrength * flick * 0.24;
  }

  // Quiet flock of birds crossing the upper sky on a long unhurried cycle.
  float cycle = mod(time * 0.028 + 0.22, 1.0);
  if (cycle < 0.36) {
    float p = cycle / 0.36;
    for (int i = 0; i < 5; i++) {
      float n = float(i);
      vec2 at = vec2(
        p * 1.28 - 0.14 - n * 0.028,
        0.14 + hash(vec2(n, 7.0)) * 0.08 + sin(time * 0.45 + n * 1.1) * 0.006
      );
      vec2 d = (uv - at) * vec2(ratio, 1.0);
      float span = 0.0095 + hash(vec2(n, 1.0)) * 0.0045;
      float flap = 0.32 + 0.48 * sin(time * 4.6 + n * 1.7);
      float wing = abs(d.y + abs(d.x) * flap - d.x * d.x * 24.0);
      float shape = smoothstep(0.0024, 0.0005, wing) * step(abs(d.x), span);
      c = mix(c, vec3(0.08, 0.067, 0.063), shape * 0.72);
    }
  }

  float spread = fbm(uv * vec2(ratio, 1.0) * 3.2);
  float shown = smoothstep(spread - 0.1, spread + 0.02, reveal * 1.15);
  gl_FragColor = vec4(mix(vec3(0.914, 0.875, 0.788), c, shown), 1.0);
}`;

function createProgram(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

function bindMenuHoverBloom() {
  const nav = document.querySelector('.menu-nav');
  if (!nav || nav.dataset.bloomBound) return;
  nav.dataset.bloomBound = '1';
  nav.addEventListener('pointermove', (e) => {
    const item = e.target.closest('.menu-item');
    if (!item) return;
    const rect = item.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    item.style.setProperty('--mx', `${x.toFixed(1)}%`);
    item.style.setProperty('--my', `${y.toFixed(1)}%`);
  });
}

export class MenuScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.timeOfDay = pickTimeOfDay();
    this.gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    this.program = null;
    this.textures = [];
    this.pointer = [0, 0];
    this.eased = [0, 0];
    this.running = false;
    this.size = '';
    this.startedAt = 0;
    this.hiddenAt = 0;
    this.lastDraw = 0;

    if (this.gl) this._setup();
    bindMenuHoverBloom();

    window.addEventListener('pointermove', (e) => {
      this.pointer = [e.clientX / window.innerWidth - 0.5, e.clientY / window.innerHeight - 0.5];
    });
    window.addEventListener('deviceorientation', (e) => {
      if (this.calm || e.gamma == null || e.beta == null) return;
      const gx = Math.max(-1, Math.min(1, e.gamma / 36));
      const gy = Math.max(-1, Math.min(1, (e.beta - 45) / 36));
      this.pointer = [gx * 0.45, gy * 0.45];
    });
    document.addEventListener('visibilitychange', () => {
      if (!this.running) return;
      if (document.hidden) {
        this.hiddenAt = performance.now();
        cancelAnimationFrame(this.raf);
      } else {
        if (this.hiddenAt && this.startedAt) {
          this.startedAt += performance.now() - this.hiddenAt;
        }
        this.hiddenAt = 0;
        this._schedule();
      }
    });
    window.addEventListener('resize', () => {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        if (this.running) {
          this._paint();
          if (this.calm) this._draw(performance.now());
        }
      }, 160);
    });
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      this.size = '';
      this._setup();
      if (this.running) this._paint();
    });
  }

  _setup() {
    const { gl } = this;
    this.program = createProgram(gl);
    if (!this.program) return;
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(this.program, 'p');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    this.uniforms = {};
    for (const name of [
      'time',
      'reveal',
      'glowStrength',
      'pointer',
      'res',
      'mistColor',
      'chuBanner[0]',
      'hanBanner[0]',
      'smokeAt[0]',
      'glowAt[0]',
    ]) {
      this.uniforms[name] = gl.getUniformLocation(this.program, name);
    }
    this.textures = ['sky', 'farLayer', 'mid', 'fort', 'flags', 'fore'].map((name, unit) => {
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      for (const [key, value] of [
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      ]) {
        gl.texParameteri(gl.TEXTURE_2D, key, value);
      }
      gl.uniform1i(gl.getUniformLocation(this.program, name), unit);
      return texture;
    });
  }

  _paint() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const density = Math.min(window.devicePixelRatio || 1, 1.5);
    const size = `${width}x${height}@${density}`;
    if (size !== this.size) {
      // A phone toolbar sliding in or out only stretches the painting.
      const [w0, h0] = this.painted || [0, 0];
      if (w0 === width && Math.abs(h0 - height) < 120) return;
      this.size = size;
      this.painted = [width, height];
      const scene = paintLayers(width, height, density, this.timeOfDay);
      this.canvas.width = scene.layers[0].width;
      this.canvas.height = scene.layers[0].height;
      if (this.program) {
        const { gl } = this;
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        scene.layers.forEach((source, unit) => {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, this.textures[unit]);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        });
        gl.uniform2f(this.uniforms.res, width, height);
        gl.uniform3fv(this.uniforms.mistColor, new Float32Array(scene.mistColor));
        gl.uniform1f(this.uniforms.glowStrength, scene.glowStrength);
        gl.uniform4fv(this.uniforms['chuBanner[0]'], new Float32Array(scene.chuRects.flat()));
        gl.uniform4fv(this.uniforms['hanBanner[0]'], new Float32Array(scene.hanRects.flat()));
        gl.uniform2fv(this.uniforms['smokeAt[0]'], new Float32Array(scene.smokePts.flat()));
        gl.uniform2fv(this.uniforms['glowAt[0]'], new Float32Array(scene.glowPts.flat()));
      } else {
        const g = this.canvas.getContext('2d');
        if (g) for (const source of scene.layers) g.drawImage(source, 0, 0);
      }
    }
  }

  _draw(now) {
    if (!this.program) return;
    const { gl } = this;
    const elapsed = (now - this.startedAt) / 1000;
    this.eased = this.eased.map((v, i) => v + (this.pointer[i] - v) * 0.06);
    gl.uniform1f(this.uniforms.time, this.calm ? 0 : elapsed);
    gl.uniform1f(this.uniforms.reveal, this.calm ? 1 : Math.min(1, elapsed / 1.65));
    gl.uniform2f(this.uniforms.pointer, this.calm ? 0 : this.eased[0], this.calm ? 0 : this.eased[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  _schedule() {
    cancelAnimationFrame(this.raf);
    if (!this.running || document.hidden) return;
    if (this.calm) {
      this._draw(performance.now());
      return;
    }
    const tick = (now) => {
      if (!this.running || document.hidden) return;
      if (now - this.lastDraw >= FRAME_MS - 4) {
        this.lastDraw = now;
        this._draw(now);
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  start() {
    if (this.running) return;
    this.running = true;
    if (!this.startedAt) this.startedAt = performance.now();
    this._paint();
    this._schedule();
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
}
