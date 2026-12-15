// Severe sumi-e victory and defeat scenes, hand-authored brush calligraphy (勝 / 敗),
// Web Audio soundscapes and unboxed staggered battle report for the result screen.

import { CHU, GOLD, HAN, INK, OCHRE, PAPER, SLATE, between, brush, oval, paper, peak, rand, reseed, vignette, wash } from '../render/ink.js';
import { soundEngine } from '../audio/soundEngine.js';
import { i18n, t } from '../core/i18n.js';

const INTRO_MS = 2950;
const SVG_NS = 'http://www.w3.org/2000/svg';

// Hand-authored traditional brush strokes in a 240x240 calligraphy box.
// Defeat: 敗 (11 strokes, left 貝 then right 攵).
export const BAI_STROKES = [
  { d: 'M 38 50 Q 40 105 37 166', w: 11.5, len: 120 },
  { d: 'M 38 52 Q 68 46 98 44 Q 100 104 97 164', w: 11.5, len: 185 },
  { d: 'M 42 88 Q 68 84 94 84', w: 8.5, len: 56 },
  { d: 'M 42 124 Q 68 120 94 120', w: 8.5, len: 56 },
  { d: 'M 40 160 Q 68 156 96 156', w: 9.5, len: 60 },
  { d: 'M 56 174 Q 44 196 26 214', w: 10.5, len: 56 },
  { d: 'M 82 174 Q 94 188 104 202', w: 10.5, len: 42 },
  { d: 'M 150 28 Q 140 68 120 104', w: 12.5, len: 86 },
  { d: 'M 140 78 Q 174 71 206 66', w: 10.5, len: 70 },
  { d: 'M 184 78 Q 168 144 114 208', w: 12.5, len: 155 },
  { d: 'M 130 108 Q 166 164 218 212', w: 15, len: 145 },
];

// Victory: 勝 (12 strokes, left 月 then right-top 龹 then right-bottom 力).
export const SHENG_STROKES = [
  { d: 'M 40 42 Q 40 132 28 210', w: 10.5, len: 175 },
  { d: 'M 40 44 Q 58 40 76 38 Q 78 126 76 208 Q 74 216 62 202', w: 11, len: 230 },
  { d: 'M 43 92 Q 58 89 74 88', w: 8, len: 34 },
  { d: 'M 42 136 Q 58 133 74 132', w: 8, len: 34 },
  { d: 'M 112 40 Q 120 52 126 62', w: 9.5, len: 30 },
  { d: 'M 196 34 Q 186 50 176 64', w: 9.5, len: 38 },
  { d: 'M 114 78 Q 154 73 194 70', w: 9, len: 84 },
  { d: 'M 98 112 Q 156 105 214 100', w: 10.5, len: 120 },
  { d: 'M 156 26 Q 146 98 94 156', w: 12, len: 155 },
  { d: 'M 158 92 Q 190 126 222 152', w: 13, len: 95 },
  { d: 'M 118 156 Q 154 150 188 148 Q 184 190 174 214 Q 168 219 156 206', w: 11, len: 165 },
  { d: 'M 154 134 Q 144 180 108 216', w: 11.5, len: 102 },
];

const BAI_SPLATTERS = [
  [212, 220, 3.2], [224, 204, 2.2], [198, 224, 1.8], [148, 20, 2.4],
  [212, 62, 2.1], [24, 222, 2.0], [108, 214, 1.7], [126, 98, 1.6],
];

const SHENG_SPLATTERS = [
  [226, 156, 2.8], [218, 162, 1.9], [160, 19, 2.2], [90, 160, 2.0],
  [104, 222, 1.8], [219, 96, 1.7], [24, 214, 1.8],
];

// Formats battle duration using Vietnamese comma decimals and "giây", or English "s".
export function formatDuration(seconds, lang = i18n.getLang()) {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const fixed = safe.toFixed(1);
  if (lang === 'vi') return `${fixed.replace('.', ',')} giây`;
  return `${fixed}s`;
}

// Picks one concrete tactical hint key for defeat screens based on the battle outcome.
export function pickDefeatHintKey(summary, context = {}) {
  if (!summary) return 'result.hint.general';
  if (summary.victoryReason === 'TRAIN_LOST') return 'result.hint.train_lost';
  if (summary.victoryReason === 'TIMEOUT') return 'result.hint.timeout';
  if (typeof context.provisionsLeft === 'number' && context.provisionsLeft < 0) {
    return 'result.hint.starving';
  }
  const doctrineHints = {
    IRON_WALL: 'result.hint.doctrine.IRON_WALL',
    HAMMER_AND_ANVIL: 'result.hint.doctrine.HAMMER_AND_ANVIL',
    KILL_ZONE: 'result.hint.doctrine.KILL_ZONE',
    XIANG_YU_VANGUARD: 'result.hint.doctrine.XIANG_YU_VANGUARD',
    DECEPTIVE_TRAP: 'result.hint.doctrine.DECEPTIVE_TRAP',
  };
  if (summary.doctrineId && doctrineHints[summary.doctrineId]) {
    return doctrineHints[summary.doctrineId];
  }
  return 'result.hint.general';
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

// Draws a broken sword planted in dark earth with a thin dusk rim highlight.
function drawBrokenSword(g, x, y, len, angle, scale) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);

  // Blade planted into earth
  g.fillStyle = '#090809';
  g.beginPath();
  g.moveTo(-scale * 0.055, 0);
  g.lineTo(-scale * 0.04, -len * 0.72);
  g.lineTo(scale * 0.015, -len * 0.78);
  g.lineTo(scale * 0.05, -len * 0.66);
  g.lineTo(scale * 0.055, 0);
  g.closePath();
  g.fill();

  // Thin dusk edge catchlight
  g.strokeStyle = 'rgba(218,198,176,0.22)';
  g.lineWidth = 1.1;
  g.beginPath();
  g.moveTo(-scale * 0.042, -len * 0.05);
  g.lineTo(-scale * 0.034, -len * 0.71);
  g.stroke();

  // Crossguard and grip
  const guardY = -len * 0.68;
  g.fillStyle = '#0c0b0d';
  g.fillRect(-scale * 0.16, guardY - scale * 0.035, scale * 0.32, scale * 0.065);
  g.fillRect(-scale * 0.03, guardY - scale * 0.24, scale * 0.06, scale * 0.22);
  g.beginPath();
  g.arc(0, guardY - scale * 0.26, scale * 0.055, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// Draws a split shield half-buried in the ruined field.
function drawSplitShield(g, x, y, r, angle) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.fillStyle = '#0c0b0c';
  g.beginPath();
  g.ellipse(-r * 0.14, 0, r * 0.56, r * 0.88, 0.12, Math.PI * 0.15, Math.PI * 1.65);
  g.lineTo(-r * 0.04, -r * 0.18);
  g.lineTo(-r * 0.12, r * 0.22);
  g.closePath();
  g.fill();

  // Split half resting beside it
  g.beginPath();
  g.ellipse(r * 0.38, r * 0.16, r * 0.42, r * 0.68, -0.35, -Math.PI * 0.45, Math.PI * 0.55);
  g.closePath();
  g.fill();

  // Faint bronze rim catchlight
  g.strokeStyle = 'rgba(184,150,104,0.24)';
  g.lineWidth = 1.3;
  g.beginPath();
  g.arc(-r * 0.16, -r * 0.12, r * 0.52, -Math.PI * 0.85, -Math.PI * 0.28);
  g.stroke();
  g.restore();
}

