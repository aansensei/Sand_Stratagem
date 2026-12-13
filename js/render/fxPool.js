/**
 * Object-Pooled VFX Manager (fxPool.js):
 *  - Quadratic Bezier arching arrow volleys
 *  - Procedural ink-splatter hit particles & burning siege smoke
 *  - Live-localized floating combat callouts (resolved via i18n.t() at draw time)
 *  - Subtle screen shake impulse on gate breaches
 */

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
    slot.ctrlX = (fromX + toX) * 0.5;
    slot.ctrlY = (fromY + toY) * 0.5 - Math.min(1.65, 0.35 + dist * 0.24);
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
      p.vy = -0.35 - Math.random() * 0.45;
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
      c.y -= dt * 0.48;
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

  render(ctx, tileSize, offsetX, offsetY) {
    // 1. Particles (ink splatters & smoke)
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, 1 - p.elapsed / p.duration);
      const px = offsetX + p.x * tileSize;
      const py = offsetY + p.y * tileSize;

      ctx.save();
      ctx.globalAlpha = p.kind === 'smoke' ? alpha * 0.52 : alpha * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, p.size * (tileSize / 64), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Arching Arrow Volleys (Quadratic Bezier)
    for (const a of this.arrows) {
      if (!a.active) continue;
      const u = Math.min(1, a.elapsed / a.duration);
      const prevU = Math.max(0, u - 0.16);

      const pos = (s) => {
        const inv = 1 - s;
        return {
          x: offsetX + (inv * inv * a.fromX + 2 * inv * s * a.ctrlX + s * s * a.toX) * tileSize,
          y: offsetY + (inv * inv * a.fromY + 2 * inv * s * a.ctrlY + s * s * a.toY) * tileSize,
        };
      };

      const p1 = pos(prevU);
      const p2 = pos(u);

      ctx.save();
      ctx.strokeStyle = a.faction === FACTIONS.HAN ? '#e9d38e' : '#f28b79';
      ctx.lineWidth = Math.max(1.5, tileSize * 0.038);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Arrowhead tip
      ctx.fillStyle = '#fff5dc';
      ctx.beginPath();
      ctx.arc(p2.x, p2.y, Math.max(1.5, tileSize * 0.03), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Localized Floating Combat Callouts (live-translated via t())
    for (const c of this.callouts) {
      if (!c.active) continue;
      const progress = c.elapsed / c.duration;
      const alpha = progress < 0.7 ? 1 : Math.max(0, (1 - progress) / 0.3);
      const px = offsetX + c.x * tileSize;
      const py = offsetY + c.y * tileSize;
      const text = t(c.key);

      ctx.save();
      ctx.globalAlpha = alpha;
      const fontSize = Math.max(11, Math.round(tileSize * 0.24));
      ctx.font = `700 ${fontSize}px "Noto Serif", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Dark ink outline for readability
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(20, 15, 12, 0.92)';
      ctx.strokeText(text, px, py);

      ctx.fillStyle = c.color;
      ctx.fillText(text, px, py);
      ctx.restore();
    }
  }
}
