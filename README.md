# Sand Stratagem

**Binh Tiên Sa Bàn Đồ.** A browser tactics game about planning a siege, loosely inspired by the Chu–Han Contention: spend gold and provisions, deploy on a 14×9 war table, then watch the battle resolve and intervene with three one-shot stratagems.

Written in vanilla JavaScript with **no runtime dependencies and no build step**: Canvas 2D and WebGL for rendering, the Web Audio API for synthesized sound, and a seeded enemy AI.

**Play it:** [aansensei.dev/sand_stratagem](https://aansensei.dev/sand_stratagem/)

> **Status: early development.** The core loop is playable. More art and online features are still ahead, see the [roadmap](#roadmap).

## Highlights

- **Story campaign.** Twenty four sieges in five chapters, opened one after another, each with three seals to earn. Later battles add relief columns, fire, watchtowers, iron spikes, a dam and night mist.
- **Deterministic simulation.** A fixed 30 Hz step and tick-logged stratagem inputs make the same setup end the same way, at any frame rate.
- **Seeded enemy AI.** A seed such as `CHU-7492` reproduces the same doctrine, army and placement, so a scenario can be replayed.
- **Utility-based deployment.** Every legal tile is scored, then one is sampled from the best five, so the defense stays coherent without being memorizable.
- **Morale, not only hit points.** Flanking, losses and breached gates break units, and a rout can spread to its neighbours.
- **Terrain that changes decisions.** Forests hide, hills extend range, walls shelter crossbowmen, and a river at your back removes the option to flee.
- **Ink painting.** The war table and the living main menu are brushed in code at run time, with no image assets.
- **Phone, desktop and gamepad.** Portrait or landscape with pinch zoom, full keyboard control, and controller support.
- **Bilingual.** Vietnamese and English, switchable mid-battle.

## Quick start

ES modules need HTTP, so serve the folder:

```bash
git clone https://github.com/aansensei/sand_stratagem.git
cd sand_stratagem
python -m http.server 8080
```

Open `http://localhost:8080`. `npx serve .` works too.

## Tests

```bash
node --test
```

Covers determinism, combat rules, stratagems, the campaign and the battle HUD. Tested with Node 24.

## Gameplay

| Phase | What you decide |
|---|---|
| Logistics | Which units to buy, how many days to besiege (0 to 3), whether to pay for scouts |
| Deployment | Where each unit starts on the western side of the table |
| Battle | When and where to spend each stratagem, at 1× or 2× speed |

You win by taking the Chu command flag or by breaking the whole garrison. In the campaign the fortress also wins when the clock runs out, and new units and stratagems arrive as the story goes on. Progress is stored in the browser.

| Action | Touch | Mouse and keyboard |
|---|---|---|
| Place or move a unit | Tap or drag | Click or drag, arrows and Enter |
| Recall a unit | Select it, then Take Back | Right click or Delete |
| Zoom the table | Pinch | Wheel, + and -, 0 to fit |
| Pause, go back | Back button | Space, Esc |

| Unit | Gold | Provisions | Role |
|---|---|---|---|
| Shield Infantry | 32 | 10 | Covers allies from arrows, braces against head-on cavalry |
| Heavy Cavalry | 50 | 20 | Flank and rear charges shatter morale |
| Crossbowmen | 35 | 10 | Long range, strongest on hills and walls |
| Siege Ram | 75 | 15 | Breaks gates |

| Stratagem | Effect |
|---|---|
| Feint at Chencang | A phantom banner pulls nearby defenders for 6 seconds |
| Ambush from All Sides | Hidden and flanking troops surge and strike harder for 5 seconds |
| Songs of Chu | Drains morale in an area, more on wounded or besieged troops |

## Enemy AI

The defender is generated in three stages, each with its own forked random stream:

```mermaid
flowchart LR
    S[Battle seed] --> D[Doctrine]
    D --> C[Army composer]
    C --> P[Deployer]
    P --> R[Scout report]
```

1. **Doctrine** ([aiDoctrine.js](js/ai/aiDoctrine.js)). One of five styles: Iron Wall, Hammer and Anvil, Kill Zone, Xiang Yu's Vanguard, Deceptive Trap. Each sets unit mix and behavior weights.
2. **Composer** ([aiComposer.js](js/ai/aiComposer.js)). Spends the stage budget with ±15% variance on the mix, always fields at least one infantry and one crossbowman, and corrects toward the target ratios as it drafts.
3. **Deployer** ([aiDeployer.js](js/ai/aiDeployer.js)). Scores tiles by `terrain + chokepoint + elevation + doctrine + synergy - crowding`, then applies softmax sampling over the top five. The doctrine sets the temperature.

The scout report is derived from the finished placement, so the intelligence you buy is never wrong.

## Architecture

```text
index.html
css/style.css
js/
  main.js        screens, state machine, input, fixed-step loop
  core/          constants, i18n, seeded RNG, saved progress
  data/          campaign stages, their strings and the skirmish generator
  ai/            doctrine, composition, deployment
  sim/           30 Hz battle engine, campaign rules, scenario runner
  ui/            campaign scroll, battle HUD, zoomable board view
  render/        ink brushes, board, units, effects, menu scene, icons
  audio/         synthesized sound
tests/           node --test suite
```

The simulation in `sim/` has no DOM or canvas code and reports to the rest of the game through event listeners, so it can run headless under Node.

## Roadmap

- [x] Fixed time step, so that the same inputs always give the same battle
- [x] Automated tests for the simulation
- [x] Title screen and a living main menu
- [x] Original art set, logo and favicons
- [x] Twenty four battle story campaign with saved progress and seals
- [ ] Custom battles with a map editor and share codes
- [ ] WebGL sand table
- [ ] Fortress reveal when a battle opens: hand-built citadels in the campaign, layouts generated from the seed in skirmish
- [ ] Daily challenge with replays and a leaderboard on Cloudflare Workers and D1
