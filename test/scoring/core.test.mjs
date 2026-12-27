import test from 'node:test'
import assert from 'node:assert/strict'
import { createScorer, RANK_PERMILLE, DEFAULT_RULE } from '../../scoring/core.mjs'

function square(x, y, id = x + ',' + y) {
  const a = 50 * x, b = 50 * y
  return { id, polygon: [[a,b], [a+50,b], [a+50,b+50], [a,b+50]] }
}
const A = [[0,0],[1,0],[2,0],[0,1],[2,1],[1,1]].map(([x,y]) => square(x,y))
const imported = [A[0], A[1], A[3], A[5]]
const line = Array.from({ length: 10 }, (_, i) => square(i, 0, String(i)))
const path = Object.fromEntries(line.map(({ id }, i) => [id, [String(i+1)]]))

function run(mode = 'Free-Lay', tiles = A.slice(0,1), options = {}) {
  const scorer = createScorer(options)
  let n = 0
  function event(type, data = {}) {
    n++
    return { type, sessionId: 's', seq: n, eventId: n, now: scorer.diagnostics().now,
      boardId: scorer.view().boardId ?? 'b', ...data }
  }
  function send(type, data) {
    const reply = scorer.ingest(event(type, data))
    assert.equal(reply.result.reason, null, type)
    return reply
  }
  function reject(reason, type, data) {
    const snapshot = scorer.snapshot()
    const reply = scorer.ingest(event(type, data))
    assert.equal(reply.result.reason, reason)
    assert.equal(reply.result.ok, false)
    assert.equal(reply.delta, null)
    assert.deepEqual(scorer.snapshot(), snapshot)
  }
  function open(data = {}) {
    return send('boardOpened', { mode, tiles, setIndex: 2, historyEntryId: 'start',
      cause: 'opening', ...data })
  }
  function play(tiles, historyEntryId, data = {}, cause = 'playerLay') {
    const turnId = n
    send('turnOpened', { turnId, cause })
    send('commit', { turnId, tiles, ...data })
    return send('turnFinished', { turnId, historyEntryId })
  }
  function move(direction, historyEntryId, data = {}) {
    return send('historyRestored', { direction, historyEntryId, ...data }).view
  }
  open(mode === 'Shatter' ? { adjacency: path } : {})
  return { ...scorer, event, send, reject, play, move, open }
}

test('square A, fork, erase and relay, calm idle and immutable cue data', () => {
  const s = run()
  for (let i = 2; i <= 5; i++) assert.equal(s.play(A.slice(0,i), i).delta.points, 0)
  assert.equal(s.play([...A.slice(0,5), square(3,0)], 6).view.total, 0)
  s.move('undo', 5)
  const { delta, view } = s.play(A, 7)
  assert.deepEqual(delta.newKinds, ['90-90-90-90'])
  assert.equal(delta.points, 40)
  assert.throws(() => { view.kinds['90-90-90-90'] = 999 }, TypeError)
  assert.deepEqual(s.send('tick', { now: 1e12 }).view, view)
  assert.equal(s.play(A.slice(0,5), 8, {}, 'playerErase').delta.points, -40)
  assert.equal(s.play(A, 9).view.total, 40)
  assert.equal(s.view().canRedo, false)
})

test('imported baseline survives equal-count reset, undoReset and redo', () => {
  const s = run('Grow', imported)
  assert.equal(s.view().B0, 30)
  assert.equal(s.play(A, 1).view.total, 10)
  s.open({ cause: 'reset', boardId: 'other', tiles: A, historyEntryId: 2 })
  assert.equal(s.view().B0, 40)
  assert.equal(s.view().total, 0)
  assert.equal(s.move('undo', 1).B0, 30)
  assert.equal(s.view().total, 10)
  assert.equal(s.move('redo', 2).boardId, 'other')
  s.open({ mode: 'Locked', boardId: 'third', historyEntryId: 3 })
  assert.equal(s.view().canUndo, false)
})

test('Bound factor floors once, repeated notice does not poison undo/redo', () => {
  assert.deepEqual(RANK_PERMILLE, {})
  assert.ok(Object.isFrozen(RANK_PERMILLE))
  for (const factor of [999, 1201, 1000.5]) assert.throws(() => createScorer({ ranks: {2:factor} }))
  const s = run('Bound', imported, { ranks: {2:1150} })
  const win = s.play(A, 1, { solved: true }).view
  assert.equal(win.total, 11)
  assert.ok(win.frozen)
  assert.equal(s.play([], 2, {}, 'playerErase').view.total, 11)
  s.move('undo', 1)
  for (let i = 0; i < 3; i++) {
    assert.equal(s.move('undo', 'start').frozen, false)
    s.reject('already-restored', 'historyRestored', { direction: 'undo', historyEntryId: 'start' })
    assert.equal(s.move('redo', 1).total, 11)
    assert.ok(s.view().frozen)
  }
  assert.equal(run('Bound').play(A, 1, { solved:true }).view.total, 40)
})

