# Latch & Pot — zero-dependency tiling scorer

A pluggable, mode-aware scorer for a 2D geometric tiling game (Hat, Turtle,
Spectre, Penrose, Sphinx, Chair and other sets). Plain ESM (`.mjs`), no
dependencies, no build step, no network, no storage, no music. Calm modes stay
untimed and uncluttered. Shatter is the single timed flow mode.

| File | Role |
| --- | --- |
| `scoring/index.mjs` | Public entry: everything below plus `MODE_MAP` |
| `scoring/core.mjs` | `createScorer` event engine ([API](docs/SCORING-API.md)) |
| `scoring/geometry.mjs`, `scoring/bloom.mjs` | Closed-corner bloom potential ([Geometry](docs/GEOMETRY.md)) |
| `scoring/pot.mjs` | Shatter bank/held/clock pot ([Pot](docs/POT-CONTRACT.md)) |
| `scoring/adapter.mjs` | `attachAuthorHook`: identities, injected time, `canAct` gate |
| `scoring/cues.mjs` | `cueFor`: semantic visual/text/audio descriptors |
| `examples/` | Synthetic fixtures, Node call-site demos, offline browser demo |

Per-mode tuning and the design rationale: [docs/PER-MODE-TUNING.md](docs/PER-MODE-TUNING.md)
and [REVIEW-SESSION.md](REVIEW-SESSION.md).

## Quick start

```js
import { createScorer, attachAuthorHook } from './scoring/index.mjs'

const scorer = createScorer({ pace: 'standard' })        // standard | relaxed | off (Shatter only)
const hook = attachAuthorHook(scorer, {
  now: () => performance.now(),                         // monotonic ms; floored, never goes back
  sessionId: crypto.randomUUID(),                       // fresh per page load
  cueOptions: { calmCues: false, audioEnabled: false, muted: false, reducedMotion: false }
})
hook.boardOpened({ boardId: 'b1', historyEntryId: 'e0', mode: 'Grow', setIndex: 12, tiles })
```

## Optional Bound (Puzzle) ladder

The [scripted ladder](DIFFICULTY-LADDER.md) ranks 25 of 43 sets. The other 18
stay neutral. By default all sets use 1000‰. To adjust only the first solved
Bound result, add `LADDER_PERMILLE` to the quick-start import and replace the
scorer line with the following. Use the live one-based `setIndex`.

```js
const scorer = createScorer({ ranks: LADDER_PERMILLE })
```

## Author call sites

There is **no public scoring hook** in the live game
(https://planes-cc01.imd.site/#/studio; found by the board-study/events and
e02-default-spec/default reviews). The game's author adds these calls in their
own source. Do not patch minified names; nothing here is deployed.

```js
function onPlayerAction(cause, mutate) {
  const gate = hook.canAct()          // 1. BEFORE mutating the board
  if (!gate.ok) return                //    blocked (menu, hidden, inputBlocked): no mutation
  hook.turnOpened({ cause })          // 2. at the game's undo boundary
  for (const state of mutate()) {     // 3. after EACH state assignment
    hook.commit({ tiles: state.tiles, solved: state.solved, removedIds: state.removed })
  }
  hook.turnFinished({ historyEntryId: game.currentEntryId })   // 4. once
}
onUndo  = dest => hook.historyRestored({ direction: 'undo', historyEntryId: dest })
onRedo  = dest => hook.historyRestored({ direction: 'redo', historyEntryId: dest })
onReset = board => hook.boardOpened({ ...board, cause: 'reset' })   // fresh IDs
onHidden = hidden => hidden ? hook.pause('hidden') : hook.resume('hidden')
requestAnimationFrame(function frame() { render(hook.tick().cues); requestAnimationFrame(frame) })
```

Why `canAct` comes first: it advances the clock to `now()` before the move, so
an expiry or a pause is known before the board changes and the board and score
cannot diverge. `ok: false` means do not mutate. `earns: false` with `ok: true`
means the move is legal leisure (cleanup after expiry or settlement, a frozen
Bound, an unscored mode) and earns nothing.

What the author must supply, because the game cannot be read reliably from outside:

- **Board and history IDs.** IDs restart after a reload, so use a new
  `sessionId` per load and fresh `boardId`/`historyEntryId` values within it.
- **World polygons** for every tile, with stable tile IDs, and for Shatter a
  stable adjacency record plus exact `removedIds` per commit.
- **Cause** (`playerLay`, `playerErase`, `playerTap`, `automatic`) and `solved`.
- **Resets are explicit.** A reset can keep the same tile count; never infer a
  reset from tile count. Call `boardOpened({ cause: 'reset' })`.
- **Fill spans many commits**: one turn, many `commit`s, one `turnFinished`.
- **Follow changes no tiles**: open and finish a turn with no commits (a miss).
- **Undo/redo have no turn opener**: call `historyRestored` after the move.
- **Locked `blocked` is unreliable**: board `blocked` is informational only; it
  never gates input. Only pauses (`view.inputBlocked`) do.

Runnable demos (synthetic, offline): `node examples/call-sites.mjs`,
`node examples/same-count-reset.mjs`, `node examples/fill-multi-commit.mjs`.

