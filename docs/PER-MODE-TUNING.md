# Per-mode tuning · Latch & Pot

Use the exact mode strings below with [createScorer](SCORING-API.md). Pick pace when creating the scorer. The default is `createScorer({ pace: 'standard' })`. Only Shatter reads pace during play. Changing a presentation preference should never reset the board.

The safe controls below are host choices. Keep the default rule fixed when comparing scores. All cue switches accept only true or false and default to false.

| Mode key | Scoring and tempo | Safe changes | Keep fixed |
| --- | --- | --- | --- |
| Free-Lay | Untimed Bloom | Hide or show total, toggle `calmCues` | Erasing and restoring a picture restores its value. |
| Grow | Untimed Bloom | Toggle `calmCues` for player discoveries | Mark automatic growth as automatic. |
| Bound | Untimed Bloom (Puzzle) | Toggle `calmCues`, choose neutral or ladder before opening | Apply the factor once at solve. |
| Locked | Untimed Bloom | Toggle `calmCues` and optional blocked hints | Never use the board's blocked flag to gate input. |
| Fill | Untimed, unscored | Show or skip the fill animation | Group all commits in one turn. |
| Stepped | Untimed, unscored | Show or hide a step preview | Wait indefinitely for the next input. |
| Clear | Untimed, unscored | Show or hide completion text | Avoid tap targets or speed awards. |
| Follow | Untimed, unscored | Toggle constraint hints | Finish unchanged turns without a commit. |
| Shatter | Timed Pot by default | Choose `standard`, `relaxed` or `off`, toggle audio and motion | Preserve island logic, refill eligibility and history across pauses. |

## Building modes

Use stable tile IDs and world-space polygons. [Geometry](GEOMETRY.md) uses 0.3 board units for coincidence, 180° ± 0.5° for straight vertices and 360° ± 1.5° for closure, also checking each gap or overlap within 1.5°. An edge interior contributes 180°. Rounded angle cycles match across rotations and reflections. Tile names do not affect a kind.

Bloom values for counts zero through six are **0, 30, 40, 50, 55, 60, 65**. Further repeats add nothing.

Sum once per kind to obtain P. Opening fixes B0 = P, including on imports. Changed player pictures use max(0, P − B0). Erase can reduce the total. Automatic turns update geometry while retaining the previous award, and unchanged pictures keep their total. No timer, joint bonus, paid slots, idle decay or completion premium applies.

### Optional Bound ladder

Use `createScorer({ ranks: LADDER_PERMILLE })` from [the public entry](../scoring/index.mjs) for a Bound comparison on the benchmark's live set IDs. Use one-based `setIndex` (1–43). For custom sets, uncertain IDs or comparisons without a scripted difficulty adjustment, omit ranks. Empty `RANK_PERMILLE` keeps every set neutral. The [ladder](../DIFFICULTY-LADDER.md) leaves 18 unranked sets neutral even when enabled.

Tier factors from easiest to hardest are **1000‰, 1050‰, 1100‰, 1150‰, 1200‰**.

Bound freezes floor(total × factor / 1000) on the first solved player finish. An already solved opening is frozen at zero. Undo restores the prior frame including its baseline and freeze state. Custom ranks accept integer factors from 1000‰ to 1200‰ inclusive. Other modes ignore them.

To experiment offline, inject a pure synchronous `rule` with `open(tiles)` returning B0 and `evaluate(tiles, B0)` returning `{P, kinds, total}` with nonnegative safe integer values and counts. Keep tiles immutable.

## Shatter timing and credit

The cut rule is **r = min(removed, 7), base = 5r(r−1), bonus = 15 if r ≥ 3 and no islands remain**.

| Pace | Start | Cap | Per fresh tile | Rescue minimum |
| --- | ---: | ---: | ---: | ---: |
| standard | 15 s | 20 s | 1 s | 3 s |
| relaxed | 30 s | 40 s | 2 s | 6 s |
| off | No clock | — | — | — |

