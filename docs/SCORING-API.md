# Latch & Pot scoring API

Import the zero-dependency ESM module directly. The scorer reads no DOM, storage,
clock or network. Geometry and timing follow [Geometry](GEOMETRY.md) and
[Pot](POT-CONTRACT.md). Cues are data only.

```js
import { createScorer } from './scoring/core.mjs'

const scorer = createScorer()
let seq = 0
function send(type, now, fields = {}) {
  const event = { type, sessionId: 'play', boardId: 'a', seq: ++seq, eventId: seq, now, ...fields }
  const reply = scorer.ingest(event)
  if (!reply.result.ok) throw new Error(reply.result.reason)
  return reply
}
send('boardOpened', 0, {
  mode: 'Free-Lay', setIndex: 0, historyEntryId: 'root', tiles: [], cause: 'opening'
})
send('turnOpened', 10, { turnId: 1, cause: 'playerLay' })
send('commit', 11, {
  turnId: 1, tiles: [{ id: 'one', polygon: [[0,0],[50,0],[50,50],[0,50]] }]
})
const { view, delta } = send('turnFinished', 12, { turnId: 1, historyEntryId: 'lay' })
send('historyRestored', 20, { direction: 'undo', historyEntryId: 'root' })
```

## Input protocol

Send plain JSON data. Every event requires `type`, `sessionId`, `boardId`,
`eventId`, `seq` and `now`. IDs are nonempty strings or safe integers. In a
session, use a unique event ID for every notice and strictly increasing
nonnegative safe integer sequences. Time is nondecreasing nonnegative safe
integer milliseconds. Duplicate event IDs and old sequences are rejected
before any clock or history change. Rejections consume neither sequence nor ID.

| Type | Additional fields and behavior |
| --- | --- |
| boardOpened | Require new boardId, new historyEntryId, mode, nonnegative integer setIndex and full tiles. Optional cause opening or reset, adjacency, solved, blocked. Replaces any unfinished turn. |
| turnOpened | Require unique turnId and cause playerLay, playerErase, playerTap or automatic. One pending turn at a time. |
| commit | Require matching turnId and full post-commit tiles. Optional solved, blocked, adjacency, removedIds. Stage each commit in order, even during a batch fill. |
| turnFinished | Require matching turnId and, for committed turns, a new historyEntryId for the final board. Can inherit the entry ID from the last commit or turnOpened. Optional solved and blocked override staged values. No commits ends a miss without adding history. |
| historyRestored | Require direction undo or redo and the **destination** historyEntryId (also accepted as targetHistoryEntryId). Send one adjacent step per event, outside a turn. boardId can identify either end of a reset. |
| pause, resume | Require reason hidden, menu, inputBlocked or settled. Idempotent per reason. No effect outside Shatter. |
| tick | No extra fields. Advance to now. Reads never advance time. |

Use the active board ID on ordinary events. Repeated mode, setIndex and turn
cause must match. Flags are booleans, initially false. Use stable, unique tile
IDs and world-coordinate polygons of finite [x,y] pairs. Avoid IDs that collide
when converted to strings. Supply a Shatter adjacency record mapping IDs to
neighbor ID arrays on opening or by the first commit. A missing graph on a
later commit inherits the previous graph, restricted to live IDs for scoring.
For each Shatter commit, list **exactly** the removed IDs since the preceding
commit (default empty). Survivors keep their IDs. Invalid or repeated removals
are rejected. Opening a replacement requires a fresh ID even at equal size.

On reload, send boardOpened with a fresh sessionId and the stored tiles.
This discards history, permits event and board ID reuse, and takes a fresh
baseline. Retired session IDs cannot reopen. Within a session a same-mode
replacement is undoable, a mode change clears history, and a new committed
branch discards redo. Board, turn and history entry IDs remain reserved within
the session. A repeated notice targeting the current entry returns
`already-restored`. Later real cycles use fresh event IDs and work normally.

## Reading results

- `ingest(event)` returns `{result, view, delta}`. Check `result.ok` before
  continuing. A rejection gives a reason string (for example duplicate,
  out-of-order, stale-turn, blocked or invalid-removals), unchanged view and
  null delta. Success gives null reason, scored and refillMs. Scored means
  a positive calm change or a pot-scored tap, including a zero-point singleton.
- `view()` returns sessionId, boardId, historyEntryId, turnId, mode, setIndex,
  total, B0, P, kinds, factor, solved, frozen, blocked, inputBlocked, pot,
  canUndo and canRedo. Use the outer history flags for board navigation.
  Pot history flags indicate whether that immediate step moves a tap.
  Pot is null outside Shatter. Shatter total includes held points. Display
  pot.bank and pot.held separately to distinguish secured and at-risk points.
- **Before mutating the game**, check `scorer.view().inputBlocked` and require
  an accepted turnOpened. A blocking pause vetoes timed turns. Settlement
  alone allows cleanup. Board blocked is informational, including in Locked
  and Follow. It never indicates a terminal state.
- Delta provides frozen before and after views, type, cause, signed points,
  newKinds (absent before, present after), and on finish, commits and
  removedCount. Gate awards on scored turnFinished. Compare pot fields for
  banking, settlement and expiry. Resets and history can also change totals.
- `diagnostics()` reports seq, now, accepted events count, historyLength,
  zero-based index and pending commits. Before opening, seq and index are -1.

## Rules and persistence

Free-Lay, Grow, Bound and Locked take B0 from the opening board and evaluate
max(0, P − B0) on changed player boards, including erase and relay. Automatic
turns update geometry without awarding points. Unchanged boards preserve
the previous score. Bound freezes floor(total × factor / 1000) at solve.
History restores baseline and frozen state exactly. Fill, Stepped, Clear and
Follow stay untimed and unscored. No idle or finish bonus applies.

`createScorer({ pace = 'standard', ranks = {}, rule = DEFAULT_RULE } = {})`
accepts standard, relaxed or off. Only Shatter uses pace. Only Bound reads
ranks, a copied set-index record of integer factors 1000 through 1200.
The exported frozen RANK_PERMILLE is empty pending empirical data, so every
missing index uses 1000. DEFAULT_RULE is the frozen bloomRule. A replacement
calm rule implements pure synchronous open(tiles) returning B0 and
evaluate(tiles, B0) returning {P, kinds, total} with nonnegative safe integer
values and kind counts. Treat the input tiles as immutable.

Shatter combines player removals once at turnFinished. The surviving graph
determines islands, whether all components are cliques, and forced base points
5n(n−1) per component with n capped at seven. Each board owns a makePot.
Time advances before scoring and history movement. An inactive board's elapsed
time counts on return, with pause changes forwarded to all retained pots.
Undo and redo reverse transactions without rewinding deadlines or paid IDs.

Events are copied with structuredClone. Views, results, diagnostics and deltas
are frozen. `snapshot()` returns a detached, editable, JSON-compatible replay
of the session including pending work and timing events. Space and restore
time grow with the event stream. Use `restore(snapshot)` only to resume the
same game, rules, pace, ranks and time axis, with the corresponding board.
It validates by replay into a new engine and returns its view. Invalid format
or event order throws TypeError and leaves the original intact. This is a
trusted save format, not a way to authenticate scores or perform undo.

Run offline with `node --test test/scoring/geometry.test.mjs test/scoring/pot.test.mjs test/scoring/core.test.mjs`.
