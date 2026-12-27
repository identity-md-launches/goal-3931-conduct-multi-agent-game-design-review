// Multi-commit Fill demo. Run: node examples/fill-multi-commit.mjs
// In the live game one Fill spans many state commits. The author opens one turn,
// commits after every assignment, and finishes once: one history entry, no score,
// no cues. Synthetic fixtures only.
import { createScorer, attachAuthorHook } from '../scoring/index.mjs'
import { square } from './fixtures.mjs'

let ms = 0
const scorer = createScorer()
const hook = attachAuthorHook(scorer, { now: () => ms, sessionId: 'fill-demo' })
hook.boardOpened({ boardId: 'fill', historyEntryId: 'empty', mode: 'Fill', setIndex: 5, tiles: [] })

if (hook.canAct().ok) {
  const { turnId } = hook.turnOpened({ cause: 'playerTap' })
  const tiles = []
  for (let i = 0; i < 12; i++) {
    tiles.push(square(i % 4, Math.floor(i / 4)))
    ms += 16                               // one animation frame per placed tile
    hook.commit({ tiles: [...tiles] })     // after the game's state assignment
  }
  const end = hook.turnFinished({ historyEntryId: 'filled' })
  console.log(turnId, 'commits', end.delta.commits, 'total', end.view.total, 'cues', end.cues.length)
  console.log('history entries', scorer.diagnostics().historyLength)
}
