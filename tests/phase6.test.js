import test from 'node:test';
import assert from 'node:assert/strict';

import { FACTIONS, PALETTE } from '../js/core/constants.js';
import { FxPool, resolveCalloutBoxes } from '../js/render/fxPool.js';
import { soundEngine } from '../js/audio/soundEngine.js';

test('Phase 6 callout box packer guarantees zero pairwise bounding-box overlap under dense clusters', () => {
  const cluster = Array.from({ length: 14 }, (_, i) => ({
    id: i,
    x: 420 + (i % 3) * 4,
    y: 300 + (i % 2) * 3,
    w: 96,
    h: 22,
  }));

  const resolved = resolveCalloutBoxes(cluster, 960, 720);
  assert.equal(resolved.length, 14);

  for (let i = 0; i < resolved.length; i++) {
    const a = resolved[i];
    assert.ok(a.x >= a.w * 0.5 && a.x <= 960 - a.w * 0.5, 'Callout stays horizontally inside viewport');
    assert.ok(a.y >= a.h * 0.5 && a.y <= 720 - a.h * 0.5, 'Callout stays vertically inside viewport');
    for (let j = i + 1; j < resolved.length; j++) {
      const b = resolved[j];
      const ox = Math.abs(a.x - b.x) < (a.w + b.w) * 0.5 - 0.5;
      const oy = Math.abs(a.y - b.y) < (a.h + b.h) * 0.5 - 0.5;
      assert.ok(!(ox && oy), `Callouts ${i} and ${j} must not overlap`);
    }
  }
});

test('Phase 6 FxPool handles dense 150-arrow volleys, deduplicates simultaneous identical callouts, and caps scars', () => {
  const fx = new FxPool();
  for (let i = 0; i < 150; i++) {
    fx.spawnArrow(2, 4, 14, 4 + (i % 6) * 0.5, FACTIONS.HAN);
  }
  const activeArrows = fx.arrows.filter((a) => a.active).length;
  assert.equal(activeArrows, 150, 'Dense arrow pool should accommodate up to 160 active projectiles');

  // Identical callouts stacked at same location within 0.6s deduplicate cleanly
  for (let i = 0; i < 6; i++) {
    fx.spawnCallout('callout.ambush', 6.5, 5.5, PALETTE.hanPrimary);
  }
  assert.equal(fx.callouts.filter((c) => c.active).length, 1, 'Simultaneous identical callouts near same tile collapse to one');

  // Persistent field scars cap cleanly at 140
  for (let i = 0; i < 180; i++) {
    fx.spawnScar(5 + (i % 10), 4, i % 3 === 0 ? 'crater' : 'fallen', PALETTE.chuPrimary, 0.3);
  }
  assert.equal(fx.scars.length, 140, 'Ground scar pool should stay bounded at 140 entries');
});

test('Phase 6 SoundEngine handles adaptive battle audio methods safely in headless environments', () => {
  assert.doesNotThrow(() => {
    soundEngine.playHorn();
    soundEngine.playArtilleryLaunch();
    soundEngine.playArtilleryImpact();
    soundEngine.tickBattlePulse(0.5, 0.9);
    soundEngine.playStratagem('FIRE_ATTACK');
    soundEngine.playStratagem('NIGHT_RAID');
    soundEngine.playStratagem('FEIGNED_RETREAT');
    soundEngine.playStratagem('CUT_WATER');
  });
});
