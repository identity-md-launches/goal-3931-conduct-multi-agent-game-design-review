import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build, derive, PATHS } from '../../tools/build-ladder.mjs'
import { createScorer, LADDER, LADDER_PERMILLE, RANK_PERMILLE } from '../../scoring/index.mjs'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const evidence = JSON.parse(read(PATHS.json))
const { sets } = evidence

// The study rows as briefed, kept apart from the JSON: id:N:A:B/scorable:U
const BRIEF = `3:729:8:5/5:8 5:1000:0:17/19:17 6:917:2:13/18:14 7:683:9:15/17:15 8:329:16:14/15:17
9:780:6:7/12:9 10:704:7:15/17:16 12:404:15:12/20:16 13:746:6:11/17:11 15:709:9:15/16:15 16:937:2:8/15:8
21:0:20:5/5:20 22:1000:0:4/4:4 24:1000:0:3/3:3 28:1000:0:0/0:0 29:124:20:7/7:20 30:692:11:7/7:14
34:978:1:7/12:8 35:901:3:8/13:9 36:0:20:13/13:20 37:933:2:13/18:13 38:929:2:8/15:8 39:1000:0:1/9:1
40:952:1:12/18:12 42:434:13:15/18:19`.split(/\s+/)
const ORDER = [21, 36, 29, 8, 42, 12, 10, 7, 15, 30, 5, 13, 6, 37, 3, 9, 40, 35, 38, 16, 34, 22, 24, 39, 28]
const TIERS = [[21, 36, 29], [8, 42, 12], [10, 7, 15, 30, 5, 13], [6, 37, 3, 9, 40, 35, 38, 16, 34], [22, 24, 39, 28]]

test('evidence holds all 43 IDs once and exactly the briefed inputs', () => {
  assert.deepEqual(sets.map(s => s.id), Array.from({ length: 43 }, (_, i) => i + 1))
  assert.equal(new Set(sets.map(s => s.name)).size, 43)
  const rows = sets.filter(s => s.input).map(({ id, input: i }) =>
    `${id}:${i.nPermille}:${i.aSolves}:${i.bSolves}/${i.bScorable}:${i.solvedByEither}`)
  assert.deepEqual(rows, BRIEF)
  const ids = status => sets.filter(s => s.status === status).map(s => s.id)
  assert.deepEqual(ids('incomplete'), [4, 41])
  assert.deepEqual(ids('unplayed'), [1, 2, 11, 17, 23, 25, 26, 27, 31, 32, 33, 43])
  assert.deepEqual(ids('control'), [14, 18, 19, 20])
})

test('X, tier, factor, flags and order recompute from the inputs', () => {
  for (const { id, input, derived: d } of sets) {
    if (!input) {
      assert.deepEqual([d.rank, d.x, d.tier, d.factorPermille, d.flags], [null, null, null, 1000, []], `set ${id}`)
      continue
    }
    const { nPermille, aSolves: a, bSolves: b, bScorable, solvedByEither: u } = input
    const x = (nPermille / 1000 + 1 - u / 20) / 2
    const tier = Math.min(4, Math.floor(5 * x))
    assert.ok(Math.abs(d.x - x) < 1e-12, `set ${id} X`)
    assert.equal(d.tier, tier, `set ${id} tier`)
    assert.equal(d.factorPermille, 1000 + 50 * tier, `set ${id} factor`)
    assert.equal(d.flags.includes('thin-B'), bScorable < 10, `set ${id} thin-B`)
    assert.equal(d.flags.includes('strategy-sensitive'), a <= 2 && b >= 12, `set ${id} strategy`)
    const best = (nPermille / 1000 + 1 - Math.min(20, u + 20 - bScorable) / 20) / 2
    assert.ok(Math.abs(d.xIfMissingBSolved - best) < 1e-12, `set ${id} bound`)
    assert.equal(d.tierIfMissingBSolved, Math.min(4, Math.floor(5 * best)), `set ${id} bound tier`)
  }
  const ranked = sets.filter(s => s.derived.rank !== null).sort((p, q) => p.derived.rank - q.derived.rank)
  assert.deepEqual(ranked.map(s => s.derived.rank), ORDER.map((_, i) => i + 1))
  assert.deepEqual(ranked.map(s => s.id), ORDER)
  TIERS.forEach((ids, t) => assert.deepEqual(ranked.filter(s => s.derived.tier === t).map(s => s.id), ids))
})

