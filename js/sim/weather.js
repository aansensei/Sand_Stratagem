// Weather uses its own seed stream, announces hazards, and affects both armies equally.
import { SeededRNG } from '../core/rng.js';
import { GRID_COLS, GRID_ROWS, TERRAIN } from '../core/constants.js';

export function buildWeatherForecast(stage, seed) {
  const rng = new SeededRNG(`${seed}:${stage.id}:weather`);
  const terrain = (kind) => stage.grid.flatMap((row, r) => row.flatMap((t, c) => t === kind ? [{ col: c, row: r }] : []));
  const pools = {
    FLOOD: terrain(TERRAIN.FORD), ROCKSLIDE: terrain(TERRAIN.HILL),
    FOREST_FIRE: terrain(TERRAIN.FOREST), MUD: terrain(TERRAIN.PLAIN),
    RAIN: [{ col: Math.floor(GRID_COLS / 2), row: Math.floor(GRID_ROWS / 2) }],
  };
  if (!pools.FLOOD.length) {
    pools.FLOOD = pools.MUD.filter(({ col, row }) => [[col - 1, row], [col + 1, row], [col, row - 1], [col, row + 1]].some(([c, r]) => stage.grid[r]?.[c] === TERRAIN.RIVER));
  }
  return rng.shuffle(Object.keys(pools).filter((kind) => pools[kind].length)).slice(0, 3).map((kind, i) => ({
    kind, ...rng.pick(pools[kind]), tick: (100 + i * 95 + rng.int(0, 25)) * 30, duration: kind === 'RAIN' ? 45 : 30, radius: kind === 'RAIN' ? 50 : 2.4,
  }));
}

export class BattlefieldWeather {
  constructor(forecast = []) {
    this.events = forecast.map((event) => ({ ...event, warned: false, started: false }));
    this.active = [];
  }

  step(engine) {
    this.active = this.active.filter((event) => engine.tick < event.tick + event.duration * engine.tickRate);
    for (const event of this.events) {
      if (!event.warned && engine.tick >= event.tick - 5 * engine.tickRate) {
        event.warned = true;
        engine.emitEvent('weatherWarning', event);
      }
      if (!event.started && engine.tick >= event.tick) {
        event.started = true;
        this.active.push(event);
        engine.emitEvent('weatherStart', event);
        if (event.kind === 'ROCKSLIDE') {
          for (let r = Math.max(0, event.row - 1); r <= Math.min(GRID_ROWS - 1, event.row + 1); r++) {
            for (let c = Math.max(0, event.col - 1); c <= Math.min(GRID_COLS - 1, event.col + 1); c++) {
              if (engine.stage.grid[r][c] === TERRAIN.HILL) engine.stage.grid[r][c] = TERRAIN.RUBBLE;
            }
          }
          engine._connectivityKey = '';
        }
      }
    }
    const raining = this.active.some((event) => event.kind === 'RAIN');
    if (raining) {
      engine.stratagems.fireZones.length = 0;
      if (engine.enemyStratagems) engine.enemyStratagems.fireZones.length = 0;
      if (engine.activeFires) engine.activeFires.length = 0;
      this.active = this.active.filter((event) => event.kind !== 'FOREST_FIRE');
    }
    for (const event of this.active) {
      if (!['FOREST_FIRE', 'FLOOD', 'ROCKSLIDE'].includes(event.kind)) continue;
      for (const u of engine.units) {
        if (!u.alive || u.fled || Math.hypot(u.x - event.col - 0.5, u.y - event.row - 0.5) > event.radius) continue;
        const damage = (event.kind === 'FOREST_FIRE' ? 12 : event.kind === 'FLOOD' ? 6 : 3) * engine.fixedDt;
        u.hp = Math.max(0, u.hp - damage);
        if (u.hp <= 0) { u.alive = false; engine.emitEvent('death', { unit: u }); engine._triggerGeneralFall(u); }
      }
    }
  }

  speedMult(u) {
    let mult = 1;
    for (const event of this.active) {
      if (event.kind === 'RAIN') mult = Math.min(mult, 0.9);
      else if (['MUD', 'FLOOD', 'ROCKSLIDE'].includes(event.kind) && Math.hypot(u.x - event.col - 0.5, u.y - event.row - 0.5) <= event.radius) mult = Math.min(mult, event.kind === 'FLOOD' ? 0.5 : 0.65);
    }
    return mult;
  }
}
