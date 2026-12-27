// Offline integration tests for scoring/adapter.mjs, scoring/cues.mjs and scoring/index.mjs.
// Fixtures are synthetic (examples/fixtures.mjs), not live-game data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as api from '../../scoring/index.mjs'
import { createScorer, attachAuthorHook, cueFor, createCueMemory } from '../../scoring/index.mjs'
import { square, block, imported, row, line, path } from '../../examples/fixtures.mjs'

function setup({ pace, cueOptions = {}, sessionId = 'play' } = {}) {
  const clock = { t: 0 }
  const scorer = createScorer(pace ? { pace } : {})
  const hook = attachAuthorHook(scorer, { now: () => clock.t, sessionId, cueOptions })
  return { clock, scorer, hook, cueOptions }
}

// One player action through the documented call order.
function act(hook, cause, boards, historyEntryId, extra = {}) {
  const gate = hook.canAct()
  assert.ok(gate.ok, `canAct: ${gate.reason}`)
  const open = hook.turnOpened({ cause })
  assert.ok(open.ok, open.reason)
  const commits = boards.map(b => hook.commit({ ...extra, ...b }))
  for (const c of commits) assert.ok(c.ok, c.reason)
  const end = hook.turnFinished({ historyEntryId })
  assert.ok(end.ok, end.reason)
  return { gate, open, commits, end }
}

const names = cues => cues.map(c => c.name)

function shatter(options = {}) {
  const s = setup(options)
  assert.ok(s.hook.boardOpened({ boardId: 'sh', historyEntryId: 'h0', mode: 'Shatter', setIndex: 4,
    tiles: line, adjacency: path }).ok)
  return s
}
const firstCut = h => act(h, 'playerTap', [{ tiles: [line[0], ...line.slice(4)], removedIds: ['1', '2', '3'] }], 'h1')
const rescue = h => act(h, 'playerTap', [{ tiles: line.slice(4), removedIds: ['0'] }], 'h2')

test('hook groups a multi-commit Fill into one turn with explicit identities', () => {
  const { hook, scorer } = setup()
  hook.boardOpened({ boardId: 'f', historyEntryId: 'root', mode: 'Fill', setIndex: 7, tiles: [] })
  const { open, commits, end } = act(hook, 'playerTap',
    Array.from({ length: 43 }, (_, i) => ({ tiles: Array.from({ length: i + 1 }, (_, j) => square(j, 0)) })), 'filled')
  assert.equal(open.turnId, 'play:turn:1')
  assert.equal(commits.length, 43)
  assert.equal(end.delta.commits, 43)
  assert.equal(end.view.total, 0)
  assert.ok([open, ...commits, end].every(r => r.cues.length === 0))
  assert.equal(scorer.diagnostics().historyLength, 2)
  const saved = scorer.snapshot().events
  assert.ok(saved.slice(1).every((e, i) => e.seq > saved[i].seq))
  assert.equal(new Set(saved.map(e => e.eventId)).size, saved.length)
  assert.deepEqual(new Set(saved.filter(e => e.turnId).map(e => e.turnId)), new Set(['play:turn:1']))
  assert.equal(hook.historyRestored({ direction: 'undo', historyEntryId: 'root' }).view.canUndo, false)
})

test('duplicate delivery is refused without cues or score drift', () => {
  const { hook, scorer } = setup({ cueOptions: { calmCues: true } })
  hook.boardOpened({ boardId: 'a', historyEntryId: 'r', mode: 'Free-Lay', setIndex: 0, tiles: [] })
  const lay = act(hook, 'playerLay', [{ tiles: block }], 'e1')
  assert.equal(lay.end.view.total, 40)
  const again = hook.turnFinished({ historyEntryId: 'e1' })
  assert.deepEqual([again.ok, again.reason, again.cues.length], [false, 'no-turn', 0])
  assert.equal(hook.commit({ tiles: block }).reason, 'no-turn')
  assert.equal(hook.boardOpened({ boardId: 'a', historyEntryId: 'r', mode: 'Free-Lay', setIndex: 0, tiles: [] }).reason, 'reused-id')
  // A game action key passed as eventId lets core reject the second delivery.
  assert.ok(hook.historyRestored({ direction: 'undo', historyEntryId: 'r', eventId: 'undo-17' }).ok)
  const dup = hook.historyRestored({ direction: 'redo', historyEntryId: 'e1', eventId: 'undo-17' })
  assert.equal(dup.reason, 'duplicate')
  assert.equal(hook.historyRestored({ direction: 'undo', historyEntryId: 'r' }).reason, 'already-restored')
  assert.equal(scorer.view().total, 0)
  assert.equal(hook.turnOpened({ cause: 'playerLay' }).ok, true)
  assert.equal(hook.turnOpened({ cause: 'playerLay' }).reason, 'turn-open')
  assert.equal(hook.canAct().reason, 'turn-open')
})

