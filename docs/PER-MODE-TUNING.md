# Per-mode tuning · Latch & Pot

Use the exact mode strings below with [createScorer](SCORING-API.md). Pick pace when creating the scorer. The default is `createScorer({ pace: 'standard' })`. Only Shatter reads pace during play. Changing a presentation preference should never reset the board.

| Mode key | Scoring and tempo | Host presentation |
| --- | --- | --- |
| Free-Lay | Untimed Bloom | Let the player hide the total. Leave space to erase and re-lay. |
| Grow | Untimed Bloom | Let the player inspect the frontier. Keep automatic growth quiet. |
| Bound | Untimed Bloom, freeze on solve | Use this key for Puzzle. Show the final adjusted total once. |
| Locked | Untimed Bloom | A blocked move can invite a rethink. Keep the board available. |
| Fill | Untimed, no points | Show the fill itself without a stream of awards. |
| Stepped | Untimed, no points | Advance on demand. Leave as much time as needed between steps. |
| Clear | Untimed, no points | Mark completion quietly. Avoid speed or tap targets. |
| Follow | Untimed, no points | Keep constraint hints readable even when blocked. |
| Shatter | Pot, timed by default | Separate bank from held. Show the actual remaining time only when enabled. |

## Building modes

Use stable tile IDs and world-space polygons. [Geometry](GEOMETRY.md) uses 0.3 board units for coincidence, 180° ± 0.5° for straight vertices and 360° ± 1.5° for closure, also checking each gap or overlap within 1.5°. An edge interior contributes 180°. Rounded angle cycles match across rotations and reflections. Tile names do not affect a kind.

Sum the following values once per closed-corner kind to obtain P.

| Count | 0 | 1 | 2 | 3 | 4 | 5 | 6+ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| V | 0 | 30 | 40 | 50 | 55 | 60 | 65 |

Opening fixes B0 = P, including on imports. Changed player pictures use max(0, P − B0). A 2×2 square import starts at B0 = 30. Extending to 3×2 yields P = 40 and total 10. Erase can reduce the total. Automatic turns update geometry while retaining the previous award, and unchanged pictures keep their total. No timer, joint bonus, paid slots, idle decay or completion premium applies.

Bound freezes floor(total × factor / 1000) on the first solved player finish. An already solved opening is frozen at zero. Undo restores the prior frame including its baseline and freeze state. The empirical ladder is pending. The empty `RANK_PERMILLE` gives all 43 sets 1000. Supply `ranks` as a set-index record of integer factors 1000–1200 only when justified. Other modes ignore it. To experiment offline, inject a pure synchronous `rule` with `open(tiles)` returning B0 and `evaluate(tiles, B0)` returning `{P, kinds, total}` with nonnegative safe integer values and counts. Keep tiles immutable.

## Shatter timing and credit

| pace | First scored removal | Cap | Eligible fresh ID | Rescue minimum |
| --- | ---: | ---: | ---: | ---: |
| standard | 15 s | 20 s | 1 s | 3 s |
| relaxed | 30 s | 40 s | 2 s | 6 s |
| off | No clock | — | — | — |

1. Supply adjacency by the first commit and exact per-commit removedIds. At turnFinished combine the player's removals into one cut. Count islands **after** the cut as live connected components of size one or two. Use the undirected graph restricted to survivors. The pot starts with an island count of zero.
2. With n = min(number removed, 7), add 5n(n−1) and another 15 if n ≥ 3 and zero islands remain. Carry the points in held while islands remain. At zero islands transfer all held and the current award into bank. The outer total includes both. A singleton can score zero yet bank a large rescue.
3. Start on the first scored cut, even a singleton. Mark its IDs paid without refill. On later timed cuts, fresh means absent from that board's paid set. Removing at least three without increasing the island count grants time per fresh ID, even beyond seven. Clearing all islands with positive prior held and at least one fresh ID qualifies for the rescue minimum even on a small cut. Take the larger grant, clip to cap and mark every fresh ID in a qualifying grant paid even when no time fits. A nonqualifying later cut consumes no eligibility. Use result.refillMs for the actual increase.
4. If every surviving component is a clique (including an empty board), add each remaining component's capped base once without clean bonuses, bank everything even with islands, and freeze after refill. Cleanup remains playable and unscored. Undoing settlement releases this freeze subject to other pauses. Off keeps scoring and settlement with ms = null and no expiry loss.

Send nondecreasing nonnegative safe integer milliseconds. Use tick to advance between moves. Reading view() alone leaves time unchanged. The finish timestamp decides a cut. Exactly zero remaining still allows a rescue. One millisecond below zero ends scoring permanently on that board, drops held and leaves play available. A first cut at 0 permits a rescue at 15000 on Standard with no pauses, while 15001 is too late.

Pauses form an idempotent set. Each of `hidden`, `menu` and `inputBlocked` freezes time and blocks turns. Explicit `settled` freezes and permits unscored cleanup independently of automatic settlement. Resume each outstanding reason before expecting time to run. Pan and shards do not pause. These pause events have no effect outside Shatter.

## Board and history hooks

- Supply sessionId, boardId, unique eventId, increasing seq and now. Open with boardOpened, a new historyEntryId, setIndex, mode and full tiles. Gate mutation on a clear view().inputBlocked and accepted turnOpened with unique turnId and cause playerLay, playerErase, playerTap or automatic. The board's blocked flag is informational.
- Stage full tiles on each commit and finish once with a fresh historyEntryId for a committed turn. Pass solved and blocked explicitly when they change. A miss with no commits adds no history. Rejected core events leave state unchanged. The lower-level [pot](POT-CONTRACT.md) alone advances valid timestamps even on rejected operations.
- Send historyRestored outside turns, one adjacent undo or redo at a time with the **destination** historyEntryId. Mirror accepted moves. Use outer canUndo and canRedo. A new committed branch clears redo. Same-mode board replacement gets a fresh board ID and remains undoable. Each retained pot keeps its own paid IDs and clock. Inactive elapsed time counts on return and pauses propagate. Mode changes clear history.
- Undo reverses bank and held deltas separately. Neither direction refunds time, resets the start nor restores refill eligibility. Expiry voids currently undone credits and permanently ignores held deltas. Bank deltas active at expiry remain reversible. Cleanup also creates history.
- For a clean reload use a fresh sessionId and the stored picture, taking a new baseline without history. To resume instead, restore a trusted snapshot with matching board, pace, ranks, rule and time axis. Keep the same time origin across pause and resume.

## Cue policy at the core boundary

The core options are `pace`, `ranks` and `rule`. Keep cue preferences in the presentation layer. The core returns semantic data and performs no drawing or audio playback.

| Signal | Suggested use |
| --- | --- |
| Accepted, scored turnFinished with positive calm delta | Optionally mark the junction quietly. Use delta.newKinds for discoveries. Suppress urgency and sound in calm play. |
| Shatter scored finish | Compare before and after bank and held. A zero-point singleton can move held to bank even when delta.points is zero. Consolidate feedback across commits. |
| Positive result.refillMs | Show only the time actually gained. Suppress time feedback with Off. |
| Transition to settled or expired | Distinguish secured tail points from lost held points. Expiry can arrive on a tick. Avoid replaying awards on navigation. |

Keep essential state readable without sound, motion or colour alone. Allow muted audio and reduced motion. Avoid rewards for opening, history replay, misses or automatic work. Test cue timing with touch and actual listeners before relying on it.