1. Supply adjacency by the first commit and exact per-commit removedIds. At turnFinished combine the player's removals into one cut. Count islands **after** the cut as live connected components of size one or two. Use the undirected graph restricted to survivors. The pot starts with an island count of zero.
2. Add the base and any qualifying bonus. Carry the points in held while islands remain. At zero islands transfer all held and the current award into bank. The outer total includes both. A singleton can score zero yet bank a large rescue.
3. Start on the first scored cut, even a singleton. Mark its IDs paid without refill. On later timed cuts, fresh means absent from that board's paid set. Removing at least three without increasing the island count grants time per fresh ID, even beyond seven. Clearing all islands with positive prior held and at least one fresh ID qualifies for the rescue minimum even on a small cut. Take the larger grant, clip to cap and mark every fresh ID in a qualifying grant paid even when no time fits. A nonqualifying later cut consumes no eligibility. Use result.refillMs for the actual increase.
4. If every surviving component is a clique (including an empty board), add each remaining component's capped base once without clean bonuses, bank everything even with islands, and freeze after refill. Cleanup remains playable and unscored. Undoing settlement releases this freeze subject to other pauses. Off keeps scoring and settlement with ms = null and no expiry loss.

Send nondecreasing nonnegative safe integer milliseconds. Use tick to advance between moves. Reading view() alone leaves time unchanged. The finish timestamp decides a cut. Exactly zero remaining still allows a rescue. One millisecond below zero ends scoring permanently on that board, drops held and leaves play available.

Pauses form an idempotent set. Each of `hidden`, `menu` and `inputBlocked` freezes time and blocks turns. Explicit `settled` freezes and permits unscored cleanup independently of automatic settlement. Resume each outstanding reason before expecting time to run. Pan and shards do not pause. These pause events have no effect outside Shatter.

## Board and history hooks

- Supply sessionId, boardId, unique eventId, increasing seq and now. Open with boardOpened, a new historyEntryId, setIndex, mode and full tiles. Gate mutation on a clear view().inputBlocked and accepted turnOpened with unique turnId and cause playerLay, playerErase, playerTap or automatic. The board's blocked flag is informational.
- Stage full tiles on each commit and finish once with a fresh historyEntryId for a committed turn. Pass solved and blocked explicitly when they change. A miss with no commits adds no history. Rejected core events leave state unchanged. The lower-level [pot](POT-CONTRACT.md) alone advances valid timestamps even on rejected operations.
- Send historyRestored outside turns, one adjacent undo or redo at a time with the **destination** historyEntryId. Mirror accepted moves. Use outer canUndo and canRedo. A new committed branch clears redo. Same-mode board replacement gets a fresh board ID and remains undoable. Each retained pot keeps its own paid IDs and clock. Inactive elapsed time counts on return and pauses propagate. Mode changes clear history.
- Undo reverses bank and held deltas separately. Neither direction refunds time, resets the start nor restores refill eligibility. Expiry voids currently undone credits and permanently ignores held deltas. Bank deltas active at expiry remain reversible. Cleanup also creates history.
- For a clean reload use a fresh sessionId and the stored picture, taking a new baseline without history. To resume instead, restore a trusted snapshot with matching board, pace, ranks, rule and time axis. Keep the same time origin across pause and resume.

## Cue policy at the core boundary

The core options are `pace`, `ranks` and `rule`. Keep cue preferences in the presentation layer. The core returns semantic data and performs no drawing or audio playback.

Use the hook's per-board memory or pass `createCueMemory()` to `cueFor`. Imported and automatic kinds are remembered silently. Fill, Stepped, Clear and Follow always stay silent. With `calmCues` enabled, only a new kind on a player lay can cue in Bloom modes.

| Transition | Cue names |
| --- | --- |
| Bloom discovery, normal then reduced motion | `slowRingFade`, `staticOutline` |
| Held increases on a cut | `heldText`, `dashedIslands` |
| Bank increases on a cut, including a rescue | `bankText`, `cleanOutline` |
| Settlement, normal then reduced motion | `settledBarFade`, `settledBar` |
| Active clock enters below 3000 ms, visual only | `lowClock` |
| Expiry, silent text only | `expiredText` |
| Optional Shatter audio IDs | `held`, `bank`, `settled` |

Use `audioEnabled: true` with `muted: false` for at most one audio ID per event. Settlement takes precedence. Use `reducedMotion: true` to disable motion. Off suppresses both clock cues. Show only actual refill time from `result.refillMs`. Keep essential state readable without colour, sound or motion and test with touch and listeners.