// Draws a fallen domed war helmet resting on the earth.
function drawFallenHelmet(g, x, y, r) {
  g.save();
  g.translate(x, y);
  g.rotate(0.24);
  g.fillStyle = '#09080a';
  g.beginPath();
  g.arc(0, 0, r, Math.PI, 0);
  g.lineTo(r * 1.18, r * 0.14);
  g.lineTo(-r * 1.12, r * 0.18);
  g.closePath();
  g.fill();

  // Cold dusk crescent highlight along the crown
  g.strokeStyle = 'rgba(220,206,190,0.24)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(0, 0, r * 0.86, Math.PI * 1.12, Math.PI * 1.55);
  g.stroke();
  g.restore();
}

// Draws a cluster of arrows bristling from the earth.
function drawArrowCluster(g, cx, cy, count, scale) {
  for (let i = 0; i < count; i++) {
    const ax = cx + between(-scale * 0.55, scale * 0.55);
    const ay = cy + between(-scale * 0.08, scale * 0.14);
    const ang = between(-0.48, 0.38);
    const len = scale * between(0.32, 0.58);
    const tx = ax + Math.sin(ang) * len;
    const ty = ay - Math.cos(ang) * len;

    g.strokeStyle = '#090809';
    g.lineWidth = Math.max(1.1, scale * 0.016);
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(tx, ty);
    g.stroke();

    // Fletching feathers near top
    const fx = ax + Math.sin(ang) * (len * 0.84);
    const fy = ay - Math.cos(ang) * (len * 0.84);
    const nx = Math.cos(ang);
    const ny = Math.sin(ang);
    g.strokeStyle = 'rgba(186,174,158,0.28)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(fx, fy);
    g.lineTo(tx + nx * scale * 0.036, ty + ny * scale * 0.036);
    g.moveTo(fx, fy);
    g.lineTo(tx - nx * scale * 0.036, ty - ny * scale * 0.036);
    g.stroke();
  }
}

// Draws a perched crow silhouette on a pole or spear.
function drawPerchedCrow(g, x, y, s) {
  g.save();
  g.translate(x, y);
  g.fillStyle = '#070608';
  g.beginPath();
  g.ellipse(0, -s * 0.32, s * 0.42, s * 0.24, -0.35, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(s * 0.3, -s * 0.56, s * 0.17, 0, Math.PI * 2);
  g.fill();
  // Beak
  g.beginPath();
  g.moveTo(s * 0.42, -s * 0.6);
  g.lineTo(s * 0.66, -s * 0.53);
  g.lineTo(s * 0.42, -s * 0.48);
  g.closePath();
  g.fill();
  // Tail
  g.beginPath();
  g.moveTo(-s * 0.3, -s * 0.22);
  g.lineTo(-s * 0.72, s * 0.08);
  g.lineTo(-s * 0.48, s * 0.12);
  g.lineTo(-s * 0.16, -s * 0.16);
  g.closePath();
  g.fill();
  g.restore();
}

// Draws a large cracking Han war banner in the near corner for victory.
function drawNearHanBanner(g, x, baseY, height, phase, { reduced = false } = {}) {
  g.save();
  g.translate(x, baseY);

  // Heavy near-black angled pole
  const topX = height * 0.08;
  const topY = -height;
  g.strokeStyle = '#0b0908';
  g.lineWidth = Math.max(4, height * 0.024);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(topX, topY);
  g.stroke();

  // Spearhead finial
  g.fillStyle = '#0b0908';
  g.beginPath();
  g.moveTo(topX + height * 0.008, topY - height * 0.09);
  g.lineTo(topX + height * 0.024, topY + height * 0.01);
  g.lineTo(topX - height * 0.018, topY + height * 0.01);
  g.closePath();
  g.fill();

  // Crimson tassel below finial
  const tWave = reduced ? 0.3 : Math.sin(phase * 1.4) * height * 0.03;
  g.strokeStyle = '#b4201a';
  g.lineWidth = Math.max(2.2, height * 0.012);
  g.beginPath();
  g.moveTo(topX, topY + height * 0.02);
  g.quadraticCurveTo(topX + height * 0.04 + tWave, topY + height * 0.09, topX + height * 0.09 + tWave * 1.4, topY + height * 0.13);
  g.stroke();

  // Huge cracking banner cloth (near-black ink with deep jade under-wash and crimson trim)
  const clothW = height * 0.78;
  const clothH = height * 0.34;
  const steps = 12;
  const topPts = [];
  const botPts = [];

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const crack = reduced
      ? Math.sin(u * 4.5) * clothH * 0.12 * u
      : (Math.sin(u * 6.2 - phase) * 0.16 + Math.sin(u * 13.0 - phase * 1.9) * 0.045) * clothH * u;
    const lift = -u * clothH * 0.12;
    topPts.push([topX + u * clothW, topY + height * 0.04 + crack + lift]);
    botPts.push([topX + u * clothW * 0.94, topY + height * 0.04 + clothH * (1 - u * 0.22) + crack * 1.12 + lift]);
  }

  g.beginPath();
  g.moveTo(topPts[0][0], topPts[0][1]);
  for (let i = 1; i <= steps; i++) g.lineTo(topPts[i][0], topPts[i][1]);
  // Swallowtail notch at the flying end
  const midTailX = topX + clothW * 0.76;
  const midTailY = (topPts[steps][1] + botPts[steps][1]) * 0.5;
  g.lineTo(midTailX, midTailY);
  for (let i = steps; i >= 0; i--) g.lineTo(botPts[i][0], botPts[i][1]);
  g.closePath();

  const grad = g.createLinearGradient(topX, topY, topX + clothW, topY + clothH);
  grad.addColorStop(0, '#0d1312');
  grad.addColorStop(0.55, '#16352e');
  grad.addColorStop(1, '#0e1d19');
  g.fillStyle = grad;
  g.fill();

  // Sharp vermilion border trim along the upper flying edge
  g.strokeStyle = 'rgba(184,36,29,0.88)';
  g.lineWidth = Math.max(2, height * 0.011);
  g.beginPath();
  g.moveTo(topPts[0][0], topPts[0][1] + 2);
  for (let i = 1; i <= steps; i++) g.lineTo(topPts[i][0], topPts[i][1] + 2);
  g.stroke();

  g.restore();
}

