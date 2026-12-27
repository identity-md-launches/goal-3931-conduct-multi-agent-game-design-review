// Author call-site sketch: where a game adds hook calls. Run: node examples/call-sites.mjs
// The live game (https://planes-cc01.imd.site/#/studio) has NO public scoring hook
// (board-study/events, e02-default-spec/default). This is what its author would add;
// it is not a patch of the deployed minified bundle and claims no deployment.
// `game` below is a synthetic stand-in so the file runs offline.
import { createScorer, attachAuthorHook } from '../scoring/index.mjs'
import { block, imported } from './fixtures.mjs'

let fakeMs = 0
const scorer = createScorer({ pace: 'standard' })
const hook = attachAuthorHook(scorer, {
  now: () => fakeMs,               // browser: () => performance.now()
  sessionId: 'load-1',             // fresh per page load; IDs restart after reload
  cueOptions: { calmCues: false }  // calm drawer closed, calm cues off by default
})

// Synthetic game state. The real author owns IDs, world polygons and adjacency.
const game = { boardId: 'board-1', entry: 0, tiles: imported, history: [] }
const entryId = () => `entry-${++game.entry}`

// 1. Board load / import / reload: imported tiles form the baseline (B0).
hook.boardOpened({ boardId: game.boardId, historyEntryId: entryId(), mode: 'Grow', setIndex: 0,
  tiles: game.tiles, cause: 'opening' })

// 2. Player lay. canAct BEFORE mutating, commit AFTER the state assignment.
function onPlayerLay(nextTiles) {
  const gate = hook.canAct()
  if (!gate.ok) return gate                    // blocked: leave the board untouched
  hook.turnOpened({ cause: 'playerLay' })      // the undo boundary of this action
  game.tiles = nextTiles                       // the game's own state assignment...
  hook.commit({ tiles: game.tiles })           // ...then report the full board
  return hook.turnFinished({ historyEntryId: entryId() })
}

// 3. Undo/redo have no turn opener in the game: report after the move lands.
function onUndo(destinationEntryId) {
  return hook.historyRestored({ direction: 'undo', historyEntryId: destinationEntryId })
}

// 4. Visibility / menu: pause and resume by reason (only Shatter's clock reacts).
function onVisibility(hidden) { return hidden ? hook.pause('hidden') : hook.resume('hidden') }

// 5. Frame loop: tick is cheap and transition-only, so it cannot flood cues.
function onFrame() { return hook.tick().cues }

const reply = onPlayerLay(block)
console.log('lay total', reply.view.total, 'cues', reply.cues.map(c => c.name))
fakeMs += 500
console.log('undo total', onUndo('entry-1').view.total)
onVisibility(true); onVisibility(false)
console.log('frame cues', onFrame())
