import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  attachAuthorHook, createScorer, LADDER, LADDER_PERMILLE, MODE_MAP, cueFor
} from '../../scoring/index.mjs'

const square = (x, y, id = `${x},${y}`) => ({
  id, polygon: [[x * 50, y * 50], [x * 50 + 50, y * 50],
    [x * 50 + 50, y * 50 + 50], [x * 50, y * 50 + 50]]
})
const block = [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [1, 1]].map(([x, y]) => square(x, y))
const line = Array.from({ length: 10 }, (_, i) => square(i, 0, String(i)))
const path = Object.fromEntries(line.map(({ id }, i) => [id,
  [i - 1, i + 1].filter(n => n >= 0 && n < line.length).map(String)]))

function session(mode = 'Free-Lay', options = {}) {
  const scorer = createScorer(options)
  let seq = 0
  const send = (type, fields = {}) => {
    const event = {
      type, sessionId: 'integration', boardId: 'board', eventId: ++seq,
      seq, ...fields, now: fields.now ?? seq
    }
    const reply = scorer.ingest(event)
    assert.equal(reply.result.ok, true, `${type}: ${reply.result.reason}`)
    return reply
  }
  const open = (tiles = [], fields = {}) => send('boardOpened', {
    mode, setIndex: 8, historyEntryId: 'root', tiles,
    ...(mode === 'Shatter' ? { adjacency: path } : {}), ...fields
  })
  const play = (tiles, entry, fields = {}, cause = 'playerLay') => {
    send('turnOpened', { turnId: `turn-${entry}`, cause, now: fields.now })
    send('commit', { turnId: `turn-${entry}`, tiles, ...fields })
    return send('turnFinished', { turnId: `turn-${entry}`, historyEntryId: entry, ...fields })
  }
  return { scorer, send, open, play }
}

test('all calm modes are order-independent, idle-free, and undo-safe', () => {
  for (const mode of ['Free-Lay', 'Grow', 'Bound', 'Locked']) {
    const a = session(mode)
    a.open()
    for (let i = 0; i < block.length; i++) a.play(block.slice(0, i + 1), `a${i}`)
    const total = a.scorer.view().total
    a.send('tick', { now: 1000000 })
    assert.equal(a.scorer.view().total, total, `${mode} idle time`)

    const b = session(mode)
    b.open()
    let placed = []
    for (const i of [5, 0, 3, 1, 4, 2]) {
      placed = [...placed, block[i]]
      b.play(placed, `b${i}`)
    }
    assert.equal(b.scorer.view().total, total, `${mode} placement order`)
    b.send('historyRestored', { direction: 'undo', historyEntryId: 'b4' })
    b.send('historyRestored', { direction: 'redo', historyEntryId: 'b2' })
    assert.equal(b.scorer.view().total, total, `${mode} undo/redo`)
  }
})

test('quiet modes stay at zero and calm cues require explicit opt-in', () => {
  for (const mode of ['Fill', 'Stepped', 'Clear', 'Follow']) {
    const s = session(mode)
    s.open()
    assert.equal(s.play(block, `${mode}-end`).view.total, 0, mode)
  }
  let now = 0
  const scorer = createScorer()
  const hook = attachAuthorHook(scorer, { sessionId: 'cue', now: () => now })
  const opened = hook.boardOpened({ boardId: 'cue-board', historyEntryId: 'cue-root', mode: 'Grow', setIndex: 1, tiles: [] })
  assert.deepEqual(opened.cues, [])
  hook.turnOpened({ cause: 'playerLay' })
  hook.commit({ tiles: [square(0, 0)] })
  const silent = hook.turnFinished({ historyEntryId: 'cue-1' })
  assert.deepEqual(silent.cues, [])
  now++
  const opted = attachAuthorHook(createScorer(), {
    sessionId: 'cue-opt', now: () => now, cueOptions: { calmCues: true }
  })
  opted.boardOpened({ boardId: 'opt-board', historyEntryId: 'opt-root', mode: 'Grow', setIndex: 1, tiles: [] })
  opted.turnOpened({ cause: 'playerLay' })
  opted.commit({ tiles: block })
  assert.ok(opted.turnFinished({ historyEntryId: 'opt-1' }).cues.length > 0)
})