test('43 Fill commits are one unscored transaction', () => {
  const s = run('Fill')
  s.send('turnOpened', { turnId: 0, cause: 'playerTap' })
  for (let i = 0; i < 43; i++) {
    const reply = s.send('commit', { turnId: 0, tiles: [square(i,0)] })
    assert.equal(reply.result.scored, false)
    assert.equal(reply.view.canUndo, false)
  }
  assert.equal(s.diagnostics().commits, 43)
  assert.equal(s.send('turnFinished', { turnId: 0, historyEntryId: 1 }).view.total, 0)
  assert.equal(s.diagnostics().historyLength, 2)
  assert.equal(s.move('undo', 'start').canUndo, false)
})

test('blocked is informational, Follow and other unscored modes stay quiet', () => {
  for (const mode of ['Follow','Clear','Stepped','Locked']) {
    const s = run(mode)
    const v = s.play(A.slice(0,5), 1, { blocked: true }).view
    assert.ok(v.blocked)
    assert.equal(v.inputBlocked, false)
    const next = s.play(A, 2, { blocked:false }).view
    assert.equal(next.total, mode === 'Locked' ? 40 : 0)
    assert.equal(next.pot, null)
  }
})

test('turn validation, automatic and missed turns', () => {
  const s = run()
  s.reject('missing-id', 'tick', { eventId: undefined })
  s.reject('stale-board', 'tick', { boardId: 'wrong' })
  s.reject('stale-turn', 'commit', { turnId: 1, tiles: A })
  s.send('turnOpened', { turnId: 1, cause:'playerLay' })
  s.reject('stale-turn', 'turnFinished', { turnId: 2 })
  s.reject('invalid-tile-id', 'commit', { turnId: 1, tiles: [A[0], A[0]] })
  s.send('turnFinished', { turnId: 1 })
  assert.equal(s.view().canUndo, false)
  s.reject('stale-turn', 'turnOpened', { turnId: 1, cause: 'playerLay' })
  assert.equal(s.play(A, 2, {}, 'automatic').view.total, 0)
})

test('reload replaces baseline and session ledger even with reused event IDs', () => {
  const s = run()
  s.play(A, 1)
  s.open({ sessionId:'next', seq:0, eventId:1, tiles:A })
  assert.equal(s.view().B0, 40)
  assert.equal(s.view().canUndo, false)
  s.reject('stale-session', 'boardOpened', { sessionId:'s' })
})

test('snapshots replay atomically, isolate inputs, and preserve a pending turn', () => {
  const s = run()
  const tiles = structuredClone(A)
  s.send('turnOpened', { turnId: 1, cause:'playerLay' })
  s.send('commit', { turnId: 1, tiles })
  tiles.pop()
  const saved = JSON.parse(JSON.stringify(s.snapshot()))
  const other = createScorer()
  assert.deepEqual(other.restore(saved), s.view())
  saved.events[2].tiles.length = 0
  assert.equal(other.ingest(s.event('turnFinished', { turnId: 1, historyEntryId: 1 })).view.total, 40)
  for (const bad of [null, {}, { ...saved, version: 3 }, { ...saved, events:[{}] },
    { ...saved, events: saved.events.concat(saved.events) }]) {
    assert.throws(() => other.restore(bad), TypeError)
    assert.equal(other.view().total, 40)
  }
})

test('custom calm rule runs on the final board once per turn', () => {
  let calls = 0
  const s = run('Grow', [], { rule: { ...DEFAULT_RULE, evaluate(tiles, B0) {
    calls++
    return { total: tiles.length - B0, kinds:{}, P:tiles.length }
  } } })
  s.send('turnOpened', { turnId: 't', cause: 'playerLay' })
  for (const tiles of [imported,A]) s.send('commit', { turnId:'t', tiles })
  assert.equal(calls, 1)
  assert.equal(s.send('turnFinished', { turnId:'t', historyEntryId:1 }).view.total, 6)
  assert.equal(calls, 2)
})

// Removing 1..3 leaves singleton 0 and path 4..9. Removing 0 rescues the pot.
const first = s => s.play([line[0], ...line.slice(4)], 1, { removedIds:['1','2','3'] }, 'playerTap')
const rescue = s => s.play(line.slice(4), 2, { removedIds:['0'] }, 'playerTap')

