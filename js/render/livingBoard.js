// Original canvas details are bounded by quality and never write into the simulation.
import { TERRAIN, FACTIONS } from '../core/constants.js';
import { hashSeedString } from '../core/rng.js';

export class LivingBoard {
  constructor() { this.cache = new WeakMap(); }
  state(stage) {
    if (!this.cache.has(stage)) {
      const water = [];
      for (let row = 0; row < stage.grid.length; row++) for (let col = 0; col < stage.grid[row].length; col++) if ([TERRAIN.RIVER, TERRAIN.FORD].includes(stage.grid[row][col])) water.push({ col, row });
      this.cache.set(stage, { water, marks: [], previous: new Map(), deaths: new Set(), scars: new Set() });
    }
    return this.cache.get(stage);
  }

  ground(g, stage, engine, proj, time, quality, calm, visible = null) {
    const state = this.state(stage); const low = quality === 'low'; const wind = calm || low ? 0 : Math.sin(time * 1.6) * .18;
    g.save();
    for (const spot of stage.ambushSpots || []) {
      const [x, y] = proj.center(spot.col, spot.row); const c = proj.c;
      g.strokeStyle = '#566a3e'; g.fillStyle = 'rgba(83,108,61,.13)'; g.lineWidth = Math.max(1, c * .035);
      g.beginPath(); g.arc(x, y, c * .65, 0, Math.PI * 2); g.fill();
      if (spot.kind === 'RUINS') {
        g.strokeStyle = '#80684a'; g.beginPath(); g.moveTo(x - c * .4, y + c * .2); g.lineTo(x - c * .4, y - c * .2); g.lineTo(x, y - c * .5); g.lineTo(x + c * .4, y - c * .15); g.lineTo(x + c * .4, y + c * .2); g.moveTo(x - c * .1, y + c * .2); g.lineTo(x - c * .05, y - c * .05); g.stroke();
      } else {
        for (let i = 0; i < (low ? 3 : 7); i++) {
          const dx = ((i * .19) % .8 - .4) * c; const dy = ((i * .31) % .5 - .25) * c;
          g.beginPath(); g.moveTo(x + dx, y + dy + c * .2); g.quadraticCurveTo(x + dx + wind * c, y + dy, x + dx + wind * c * 1.5, y + dy - c * .2); g.stroke();
        }
      }
      g.fillStyle = '#566a3e'; g.font = 'bold 8px sans-serif'; g.textAlign = 'center'; g.fillText(String(spot.capacity), x, y + c * .6);
    }
    if (!calm) for (let i = 0; i < Math.min(state.water.length, low ? 8 : quality === 'med' ? 24 : 48); i++) {
      const tile = state.water[(i * 7) % state.water.length]; const [x, y] = proj.center(tile.col, tile.row); const phase = low ? .5 : (time * .16 + i * .13) % 1;
      g.strokeStyle = 'rgba(229,233,218,.22)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - proj.c * .35 + phase * proj.c * .3, y - proj.c * .12); g.lineTo(x + proj.c * .1 + phase * proj.c * .3, y - proj.c * .12); g.stroke();
    }
    if (engine) {
      for (const unit of engine.units) {
        if (visible && !visible(unit)) continue;
        if (unit.concealed && unit.faction !== FACTIONS.HAN) continue;
        const prev = state.previous.get(unit.id);
        if (unit.isMoving && (!prev || Math.hypot(unit.x - prev.x, unit.y - prev.y) > .65)) {
          state.marks.push({ x: unit.x, y: unit.y, kind: 'TRACK' }); state.previous.set(unit.id, { x: unit.x, y: unit.y });
        }
        if (!unit.alive && !state.deaths.has(unit.id)) { state.marks.push({ x: unit.x, y: unit.y, kind: 'GEAR', tick: engine.tick }); state.deaths.add(unit.id); }
      }
      for (const event of engine.weather.events) if (event.started && event.kind === 'FOREST_FIRE' && !state.scars.has(event.tick)) { state.scars.add(event.tick); state.marks.push({ x: event.col + .5, y: event.row + .5, kind: 'FIRE' }); }
    }
    if (state.marks.length > (low ? 64 : 240)) state.marks.splice(0, state.marks.length - (low ? 64 : 240));
    for (const mark of state.marks) {
      const [x, y] = proj.point(mark.x, mark.y); const c = proj.c;
      if (mark.kind === 'GEAR' && engine && engine.tick - mark.tick < 36 && !calm && !low) {
        const angle = Math.min(1, (engine.tick - mark.tick) / 30) * Math.PI / 2;
        g.save(); g.translate(x, y); g.rotate(angle); g.strokeStyle = '#564536'; g.lineWidth = Math.max(1.5, c * .07);
        g.beginPath(); g.moveTo(0, -c * .3); g.lineTo(0, c * .1); g.moveTo(-c * .12, -c * .14); g.lineTo(c * .12, -c * .14); g.moveTo(0, c * .1); g.lineTo(-c * .1, c * .23); g.moveTo(0, c * .1); g.lineTo(c * .1, c * .23); g.stroke(); g.restore();
      }
      if (mark.kind === 'FIRE') { g.fillStyle = 'rgba(45,35,29,.2)'; g.beginPath(); g.ellipse(x, y, c * .7, c * .45, .3, 0, Math.PI * 2); g.fill(); }
      else { g.strokeStyle = mark.kind === 'GEAR' ? 'rgba(70,49,31,.55)' : 'rgba(90,68,39,.16)'; g.lineWidth = mark.kind === 'GEAR' ? 1.5 : 2; g.beginPath(); g.moveTo(x - c * .12, y - c * .1); g.lineTo(x + c * .12, y + c * .1); if (mark.kind === 'GEAR') { g.moveTo(x + c * .1, y - c * .1); g.lineTo(x - c * .1, y + c * .1); } g.stroke(); }
    }
    g.restore();
  }

