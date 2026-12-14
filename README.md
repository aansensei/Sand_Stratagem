# Sand Stratagem

**Binh Tiên Sa Bàn Đồ.** A browser siege tactics game inspired by the Chu and Han Contention: weigh gold and provisions, build your army across thirteen unit types, deploy on a 24×14 war table with multi tier fortresses, issue tactical squad orders while paused or live, and wield seven Command Momentum stratagems.

Written in vanilla JavaScript with **no runtime dependencies and no build step**: Canvas 2D ink wash rendering, Web Audio synthesized battle sound, a fixed 30 Hz headless simulation engine, and a seeded defender AI.

**Play it:** [aansensei.dev/sand_stratagem](https://aansensei.dev/sand_stratagem/)

## Highlights

* **Story campaign (24 native 24×14 maps).** Five historical chapters from Baoxie to Gaixia with progressively unlocked troops, siege engines, stratagems, timed relief columns, watchtowers, fire zones, caltrops, flood sluices, and night mist.
* **Custom Battle builder and map editor.** Play seeded skirmishes, cleared campaign stages, or paint custom 24×14 fortresses with live pathability validation, configurable budgets, AI difficulties (`RECRUIT`, `STANDARD`, `VETERAN`), and `SS2` share codes.
* **Real siege equipment and combined arms.** Thirteen unit types (`INFANTRY`, `SPEARMEN`, `HEAVY_SHIELD`, `SHOCK_SWORDS`, `CAVALRY`, `HORSE_ARCHER`, `ARCHER`, `ENGINEER`, `GENERAL`, `SIEGE_RAM`, `SIEGE_TOWER`, `TREBUCHET`, `GREAT_CROSSBOW`) fighting across walls, stairs, moats, rubble, gates, and inner keeps.
* **Active Defender Command AI.** Fortress commanders launch timed gate sorties, flank cavalry sweeps, parapet archer shifts, breach plugging, temporary gate barricades, inner keep retreats, and counter battery fire without hidden stat cheats.
* **Mid battle orders, Command Momentum, and deterministic replays.** Select matching Han squad groups to `Advance`, `Hold`, `Fall Back`, focus targets, or aim trebuchets cleanly even while paused; speed controls from `0.5x` to `4x`; full `inputLog` playback via `Watch Replay`.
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
| Recall placed squad | Select squad then Take Back | Right click or Delete |
| Command Han squads in battle | Tap friendly unit then order or tile | Click squad group, then click tile, enemy, or order button (`0.5x` to `4x` or Space pause) |
| Zoom and pan war table | Pinch and drag | Wheel, `+` and `=`, `0` to fit |

**Winning.** Break the whole garrison, or take the command tent: hold the circle around it while no defender stands inside until the bar fills. More squads fill it faster. A siege lasts up to five minutes, and the fortress wins when the time runs out or when neither side strikes for forty seconds.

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