// Draws a torn banner barely moving on a leaning cracked pole for defeat.
function drawTornDefeatBanner(g, x, baseY, height, phase, { reduced = false } = {}) {
  g.save();
  g.translate(x, baseY);
  g.rotate(-0.26);

  // Cracked pole
  g.strokeStyle = '#080708';
  g.lineWidth = Math.max(2.4, height * 0.026);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, -height);
  g.stroke();

  // Tattered cloth hanging limp and barely stirring
  const sway = reduced ? 0 : Math.sin(phase) * height * 0.022;
  const topY = -height * 0.96;
  const clothW = height * 0.44;
  const clothH = height * 0.34;

  g.fillStyle = '#15191a';
  g.beginPath();
  g.moveTo(1, topY);
  g.quadraticCurveTo(clothW * 0.4, topY + clothH * 0.22 + sway, clothW * 0.85, topY + clothH * 0.46 + sway * 1.4);
  g.lineTo(clothW * 0.62, topY + clothH * 0.66 + sway);
  g.lineTo(clothW * 0.78, topY + clothH * 0.96 + sway * 1.3);
  g.lineTo(clothW * 0.42, topY + clothH * 0.76 + sway * 0.6);
  g.lineTo(clothW * 0.34, topY + clothH * 1.12 + sway * 0.9);
  g.lineTo(1, topY + clothH * 0.72);
  g.closePath();
  g.fill();

  // Faint crimson ragged edge
  g.strokeStyle = 'rgba(156,28,24,0.34)';
  g.lineWidth = 1.2;
  g.stroke();

  g.restore();
}

// Manages severe Web Audio cues with instant cleanup on screen exit.
class ResultAudio {
  constructor() {
    this.bus = null;
    this.nodes = new Set();
  }

  _startBus() {
    this.stop();
    const ctx = soundEngine._ensureContext();
    if (!ctx || !soundEngine.master) return null;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(1, ctx.currentTime);
    bus.connect(soundEngine.master);
    this.bus = bus;
    return { ctx, bus };
  }

  _track(node) {
    this.nodes.add(node);
    node.onended = () => this.nodes.delete(node);
    return node;
  }

  _scheduleDeepDrum(ctx, bus, at, accent = 1, startHz = 76, endHz = 28, decay = 0.78) {
    const osc = this._track(ctx.createOscillator());
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, at);
    osc.frequency.exponentialRampToValueAtTime(endHz, at + decay);

    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(0.38 * accent, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0006, at + decay + 0.14);

    osc.connect(gain);
    gain.connect(bus);
    osc.start(at);
    osc.stop(at + decay + 0.18);

    // Dry skin impact
    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.09));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22));
    }
    const noise = this._track(ctx.createBufferSource());
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22 * accent, at);
    nGain.gain.exponentialRampToValueAtTime(0.0008, at + 0.09);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(bus);
    noise.start(at);
  }

  _scheduleGong(ctx, bus, at, gainScale = 1.1) {
    const partials = [142, 214, 286, 384, 516, 688];
    partials.forEach((freq, idx) => {
      const osc = this._track(ctx.createOscillator());
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, at);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.962, at + 2.5);

      const amp = (0.15 * gainScale) / (idx + 1);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(amp, at + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0005, at + 2.6);

      osc.connect(gain);
      gain.connect(bus);
      osc.start(at);
      osc.stop(at + 2.65);
    });
  }

  _scheduleLowHorn(ctx, bus, at, dur = 2.65) {
    [98.0, 146.83].forEach((freq, idx) => {
      const osc = this._track(ctx.createOscillator());
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq * 0.94, at);
      osc.frequency.linearRampToValueAtTime(freq, at + 0.45);
      osc.frequency.setValueAtTime(freq, at + dur * 0.62);
      osc.frequency.linearRampToValueAtTime(freq * 0.9, at + dur);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(240, at);
      filter.frequency.linearRampToValueAtTime(410, at + 0.85);
      filter.frequency.exponentialRampToValueAtTime(175, at + dur);

      const peakAmp = idx === 0 ? 0.14 : 0.06;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(peakAmp, at + 0.38);
      gain.gain.setValueAtTime(peakAmp * 0.88, at + dur * 0.62);
      gain.gain.exponentialRampToValueAtTime(0.0005, at + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      osc.start(at);
      osc.stop(at + dur + 0.06);
    });
  }

  _scheduleWind(ctx, bus, at, dur = 3.1) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 2.8;
    }
    const noise = this._track(ctx.createBufferSource());
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, at);
    filter.frequency.linearRampToValueAtTime(640, at + dur * 0.45);
    filter.frequency.exponentialRampToValueAtTime(280, at + dur);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(0.07, at + 0.55);
    gain.gain.setValueAtTime(0.055, at + dur * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0004, at + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    noise.start(at);
    noise.stop(at + dur + 0.04);
  }

  _scheduleSealThud(ctx, bus, at) {
    this._scheduleDeepDrum(ctx, bus, at, 0.92, 110, 34, 0.17);
  }

  // Victory: gong first, then commanding war drums and red seal thud.
  playVictory() {
    const setup = this._startBus();
    if (!setup) return;
    const { ctx, bus } = setup;
    const now = ctx.currentTime + 0.06;

    this._scheduleGong(ctx, bus, now, 1.15);

    const beats = [
      [0.72, 0.72, 108, 0.3],
      [1.12, 0.82, 112, 0.28],
      [1.46, 0.92, 118, 0.28],
      [1.76, 1.05, 124, 0.34],
      [2.08, 0.85, 114, 0.24],
      [2.28, 1.15, 128, 0.44],
    ];
    for (const [offset, acc, hz, dec] of beats) {
      this._scheduleDeepDrum(ctx, bus, now + offset, acc, hz, 34, dec);
    }

    this._scheduleSealThud(ctx, bus, now + 2.48);
  }

  // Defeat: brief silence, one deep drum, long low horn, cold wind, then silence.
  playDefeat() {
    const setup = this._startBus();
    if (!setup) return;
    const { ctx, bus } = setup;
    const now = ctx.currentTime + 0.18;

    this._scheduleDeepDrum(ctx, bus, now, 1.15, 68, 26, 0.92);
    this._scheduleLowHorn(ctx, bus, now + 0.36, 2.55);
    this._scheduleWind(ctx, bus, now + 0.12, 3.0);
  }

  playSealTick() {
    const ctx = soundEngine._ensureContext();
    if (!ctx || !this.bus) return;
    this._scheduleSealThud(ctx, this.bus, ctx.currentTime + 0.01);
  }

  stop() {
    if (this.bus && soundEngine.ctx) {
      const now = soundEngine.ctx.currentTime;
      try {
        this.bus.gain.cancelScheduledValues(now);
        this.bus.gain.setValueAtTime(Math.max(0.0001, this.bus.gain.value), now);
        this.bus.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
      } catch {
        // Ignore teardown audio state errors
      }
      const oldBus = this.bus;
      this.bus = null;
      setTimeout(() => {
        try {
          oldBus.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      }, 60);
    }

    for (const node of this.nodes) {
      try {
        node.stop();
      } catch {
        // Ignore already stopped nodes
      }
      try {
        node.disconnect();
      } catch {
        // Ignore already disconnected nodes
      }
    }
    this.nodes.clear();
  }
}

