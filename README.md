# Sand Stratagem

**Binh Tiên Sa Bàn Đồ.** A browser siege tactics game inspired by the Chu and Han Contention: weigh gold and provisions, build your army across thirteen unit types, deploy on a 24×14 war table with multi tier fortresses, issue tactical squad orders while paused or live, and choose five rechargeable stratagems from a pool of sixteen.

Written in vanilla JavaScript with **no runtime dependencies and no build step**: Canvas 2D ink wash rendering, Web Audio synthesized battle sound, a fixed 30 Hz headless simulation engine, and a seeded defender AI.

**Play it:** [aansensei.dev/sand_stratagem](https://aansensei.dev/sand_stratagem/)

## Highlights

* **Story campaign (24 native 24×14 maps).** Five historical chapters from Baoxie to Gaixia. Battles 1 to 15 have no off board waves; 16 to 20 hold paid Chu reserves; 21 to 24 let both sides hold paid reserves. The Han player chooses the call time and western entry row. Holding the keep gate delays Chu waves, and burning their camps stops them.
* **Custom Battle on the war table.** Choose a pictured map preset, difficulty and a paid army, then Fight. Advanced holds the seed, editor, budgets, weather, objectives, reserves, share code and an army editor. Five army themes and eight pictured formations can be placed in one click and edited squad by squad.
* **Real siege equipment and combined arms.** Thirteen unit types (`INFANTRY`, `SPEARMEN`, `HEAVY_SHIELD`, `SHOCK_SWORDS`, `CAVALRY`, `HORSE_ARCHER`, `ARCHER`, `ENGINEER`, `GENERAL`, `SIEGE_RAM`, `SIEGE_TOWER`, `TREBUCHET`, `GREAT_CROSSBOW`) fighting across walls, stairs, moats, rubble, gates, and inner keeps.
* **War plans and live command.** Five named, numbered columns each take up to three steps, with targets, stances and triggers. Save and reuse a plan, select by box or paint, issue fourteen commands while paused or live, and see orders and blocked route reasons on squads.
* **Watch two commanders fight.** Han and Chu each choose a pictured commander, an army, a formation and five rechargeable skills, or leave these choices to their commander. Both paid armies appear on the map before Watch. Thoughts, logs, camera and rematch options live in Advanced. Watched armies use canonical stats and their own squads' sight.
* **Marked ambushes and a living board.** Six cover kinds have capacities and sight lines. Movement, shooting, scouts, flares and fire expose hidden squads; a timely signal adds a first strike and brief stagger. Bounded procedural details animate wind, water, smoke, birds and marching dust, with tracks, broken gear and fire scars. Low effects and reduced motion settings limit the drawing work.
* **Deterministic 30 Hz core.** Simulation in `js/sim/` contains zero DOM or canvas calls and never touches `Math.random()`.
* **Desktop, phone, keyboard, and gamepad.** Responsive layouts for desktop, phone portrait, and phone landscape with pinch zoom, interactive minimap, brushed ink visuals, adaptive audio, and live Vietnamese or English switching.

## Quick start

ES modules require HTTP, so serve the repository root:

```bash
git clone https://github.com/aansensei/sand_stratagem.git
cd sand_stratagem
python -m http.server 8080
```

Open `http://localhost:8080` in Chrome, Firefox, or Edge.

## Tests

```bash
node --test
```

Tested on Node 24 covering determinism, height and wall collision invariants, 120 squad 30 Hz benchmark performance, siege engines, active defender AI, squad orders, callout collision packing, Custom Battle validation and share codes.

## Controls and Gameplay

| Action | Touch | Mouse and keyboard |
|---|---|---|
| Deploy or paint line | Tap or drag brush | Click or drag, arrow keys and Enter |
| Recall placed squad | Double tap or select then Take Back | Double click or Delete |
| Select a column or matching type | Numbered button or double tap squad | Keys `1` to `5`, box drag or double click squad |
| Command Han squads | Select order, Give Order, then target if needed | Order controls work live or at tactical pause |
| Signal selected column | Horn button | `H` or horn button |
| Zoom and pan war table | Pinch and drag; explicit box selection mode | Wheel, `+` and `=`, `0` to fit; right drag pans |

**Winning.** Every battle names one objective before deployment: take the command tent, kill the commander, burn the granaries, hold a point, escort the siege train or survive until relief. Its progress and the time left stay on screen. Battles 1 to 10 have a five minute limit; later and custom battles have an eight minute limit.

## Architecture

```text
index.html
css/style.css
js/
  main.js        screens, custom battle editor, state loop, input
  core/          constants, i18n, seeded RNG, saved progress
  data/          24 native 24x14 campaign maps, custom battle codes, stage parser
  ai/            doctrine, budget composer, utility spatial deployer
  sim/           30 Hz battle engine, active campaign defender AI, stratagems
  ui/            campaign scroll, battle HUD, zoomable board view
  render/        ink brushes, terrain, units, fx craters and callouts, icons
  audio/         synthesized war drums, horns, bows, artillery, and flute
tests/           node --test suite (phase 1 to phase 7 and regression tests)
```

## Battle controls and planning

Choose exactly five stratagems before battle. Each recharges without a second resource. A filling ring shows its cooldown, from 16 seconds for scouting to 42 seconds for the strongest effects. Each skill has a short bilingual explanation. The original seven remain in the pool alongside Rally Banner, Breathing Space, Ammunition Train, Field Medics, Smoke Screen, Arrow Storm, Gate Saboteurs, Signal Flares and Shield Circle.

Left click or tap places and selects squads. Double click or double tap an existing squad returns it to the tray during deployment and selects all living Han squads of that type in battle. Right drag pans without navigating away. Pinch gestures zoom the game board. Context hints follow mouse, touch, keyboard and gamepad input.

The weather forecast lists times and map coordinates before deployment. Floods, rockslides, forest fires, mud and rain come from a separate seed stream. A five second warning marks each event; hazards affect both armies and rain extinguishes fire. Rockslides turn hills into rubble. Commanders score counters and threats, then weigh holding, sallies, flanks and reserves. Watch mode disables the campaign's legacy boss and last stand stat modifiers.

## Reproducing difficulty measurements

```powershell
node scripts/measureDifficulty.js --workers=6 --samples=20 --output=handoff/difficulty-current.json
```

This runs all twenty four battles through the real engine in worker threads using seeds BAL-0000 through BAL-0019. The fixed policy uses the starter roster and automatic deployment, without player orders, siege days or stratagems. Results describe that policy, not human win rates. `--stages=baoxie,gaixia` selects specific stages and `--scale=0.85` probes an enemy budget multiplier without modifying campaign data.

`node scripts/measureWatch.js --workers=4` records 108 full commander battles, using 54 seeds and their north south mirrors, all three temperaments in both roles and three visible budget ratios. The report records wins, stratagem use, decision history and the longest idle interval. `--resume=true` continues either measurement from its output checkpoint. `scripts/tuneDifficulty.js` uses short budget probes followed by full twenty seed confirmation; it only proposes army budget changes.

`node scripts/checkInterface.js --browser=PATH_TO_HEADLESS_CHROMIUM` serves the real page and checks campaign onboarding, formation placement, custom fights, watch configuration and mobile map space at six desktop, portrait and landscape sizes. It launches an isolated browser without a desktop window or runtime dependencies. Optional `--screenshots=PATH` saves visual checks. Native iOS Safari, installed home screen apps, physical gamepad operation and 60 rendered frames per second on a mid range phone still require device checks.
