# Review session · Make the next corner worth looking for

**Adopt repaired Latch & Pot** from `e02-default-spec/default` as one mode-aware default. In a building mode, try covering the score and asking where the points came from. A player should be able to point to a junction in the picture. In Shatter, the interesting question changes after each cut. Can I afford to strand that pair, and can I bring the held points home?

This is a synthesis of supplied agent pitches, ballots and automated checks. The assessments below are design judgments. No human session was observed. Geometry comes from [Planes Studio](https://planes-cc01.imd.site/#/studio). See the [evidence record](evidence/REVIEW-EVIDENCE.json) for provenance and the [mode guide](docs/PER-MODE-TUNING.md) for implementation boundaries.

## What makes a move interesting?

| Supplied pitch | What the player would look for | Where it wears thin |
| --- | --- | --- |
| `score-pitches/seams` · Seamlight | Contact 75%, pocket 15%, continuation 10%. A long shared boundary makes a snug fit legible immediately. | More building pays for volume. Removal history permits farming. The supplied arithmetic corrects 38/36 to **39/37**. Small differences are hard to read off the board. |
| `score-pitches/pockets` · Latch | Cross a half-rim threshold to close a pocket. In Shatter, leave points held until the fragments are safe. | Counting sides misreads unequal lengths. Original paidSlots confiscates the reward on undo and re-lay. The q = n/lays efficiency term taxes experiments while thinking. |
| `score-pitches/motifs` · Corner Bloom | Discover a new kind of closed corner, then get smaller returns for repeats. A flip can reveal a junction the player has never made. | The original joint bonus gives **85 versus 55** for the same 3×3 picture. Batching closures becomes a chore. A potential over the final picture removes that incentive. |
| `score-pitches/chains` · Keystone | Plan an ordered sequence of neighbouring plays with a multiplier capped at 3×. A switch of direction can save a link. | A rote staircase can keep paying. Where links are nearly automatic the multiplier celebrates routine, and elsewhere it dictates construction order. |

### How the votes translated into a decision

`panel-review/flow` and `panel-review/fairness` chose Latch. Its strongest moment is a rescue where the apparently tiny move matters more than the largest available hit. `panel-review/calm` chose picture-based Bloom. That position protects the freedom to erase, explore a reflection, walk away and rebuild. The two Latch votes establish the starting preference. The repair preserves the pot and adopts the calm minority's test for construction.

In `e02-design-checks/calm`, automated UI, engine and arithmetic checks replayed the same 26-tile Hat picture in 21 orders. Latch ranged from 185–220 at h = .35, 135–205 at .40 and 10–160 at .50. Bloom gave **315 in every order**. Moving the threshold never restored invariance here. One counterexample defeats the promise of equal credit for equal pictures at a fixed opening. It does **not** establish the ballots' separate more-than-10-sets trigger, which remains untested.

The repair has a cost. Angle-only Bloom differs from the original 14-kind definition. Its reported ceilings are 325 on Hat and 65 on Squares. A familiar corner often changes little about the next choice, especially after saturation. Keep the readout quiet and allow a finished-looking board to be enough. Comparing raw totals across sets would overstate what those numbers mean.

## One rule for each kind of decision

**Free-Lay, Grow, Locked and Bound (Puzzle)** are untimed. For each kind of closed junction, value its count from zero through six at **0, 30, 40, 50, 55, 60, 65**, flat thereafter. Sum to P and show max(0, P − B0), with B0 fixed at opening. The first 30 makes discovery worth three early repeats. Two more at 10 leave room to develop a pattern, then three at 5 soften the stop. These are design weights, with no claim of optimal human response. Erasing can lower the score and restoring the picture restores the value. Bound locks at solve.

**Example A.** Start with a square at (0,0). Lay (1,0), (2,0), (0,1), (2,1) for four zero changes. Filling (1,1) closes two four-right-angle junctions of the same kind for 30 + 10 = **40**. Taking the fork to (3,0) closes neither for **0**. The centre is worth seeing even if the player takes all afternoon.

**Fill, Stepped, Clear and Follow** remain untimed and unscored. Respectively, let the fill unfold, let the player choose when to advance, let clearing be its own finish and leave room to inspect the next constraint. In `e02-design-checks/flow`, Clear tap count was invariant in 946/946 simulations across 43 sets. A clock there would mostly measure input speed.

**Shatter alone** gets pace pressure. For r removed tiles let r′ = min(r, 7). Score **5r′(r′−1)** plus **15** for removing at least three with no surviving singleton or pair components. The curve pays 0, 10, 30, 60, 100, 150, 210 and stops growing so a huge sweep cannot dominate indefinitely. A clean three earns 45. Leaving an island holds the award. Clearing all islands banks the whole pot. A fresh rescue can also buy time. When every remaining component is a clique, settle its inevitable base value once and bank everything. Repetitive cleanup can wait.

**Example B** uses fresh cuts and no forced settlement. Standard begins at the first cut with 15 seconds and caps at 20. Relaxed doubles both and all grants.

| Elapsed seconds | Cut | Islands left | Bank | Held | Seconds left | Why |
| ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 0 | 5 | 1 | 0 | 100 | 15 | Opening cut, exposed pot |
| 1 | 1 | 0 | 100 | 0 | 17 | Zero base, rescue adds 3 seconds |
| 4 | 5 | 0 | 215 | 0 | 19 | 100 + 15 and 5 seconds |
| 5 | 5 | 0 | 330 | 0 | 20 | Another 115, only 2 seconds fit |
| 6 | 3 | 1 | 330 | 30 | 19 | New island, no refill |

The flow check found +15 the smallest tested clean bonus beating largest-hit on 6/6 starting boards. With forced-tail settlement the policy won 100/114 additional simulated starts. The remaining cases matter. There is still a reason to read the board. All 21 injected clock fixtures passed after one expectation correction. A fixed deal repeats the puzzle and pacing was uneven. None of this measures human excitement.

**Outstanding dissent.** Losing held points at expiry can make a careful player regret trying a difficult rescue. Retain the risk for timed play, show secured and held amounts separately, and offer Off with the same geometry and no clock loss. No streak obligations, chores, login loops, currency or rewards for time spent.

## Before claiming difficulty or delight

The empirical ladder is pending. All 43 factors are **1000‰**. Only Bound applies a factor at solve. Test nontrivial sets in real play before ordering them. Include aperiodic candidates such as Hat, Turtle, Spectre and Penrose alongside apparently simple candidates such as Chair and Sphinx. Record failed substitutions, forced dead ends, parity or chirality conflicts and concave pockets on matched starts. Separate input misses from genuine fit problems. Exclude trivial domino-like controls from the eventual ranking. These are hypotheses for finding sleepers, not observed ranks.

Authors can supply the opening picture, stable IDs, graph, player or automatic cause, solve and blockage flags, history destinations and pause events. They can inject a calm rule, Bound factors and Shatter pace. Still needed are human comparisons of choice quality and held loss, touch tests for flips and last-instant rescues, and listening and accessibility tests for cue clarity. No audio was produced here.