export class ResultScene {
  constructor(screenEl) {
    this.screenEl = screenEl || null;
    this.canvas = screenEl ? screenEl.querySelector('#result-canvas') : null;
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.glyphSvg = screenEl ? screenEl.querySelector('#result-glyph') : null;
    this.audio = new ResultAudio();

    this.mode = 'victory';
    this.running = false;
    this.introPlaying = false;
    this.startedAt = 0;
    this.lastFrameAt = 0;
    this.raf = 0;
    this.timers = [];
    this.resizeTimer = 0;
    this.baked = null;
    this.layout = null;
    this.sizeKey = '';
    this.detailsOpen = false;
    this.motes = [];
    this.smokes = [];
    this.crows = [];

    this._onResize = () => {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        if (!this.running) return;
        this.sizeKey = '';
        this._ensureBaked();
        this._draw(performance.now(), 0);
      }, 140);
    };

    this._onPointerDown = (e) => {
      if (!this.introPlaying) return;
      e.preventDefault();
      e.stopPropagation();
      this.skip();
    };

    if (this.screenEl) {
      const moreBtn = this.screenEl.querySelector('#btn-result-more');
      if (moreBtn) {
        moreBtn.addEventListener('click', () => this.toggleDetails());
      }
    }
  }

  _prefersReducedMotion() {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  isPlayingIntro() {
    return this.running && this.introPlaying;
  }

  toggleDetails(force) {
    if (!this.screenEl) return;
    const details = this.screenEl.querySelector('#result-details');
    const btn = this.screenEl.querySelector('#btn-result-more');
    if (!details || !btn) return;
    this.detailsOpen = typeof force === 'boolean' ? force : !this.detailsOpen;
    details.classList.toggle('hidden', !this.detailsOpen);
    btn.setAttribute('aria-expanded', String(this.detailsOpen));
    btn.textContent = t(this.detailsOpen ? 'result.less_details' : 'result.more_details');
  }

  // Builds the hand-authored SVG brush calligraphy paths for 勝 or 敗.
  _buildCalligraphySvg(reduced) {
    if (!this.glyphSvg || typeof document === 'undefined') return;
    const isWin = this.mode === 'victory';
    const strokes = isWin ? SHENG_STROKES : BAI_STROKES;
    const splatters = isWin ? SHENG_SPLATTERS : BAI_SPLATTERS;
    const color = isWin ? '#110e0d' : '#b81d18';

    this.glyphSvg.replaceChildren();

    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('filter', 'url(#calligraphy-rough)');
    g.setAttribute('fill', 'none');
    g.setAttribute('stroke', color);
    g.setAttribute('stroke-linecap', 'round');
    g.setAttribute('stroke-linejoin', 'round');

    const baseDelay = isWin ? 0.16 : 0.34;
    const perStroke = isWin ? 0.14 : 0.165;

    strokes.forEach((s, idx) => {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', s.d);
      path.setAttribute('stroke-width', String(s.w));
      path.setAttribute('class', 'calligraphy-stroke');
      path.style.setProperty('--stroke-len', String(s.len));
      path.style.setProperty('--stroke-delay', `${(baseDelay + idx * perStroke).toFixed(2)}s`);
      path.style.setProperty('--stroke-dur', `${(perStroke * 1.45).toFixed(2)}s`);
      if (reduced) {
        path.style.strokeDasharray = 'none';
        path.style.strokeDashoffset = '0';
      }
      g.appendChild(path);
    });

    const splatGroup = document.createElementNS(SVG_NS, 'g');
    splatGroup.setAttribute('fill', color);
    splatGroup.setAttribute('class', 'calligraphy-splatter');
    splatGroup.style.setProperty('--splat-delay', `${(baseDelay + strokes.length * perStroke * 0.85).toFixed(2)}s`);
    for (const [cx, cy, r] of splatters) {
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', String(cx));
      dot.setAttribute('cy', String(cy));
      dot.setAttribute('r', String(r));
      splatGroup.appendChild(dot);
    }

    this.glyphSvg.appendChild(g);
    this.glyphSvg.appendChild(splatGroup);
  }

  // Updates report highlights, defeat hint, primary CTA styling and starts or refreshes the scene.
  present({ summary, isWin, watchMode = false, provisionsLeft = 0, hasNextStage = false, replayIntro = true }) {
    if (!this.screenEl) return;
    this.mode = isWin ? 'victory' : 'defeat';
    this.screenEl.dataset.outcome = this.mode;

    const highlights = this.screenEl.querySelector('#result-highlights');
    if (highlights && summary) {
      const items = [
        [t('result.stat.duration'), formatDuration(summary.elapsed, i18n.getLang()), ''],
        [t('result.stat.han_loss'), `${summary.hanCasualties} / ${summary.hanTotal}`, 'han'],
        [t('result.stat.chu_loss'), `${summary.chuDefeated} / ${summary.chuTotal}`, 'chu'],
      ];
      highlights.innerHTML = items
        .map(([label, val, tone]) => `<div class="result-kpi ${tone}"><span>${label}</span><strong>${val}</strong></div>`)
        .join('');
    }

    const hintBox = this.screenEl.querySelector('#result-hint');
    const hintText = this.screenEl.querySelector('#result-hint-text');
    const showHint = !isWin && !watchMode;
    if (hintBox && hintText) {
      hintBox.classList.toggle('hidden', !showHint);
      if (showHint) {
        hintText.textContent = t(pickDefeatHintKey(summary, { provisionsLeft }));
      }
    }

    const nextBtn = this.screenEl.querySelector('#btn-next-stage');
    const retryBtn = this.screenEl.querySelector('#btn-replay-same');
    const useNextPrimary = Boolean(hasNextStage && isWin && nextBtn && !nextBtn.classList.contains('hidden'));
    if (nextBtn) nextBtn.classList.toggle('result-primary', useNextPrimary);
    if (retryBtn) retryBtn.classList.toggle('result-primary', !useNextPrimary);

    if (replayIntro) this.toggleDetails(false);
    else this.toggleDetails(this.detailsOpen);

    if (!replayIntro && this.running) return;
    this._startSequence();
  }

  _clearTimers() {
    for (const id of this.timers) clearTimeout(id);
    this.timers = [];
  }

  _setStageClasses(stages) {
    if (!this.screenEl) return;
    const all = ['r-glyph', 'r-sub', 'r-seal', 'r-report', 'r-stage-1', 'r-stage-2', 'r-stage-3', 'r-stage-4', 'r-stage-5', 'r-settled'];
    for (const cls of all) {
      this.screenEl.classList.toggle(cls, stages.includes(cls));
    }
  }

  _startSequence() {
    this.stop();
    if (!this.screenEl) return;

    this.running = true;
    this.sizeKey = '';
    this.startedAt = performance.now();
    this.lastFrameAt = this.startedAt;

    this._ensureBaked();
    this._initMotion();

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResize);
    }
    this.screenEl.addEventListener('pointerdown', this._onPointerDown, true);

    const reduced = this._prefersReducedMotion();
    this._buildCalligraphySvg(reduced);

    if (reduced) {
      this.introPlaying = false;
      this.startedAt = performance.now() - INTRO_MS - 1000;
      this._setStageClasses(['r-glyph', 'r-sub', 'r-seal', 'r-report', 'r-stage-1', 'r-stage-2', 'r-stage-3', 'r-stage-4', 'r-stage-5', 'r-settled']);
      this._stampAllSealsImmediate();
      this._draw(performance.now(), 0);
      return;
    }

    this.introPlaying = true;
    this._setStageClasses([]);
    this._resetSealStamps();

    if (this.mode === 'victory') this.audio.playVictory();
    else this.audio.playDefeat();

    const schedule = (ms, fn) => {
      const id = setTimeout(() => {
        if (!this.running) return;
        fn();
      }, ms);
      this.timers.push(id);
    };

    // Let the calligraphy command the empty screen before shrinking into the report
    schedule(60, () => this.screenEl.classList.add('r-glyph'));
    schedule(1950, () => this.screenEl.classList.add('r-sub'));
    schedule(2460, () => this.screenEl.classList.add('r-seal'));
    schedule(INTRO_MS, () => {
      this.introPlaying = false;
      this.screenEl.classList.add('r-report', 'r-stage-1');
    });
    schedule(INTRO_MS + 280, () => {
      this.screenEl.classList.add('r-stage-2');
      this._animateEarnedSeals();
    });
    schedule(INTRO_MS + 640, () => this.screenEl.classList.add('r-stage-3'));
    schedule(INTRO_MS + 880, () => this.screenEl.classList.add('r-stage-4'));
    schedule(INTRO_MS + 1100, () => {
      this.screenEl.classList.add('r-stage-5', 'r-settled');
      this._focusPrimary();
    });

    // Native 60fps loop with lightweight per-frame draws
    const tick = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0, (now - this.lastFrameAt) / 1000));
      this.lastFrameAt = now;
      this._draw(now, dt);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  _resetSealStamps() {
    if (!this.screenEl) return;
    this.screenEl.querySelectorAll('#result-seals li').forEach((li) => li.classList.remove('seal-stamped'));
  }

  _stampAllSealsImmediate() {
    if (!this.screenEl) return;
    this.screenEl.querySelectorAll('#result-seals li.on').forEach((li) => li.classList.add('seal-stamped'));
  }

  _animateEarnedSeals() {
    if (!this.screenEl) return;
    const earned = [...this.screenEl.querySelectorAll('#result-seals li.on')];
    earned.forEach((li, idx) => {
      const id = setTimeout(() => {
        if (!this.running) return;
        li.classList.add('seal-stamped');
        if (this.mode === 'victory') this.audio.playSealTick();
      }, idx * 200);
      this.timers.push(id);
    });
  }

  _focusPrimary() {
    if (!this.screenEl) return;
    const primary = this.screenEl.querySelector('.result-primary:not(.hidden)') || this.screenEl.querySelector('#btn-replay-same');
    primary?.focus({ preventScroll: true });
  }

  skip() {
    if (!this.running) return;
    this.introPlaying = false;
    this._clearTimers();
    this.startedAt = performance.now() - INTRO_MS - 500;
    this._buildCalligraphySvg(true);
    this._setStageClasses(['r-glyph', 'r-sub', 'r-seal', 'r-report', 'r-stage-1', 'r-stage-2', 'r-stage-3', 'r-stage-4', 'r-stage-5', 'r-settled']);
    this._stampAllSealsImmediate();
    this._draw(performance.now(), 0);
    this._focusPrimary();
  }

  stop() {
    this.running = false;
    this.introPlaying = false;
    this._clearTimers();
    clearTimeout(this.resizeTimer);
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.audio.stop();
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onResize);
    }
    if (this.screenEl) {
      this.screenEl.removeEventListener('pointerdown', this._onPointerDown, true);
    }
  }

  // Pre-bakes all static ink washes, distant peaks, ruin objects or conquered gate into one offscreen canvas.
  _ensureBaked() {
    if (!this.canvas || !this.ctx || typeof window === 'undefined') return;
    const width = Math.max(320, window.innerWidth);
    const height = Math.max(240, window.innerHeight);
    const density = Math.min(window.devicePixelRatio || 1, 1.5);
    const key = `${this.mode}:${width}x${height}@${density}`;
    if (key === this.sizeKey && this.baked) return;
    this.sizeKey = key;

    this.canvas.width = Math.round(width * density);
    this.canvas.height = Math.round(height * density);

    const portrait = height > width;
    const shortLandscape = !portrait && height <= 500;
    const u = Math.min(width, height);
    this.layout = { width, height, density, portrait, shortLandscape, u };

    const off = document.createElement('canvas');
    off.width = Math.round(width * density);
    off.height = Math.round(height * density);
    const g = off.getContext('2d');
    g.scale(density, density);

    reseed('result-r2', this.mode);
    if (this.mode === 'victory') {
      this._bakeVictory(g, width, height, u, portrait);
    } else {
      this._bakeDefeat(g, width, height, u, portrait);
    }

    this.baked = off;
  }

  _bakeVictory(g, w, h, u, portrait) {
    // 1. Bare xuan paper with subtle warm dawn light along the low horizon
    paper(g, w, h);

    const horizonY = h * (portrait ? 0.64 : 0.68);
    const dawn = g.createLinearGradient(0, horizonY - u * 0.42, 0, horizonY + u * 0.2);
    dawn.addColorStop(0, 'rgba(233,223,201,0)');
    dawn.addColorStop(0.55, 'rgba(210,136,78,0.22)');
    dawn.addColorStop(0.82, 'rgba(184,48,37,0.16)');
    dawn.addColorStop(1, 'rgba(233,223,201,0)');
    g.fillStyle = dawn;
    g.fillRect(0, 0, w, h);

    // 2. Far depth: asymmetrical misty peaks leaving wide bare paper at upper center
    peak(g, w * 0.86, horizonY + u * 0.04, u * 1.15, u * 0.46, 0.24, SLATE);
    peak(g, w * 0.14, horizonY + u * 0.06, u * 0.85, u * 0.3, 0.18, SLATE);
    wash(g, oval(w * 0.55, horizonY + u * 0.02, w * 0.55, u * 0.14), PAPER, 0.88, 8, 0.4);

    // 3. Mid depth: the conquered gate standing flung wide open below
    const gateX = w * (portrait ? 0.62 : 0.66);
    const gateY = horizonY + u * 0.05;
    const gw = u * (portrait ? 0.58 : 0.48);

    // Distant stone rampart flanks receding into dawn mist
    g.fillStyle = 'rgba(28,25,24,0.72)';
    g.beginPath();
    g.moveTo(0, gateY + gw * 0.22);
    g.lineTo(gateX - gw * 0.52, gateY - gw * 0.04);
    g.lineTo(gateX - gw * 0.52, h);
    g.lineTo(0, h);
    g.closePath();
    g.fill();

    g.beginPath();
    g.moveTo(gateX + gw * 0.52, gateY - gw * 0.04);
    g.lineTo(w, gateY + gw * 0.14);
    g.lineTo(w, h);
    g.lineTo(gateX + gw * 0.52, h);
    g.closePath();
    g.fill();

    // Gatehouse silhouette
    g.fillStyle = '#151211';
    g.fillRect(gateX - gw * 0.56, gateY - gw * 0.28, gw * 1.12, gw * 0.62);

    // Sweeping gatehouse roof eaves
    g.beginPath();
    g.moveTo(gateX - gw * 0.82, gateY - gw * 0.26);
    g.quadraticCurveTo(gateX - gw * 0.44, gateY - gw * 0.36, gateX - gw * 0.3, gateY - gw * 0.52);
    g.lineTo(gateX + gw * 0.3, gateY - gw * 0.52);
    g.quadraticCurveTo(gateX + gw * 0.44, gateY - gw * 0.36, gateX + gw * 0.82, gateY - gw * 0.26);
    g.lineTo(gateX + gw * 0.58, gateY - gw * 0.18);
    g.lineTo(gateX - gw * 0.58, gateY - gw * 0.18);
    g.closePath();
    g.fill();

    // Wide open gate archway spilling pale dawn mist through
    const archGrad = g.createLinearGradient(0, gateY - gw * 0.1, 0, gateY + gw * 0.36);
    archGrad.addColorStop(0, '#e9dfc9');
    archGrad.addColorStop(1, 'rgba(218,196,158,0.45)');
    g.fillStyle = archGrad;
    g.beginPath();
    g.moveTo(gateX - gw * 0.22, gateY + gw * 0.35);
    g.lineTo(gateX - gw * 0.22, gateY + gw * 0.04);
    g.quadraticCurveTo(gateX, gateY - gw * 0.16, gateX + gw * 0.22, gateY + gw * 0.04);
    g.lineTo(gateX + gw * 0.22, gateY + gw * 0.35);
    g.closePath();
    g.fill();

    // Flung-open timber doors angled outward
    g.fillStyle = '#0d0b0a';
    g.beginPath();
    g.moveTo(gateX - gw * 0.22, gateY + gw * 0.04);
    g.lineTo(gateX - gw * 0.36, gateY + gw * 0.12);
    g.lineTo(gateX - gw * 0.36, gateY + gw * 0.38);
    g.lineTo(gateX - gw * 0.22, gateY + gw * 0.34);
    g.closePath();
    g.fill();

    g.beginPath();
    g.moveTo(gateX + gw * 0.22, gateY + gw * 0.04);
    g.lineTo(gateX + gw * 0.36, gateY + gw * 0.12);
    g.lineTo(gateX + gw * 0.36, gateY + gw * 0.38);
    g.lineTo(gateX + gw * 0.22, gateY + gw * 0.34);
    g.closePath();
    g.fill();

    // Dense unified silhouette of raised spears surging below the wall
    g.fillStyle = '#0c0a09';
    g.beginPath();
    g.moveTo(w * 0.18, h);
    for (let i = 0; i <= 26; i++) {
      const px = w * (0.18 + (i / 26) * 0.84);
      const ridge = gateY + gw * 0.22 + Math.sin(i * 1.7) * u * 0.025 + between(-u * 0.018, u * 0.018);
      g.lineTo(px, ridge);
    }
    g.lineTo(w, h);
    g.closePath();
    g.fill();

    // Forest of raised spears as one bold ink mass
    g.strokeStyle = '#0b0908';
    const spearCount = portrait ? 28 : 42;
    for (let i = 0; i < spearCount; i++) {
      const sx = w * between(0.24, 0.96);
      const sy = gateY + gw * between(0.18, 0.38);
      const ang = between(-0.18, 0.14);
      const len = u * between(0.16, 0.34);
      const tx = sx + Math.sin(ang) * len;
      const ty = sy - Math.cos(ang) * len;
      g.lineWidth = Math.max(1.3, u * between(0.0024, 0.0044));
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(tx, ty);
      g.stroke();

      // Sharp spear tip
      g.fillStyle = '#0b0908';
      g.beginPath();
      g.moveTo(tx + Math.sin(ang) * 9, ty - Math.cos(ang) * 9);
      g.lineTo(tx + Math.cos(ang) * 2.4, ty + Math.sin(ang) * 2.4);
      g.lineTo(tx - Math.cos(ang) * 2.4, ty - Math.sin(ang) * 2.4);
      g.closePath();
      g.fill();
    }

    // 4. Near depth: dark wall parapet silhouette in bottom-left corner (vantage from the wall)
    g.fillStyle = '#090807';
    g.beginPath();
    g.moveTo(0, h * 0.56);
    g.lineTo(w * 0.09, h * 0.58);
    g.lineTo(w * 0.09, h * 0.65);
    g.lineTo(w * 0.17, h * 0.67);
    g.lineTo(w * 0.17, h * 0.61);
    g.lineTo(w * 0.27, h * 0.64);
    g.lineTo(w * 0.34, h);
    g.lineTo(0, h);
    g.closePath();
    g.fill();

    // Irregular ink brush splatters along the lower right corner
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(${INK},${between(0.16, 0.45)})`;
      g.beginPath();
      g.arc(w * between(0.04, 0.35), h * between(0.55, 0.96), between(1.2, 4.2), 0, Math.PI * 2);
      g.fill();
    }

    vignette(g, w, h, 0.24);
  }

  _bakeDefeat(g, w, h, u, portrait) {
    // 1. Severe ink-dark dusk sky
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#070709');
    sky.addColorStop(0.44, '#131418');
    sky.addColorStop(0.66, '#272426');
    sky.addColorStop(0.75, '#3b2e2a');
    sky.addColorStop(0.84, '#151314');
    sky.addColorStop(1, '#070607');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);

    // Subtle dark ink cloud streaks (leaving upper center quiet for blood-red 敗)
    wash(g, oval(w * 0.18, h * 0.2, w * 0.32, h * 0.12), INK, 0.45, 6, 0.45);
    wash(g, oval(w * 0.84, h * 0.24, w * 0.3, h * 0.11), INK, 0.42, 6, 0.45);

    // 2. Far depth: single asymmetrical dark ridge fading into dusk mist
    const horizonY = h * (portrait ? 0.68 : 0.72);
    peak(g, w * 0.18, horizonY + u * 0.04, u * 1.1, u * 0.42, 0.72, INK);
    peak(g, w * 0.84, horizonY + u * 0.06, u * 0.92, u * 0.32, 0.58, INK);
    wash(g, oval(w * 0.5, horizonY, w * 0.62, u * 0.12), '52,46,46', 0.36, 7, 0.45);

    // 3. Mid depth: ruined earth slope
    g.fillStyle = '#0c0b0d';
    g.beginPath();
    g.moveTo(0, horizonY + u * 0.06);
    g.quadraticCurveTo(w * 0.28, horizonY - u * 0.02, w * 0.52, horizonY + u * 0.05);
    g.quadraticCurveTo(w * 0.78, horizonY + u * 0.11, w, horizonY + u * 0.02);
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
    g.fill();

    // Broken swords planted in the earth
    drawBrokenSword(g, w * 0.34, horizonY + u * 0.12, u * 0.26, -0.22, u * 0.24);
    drawBrokenSword(g, w * 0.68, horizonY + u * 0.14, u * 0.22, 0.3, u * 0.22);
    drawBrokenSword(g, w * 0.82, horizonY + u * 0.1, u * 0.19, -0.34, u * 0.18);

    // Snapped spears
    const snapped = [
      [0.24, 0.13, 0.38, 0.36],
      [0.56, 0.12, -0.44, 0.28],
      [0.75, 0.11, 0.24, 0.42],
      [0.44, 0.16, 0.56, 0.24],
    ];
    for (const [rx, ry, ang, lenR] of snapped) {
      const sx = w * rx;
      const sy = horizonY + u * ry;
      const len = u * lenR;
      const tx = sx + Math.sin(ang) * len;
      const ty = sy - Math.cos(ang) * len;
      g.strokeStyle = '#080708';
      g.lineWidth = Math.max(2, u * 0.005);
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(tx, ty);
      g.stroke();
      if (rx === 0.75) {
        drawPerchedCrow(g, tx, ty, u * 0.042);
      }
    }

    // Split shields & fallen helmet
    drawSplitShield(g, w * 0.42, horizonY + u * 0.16, u * 0.065, -0.28);
    drawSplitShield(g, w * 0.77, horizonY + u * 0.18, u * 0.052, 0.42);
    drawFallenHelmet(g, w * 0.6, horizonY + u * 0.17, u * 0.046);

    // Arrows bristling from the earth in uneven clusters
    drawArrowCluster(g, w * 0.38, horizonY + u * 0.15, 7, u * 0.2);
    drawArrowCluster(g, w * 0.65, horizonY + u * 0.16, 6, u * 0.18);
    drawArrowCluster(g, w * 0.2, horizonY + u * 0.17, 5, u * 0.16);

    // 4. Near depth: razor-sharp obsidian foreground silhouettes framing bottom corners
    g.fillStyle = '#050405';
    g.beginPath();
    g.moveTo(0, h * 0.84);
    g.quadraticCurveTo(w * 0.16, h * 0.8, w * 0.28, h);
    g.lineTo(0, h);
    g.closePath();
    g.fill();

    g.beginPath();
    g.moveTo(w, h * 0.82);
    g.quadraticCurveTo(w * 0.84, h * 0.81, w * 0.72, h);
    g.lineTo(w, h);
    g.closePath();
    g.fill();

    // Foreground snapped spear leaning into bottom-left
    brush(g, [[w * 0.04, h * 1.02], [w * 0.15, h * 0.74]], Math.max(4, u * 0.011), { color: '6,5,6', alpha: 0.98, dry: 0.15, taper: 0.1 });
  }

  _initMotion() {
    if (!this.layout) return;
    const { width, height, u } = this.layout;
    reseed('result-r2-fx', this.mode);

    this.motes = [];
    this.smokes = [];
    this.crows = [];

    if (this.mode === 'victory') {
      for (let i = 0; i < 20; i++) {
        this.motes.push({
          x: rand() * width,
          y: rand() * height,
          vx: between(16, 42),
          vy: between(-18, -5),
          r: between(1.2, 2.8),
          phase: rand() * Math.PI * 2,
          red: i % 4 === 0,
        });
      }
    } else {
      for (let i = 0; i < 32; i++) {
        this.motes.push({
          x: rand() * width,
          y: rand() * height,
          vx: between(-22, -6),
          vy: between(-16, 10),
          r: between(1.0, 2.4),
          phase: rand() * Math.PI * 2,
          red: i % 6 === 0,
        });
      }
      for (let i = 0; i < 6; i++) {
        this.smokes.push({
          x: width * between(0.12, 0.88),
          y: height * between(0.56, 0.84),
          vx: between(-8, -3),
          vy: between(-12, -5),
          r: u * between(0.14, 0.28),
          alpha: between(0.06, 0.12),
        });
      }
      for (let i = 0; i < 2; i++) {
        this.crows.push({
          x: width * (0.25 + i * 0.42),
          y: height * (0.18 + i * 0.09),
          vx: between(-24, -14),
          phase: rand() * Math.PI * 2,
          span: u * between(0.022, 0.032),
        });
      }
    }
  }

  _draw(now, dt) {
    if (!this.ctx || !this.baked || !this.layout) return;
    const g = this.ctx;
    const { width, height, density, u, portrait } = this.layout;
    const elapsed = Math.max(0, (now - this.startedAt) / 1000);
    const reduced = this._prefersReducedMotion();

    g.save();
    g.setTransform(density, 0, 0, density, 0, 0);

    // 1. Single fast blit of baked multi-depth ink painting
    g.drawImage(this.baked, 0, 0, width, height);

    if (this.mode === 'victory') {
      // Cracking Han banner in the near-left corner
      const bannerX = width * (portrait ? 0.08 : 0.075);
      const bannerY = height * (portrait ? 0.62 : 0.72);
      const bannerH = u * (portrait ? 0.62 : 0.58);
      drawNearHanBanner(g, bannerX, bannerY, bannerH, elapsed * 5.2, { reduced });

      // Light dawn embers and wind-borne motes
      for (const m of this.motes) {
        if (!reduced) {
          m.x += m.vx * dt;
          m.y += (m.vy + Math.sin(elapsed * 2 + m.phase) * 8) * dt;
          if (m.x > width + 14) m.x = -14;
          if (m.y < -14) m.y = height + 14;
        }
        const flicker = 0.5 + 0.5 * Math.sin(elapsed * 4.2 + m.phase);
        g.fillStyle = m.red
          ? `rgba(${CHU},${0.55 * flicker})`
          : `rgba(${GOLD},${0.52 * flicker})`;
        g.beginPath();
        g.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      // Torn banner barely moving on the left-midground
      const horizonY = height * (portrait ? 0.68 : 0.72);
      drawTornDefeatBanner(g, width * 0.16, horizonY + u * 0.16, u * 0.34, elapsed * 1.4, { reduced });

      // Slow drifting smoke wisps
      for (const s of this.smokes) {
        if (!reduced) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          if (s.y < height * 0.28 || s.x < -s.r) {
            s.x = width * between(0.2, 0.95);
            s.y = height * 0.88;
          }
        }
        const rg = g.createRadialGradient(s.x, s.y, 1, s.x, s.y, s.r);
        rg.addColorStop(0, `rgba(120,114,110,${s.alpha})`);
        rg.addColorStop(1, 'rgba(20,18,20,0)');
        g.fillStyle = rg;
        g.fillRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
      }

      // Circling crows high in the dusk sky
      g.strokeStyle = '#070608';
      g.lineWidth = 1.8;
      for (const bird of this.crows) {
        if (!reduced) {
          bird.x += bird.vx * dt;
          bird.y += Math.sin(elapsed * 0.7 + bird.phase) * 5 * dt;
          if (bird.x < -40) bird.x = width + 40;
        }
        const flap = reduced ? 0.25 : Math.sin(elapsed * 4.6 + bird.phase) * 0.55;
        const sp = bird.span;
        g.beginPath();
        g.moveTo(bird.x - sp, bird.y + sp * flap * 0.5);
        g.quadraticCurveTo(bird.x - sp * 0.45, bird.y - sp * (0.35 - flap * 0.2), bird.x, bird.y);
        g.quadraticCurveTo(bird.x + sp * 0.45, bird.y - sp * (0.35 - flap * 0.2), bird.x + sp, bird.y + sp * flap * 0.5);
        g.stroke();
      }

      // Drifting ash and faint dying embers
      for (const m of this.motes) {
        if (!reduced) {
          m.x += (m.vx + Math.sin(elapsed * 1.1 + m.phase) * 7) * dt;
          m.y += m.vy * dt;
          if (m.x < -12) m.x = width + 12;
          if (m.y < -12) m.y = height + 12;
          if (m.y > height + 12) m.y = -12;
        }
        const flicker = 0.45 + 0.55 * Math.sin(elapsed * 3.2 + m.phase);
        g.fillStyle = m.red
          ? `rgba(${CHU},${0.68 * flicker})`
          : `rgba(210,204,194,${0.36 * flicker})`;
        g.beginPath();
        g.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        g.fill();
      }

      // Brief opening darkness fade-in during the first 0.4s
      if (!reduced && elapsed < 0.42) {
        const veil = 1 - clamp01(elapsed / 0.42);
        g.fillStyle = `rgba(6,5,7,${veil * 0.85})`;
        g.fillRect(0, 0, width, height);
      }
    }

    g.restore();
  }
}