test('Bound applies ranked and neutral factors once at solve', () => {
  const ranked = session('Bound', { ranks: LADDER_PERMILLE })
  ranked.open()
  const solved = ranked.play(block, 'ranked-end', { solved: true }).view
  assert.equal(solved.total, Math.floor(40 * LADDER_PERMILLE[8] / 1000))
  assert.equal(solved.factor, LADDER_PERMILLE[8])
  assert.equal(ranked.play(block, 'ranked-after', { solved: true }).view.total, solved.total)

  for (const setIndex of [1, 999]) {
    const neutral = session('Bound', { ranks: LADDER_PERMILLE })
    neutral.open([], { setIndex })
    assert.equal(neutral.play(block, `neutral-${setIndex}`, { solved: true }).view.total, 40)
    assert.equal(neutral.scorer.view().factor, 1000)
  }
})

function shatter(options = {}) {
  const s = session('Shatter', options)
  s.open(line, { now: 0 })
  let live = line
  const cut = (entry, now, removedIds = ['0', '1', '2']) => {
    live = live.filter(tile => !removedIds.includes(tile.id))
    return s.play(
    live, entry,
    { now, removedIds }, 'playerTap')
  }
  return { ...s, cut }
}

test('Shatter starts its clock on first tap and treats the deadline inclusively', () => {
  const exact = shatter()
  const first = exact.cut('first', 0)
  assert.equal(first.view.pot.started, true)
  assert.equal(first.view.pot.ms, 15000)
  const onDeadline = exact.cut('deadline', 15000, ['3'])
  assert.equal(onDeadline.result.ok, true)
  assert.equal(onDeadline.view.pot.expired, false)

  const late = shatter()
  late.cut('first', 0)
  const expired = late.cut('late', 15001, ['3'])
  assert.equal(expired.result.ok, true)
  assert.equal(expired.view.pot.expired, true)
  assert.equal(expired.view.pot.bank, first.view.pot.bank)
})

test('Shatter pause, pace presets, duplicate delivery, and snapshot restore', () => {
  const paused = shatter()
  paused.cut('first', 0)
  paused.send('pause', { now: 1000, reason: 'menu' })
  assert.equal(paused.scorer.view().inputBlocked, true)
  const blocked = paused.scorer.ingest({ type: 'turnOpened', sessionId: 'integration', boardId: 'board',
    eventId: 99, seq: 99, now: 2000, turnId: 'blocked', cause: 'playerTap' })
  assert.equal(blocked.result.reason, 'blocked')
  paused.send('resume', { now: 20000, reason: 'menu' })
  assert.equal(paused.scorer.view().pot.ms, 14000)

  for (const [pace, expected] of [['relaxed', 30000], ['off', null]]) {
    const s = shatter({ pace })
    assert.equal(s.cut('first', 0).view.pot.ms, expected)
    const before = s.scorer.snapshot()
    const duplicate = s.scorer.ingest({ type: 'tick', sessionId: 'integration', boardId: 'board',
      eventId: 2, seq: 2, now: 1 })
    assert.equal(duplicate.result.reason, 'duplicate')
    assert.deepEqual(s.scorer.snapshot(), before)
  }

  const original = shatter()
  original.cut('first', 0)
  const save = original.scorer.snapshot()
  const restored = createScorer()
  assert.deepEqual(restored.restore(save), original.scorer.view())
  assert.deepEqual(restored.snapshot(), save)
})

test('ladder exports exactly one entry for each live set ID', () => {
  const ids = Object.keys(LADDER).map(Number)
  assert.deepEqual(ids, Array.from({ length: 43 }, (_, i) => i + 1))
  assert.deepEqual(Object.keys(LADDER_PERMILLE).map(Number), ids)
  assert.equal(new Set(ids).size, 43)
  for (const id of ids) assert.equal(LADDER_PERMILLE[id], LADDER[id].factorPermille)
})

test('scoring is dependency-clean and the offline demo parses', () => {
  const root = new URL('../../', import.meta.url)
  for (const file of ['adapter.mjs', 'bloom.mjs', 'cues.mjs', 'core.mjs', 'geometry.mjs', 'index.mjs', 'ladder.mjs', 'pot.mjs', 'ranks.mjs']) {
    const source = readFileSync(new URL(`../../scoring/${file}`, import.meta.url), 'utf8')
    for (const spec of source.matchAll(/(?:from|import\s*\()\s*['"]([^'"]+)['"]/g))
      assert.ok(spec[1].startsWith('./') || spec[1].startsWith('node:'), `${file}: ${spec[1]}`)
  }
  execFileSync(process.execPath, ['--check', fileURLToPath(new URL('../../examples/browser/demo.mjs', import.meta.url))], { stdio: 'pipe' })
  assert.equal(MODE_MAP.Shatter.timed, true)
  assert.deepEqual(cueFor(null), [])
})
