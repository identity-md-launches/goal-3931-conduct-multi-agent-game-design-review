import test from 'node:test'
import assert from 'node:assert/strict'
import { makePot } from '../../scoring/pot.mjs'

function cut(pot, eventId, now, size, islands, extra = {}) {
  const removedIds = Array.from({ length: size }, (_, i) => eventId + '/' + i)
  const result = pot.tap({ eventId, now, removedIds, islands, ...extra })
  assert.equal(result.ok, true, result.reason)
  return result
}

function check({ bank, held, ms }, ...expected) {
  assert.deepEqual([bank, held, ms], expected)
}

test('common B, with capped refills and an exposed last pot', () => {
  const p = makePot()
  check(cut(p, 'a', 0, 5, 1), 0, 100, 15000)
  check(cut(p, 'b', 1000, 1, 0), 100, 0, 17000)
  check(cut(p, 'c', 4000, 5, 0), 215, 0, 19000)
  check(cut(p, 'd', 5000, 5, 0), 330, 0, 20000)
  check(cut(p, 'e', 6000, 3, 1), 330, 30, 19000)
})

test('deadline is inclusive, with a rescue at zero or expiry one ms later', () => {
  for (const late of [false, true]) {
    const p = makePot()
    cut(p, 'a', 0, 5, 1)
    assert.equal(p.tick(15000).expired, false)
    const b = cut(p, 'b', late ? 15001 : 15000, 1, 0)
    assert.equal(b.expired, late)
    assert.equal(b.scored, !late)
    check(b, late ? 0 : 100, 0, late ? 0 : 3000)
    const c = cut(p, 'c', 20000, 4, 0, { forced: true, tailPoints: 30 })
    assert.equal(c.scored, false)
    assert.equal(c.settled, false)
    check(c, b.bank, 0, 0)
  }
})

test('first undo cannot reset clock or eligibility, even on a new branch', () => {
  const p = makePot()
  p.tick(99999)
  check(cut(p, 'a', 100000, 3, 0), 45, 0, 15000)
  check(p.undo(101000), 0, 0, 14000)
  check(p.redo(102000), 45, 0, 13000)
  p.undo(103000)
  check(cut(p, 'b', 104000, 3, 0, { removedIds: ['a/0', 'a/1', 'a/2'] }), 45, 0, 11000)
  assert.equal(p.redo(104000).ok, false)
})

test('rescue grants max, never sum, and cannot be farmed by undo', () => {
  const p = makePot()
  cut(p, 'a', 0, 3, 1)
  check(cut(p, 'b', 5000, 4, 0), 105, 0, 14000)
  check(p.undo(5000), 0, 30, 14000)
  check(cut(p, 'c', 5000, 1, 0, { removedIds: ['b/0'] }), 30, 0, 14000)
  p.undo(5000)
  check(cut(p, 'd', 5000, 3, 0, { removedIds: ['b/0', 'b/1', 42] }), 75, 0, 17000)
})

test('size cap affects points only, and a clipped grant still pays all IDs', () => {
  const p = makePot()
  cut(p, 'a', 0, 2, 1)
  check(cut(p, 'b', 5000, 9, 1), 0, 220, 19000)
  check(cut(p, 'c', 5000, 3, 1), 0, 250, 20000)
  p.undo(6000)
  check(cut(p, 'd', 6000, 3, 1, { removedIds: ['c/0', 'c/1', 'c/2'] }), 0, 250, 19000)
})

test('an unpaid dirty cut can later earn a refill', () => {
  const p = makePot()
  cut(p, 'a', 0, 1, 0)
  cut(p, 'b', 1000, 3, 1)
  p.undo(1000)
  check(cut(p, 'c', 1000, 3, 0, { removedIds: ['b/0', 'b/1', 'b/2'] }), 45, 0, 17000)
})

test('overlapping pauses freeze once, reject input and allow retry', () => {
  const p = makePot()
  cut(p, 'a', 0, 1, 0)
  p.pause('hidden', 2000)
  p.pause('inputBlocked', 3000)
  p.pause('menu', 4000)
  p.resume('hidden', 5000)
  p.resume('menu', 6000)
  const tap = { eventId: 0, now: 7000, removedIds: [0], islands: 0 }
  assert.equal(p.tap(tap).reason, 'blocked')
  p.resume('inputBlocked', 10000)
  check(p.tick(11000), 0, 0, 12000)
  assert.equal(p.tap({ ...tap, now: 11000 }).ok, true)
  for (const reason of ['shards', 'pan']) assert.equal(p.pause(reason, 12000).ok, false)
  check(p.tick(13000), 0, 0, 10000)
  p.pause('settled', 13000)
  assert.equal(cut(p, 'cleanup', 50000, 4, 0).scored, false)
  check(p.resume('settled', 50000), 0, 0, 10000)
})

test('active banks survive expiry as reversible transactions, held never returns', () => {
  const p = makePot()
  cut(p, 'a', 0, 5, 1)
  cut(p, 'b', 1000, 1, 0)
  cut(p, 'c', 2000, 3, 1)
  check(p.tick(18001), 100, 0, 0)
  check(p.undo(18001), 100, 0, 0)
  check(p.undo(18001), 0, 0, 0)
  check(p.undo(18001), 0, 0, 0)
  check(p.redo(18001), 0, 0, 0)
  check(p.redo(18001), 100, 0, 0)
  check(p.redo(18001), 100, 0, 0)
})