test('history and same-count reset are explicit, never inferred from tile count', () => {
  const { hook, scorer } = setup()
  hook.boardOpened({ boardId: 'one', historyEntryId: 'r', mode: 'Grow', setIndex: 1, tiles: [] })
  act(hook, 'playerLay', [{ tiles: block }], 'laid')
  assert.equal(scorer.view().total, 40)
  // Equal count, different board: only boardOpened(cause reset) resets.
  const reset = hook.boardOpened({ boardId: 'two', historyEntryId: 'reset', mode: 'Grow', setIndex: 1, tiles: row, cause: 'reset' })
  assert.equal(reset.view.tiles, undefined)
  assert.deepEqual([reset.view.total, reset.view.B0, reset.view.boardId], [0, 0, 'two'])
  const back = hook.historyRestored({ direction: 'undo', historyEntryId: 'laid', boardId: 'one' })
  assert.deepEqual([back.view.boardId, back.view.total], ['one', 40])
  assert.deepEqual(back.cues, [])
  assert.equal(hook.historyRestored({ direction: 'redo', historyEntryId: 'reset' }).view.boardId, 'two')
})

test('imported baseline: B0 from the opening board, imported kinds never cue', () => {
  const { hook } = setup({ cueOptions: { calmCues: true } })
  const open = hook.boardOpened({ boardId: 'imp', historyEntryId: 'r', mode: 'Grow', setIndex: 0, tiles: imported })
  assert.equal(open.view.B0, 30)
  assert.deepEqual(open.cues, [])
  const { end } = act(hook, 'playerLay', [{ tiles: block }], 'e1')
  assert.equal(end.view.total, 10)
  assert.deepEqual(end.cues, [])
})

test('calm cues: off by default, opt-in once per kind per board, never on erase/undo/idle', () => {
  const quiet = setup()
  quiet.hook.boardOpened({ boardId: 'q', historyEntryId: 'r', mode: 'Free-Lay', setIndex: 0, tiles: [] })
  assert.deepEqual(act(quiet.hook, 'playerLay', [{ tiles: block }], 'e').end.cues, [])

  const opts = { calmCues: true }
  const { hook, clock } = setup({ cueOptions: () => opts })
  hook.boardOpened({ boardId: 'c', historyEntryId: 'r', mode: 'Free-Lay', setIndex: 0, tiles: [] })
  const first = act(hook, 'playerLay', [{ tiles: block }], 'e1').end.cues
  assert.deepEqual(names(first), ['slowRingFade'])
  assert.deepEqual([first[0].motion, first[0].data.kind, first[0].channel], [true, '90-90-90-90', 'visual'])
  assert.ok(Object.isFrozen(first) && Object.isFrozen(first[0]))
  assert.deepEqual(act(hook, 'playerErase', [{ tiles: block.slice(0, 3) }], 'e2').end.cues, [])
  assert.deepEqual(act(hook, 'playerLay', [{ tiles: block }], 'e3').end.cues, [])
  assert.deepEqual(hook.historyRestored({ direction: 'undo', historyEntryId: 'e2' }).cues, [])
  assert.deepEqual(hook.historyRestored({ direction: 'redo', historyEntryId: 'e3' }).cues, [])
  clock.t = 1e9
  assert.deepEqual(hook.tick().cues, [])
  // A fresh board may rediscover; reduced motion swaps to a static outline.
  opts.reducedMotion = true
  hook.boardOpened({ boardId: 'c2', historyEntryId: 'r2', mode: 'Free-Lay', setIndex: 0, tiles: [], cause: 'reset' })
  const again = act(hook, 'playerLay', [{ tiles: block.map(t => ({ ...t, id: 'n' + t.id })) }], 'e4').end.cues
  assert.deepEqual(names(again), ['staticOutline'])
  assert.equal(again[0].motion, false)
  // Stateless use without memory falls back to the delta's newKinds.
  const fake = { type: 'turnFinished', cause: 'playerLay', before: { boardId: 'x', kinds: {} },
    after: { boardId: 'x', mode: 'Grow', kinds: { k: 1 } } }
  assert.deepEqual(names(cueFor(fake, { calmCues: true })), ['slowRingFade'])
  assert.deepEqual(cueFor(fake), [])
  assert.deepEqual(cueFor(null, { calmCues: true }), [])
  const memory = createCueMemory()
  cueFor(fake, { memory })
  assert.deepEqual(cueFor(fake, { memory, calmCues: true }), [])
})

