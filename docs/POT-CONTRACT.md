# Shatter pot

Implements the repaired Latch & Pot rules in the e03 pot brief (e02 flow/default).
Create one pot per board. Core owns connectivity, stable tile IDs and the matching
board history. No rank multiplier, wall clock, rendering or audio is involved.

```js
import { makePot } from './scoring/pot.mjs'

const pot = makePot({ pace: 'standard' })
const first = pot.tap({ eventId: 1, now: 0, removedIds: ['a', 'b', 'c'], islands: 1 })
const rescue = pot.tap({ eventId: 2, now: 15000, removedIds: ['d'], islands: 0 })
// first.held === 30, rescue.bank === 30, rescue.ms === 3000
```

## API

- `makePot({ pace = 'standard' } = {})` returns the methods below. Other valid
  paces are `'relaxed'` and `'off'`. Unknown pace throws RangeError.
- `view()` returns a frozen record of the last processed instant. Fields are
  `pace`, `bank` (secured points), `held` (at risk), `ms` (remaining milliseconds,
  null for off), `islands` (initially 0), and booleans `started` (first scored
  removal occurred), `expired`, `settled` (forced tail active), `paused` (any
  freeze), `blocked` (input blocked), `canUndo`, `canRedo`.
- `tap({ eventId, now, removedIds, islands, forced = false, tailPoints = 0 })`
  returns a Result. Use nonempty strings or safe integers as IDs. Each accepted
  event ID is unique for the board, even across branches. Supply a nonempty
  array of distinct tile IDs still on the board. Undo makes tiles available
  again. Core supplies the post-cut count of components of size 1 or 2 as
  `islands`, and sets `forced` when every surviving component is a clique.
  For forced tails supply the sum of the base points for each survivor
  component, with no clean bonuses. Both counts and points are nonnegative
  safe integers. An accepted tap clears redo and creates one history entry,
  including for unscored cleanup.
- `undo(now)` and `redo(now)` return a Result. Mirror successful moves on
  the board. Neither consumes new IDs nor grants time.
- `pause(reason, now)` and `resume(reason, now)` return a Result. Reasons
  form an idempotent set. Any of `hidden`, `menu`, `inputBlocked` blocks taps.
  Explicit `settled` permits unscored taps and is independent of the automatic
  forced freeze, which only undo can remove. A freeze lasts through the last
  outstanding reason. Shards and pan are invalid reasons and do not pause.
- `tick(now)` returns a Result after advancing time alone.
- `snapshot()` returns detached JSON-compatible state including history,
  the time origin's last reading, pauses, event IDs and paid IDs.
  `restore(snapshot)` replaces state and returns a View. Use trusted saves
  from the same version and pace (mismatch throws TypeError). Restore the
  matching board too and continue on the same time axis.

A Result is a frozen View extended with `ok` (operation accepted), `reason`
(null on success, otherwise `invalid-time`, `invalid-tap`, `duplicate`,
`blocked`, `overflow`, `invalid-reason` or `empty-history`), `scored`
(true only for a newly scored tap, even if worth zero), and `refillMs`
(actual added time after clipping, otherwise zero).

## Accounting

Pass nondecreasing nonnegative safe integer milliseconds. Invalid time changes
nothing. Every valid timestamp advances time before the operation, even for
rejected input. At exactly zero a tap can still rescue the pot. Crossing below
zero expires scoring permanently and discards held points. Play continues.

For size r use n = min(r, 7) and add 5n(n−1), plus 15 if r ≥ 3 and no islands
remain. Zero islands banks everything. A forced cut also credits the tail once,
banks everything and freezes time after any refill.

Standard starts with 15,000 ms on first removal and caps at 20,000. First IDs
are paid immediately without refill. Later cuts of at least three tiles that
do not increase islands grant 1,000 ms per fresh ID. Clearing all islands with
positive prior held and any fresh ID grants at least 3,000 ms. Use the larger
grant and mark all granted IDs paid even at the cap. Relaxed doubles all
durations and grants. Off keeps the points without a clock or expiry.

History reverses bank and held deltas separately. Undo never resets the start,
refunds elapsed time or clears paid IDs. Undoing settlement resumes the frozen
remainder when no other pause remains. Expiry voids every currently undone
credit. Banks active at expiry remain reversible in both directions, while
held deltas are permanently ignored.