## API

### `attachAuthorHook(scorer, { now, sessionId, cueOptions? }) → Hook`

Wraps the documented core schema. The hook creates `seq` (strictly
increasing), `eventId` (`hook:<seq>`, or `author:<id>` when you pass
`eventId` so a duplicate delivery of the same game action is rejected) and
`turnId` (`<sessionId>:turn:<n>`). Core never reads a global clock or counter.
`now()` must return nonnegative milliseconds; the hook floors it and holds it
monotonic. `cueOptions` is an object or a getter read on every call.

Every method returns a frozen `HookReply`
`{ ok, reason, result, view, delta, cues }` (`turnOpened` adds `turnId`).
Hook-local refusals (`no-board`, `no-turn`, `turn-open`) send nothing.

| Method | Sends |
| --- | --- |
| `boardOpened({ boardId, historyEntryId, mode, setIndex, tiles, adjacency?, cause?, solved?, blocked? })` | Opening, import, reload or reset. Imported tiles set the baseline B0. |
| `turnOpened({ cause, historyEntryId? })` | One turn at a time. |
| `commit({ tiles, adjacency?, removedIds?, solved?, blocked? })` | Full post-commit board. |
| `turnFinished({ historyEntryId?, solved?, blocked? })` | Ends the turn; no commits is a miss. |
| `historyRestored({ direction, historyEntryId, boardId? })` | One adjacent step to the destination entry. |
| `pause(reason)`, `resume(reason)` | `hidden`, `menu`, `inputBlocked` block; `settled` only stops earning. |
| `tick()` | Advance time. Transition-only cues. |
| `canAct() → { ok, earns, reason, view, cues }` | Ticks, then gates the next mutation. |

### `cueFor(delta, options?) → ReadonlyArray<CueDescriptor>`

```ts
type CueOptions = { muted?: boolean; audioEnabled?: boolean; reducedMotion?: boolean;
                    calmCues?: boolean; memory?: CueMemory }      // all default false
type CueDescriptor = { channel: 'visual' | 'text' | 'audio'; name: string;
                       motion: boolean; boardId: string | number; data: object }
```

The hook calls `cueFor` for you with a per-board `createCueMemory()`, so a corner
kind is discovered once per board and stays discovered across erases, undo and
redo. Each logical event yields each name at most once and at most one audio ID.

| Mode | Cues |
| --- | --- |
| Free-Lay, Grow, Bound, Locked | None by default (calm drawer closed, `calmCues: false`). With `calmCues`, a new kind on a player lay gets `slowRingFade`, or `staticOutline` under reduced motion. Never on repeats, removals, undo or idle. |
| Fill, Stepped, Clear, Follow | None, ever. |
| Shatter | `heldText` + `dashedIslands` when points are held; `bankText` + `cleanOutline` when banked; `settledBarFade` (`settledBar` reduced) on settle; `lowClock` visual only when the active clock crosses below 3000 ms; silent `expiredText`. Pace `off` removes clock cues. |

Audio is semantic IDs only: `held`, `bank`, `settled`. They appear only with
`audioEnabled: true` and `muted: false`. There are no samples, notes, synthesis
or music; map the IDs to sounds of your choosing, or none. There is no flashing,
shaking or countdown sound, and expiry is text only.

### Other exports

`createScorer`, `DEFAULT_RULE`, `RANK_PERMILLE` (core), `makePot`, `bloomRule`,
geometry helpers, `createCueMemory`, `CUE_DEFAULTS`, `AUDIO_IDS`,
`LOW_CLOCK_MS`, `CALM_MODES`, `QUIET_MODES`, `FLOW_MODES`, and `MODE_MAP`:

| Mode | Timed | Scored |
| --- | --- | --- |
| Free-Lay, Grow, Bound, Locked | no | calm bloom: max(0, P − B0); Bound freezes on solve |
| Fill, Stepped, Clear, Follow | no | no |
| Shatter | yes (`standard` 15 s, `relaxed` 30 s, `off` untimed) | pot: held, bank, rescue refills |

## Controls

- **Mute**: `muted: true` drops audio descriptors. Audio is off unless `audioEnabled`.
- **Reduced motion**: `reducedMotion: true` makes every descriptor static
  (`motion: false`). The browser demo defaults it from `prefers-reduced-motion`.
- **Timing**: `createScorer({ pace })`. The Shatter clock starts on the first
  scored tap, not on opening. Pause for menus and hidden tabs.

## Browser demo (offline)

```sh
node examples/serve.mjs        # zero-dependency static server on 127.0.0.1:8080
# open http://127.0.0.1:8080/examples/browser/
```

The demo uses `performance.now()` and the DOM locally. Its boards are synthetic
squares from `examples/fixtures.mjs`: not a reconstruction of the live game and
not evidence of human play. Audio cues are logged as IDs; nothing plays.

## Tests

Built-in Node test runner (Node 18+), no install:

```sh
node --test
```

`test/scoring/integration.test.mjs` covers hook grouping, duplicate delivery,
history and same-count reset, pause veto, cue suppression, muted and reduced
modes, the first-tap clock, pace off and the imported baseline.
