# Squad tactics

## Diagnosis

* `js/sim/battleEngine.js:1393` selected a target by scanning the opposing army on every tick. The base utility had no explicit observed attacker, allied distress, persistence, or crowd cost. At line 1383 the aimed by count was only populated for neural brains.
* `js/sim/campaignEngine.js:359` allocated help only for camp intruders. At old lines 475 to 635 reserves and sally vanguards could return null before inspecting fights nearby, and gate guards rejected enemies outside their post leash.
* The original battle selector could put decoy and war plan targets before direct player orders. The original MOVE interruption radius grew after a hit, so a nearby enemy could interrupt an unrelated move. A HOLD could select something outside its actual attack reach.
* Chu mounted units used infantry connectivity. A climb route is not a viable horse route.

## Implementation

* `js/ai/unitTactics.js` shares the observed damage threat memory, local relief assessment and target choice between both factions. A hit records the most recent attacker for 75 ticks. A spatial query within five tiles finds an attacked friendly squad. Threats against ranged and siege squads, casualties, existing facing advantage, unit counter and low enemy health increase the utility. An aim count spreads the army rather than forcing perfect distribution.
* Ordinary targeting is reconsidered every 18 ticks, and nearby relief observations every 10 ticks. A dead, routed, concealed or unreachable target invalidates a cached choice. A new attacker in contact can interrupt a pursuit that has not reached its target. Cached choices preserve identity, not stale coordinates. Candidate scanning is local first; a global scan is used only on replan when there is no local eligible opponent. The existing siege structure priorities remain.
* `js/sim/campaignEngine.js:414` assigns local relief every 12 ticks, independently of the raid alarm. At most half the eligible nonengine force rounded up can relieve, at most two assigned squads per target, and at least one gate guard remains assigned to each gate. Home distance is capped at 4.5 to 6.5 tiles. A guard already on relief is favored, and an untriggered reserve returns to its home after relief ends. Commanders, garrison archers, concealed ambushers, feints and retreating sorties are excluded from discretionary relief. Existing urgent flag, camp and stage mechanics take precedence.
* Watch AI attack move and charge plans may respond to a nearby ally within six and a half tiles of their planned destination. Player authored plans and manually held squads are not overridden. Manual MOVE can only attack an enemy inside actual weapon range and a narrow forward contact corridor. After arriving it holds its post, attacks within range, and goes up to four tiles from the post to help an attacked neighbour before walking back. War plan attack, charge and flank columns do the same once they reach their mark. An explicit HOLD order never leaves its spot. HOLD does not kite or move for passive separation. A manually aimed held trebuchet fires only within its permitted range.
* Chu mounted connectivity is separate from climbing infantry connectivity. No unit statistics, price, budgets, maps, trained weights or genome layout have changed. No neural training was performed. These are rules using explicit observations; existing neural outputs remain additive.

## Headless measurement

Run the probe against the original tree first, then the patched tree, using identical arguments and seeds.

```powershell
node scripts/ai_probe.mjs --label=before --output=probe-before.json
node scripts/ai_probe.mjs --label=after --output=probe-after.json --compare=probe-before.json
```

For baseline, copy just the probe script into an unmodified tree. Default is one fixed seed per campaign stage, plus three fixed seeds per fixture. Use `--samples=5` for a larger campaign sample. Sampling interval is ten fixed ticks. Idle means not moving, no strike or hit within 60 ticks, while an alive friendly squad within five tiles had a strike or received damage in that window. Counter share uses the base matchup multiplier of at least 1.25; the in file crossbow exception is not reconstructed. Switches compare successive nonnull target IDs at sampling points. Ignored damage means an attributed hit where the defender was aiming at a different enemy or no enemy. Anonymous splash damage is excluded from attributed hit metrics. Idle share is normalized by living active squad seconds, so it can increase even when raw seconds decrease as battles shorten.

| Scope | Side | Idle squad seconds | Idle share | Counter attack share | Switches per squad minute | Ignored damage share |
|:---|:---|---:|---:|---:|---:|---:|
| All 24 campaign stages | HAN | 8791 → 7916.67 | 15.31% → 15.72% | 23.9% → 24.36% | 6.97 → 3.79 | 82.25% → 82.06% |
| All 24 campaign stages | CHU | 28275.67 → 25237.67 | 37.5% → 34.63% | 21.47% → 23.55% | 9.14 → 7.45 | 84.28% → 83.78% |
| Open fixture | HAN | 0 → 6 | 0% → 3% | 21.28% → 27.08% | 21.24 → 16.2 | 65.58% → 68.84% |
| Open fixture | CHU | 0 → 0 | 0% → 0% | 33.33% → 34.48% | 13.53 → 14.78 | 71.55% → 75.49% |
| Campaign wing fixture | HAN | 0 → 11 | 0% → 2.08% | 35.04% → 38.3% | 10.33 → 9.2 | 56.41% → 50.52% |
| Campaign wing fixture | CHU | 92 → 56 | 29.11% → 19.11% | 50% → 26.53% | 2.28 → 15.36 | 90.87% → 86.15% |

