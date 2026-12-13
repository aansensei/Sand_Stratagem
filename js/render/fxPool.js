// Object-Pooled VFX Manager (fxPool.js):
//  - Quadratic Bezier arching arrow volleys
//  - Procedural ink-splatter hit particles & burning siege smoke
//  - Live-localized floating combat callouts (resolved via i18n.t() at draw time)
//  - Subtle screen shake impulse on gate breaches

import { FACTIONS, PALETTE } from '../core/constants.js';
import { t } from '../core/i18n.js';

const MAX_ARROWS = 90;
const MAX_PARTICLES = 220;
const MAX_CALLOUTS = 40;

export class FxPool {
  constructor() {
    this.arrows = Array.from({ length: MAX_ARROWS }, () => ({ active: false }));
    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({ active: false }));
    this.callouts = Array.from({ length: MAX_CALLOUTS }, () => ({ active: false }));
    this.shakeTime = 0;
    this.shakeIntensity = 0;
  }

  reset() {
    for (const a of this.arrows) a.active = false;
    for (const p of this.particles) p.active = false;
    for (const c of this.callouts) c.active = false;
    this.shakeTime = 0;
    this.shakeIntensity = 0;
  }

  triggerShake(intensity = 6, duration = 0.32) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  spawnArrow(fromX, fromY, toX, toY, faction) {
    const slot = this.arrows.find((a) => !a.active);
    if (!slot) return;
    const dist = Math.hypot(toX - fromX, toY - fromY);
    slot.active = true;
    slot.fromX = fromX;
    slot.fromY = fromY;
    slot.toX = toX;
    slot.toY = toY;
    slot.lift = Math.min(1.65, 0.35 + dist * 0.24);
    slot.elapsed = 0;
    slot.duration = Math.max(0.2, Math.min(0.55, dist * 0.1));
    slot.faction = faction;
  }

  spawnInkSplatter(x, y, color = PALETTE.ink, count = 8) {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.55 + Math.random() * 1.45;
      p.active = true;
      p.kind = 'ink';
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.rise = 0;
      p.size = 2 + Math.random() * 4.2;
      p.elapsed = 0;
      p.duration = 0.28 + Math.random() * 0.26;
      p.color = color;
      spawned++;
      if (spawned >= count) break;
    }
  }

  spawnSmoke(x, y, count = 6, isFire = false) {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.kind = 'smoke';
      p.x = x + (Math.random() - 0.5) * 0.45;
      p.y = y + (Math.random() - 0.5) * 0.35;
      p.vx = (Math.random() - 0.5) * 0.28;
      p.vy = (Math.random() - 0.5) * 0.2;
      p.rise = 0.35 + Math.random() * 0.45;
      p.size = 5 + Math.random() * 7;
      p.elapsed = 0;
      p.duration = 0.7 + Math.random() * 0.75;
      p.color = isFire && Math.random() < 0.42 ? '#d96b27' : '#2d2621';
      spawned++;
      if (spawned >= count) break;
    }
  }

  spawnCallout(i18nKey, x, y, color = '#f5e6c8') {
    const slot = this.callouts.find((c) => !c.active) || this.callouts[0];
    // Callouts raised at nearly the same spot stack upward so the words stay readable.
    slot.stack = this.callouts.filter((c) => c.active && c !== slot && c.elapsed < 0.8 && Math.abs(c.x - x) < 1.4 && Math.abs(c.y - y) < 0.8).length;
    slot.active = true;
    slot.key = i18nKey;
    slot.x = x;
    slot.y = y;
    slot.elapsed = 0;
    slot.duration = 1.45;
    slot.color = color;
  }

  update(dt) {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    for (const a of this.arrows) {
      if (!a.active) continue;
      a.elapsed += dt;
      if (a.elapsed >= a.duration) {
        a.active = false;
      }
    }

    for (const p of this.particles) {
      if (!p.active) continue;
      p.elapsed += dt;
      if (p.elapsed >= p.duration) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'ink') {
        p.vx *= 0.92;
        p.vy *= 0.92;
      } else {
        p.size += dt * 4.5;
      }
    }

    for (const c of this.callouts) {
      if (!c.active) continue;
      c.elapsed += dt;
      if (c.elapsed >= c.duration) {
        c.active = false;
      }
    }
  }

  getShakeOffset() {
    if (this.shakeTime <= 0) return { x: 0, y: 0 };
    const mag = this.shakeIntensity * (this.shakeTime / 0.32);
    return {
      x: (Math.random() - 0.5) * mag * 2,
      y: (Math.random() - 0.5) * mag * 2,
    };
  }

  // Positions are stored in grid units; arcs and rising motion are applied in screen space.
  render(ctx, proj) {
    const c = proj.c;

    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, 1 - p.elapsed / p.duration);
      const [px, py] = proj.point(p.x, p.y);
      ctx.save();
      ctx.globalAlpha = p.kind === 'smoke' ? alpha * 0.52 : alpha * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py - p.rise * p.elapsed * c, p.size * (c / 64), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const a of this.arrows) {
      if (!a.active) continue;
      const u = Math.min(1, a.elapsed / a.duration);
      const [ax, ay] = proj.point(a.fromX, a.fromY);
      const [bx, by] = proj.point(a.toX, a.toY);
      const at = (s) => [ax + (bx - ax) * s, ay + (by - ay) * s - 2 * s * (1 - s) * a.lift * c];
      const [tailX, tailY] = at(Math.max(0, u - 0.18));
      const [headX, headY] = at(u);

      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(28, 20, 14, 0.92)';
      ctx.lineWidth = Math.max(1.4, c * 0.04);
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(headX, headY);
      ctx.stroke();
      ctx.strokeStyle = a.faction === FACTIONS.HAN ? PALETTE.hanPrimary : PALETTE.chuPrimary;
      ctx.lineWidth = Math.max(2.4, c * 0.08);
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(tailX + (headX - tailX) * 0.25, tailY + (headY - tailY) * 0.25);
      ctx.stroke();
      ctx.restore();
    }

    for (const callout of this.callouts) {
      if (!callout.active) continue;
      const progress = callout.elapsed / callout.duration;
      const alpha = progress < 0.7 ? 1 : Math.max(0, (1 - progress) / 0.3);
      const [px, py] = proj.point(callout.x, callout.y);
      const rise = callout.elapsed * 0.48 * c + callout.stack * Math.max(15, c * 0.36);
      const text = t(callout.key);

      ctx.save();
      ctx.globalAlpha = alpha;
      const fontSize = Math.max(13, Math.round(c * 0.32));
      ctx.font = `800 ${fontSize}px "Alegreya SC", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const half = ctx.measureText(text).width / 2 + 4;
      const x = Math.max(half, Math.min(proj.width - half, px));
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(20, 15, 12, 0.92)';
      ctx.strokeText(text, x, py - rise);
      ctx.fillStyle = callout.color;
      ctx.fillText(text, x, py - rise);
      ctx.restore();
    }
  }
}