test('ties break by N then ID, and impossible inputs are refused', () => {
  const edit = (id, input) => ({ ...evidence, sets: evidence.sets.map(s => s.id === id ? { ...s, input } : s) })
  const row = (nPermille, solvedByEither) =>
    ({ nPermille, aSolves: solvedByEither, bSolves: 0, bScorable: 0, solvedByEither })
  // Set 3 at N=100, U=18 has X=0.1. Set 40 at N=50, U=17 also has X=0.1, with the lower N.
  let two = edit(3, row(100, 18))
  two = { ...two, sets: two.sets.map(s => s.id === 40 ? { ...s, input: row(50, 17) } : s) }
  const d = derive(two).sets
  assert.equal(d[2].derived.x, d[39].derived.x)
  assert.ok(d[39].derived.rank < d[2].derived.rank)
  assert.ok(d[20].derived.rank < d[35].derived.rank) // 21 and 36 tie on X and N
  assert.throws(() => derive(edit(3, { ...row(100, 8), solvedByEither: 9 })), /Set 3/)
  assert.throws(() => derive(edit(3, null)), /Set 3/)
  assert.throws(() => derive({ ...evidence, sets: evidence.sets.slice(1) }), /43/)
})

test('generator output equals the committed files, even without stored derived values', () => {
  const inputs = { ...evidence, sets: sets.map(({ derived, ...s }) => s) }
  const files = build(inputs)
  assert.deepEqual(Object.keys(files).sort(), Object.values(PATHS).sort())
  for (const [path, text] of Object.entries(files)) assert.equal(text, read(path), path)
})

test('module is frozen, keyed 1 to 43 and agrees with the evidence', () => {
  assert.deepEqual(Object.keys(LADDER).map(Number), sets.map(s => s.id))
  assert.deepEqual(Object.keys(LADDER_PERMILLE).map(Number), sets.map(s => s.id))
  assert.ok(Object.isFrozen(LADDER) && Object.isFrozen(LADDER_PERMILLE))
  for (const { id, name, status, derived: d } of sets) {
    const { rank, x, tier, factorPermille, flags } = d
    assert.deepEqual(LADDER[id], { name, status, rank, x, tier, factorPermille, flags })
    assert.ok(Object.isFrozen(LADDER[id]) && Object.isFrozen(LADDER[id].flags))
    assert.equal(LADDER_PERMILLE[id], factorPermille)
  }
})

test('the ladder is opt-in and only a Bound solve applies it', () => {
  assert.deepEqual(RANK_PERMILLE, {})
  const square = (x, y) => ({ id: `${x},${y}`, polygon: [[0, 0], [50, 0], [50, 50], [0, 50]].map(([a, b]) => [a + 50 * x, b + 50 * y]) })
  const tiles = [0, 1, 2].flatMap(x => [0, 1, 2].map(y => square(x, y)))
  function total(mode, setIndex, options) {
    const scorer = createScorer(options)
    let seq = 0
    const send = (type, fields) => {
      const reply = scorer.ingest({ type, sessionId: 's', boardId: 'b', eventId: ++seq, seq, now: seq, ...fields })
      assert.ok(reply.result.ok, reply.result.reason)
      return reply.view
    }
    send('boardOpened', { mode, setIndex, historyEntryId: 'root', tiles: [] })
    send('turnOpened', { turnId: 1, cause: 'playerLay' })
    send('commit', { turnId: 1, tiles, solved: true })
    return send('turnFinished', { turnId: 1, historyEntryId: 'end' }).total
  }
  const ranks = LADDER_PERMILLE
  const base = total('Bound', 28)
  assert.ok(base > 0)
  for (const { id } of sets) {
    assert.equal(total('Bound', id, { ranks }), Math.floor(base * LADDER_PERMILLE[id] / 1000), `set ${id}`)
    assert.equal(total('Bound', id), base)
  }
  for (const mode of ['Free-Lay', 'Grow', 'Locked']) assert.equal(total(mode, 28, { ranks }), base)
})