test('expiry on redo invalidates every undone credit, including settlement', () => {
  const p = makePot()
  cut(p, 'a', 0, 5, 0)
  cut(p, 'b', 1000, 3, 1)
  cut(p, 'c', 2000, 1, 0)
  cut(p, 'd', 3000, 2, 1, { forced: true, tailPoints: 10 })
  p.undo(3000)
  check(p.undo(3000), 115, 30, 15000)
  check(p.redo(18001), 115, 0, 0)
  check(p.redo(18001), 115, 0, 0)
  assert.equal(p.view().settled, false)
  for (let i = 0; i < 4; i++) p.undo(18001)
  check(p.redo(18001), 115, 0, 0)
  for (let i = 0; i < 3; i++) check(p.redo(18001), 115, 0, 0)
})

test('expiry on undo happens first, so that bank can be restored', () => {
  const p = makePot()
  cut(p, 'a', 0, 4, 0)
  check(p.undo(15001), 0, 0, 0)
  check(p.redo(15001), 75, 0, 0)
})

test('forced tail settles once, cleanup stays playable, redo uses current remainder', () => {
  const p = makePot()
  cut(p, 'a', 0, 5, 0)
  check(cut(p, 'b', 5000, 4, 2, { forced: true, tailPoints: 30 }), 205, 0, 10000)
  check(p.tick(60000), 205, 0, 10000)
  check(cut(p, 'c', 61000, 3, 0, { forced: true, tailPoints: 30 }), 205, 0, 10000)
  assert.equal(p.undo(62000).settled, true)
  check(p.undo(63000), 115, 0, 10000)
  check(p.redo(65000), 205, 0, 8000)
  check(p.tick(99000), 205, 0, 8000)
})

test('relaxed doubles time and off never expires, both preserve points', () => {
  for (const pace of ['relaxed', 'off']) {
    const p = makePot({ pace })
    const off = pace === 'off'
    check(cut(p, 'a', 0, 3, 1), 0, 30, off ? null : 30000)
    check(cut(p, 'b', 1000, 1, 0), 30, 0, off ? null : 35000)
    check(cut(p, 'c', 1000, 5, 0), 145, 0, off ? null : 40000)
    assert.equal(p.tick(41001).expired, !off)
  }
})

test('JSON round trip keeps history, pause, clock and eligibility isolated', () => {
  const p = makePot()
  cut(p, 'a', 0, 2, 1)
  cut(p, 'b', 1000, 1, 0)
  p.undo(2000)
  p.pause('hidden', 3000)
  const save = JSON.parse(JSON.stringify(p.snapshot()))
  const q = makePot()
  assert.deepEqual(q.restore(save), p.view())
  save.future[0].bankDelta = 900
  save.pauses.length = 0
  check(q.resume('hidden', 50000), 0, 10, 15000)
  check(q.redo(51000), 10, 0, 14000)
  q.undo(51000)
  check(cut(q, 'c', 51000, 1, 0, { removedIds: ['b/0'] }), 10, 0, 14000)
  assert.equal(p.view().paused, true)
  assert.throws(() => { p.view().bank = 50 }, TypeError)
  assert.throws(() => makePot({ pace: 'off' }).restore(save), TypeError)
})

test('reject malformed events, duplicates and invalid or regressing time', () => {
  const p = makePot()
  const tap = { now: 10, eventId: 'x', removedIds: [1], islands: 0 }
  for (const removedIds of [[], [1, 1], [null], 'bad']) {
    assert.equal(p.tap({ ...tap, removedIds }).ok, false)
  }
  assert.equal(p.view().started, false)
  assert.equal(p.tap(tap).ok, true)
  p.undo(10)
  assert.equal(p.tap(tap).reason, 'duplicate')
  const before = p.snapshot()
  for (const now of [-1, 9, 10.1, NaN, Infinity, '11', undefined]) {
    assert.equal(p.tap({ ...tap, now }).reason, 'invalid-time')
    assert.equal(p.redo(now).ok, false)
  }
  assert.deepEqual(p.snapshot(), before)
})

test('tile IDs cannot be removed twice on the active path, including after restore', () => {
  const p = makePot()
  const ids = [1, 2]
  cut(p, 'a', 0, 2, 1, { removedIds: ids })
  ids[0] = 3
  const q = makePot()
  q.restore(p.snapshot())
  const tap = { eventId: 'b', now: 0, removedIds: [1], islands: 0 }
  assert.equal(q.tap(tap).reason, 'duplicate')
  q.undo(0)
  assert.equal(q.tap(tap).ok, true)
})

test('undo settlement recovers the prior pot and respects other pause reasons', () => {
  const p = makePot()
  cut(p, 'a', 0, 3, 1)
  check(cut(p, 'b', 5000, 3, 0, { forced: true, tailPoints: 10 }), 85, 0, 13000)
  p.pause('menu', 20000)
  check(p.undo(25000), 0, 30, 13000)
  check(p.resume('menu', 35000), 0, 30, 13000)
  check(p.redo(36000), 85, 0, 12000)
})