test('quiet modes never cue; Follow taps without commits are misses', () => {
  for (const mode of ['Fill', 'Stepped', 'Clear', 'Follow']) {
    const { hook } = setup({ cueOptions: { calmCues: true, audioEnabled: true } })
    hook.boardOpened({ boardId: mode, historyEntryId: 'r', mode, setIndex: 3, tiles: [] })
    assert.deepEqual(act(hook, 'playerLay', [{ tiles: block }], 'e').end.cues, [])
    assert.equal(hook.canAct().earns, false)
    const miss = act(hook, 'playerTap', [], undefined).end
    assert.equal(miss.view.historyEntryId, 'e')
  }
})

test('pause veto: canAct refuses before mutation, settled only stops earning', () => {
  const { hook, clock } = shatter()
  firstCut(hook)
  clock.t = 1000
  assert.ok(hook.pause('menu').ok)
  const gate = hook.canAct()
  assert.deepEqual([gate.ok, gate.earns, gate.reason], [false, false, 'blocked'])
  assert.equal(hook.turnOpened({ cause: 'playerTap' }).reason, 'blocked')
  clock.t = 90000
  hook.resume('menu')
  assert.equal(hook.canAct().view.pot.ms, 14000)
  hook.pause('settled')
  const leisure = hook.canAct()
  assert.deepEqual([leisure.ok, leisure.earns], [true, false])
  hook.resume('settled')
  assert.deepEqual([hook.canAct().ok, hook.canAct().earns], [true, true])
})

test('first tap starts the clock; low clock once, silent expiry, unscored leisure cleanup', () => {
  const { hook, clock } = shatter({ cueOptions: { audioEnabled: true } })
  clock.t = 60000
  assert.equal(hook.canAct().view.pot.ms, 15000)
  assert.equal(hook.canAct().view.pot.started, false)
  const cut = firstCut(hook).end
  assert.deepEqual(names(cut.cues), ['heldText', 'dashedIslands', 'held'])
  assert.deepEqual([cut.cues[0].data.held, cut.cues[1].data.islands], [30, 1])
  clock.t = 70000
  assert.deepEqual(hook.tick().cues, [])
  clock.t = 72001
  assert.deepEqual(names(hook.tick().cues), ['lowClock'])
  for (let i = 0; i < 50; i++) { clock.t += 10; assert.deepEqual(hook.tick().cues, []) }
  clock.t = 80000
  const gate = hook.canAct()
  assert.deepEqual(names(gate.cues), ['expiredText'])
  assert.ok(gate.cues.every(c => c.channel !== 'audio'))
  assert.deepEqual([gate.ok, gate.earns, gate.view.pot.held], [true, false, 0])
  const cleanup = rescue(hook).end
  assert.deepEqual([cleanup.result.scored, cleanup.view.pot.bank, cleanup.cues.length], [false, 0, 0])
  clock.t = 90000
  assert.deepEqual(hook.tick().cues, [])
})

