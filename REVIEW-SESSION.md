# Review session · The centre square or the long arm?

The panel adopted **mode-aware Latch & Pot**. To see why, take a rectangle of squares with the middle tile missing from its bottom row. Extend an arm and you have a longer wall. Fill the gap and two junctions close at once. Which move should feel special? Now reverse the problem in Shatter. When would removing a single tile beat taking a whole cluster?

This debate synthesizes the [agent pitches, ballots and automated checks](evidence/REVIEW-EVIDENCE.json) for [Planes](https://planes-cc01.imd.site/#/studio). The voices below summarize positions. Nobody observed human play or measured human pace, enjoyment or audio response.

## Where the panel split

**Seamlight** makes the case for touch. Slide a piece down a long channel and the new shared boundary immediately explains the score. Pocket and continuation credit distinguish close fits. Fairness objects that extending the wall keeps adding contact too. Small differences in seam length are hard to judge by eye, and removing and replacing an edge can pay twice.

**Keystone**, the ordered-chain pitch, asks the player to look ahead. Turn a corner with a well-placed neighbour and the route stays alive for the next piece. Flow likes that moment of foresight. Calm points to a staircase where every link is obvious. Repeating that route gets tedious, and a player who sees the finished picture in another order loses out.

**Latch & Pot** gives Flow a better decision. In construction a piece catches when enough of its rim touches the pocket. In Shatter a big cut can strand a pair and leave the award exposed. Take the pair before the clock runs out and the entire pot comes home. Fairness backs the rescue but spots three problems with construction. Counting sides misreads unequal lengths, remembering paid slots penalizes undo and re-lay, and charging for extra attempts discourages trying a flip.

**Corner Bloom** wins Calm's vote. Flip a tile into a notch and discover an unfamiliar cycle of angles around a closed point. Repeats matter less. But the original joint bonus makes it profitable to delay one closure until another is ready. Calm would score the finished picture, even if that means giving up the thrill of a double.

**Decision.** Flow and Fairness voted for Latch. Calm's objection changes what ships. Automated checks rebuilt the same 26-tile Hat picture in 21 orders. All three tested rim thresholds gave varying totals. Picture-based Bloom returned 315 every time. This defeats equal credit at a fixed opening for the original Latch, though the separate ballot criterion concerning more than ten sets remains untested. Keep the pot for removals and use Bloom for construction within one default. The original motif catalogue gives way to angle cycles. Calm still worries that a familiar corner stops feeling special early on a uniform board. Let the player hide the total.

## Where time belongs

| Mode | Tempo | Panel reasoning |
| --- | --- | --- |
| Free-Lay | Untimed, serene | Walk away, erase an arm and try its reflection without losing thinking time. |
| Grow | Untimed, serene | Inspect the new frontier after automatic growth before choosing a junction. |
| Fill | Untimed, unscored | A single decision can animate many placements. Let the pattern unfold quietly. |
| Bound (Puzzle) | Untimed, serene | Test substitutions against the silhouette. Freeze the result at solve. |
| Stepped | Untimed, unscored | The pause between steps is the player's chance to see what changed. |
| Clear | Untimed, unscored | Tap count was invariant in all 946 simulations across 43 sets. Speed would mostly test fingers. |
| Shatter | Timed and paced by default | The exposed pot makes a small rescue urgent while a bigger cut tempts you away. |
| Follow | Untimed, unscored | Trace the next constraint at leisure, even when the picture stays still. |
| Locked | Untimed, serene | A blocked approach invites a second look at the fit. |

## What a move is worth

**Construction.** Group closed junctions by their cyclic angles, treating turns and reflections alike. Sum each kind's value to get P. Fix B0 at opening, including imports. Changed player pictures score max(0, P − B0) before any Bound adjustment. Automatic changes alone preserve the total.

Bloom values for counts zero through six are **0, 30, 40, 50, 55, 60, 65**. Further repeats add nothing.

Discovery is worth three early repeats. Two early repeats let a pattern develop, then smaller steps ease into the ceiling. On the opening example with a three-wide top row and no prior closures, the centre earns **40** for two junctions of one kind. The arm earns nothing. Erase and restore the centre and the same value returns.

**Shatter.** Count surviving connected components of one or two tiles as islands. Hold points while any remain. Once none remain, move the whole award and everything held into the bank.

The cut rule is **r = min(removed, 7), base = 5r(r−1), bonus = 15 if r ≥ 3 and no islands remain**.

The rising base makes a sweep attractive. The cap keeps one giant cut from deciding everything. The clean bonus was the smallest tested that let the clean policy beat largest-hit on all six starting boards. With forced settlement it won 100 of 114 additional simulated starts. Once every surviving component is a clique, add each component's capped base once and bank everything. The interesting choices are over. Leave cleanup playable.

Standard starts on the first scored cut. Later cuts of at least three that leave no more islands grant time per fresh tile. Clearing all islands with points held and a fresh tile qualifies even on a singleton. Use the larger grant up to the cap.

| Pace | Start | Cap | Per fresh tile | Rescue minimum |
| --- | ---: | ---: | ---: | ---: |
| standard | 15 s | 20 s | 1 s | 3 s |
| relaxed | 30 s | 40 s | 2 s | 6 s |
| off | No clock | — | — | — |

Try opening with a five-tile cut that strands a singleton. It puts **100** at risk. Removing that singleton adds no base yet secures everything and gives time to plan again. That's the electric move Flow wanted. **Dissent remains** over losing held points at expiry. Show both amounts separately and offer off for the same decisions without clock loss. Fixed deals repeat, simulated pacing was uneven and the [timing presets](docs/PER-MODE-TUNING.md) still need human trials.

## Fairness returns with the Bound ladder

Should a stubborn silhouette pay more? The [ordered ladder](DIFFICULTY-LADDER.md) ranks 25 of 43 sets from [supplied scripted results](evidence/BOUND-LADDER.json). On frozen starts A took the leftmost legal move and B filled the tightest corner first. The difficulty index averages A's difficulty measure with the fraction of starts neither solved. These are summary rows. Raw plays were unavailable.

| Tier | Bound factor | Sets in rank order |
| --- | ---: | --- |
| 0 | 1000‰ | Trihexagonal, Prismatic pentagonal, Rhombille |
| 1 | 1050‰ | Ammann-Beenker, T-tetromino, Half-hex |
| 2 | 1100‰ | Dodecagonal, Penrose P3, L-tetromino, Tetrakis square, Penrose P1, Chair |
| 3 | 1150‰ | Penrose P2, Enneagonal, Spectre, Heptagonal, Pinwheel, Floret pentagonal, Hendecagonal, P-pentomino, Cairo pentagonal |
| 4 | 1200‰ | Truncated square, Rhombitrihexagonal, Golden triangles, Elongated triangular |

**Hard aperiodics.** Golden triangles had just one solve across 20 starts. Spectre had eight. Both have thin B evidence. Penrose P2 is sensitive to strategy, with A solving 2/20 and B solving 13/18 scorable starts. Aperiodicity alone would badly predict the easier Ammann-Beenker.

**Sleepers.** Floret pentagonal, P-pentomino and Cairo pentagonal have stronger support than the uniform sets in the hardest tier. Try substituting a mirrored P in a concave pocket, or checking whether a locally neat triangle leaves a parity mismatch and a forced dead end. Chirality, parity and pocket traps are hypotheses. The scripts recorded solves, not causes. Chair finished mid-table. Elongated triangular came last with no A solves and no scorable B rows. B solved every scorable start for Truncated square and Rhombitrihexagonal, but very few were scorable.

**Unranked.** Among the other 18, Hat + Turtle and Tile (1,1) lack complete A rows. Domino, Triangles, Squares and Hexagons are excluded controls. Twelve sets including Hat, Turtle and Sphinx went unplayed. Keep all neutral until better evidence arrives.

Fairness prefers broad tiers because neighbouring ranks can swap on a single solve. With optional `LADDER_PERMILLE`, only Bound freezes floor(total × factor / 1000) on the first solved player finish. The modest spread keeps the junction central. Empty `RANK_PERMILLE` remains the default at 1000‰ everywhere. Before recommending the adjustment generally, compare human substitutions on matched starts, separate touch misses from fit errors and test last-instant rescues, cue accessibility and sound with listeners.
