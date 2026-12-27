import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  AUDIO_IDS, LADDER, LADDER_PERMILLE, LOW_CLOCK_MS, MODE_MAP, RANK_PERMILLE,
  V_TABLE, attachAuthorHook, createScorer, cueFor, makePot
} from '../../scoring/index.mjs'

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8')
const review = read('REVIEW-SESSION.md')
const guide = read('docs/PER-MODE-TUNING.md')
const readme = read('README.md')
const rows = doc => doc.split('\n').filter(line => line.startsWith('| '))
  .map(line => line.slice(1, -1).split('|').map(cell => cell.trim()))
const numbers = str => str.match(/\d+/g).map(Number)

// Pot weights and pace presets are private. Probe the exported engine with fresh IDs.
function cuts(pace = 'standard') {
  const pot = makePot({ pace })
  let id = 0
  return (size, islands, now = 0) => {
    const removedIds = Array.from({ length: size }, () => ++id)
    const result = pot.tap({ eventId: id, removedIds, islands, now })
    assert.ok(result.ok, result.reason)
    return result
  }
}

test('both rules and worked moves agree with Bloom and Shatter', () => {
  for (const doc of [review, guide]) {
    const bloom = doc.match(/^Bloom values .*?\*\*(.*?)\*\*/m)[1]
    assert.deepEqual(numbers(bloom), V_TABLE)
    const formula = doc.match(/^The cut rule is \*\*(.*?)\*\*/m)[1]
    const [, limit, scale, bonus, minimum] = formula.match(
      /^r = min\(removed, (\d+)\), base = (\d+)r\(r−1\), bonus = (\d+) if r ≥ (\d+) and no islands remain$/
    ).map(Number)
    for (let size = 1; size <= 16; size++) {
      const r = Math.min(size, limit)
      const base = scale * r * (r - 1)
      assert.equal(cuts()(size, 1).held, base)
      assert.equal(cuts()(size, 0).bank, base + (size >= minimum ? bonus : 0))
    }
  }
  assert.equal(+review.match(/centre earns \*\*(\d+)\*\*/)[1], V_TABLE[2])
  assert.equal(+review.match(/puts \*\*(\d+)\*\* at risk/)[1], cuts()(5, 1).held)
})

test('every clock quote matches the preset, actual grants and low-clock threshold', () => {
  const starts = []
  for (const pace of ['standard', 'relaxed']) {
    const cut = cuts(pace)
    const start = cut(2, 1).ms
    const rescue = cut(1, 0, start)
    assert.equal(rescue.expired, false)
    const unit = cut(3, 0, start).refillMs / 3
    const cap = cut(100, 0, start).ms
    const late = cuts(pace)
    late(2, 1)
    assert.ok(late(1, 0, start + 1).expired)
    starts.push(start / 1000)
    for (const doc of [review, guide]) {
      assert.deepEqual(rows(doc).find(([key]) => key === pace),
        [pace, ...[start, cap, unit, rescue.refillMs].map(ms => ms / 1000 + ' s')])
      assert.ok(doc.includes('| off | No clock | — | — | — |'))
    }
  }
  assert.equal(cuts('off')(3, 0).ms, null)
  assert.ok(readme.includes('`standard` ' + starts[0] + ' s, `relaxed` ' + starts[1] + ' s, `off` untimed'))
  for (const doc of [readme, guide]) assert.ok(doc.includes('below ' + LOW_CLOCK_MS + ' ms'))
})

test('tiers preserve rank order, factors, neutral fallback and accepted bounds', () => {
  assert.deepEqual(RANK_PERMILLE, {})
  const hook = attachAuthorHook(createScorer(), { now: () => 0, sessionId: 'test' })
  const { view } = hook.boardOpened({ boardId: 'b', historyEntryId: 'e', mode: 'Bound', setIndex: 1, tiles: [] })
  const neutral = view.factor
  const ranked = Object.entries(LADDER).filter(([, row]) => row.rank !== null)
    .sort((a, b) => a[1].rank - b[1].rank)
  const tiers = [...new Set(ranked.map(([, row]) => row.tier))]
  const factors = tiers.map(tier => {
    const entries = ranked.filter(([, row]) => row.tier === tier)
    const factor = LADDER_PERMILLE[entries[0][0]]
    for (const [id] of entries) assert.equal(LADDER_PERMILLE[id], factor)
    return factor
  })
  assert.deepEqual(rows(review).filter(([key]) => /^\d+$/.test(key)), tiers.map((tier, i) =>
    [String(tier), factors[i] + '‰', ranked.filter(([, row]) => row.tier === tier)
      .map(([, row]) => row.name).join(', ')]))
  const quotes = doc => Array.from(doc.matchAll(/(\d+)‰/g), m => +m[1])
  assert.deepEqual(quotes(review), [...factors, neutral])
  assert.deepEqual(quotes(readme), [neutral])
  assert.deepEqual(quotes(guide), [...factors, factors[0], factors.at(-1)])
  for (const doc of [review, guide]) assert.ok(doc.includes('floor(total × factor / ' + neutral + ')'))
  for (const value of [factors[0] - 1, factors.at(-1) + 1]) {
    assert.throws(() => createScorer({ ranks: { 1: value } }), RangeError)
  }
  for (const doc of [guide, readme]) assert.ok(doc.includes('createScorer({ ranks: LADDER_PERMILLE })'))
})

test('each mode has a tuning row, boundaries and matching tempo', () => {
  assert.equal(Object.keys(MODE_MAP).length, 9)
  for (const [mode, policy] of Object.entries(MODE_MAP)) {
    const [, tempo, controls, fixed] = rows(guide).find(([name]) => name === mode)
    assert.ok(controls && fixed)
    assert.ok(tempo.startsWith(policy.timed ? 'Timed' : 'Untimed'))
    assert.equal(tempo.includes('unscored'), !policy.scored)
    assert.ok(review.includes('| ' + (mode === 'Bound' ? 'Bound (Puzzle)' : mode) +
      ' | ' + (policy.timed ? 'Timed' : 'Untimed')))
  }
})

test('cue catalogues match actual names including static variants and audio', () => {
  const emitted = new Set()
  for (const reducedMotion of [false, true]) {
    const options = { reducedMotion, calmCues: true, audioEnabled: true }
    const collect = (before, after) => {
      const delta = { before, after, type: 'turnFinished', cause: 'playerLay', removedCount: 1 }
      for (const cue of cueFor(delta, options)) emitted.add(cue.name)
    }
    const calm = { boardId: 'b', mode: 'Grow', kinds: {} }
    collect(calm, { ...calm, kinds: { corner: 1 } })
    const flow = { boardId: 's', mode: 'Shatter', pot: makePot().view() }
    for (const change of [{ held: 1 }, { bank: 1 }, { settled: true }, { expired: true },
      { started: true, ms: LOW_CLOCK_MS - 1 }]) {
      collect(flow, { ...flow, pot: { ...flow.pot, ...change } })
    }
  }
  for (const id of AUDIO_IDS) assert.ok(emitted.has(id))
  const catalogue = guide.split('| Transition | Cue names |')[1].split('\n\n')[0]
  const summary = readme.split('| Mode | Cues |')[1].split('They appear')[0]
  for (const section of [catalogue, summary]) {
    const names = Array.from(section.matchAll(/`([^`]+)`/g), m => m[1])
      .filter(name => !['off', 'calmCues', 'calmCues: false'].includes(name))
    assert.deepEqual(new Set(names), emitted)
  }
})
