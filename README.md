# Sand Stratagem

A small tactics game set in the Chu–Han Contention (206 to 202 BCE). You play Han Xin's army: buy troops, decide how long to starve the fortress, place your units, then watch the battle play out and use three one-shot stratagems to turn it.

Plain HTML, CSS and JavaScript (ES modules), drawn on a 2D canvas, with sound synthesized through the Web Audio API. No dependencies and no build step. The interface is available in Vietnamese and English.

## Run it

ES modules do not load from `file://`, so serve the folder over HTTP:

```bash
python -m http.server 8080
```

or

```bash
npx serve .
```

Then open `http://localhost:8080`.

## How a battle works

### 1. Logistics

Each campaign gives you gold and provisions. Gold buys units. Every unit also eats provisions, and running below zero lowers your army's starting morale.

- **Besiege** for 0 to 3 days. Each day removes 15% of gate HP and 10 points of enemy morale, and costs extra provisions (35% of your army's upkeep).
- **Scout** for 25 gold to reveal enemies hidden before deployment.

### 2. Deployment

Place units on the left side of a 14×9 grid. Click to place, drag to move, right-click to recall.

A unit with a river directly behind it is on **Death Ground**: +35% attack, cannot rout, takes 15% more damage.

### 3. Battle

Units move and fight on their own. Pause, run at 1× or 2×, or press Space. Each stratagem can be used once per battle.

| Stratagem | Effect |
|---|---|
| Feint at Chencang | A decoy banner draws nearby Chu units for 6 seconds |
| Ambush from All Sides | Units in forests or on the flanks move 50% faster and hit morale harder for 5 seconds |
| Songs of Chu | Drains enemy morale in an area, more on wounded or besieged troops |

You win by taking the Chu command flag or by breaking every enemy unit.

## Units

| Unit | Gold | Provisions | Role |
|---|---|---|---|
| Shield Infantry | 25 | 10 | Blocks arrows for itself and neighbors, stops head-on cavalry |
| Heavy Cavalry | 50 | 20 | Fast; flank and rear charges break morale |
| Crossbowmen | 35 | 10 | Long range, stronger on hills and walls, weak in melee |
| Siege Ram | 75 | 15 | Destroys gates |

## Terrain

| Tile | Effect |
|---|---|
| Plain | None |
| River | Impassable, can put a unit on Death Ground |
| Ford | Crossable, slow, slightly more exposed to arrows |
| Forest | Hides units, reduces arrow damage, slows cavalry and rams |
| Hill | More range and damage for archers, downhill bonus in melee |
| Wall | Only archers can stand on it |
| Gate | Blocks the way until destroyed |

## Enemy AI

Every battle has a seed such as `CHU-7492`. The same seed produces the same map (in the random skirmish), doctrine, army and enemy placement.

- `js/ai/aiDoctrine.js` picks one of five defensive doctrines.
- `js/ai/aiComposer.js` spends the stage budget on an army that fits the doctrine.
- `js/ai/aiDeployer.js` scores every legal tile (terrain, chokepoints, elevation, synergy, crowding) and samples from the best ones.

## Project layout

```text
index.html
css/style.css
js/
  main.js            state machine, input, UI
  core/              constants, i18n, seeded RNG
  data/stages.js     three campaign maps and the skirmish generator
  ai/                doctrine, army composition, deployment
  sim/               battle engine and stratagems
  render/            board, units, effects, icons
  audio/             synthesized sound
```

## Known limitations

- The battle steps by frame time, so the same setup can end differently on different machines. Server-verified scores need a fixed time step first.
- There are no automated tests.

## Roadmap

- A custom art set, logo and favicons
- WebGL rendering
- A daily challenge with a shared seed, replays and a leaderboard, served by a Cloudflare Worker with a D1 database