Campaign wins with StarterArmy, automatic deployment, no player orders or stratagem calls: **16/24 before, 14/24 after**. Values below are observed rates from one paired seed per stage, not statistically precise win probabilities. No budgets were rebalanced.

| Order | Stage ID | Before Han wins | After Han wins | Before ticks | After ticks |
|---:|:---|---:|---:|---:|---:|
| 1 | baoxie | 100% | 100% | 2410 | 2200 |
| 2 | chencang | 100% | 100% | 2512 | 2867 |
| 3 | yongcheng | 100% | 100% | 4414 | 3763 |
| 4 | feiqiu | 100% | 100% | 2402 | 2046 |
| 5 | lishan_citadel | 100% | 100% | 2419 | 2200 |
| 6 | hanyuan_island | 100% | 0% | 3314 | 3705 |
| 7 | linjin_bluff | 0% | 0% | 3669 | 4273 |
| 8 | anyi_ridge | 0% | 100% | 4290 | 6012 |
| 9 | pingyang_road | 100% | 0% | 2839 | 2403 |
| 10 | puzhou_fort | 0% | 0% | 4701 | 2897 |
| 11 | jingxing | 0% | 0% | 3464 | 2061 |
| 12 | taihang_defile | 100% | 100% | 3615 | 4842 |
| 13 | gaocheng_depot | 100% | 0% | 4763 | 5207 |
| 14 | juyong_palisade | 100% | 100% | 2857 | 3064 |
| 15 | jicheng_keep | 0% | 100% | 14400 | 6605 |
| 16 | lixia_gate | 100% | 100% | 5730 | 3921 |
| 17 | jishui_dyke | 100% | 100% | 7800 | 7800 |
| 18 | linzi_crossroads | 100% | 100% | 3276 | 8061 |
| 19 | gaomi_ford | 100% | 100% | 4672 | 4488 |
| 20 | weishui_dam | 0% | 0% | 3890 | 3197 |
| 21 | gucheng_night | 0% | 0% | 11881 | 11881 |
| 22 | chengfu_chase | 100% | 0% | 7399 | 2862 |
| 23 | dongcheng_mist | 100% | 100% | 5795 | 4978 |
| 24 | gaixia | 0% | 0% | 9078 | 14400 |

## Iteration

The first implementation replanned every eight ticks and changed target whenever the most recent attacker changed. The campaign wing fixture improved from 92 to 64 idle squad seconds, but full campaign switches rose to 16.10 for Han and 13.27 for Chu. Increasing commitment, retaining valid targets, preserving ongoing relief and permitting immediate contact defense brought campaign switching down to 3.89 and 7.56 respectively. The tuned campaign wing fixture recorded 56 idle squad seconds. The equal gold cavalry against great crossbow duel initially failed at 0%. The two units now use fast three tick engagement checks and the existing role utility for this specific fast closing interaction instead of long target commitment; all 27 tested counter pairs pass, including the reciprocal packed cavalry case. No tests were weakened.

## Limits and follow up

* Aggregate raw idle seconds fell 9.9% for Han and 10.7% for Chu. The wing fixture decreased 39.1% for Chu, which is the main reproduced complaint. However normalized Han idle share rose slightly, from 15.31% to 15.72%, while Han ignored damage decreased slightly from 82.25% to 82.06%. Chu idle share fell to 34.63%. The open fixture has slightly worse Chu switches and ignored damage, and Chu counter share and switches in the campaign wing fixture regressed. The counters and threat preferences do not guarantee a tactically correct choice on every hit.
* Some measured idle is intentional role discipline, wall height restrictions, an objective hold, or range mismatch. The relief code encourages favorable flank or rear angles by scoring the current relative facing, not a new explicit flanking waypoint planner. It does not solve all gate congestion or spatial path quality. The scripted sample changes the difficulty of several stages. More seeds, a phone frame timing test, and user playtesting are still needed before budget tuning.
* Target candidates are local except the throttled fallback. A densely packed board can still have many local neighbors. Existing siege and camp routines remain unchanged in their asymptotic cost.
* This probe records the most recent attributed attacker only; it does not retain an entire attacker history or infer hidden enemies through fog. Existing genome inputs and topology remain unchanged. No training was run.