test('Shatter preflight, duplicate and out-of-order rejection precede expiry', () => {
  const s = run('Shatter', line, { ranks:{2:1200} })
  assert.equal(first(s).view.pot.held, 30)
  s.reject('duplicate', 'tick', { eventId:1, now:16000 })
  s.reject('out-of-order', 'tick', { seq:2, now:16000 })
  assert.equal(s.view().pot.ms, 15000)
  s.send('pause', { now:1000, reason:'menu' })
  assert.ok(s.view().inputBlocked)
  s.reject('blocked', 'turnOpened', { cause:'playerTap', turnId:22 })
  s.send('resume', { now:90000, reason:'menu' })
  assert.equal(s.view().pot.ms, 14000)
  s.send('tick', { now:104000 })
  const r = rescue(s)
  assert.equal(r.result.refillMs, 3000)
  assert.equal(r.view.pot.bank, 30)
  assert.equal(r.view.pot.held, 0)
})

test('expiry voids undone credits, preserves active banks across replay and undo', () => {
  for (const undone of [true,false]) {
    const s = run('Shatter', line)
    first(s)
    rescue(s)
    if (undone) s.move('undo', 1)
    s.restore(JSON.parse(JSON.stringify(s.snapshot())))
    assert.ok(s.send('tick', { now:18001 }).view.pot.expired)
    if (!undone) s.move('undo', 1)
    const p = s.move('redo', 2).pot
    assert.equal(p.bank, undone ? 0 : 30)
    assert.equal(p.held, 0)
    assert.equal(p.ms, 0)
  }
})

test('reset does not refund time or replenish paid IDs', () => {
  const s = run('Shatter', line)
  first(s)
  rescue(s)
  s.open({ boardId:'new', historyEntryId:3, cause:'reset', adjacency:path, now:1000 })
  assert.equal(s.view().pot.started, false)
  assert.equal(s.move('undo', 2, { now:2000 }).pot.ms, 16000)
  s.move('undo', 1)
  const r = s.play(line.slice(4), 4, { removedIds:['0'] }, 'playerTap')
  assert.equal(r.result.refillMs, 0)
  assert.equal(r.view.pot.ms, 16000)
})

test('two cuts in one turn settle once with forced pair tail, undo resumes time', () => {
  const s = run('Shatter', line.slice(0,5))
  s.send('turnOpened', { turnId:1, cause:'playerTap' })
  s.send('commit', { turnId:1, tiles:line.slice(1,5), removedIds:['0'] })
  s.send('commit', { turnId:1, tiles:line.slice(3,5), removedIds:['1','2'] })
  const p = s.send('turnFinished', { turnId:1, historyEntryId:1 }).view.pot
  assert.equal(p.bank, 40)
  assert.ok(p.settled)
  assert.equal(s.move('undo','start',{now:50000}).pot.settled,false)
  assert.equal(s.send('tick',{now:51000}).view.pot.ms,14000)
})

test('a repeated automatic board is a miss even in different tile order', () => {
  const s = run()
  s.play(A, 1, {}, 'automatic')
  const miss = s.play([...A].reverse(), 2)
  assert.equal(miss.view.total, 0)
  assert.equal(miss.result.scored, false)
  assert.equal(miss.delta.points, 0)
})

test('Shatter misses and automatic branches do not start a pot or expose abandoned redo', () => {
  const s = run('Shatter', line)
  s.play(line, 'miss', {}, 'playerTap')
  assert.equal(s.view().pot.started, false)
  first(s)
  s.move('undo', 'miss')
  assert.equal(s.view().pot.canRedo, true)
  const branch = s.play(line.slice(1), 'auto', { removedIds:['0'] }, 'automatic')
  assert.equal(branch.result.scored, false)
  assert.equal(branch.view.pot.bank, 0)
  assert.equal(branch.view.pot.canRedo, false)
  assert.equal(branch.view.canRedo, false)
  assert.equal(s.move('undo', 'miss').pot.canRedo, false)
})

test('off pace, explicit removals and snapshot validation on a staged cut', () => {
  const s = run('Shatter', line, { pace:'off' })
  s.send('turnOpened', { turnId:1, cause:'playerTap' })
  s.reject('invalid-removals', 'commit', { turnId:1, tiles:line.slice(1) })
  s.reject('invalid-removals', 'commit', { turnId:1, tiles:line.slice(1), removedIds:['8'] })
  s.send('commit', { turnId:1, tiles:line.slice(1), removedIds:['0'] })
  const bad = s.snapshot()
  bad.events.at(-1).tiles[0].polygon = []
  assert.throws(() => s.restore(bad), TypeError)
  const end = s.send('turnFinished', { turnId:1, historyEntryId:1 })
  assert.equal(end.delta.removedCount, 1)
  assert.equal(end.delta.cause, 'playerTap')
  assert.equal(end.view.pot.ms, null)
  assert.equal(s.send('tick', { now:1e9 }).view.pot.expired, false)
})