test('bank, settle and audio coalescing; muted and reduced motion', () => {
  for (const [opts, audio] of [[{ audioEnabled: true }, 'bank'], [{ audioEnabled: true, muted: true }, null], [{}, null]]) {
    const { hook } = shatter({ cueOptions: opts })
    firstCut(hook)
    const r = rescue(hook).end
    assert.deepEqual(names(r.cues), ['bankText', 'cleanOutline', ...(audio ? [audio] : [])])
    assert.equal(r.cues[0].data.points, 30)
  }
  for (const reducedMotion of [false, true]) {
    const { hook } = setup({ cueOptions: { audioEnabled: true, reducedMotion } })
    hook.boardOpened({ boardId: 's', historyEntryId: 'r', mode: 'Shatter', setIndex: 0, tiles: line.slice(0, 5), adjacency: path })
    const { end } = act(hook, 'playerTap', [
      { tiles: line.slice(1, 5), removedIds: ['0'] },
      { tiles: line.slice(3, 5), removedIds: ['1', '2'] }], 'h1')
    assert.equal(end.view.pot.settled, true)
    const settle = reducedMotion ? 'settledBar' : 'settledBarFade'
    assert.deepEqual(names(end.cues), ['bankText', 'cleanOutline', settle, 'settled'])
    assert.equal(end.cues.filter(c => c.channel === 'audio').length, 1)
    assert.ok(end.cues.every(c => c.motion === (c.name === 'settledBarFade')))
    assert.deepEqual(hook.historyRestored({ direction: 'undo', historyEntryId: 'r' }).cues, [])
  }
})

test('pace off removes clock cues but keeps held/bank text', () => {
  const { hook, clock } = shatter({ pace: 'off' })
  assert.deepEqual(names(firstCut(hook).end.cues), ['heldText', 'dashedIslands'])
  for (const t of [14000, 16000, 1e9]) { clock.t = t; assert.deepEqual(hook.tick().cues, []) }
  assert.equal(hook.canAct().view.pot.ms, null)
  assert.deepEqual(names(rescue(hook).end.cues), ['bankText', 'cleanOutline'])
})

test('injected time is floored and monotonic; reload uses a fresh session', () => {
  let t = 10.7
  const scorer = createScorer()
  const hook = attachAuthorHook(scorer, { now: () => t, sessionId: 'a' })
  hook.boardOpened({ boardId: 'b', historyEntryId: 'r', mode: 'Shatter', setIndex: 0, tiles: line, adjacency: path })
  assert.equal(scorer.diagnostics().now, 10)
  t = 5
  assert.ok(hook.tick().ok)
  assert.equal(scorer.diagnostics().now, 10)
  t = -1
  assert.throws(() => hook.tick(), RangeError)
  assert.throws(() => attachAuthorHook(scorer, { sessionId: 'x' }), TypeError)
  assert.throws(() => attachAuthorHook({}, { now: () => 0, sessionId: 'x' }), TypeError)
  t = 20
  const reload = attachAuthorHook(scorer, { now: () => t, sessionId: 'b' })
  assert.equal(reload.tick().reason, 'no-board')
  assert.ok(reload.boardOpened({ boardId: 'b', historyEntryId: 'r', mode: 'Grow', setIndex: 0, tiles: imported }).ok)
  assert.deepEqual([scorer.view().B0, scorer.view().canUndo], [30, false])
})

test('public exports, mode map, and no global clock/random reads in scoring', () => {
  for (const key of ['createScorer', 'attachAuthorHook', 'cueFor', 'createCueMemory', 'makePot',
    'bloomRule', 'DEFAULT_RULE', 'RANK_PERMILLE', 'MODE_MAP', 'CUE_DEFAULTS', 'AUDIO_IDS']) assert.ok(key in api, key)
  assert.deepEqual(Object.keys(api.MODE_MAP).filter(m => api.MODE_MAP[m].timed), ['Shatter'])
  assert.deepEqual([...api.AUDIO_IDS], ['held', 'bank', 'settled'])
  assert.deepEqual({ ...api.CUE_DEFAULTS }, { muted: false, audioEnabled: false, reducedMotion: false, calmCues: false })
  for (const file of ['core', 'adapter', 'cues', 'pot', 'index']) {
    const src = readFileSync(new URL(`../../scoring/${file}.mjs`, import.meta.url), 'utf8')
    assert.doesNotMatch(src, /Date\.now|performance\.|Math\.random|globalThis|document\.|window\./, file)
  }
})