## Tests

Six new deterministic behavior tests cover both sides, campaign relief, HOLD, MOVE and replay. Focused movement, command and ambush tests passed. The first full run passed 124 of 126 tests. The revised full run passed 125 of 126 tests, including the 240 battle terrain sweep, all equal gold counter duels, and mixed army campaign test (24/40 wins versus 20/40 for the strongest single type). The only remaining failure was the parallel 120 squad timing benchmark: 8.111 ms average versus a 5 ms threshold. Re-running the unchanged benchmark alone on the final patch passed: 2.558 ms average, 10.313 ms p99; the unmodified tree measured 2.820 ms average, 6.726 ms p99 under the same isolated command. Timing under parallel load is not established as a pass. The final held artillery check was added after the revised full run started; the focused new behavior, movement, commands and ambush run passed all 17 tests after that change. No existing tests were altered.


## Round 2

Assault columns remember reaching their formation point while their plan is reapplied. Watch squads then choose a visible reachable opponent or follow the existing siege objective. A completed diversion MOVE relinquishes manual override to its computer commander. GUARD, ambush, explicit HOLD and an unfinished MOVE keep their semantics. A waiting player column has a fixed post and may relieve an attacked neighbour inside the existing four tile leash.

At gates, a stationary ally no longer reserves passage in skirmish and watch battles. A squad blocked for 45 ticks on a fortress map evaluates eight legal local steps using nearby occupancy, then keeps its chosen detour briefly. Targets with a failed path are excluded temporarily until their retry tick or a connectivity change. Ranged squads can search a reachable firing position across disconnected terrain. Results are cached by foe and connectivity. Formation posts in watch mode are projected to a cell the squad type can reach. Reserves spawned on stairs can step out toward a legal neighbour, without making stairs passable for incoming cavalry or engines.

The movement and target rejection changes apply to skirmish and watch combat. Ordinary campaign battles retain their existing traffic and ranged targeting behavior to preserve the tested pacing and combat counters. No stats, prices, budgets, maps, trained weights or visuals changed.

The original idle definition and denominator are unchanged. The probe also prints longest consecutive idle duration, and the duration without a wall archer, ambush or explicit HOLD reason.

| Battle | Before idle share | After idle share | Longest without role reason |
|---|---:|---:|---:|
| Sand table SK-1 | 4.1% | 1.7% | 8 seconds |
| Sand table SK-2 | 12.2% | 0.8% | 3 seconds |
| Sand table SK-3 | 0.6% | 0.8% | 7 seconds |
| Watch BALANCED vs BALANCED | 14.9% | 0.8% | 0 seconds |
| Watch AGGRESSIVE vs CAUTIOUS | 13.5% | 0.3% | 0 seconds |
| Watch SENSEI vs BALANCED | 7.5% | 0.9% | 8 seconds |

SK-3 regresses slightly in share, but stays below 3%. The 14 second longest watch pause is an ambush. These six seeds are regression fixtures, not a general guarantee for every map or seed.

Five additional behavior tests cover continued assault, two squads passing a standing ally through a one tile gate, a reachable firing target, a waiting column defending a neighbour and an engine leaving stairs. The existing explicit HOLD and MOVE tests remain intact.

Browser observation used local index.html in Chrome, Hào Kiệt Tranh Đấu, at four times speed. The opening army clustered at the gate, then the wings and rear ranks joined the interior fight. Archers remained on the parapet and a small ambush group stayed out of contact during the observed interval. This was one visible battle, not a phone timing measurement.

Final validation ran `node --test --test-concurrency=1`: 132 tests passed, zero failed, in 437.9 seconds. The 120 squad benchmark averaged 2.267 ms with 7.835 ms p99. The mixed army won 24/40 battles and the strongest single type, archers, won 18/40. Campaign pacing, the 240 battle terrain sweep, equal gold counter duels, explicit HOLD, MOVE and deterministic watch replay all passed. An earlier parallel run failed the timing benchmark under load. An intermediate implementation also failed campaign pacing and a counter duel; the final implementation preserves the campaign targeting behavior and passes those checks without changing tests.

The idle probe script was already untracked when this task began. It remains untracked and now includes consecutive idle duration and role reasons. No commit, push, branch switch or deployment was performed. The main Sand_Stratagem working tree was not modified.