  air(g, stage, engine, proj, time, quality, calm, visible = null) {
    g.save(); const c = proj.c; const low = quality === 'low';
    const spots = engine?.ambushSystem.hints || [];
    if (!calm && !low) for (const hint of spots.slice(-6)) {
      const spot = stage.ambushSpots.find((s) => s.id === hint.spotId); if (!spot) continue;
      const age = (engine.tick - hint.tick) / 30; const [x, y] = proj.center(spot.col, spot.row);
      g.strokeStyle = 'rgba(36,31,24,.55)'; g.lineWidth = 1;
      for (let i = 0; i < 3; i++) { const bx = x + (age * .4 + i * .2) * c; const by = y - (age * .7 + i * .2) * c; const flap = Math.sin(time * 12 + i) * c * .08; g.beginPath(); g.moveTo(bx - c * .12, by + flap); g.lineTo(bx, by); g.lineTo(bx + c * .12, by + flap); g.stroke(); }
    }
    if (engine && !calm && !low) for (const unit of engine.units.filter((u) => u.alive && u.isMoving && !u.concealed && (!visible || visible(u))).slice(0, quality === 'med' ? 12 : 24)) {
      const tile = engine.getTerrainAt(unit.x, unit.y); if ([TERRAIN.FOREST, TERRAIN.FORD, TERRAIN.RIVER].includes(tile)) continue;
      const [x, y] = proj.point(unit.x, unit.y); const phase = (time * 1.3 + hashSeedString(unit.id) % 17 / 17) % 1;
      g.fillStyle = `rgba(151,127,83,${.16 * (1 - phase)})`; g.beginPath(); g.ellipse(x - phase * c * .25, y + c * .2, c * (.08 + phase * .14), c * (.04 + phase * .06), 0, 0, Math.PI * 2); g.fill();
    }
    const tents = engine?.reserves?.camps || [];
    if (!low) for (const tent of tents) {
      const [x, y] = proj.center(tent.col, tent.row);
      if (tent.hp <= 0) continue;
      const flicker = calm ? .5 : .5 + Math.sin(time * 9 + tent.row) * .1;
      g.fillStyle = '#cc743a'; g.beginPath(); g.moveTo(x - c * .08, y + c * .12); g.quadraticCurveTo(x - c * .12, y, x + c * .02, y - c * flicker * .3); g.quadraticCurveTo(x + c * .13, y, x + c * .08, y + c * .12); g.fill();
      for (let i = 0; i < 3; i++) { const phase = calm ? i / 3 : (time * .15 + i / 3) % 1; g.fillStyle = `rgba(63,58,48,${.12 * (1 - phase)})`; g.beginPath(); g.arc(x + Math.sin(phase * 5) * c * .15, y - phase * c * 1.4, c * (.04 + phase * .12), 0, Math.PI * 2); g.fill(); }
    }
    const hour = stage.timeOfDay || (stage.campaign?.mechanics?.some((m) => m.type === 'NIGHT_MIST') ? 'NIGHT' : 'DAY');
    const tint = { DAWN: 'rgba(228,170,98,.08)', DUSK: 'rgba(166,85,65,.1)', NIGHT: 'rgba(28,43,83,.2)' }[hour];
    if (tint) { g.fillStyle = tint; g.fillRect(0, 0, proj.width, proj.height); }
    g.restore();
  }
}
