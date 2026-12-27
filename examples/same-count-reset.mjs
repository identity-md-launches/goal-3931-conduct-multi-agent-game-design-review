// Same-count reset demo. Run: node examples/same-count-reset.mjs
// The live game can reset to a board with the SAME tile count, so a reset must
// never be inferred from tile count. The author calls boardOpened(cause 'reset')
// with a fresh boardId and historyEntryId; undo returns to the old board exactly.
// Synthetic fixtures only.
import { createScorer, attachAuthorHook } from '../scoring/index.mjs'
import { block, row } from './fixtures.mjs'

let ms = 0
const scorer = createScorer()
const hook = attachAuthorHook(scorer, { now: () => ms, sessionId: 'reset-demo' })

hook.boardOpened({ boardId: 'A', historyEntryId: 'a0', mode: 'Free-Lay', setIndex: 0, tiles: [] })
hook.canAct()
hook.turnOpened({ cause: 'playerLay' })
hook.commit({ tiles: block })
console.log('laid 6 tiles, total', hook.turnFinished({ historyEntryId: 'a1' }).view.total)

ms += 1000
const reset = hook.boardOpened({ boardId: 'B', historyEntryId: 'b0', mode: 'Free-Lay', setIndex: 0,
  tiles: row, cause: 'reset' })
console.log('reset to 6 other tiles, total', reset.view.total, 'B0', reset.view.B0)

const undo = hook.historyRestored({ direction: 'undo', historyEntryId: 'a1', boardId: 'A' })
console.log('undo reset -> board', undo.view.boardId, 'total', undo.view.total)
