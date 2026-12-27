// Offline tests for scoring/geometry.mjs and scoring/bloom.mjs. Run:
//   node --test test/scoring/geometry.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normaliseOutline, kindKey, closedCorners, bloomPotential,
  components, islands, allComplete,
} from '../../scoring/geometry.mjs';
import { bloomRule } from '../../scoring/bloom.mjs';

// Square tiles of area 2600 in world units (side sqrt(2600) ~ 50.99), so the 0.3 tolerance
// is small relative to tile size.
const S = Math.sqrt(2600);
const H = S / 2;

function sq(id, i, j) {
  const cx = i * S;
  const cy = j * S;
  return { id, polygon: [[cx - H, cy - H], [cx + H, cy - H], [cx + H, cy + H], [cx - H, cy + H]] };
}
const cell = (i, j) => `c${i}${j}`;
const cells = (list) => list.map(([i, j]) => sq(cell(i, j), i, j));
function block(w, h) {
  const out = [];
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) out.push([i, j]);
  return out;
}
const P = tiles => bloomPotential(tiles).P;

function transform(tiles, f) {
  return tiles.map(t => ({ id: t.id, polygon: t.polygon.map(f) }));
}
function rotate(tiles, deg, dx, dy) {
  const r = deg * Math.PI / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return transform(tiles, ([x, y]) => [x * c - y * s + dx, x * s + y * c + dy]);
}
const mirror = tiles => transform(tiles, ([x, y]) => [-x, y]);
function subdivide(tiles) {
  return tiles.map(t => ({
    id: t.id,
    polygon: t.polygon.flatMap((p, k) => {
      const q = t.polygon[(k + 1) % t.polygon.length];
      return [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]];
    }),
  }));
}
// Deterministic Fisher-Yates shuffle (LCG), so permutation tests are reproducible.
function shuffled(arr, seed) {
  const a = arr.slice();
  let s = seed * 2654435761 % 4294967296;
  const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// Grid corners sit at (+-H, +-H) around each centre, so a 2x2 block closes at (H, H).
// L-tromino: centres (0,0),(1,0),(0,1) as one tile; reflex 270 degree corner at (H, H).
const lTile = (id = 'L') => ({
  id,
  polygon: [[-H, -H], [3 * H, -H], [3 * H, H], [H, H], [H, 3 * H], [-H, 3 * H]],
});

test('normaliseOutline: removes straight vertices and duplicates, CCW, canonical start', () => {
  assert.deepEqual(normaliseOutline([[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]]),
    [[0, 0], [10, 0], [10, 10], [0, 10]]);
  assert.deepEqual(normaliseOutline([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]]),
    [[0, 0], [10, 0], [10, 10], [0, 10]]);
  assert.deepEqual(normaliseOutline([[0, 0], [10, 0], [10, 0], [10, 10], [0, 10]]),
    [[0, 0], [10, 0], [10, 10], [0, 10]]);
  const once = normaliseOutline(sq('x', 0, 0).polygon);
  assert.deepEqual(normaliseOutline(once), once);
});

test('normaliseOutline: rejects bad and degenerate input', () => {
  assert.throws(() => normaliseOutline('nope'), TypeError);
  assert.throws(() => normaliseOutline([[0, 0], [1, 0]]), RangeError);
  assert.throws(() => normaliseOutline([[0, 0], [1, 0], [2, 0]]), RangeError);
  assert.throws(() => normaliseOutline([[0, 0], [NaN, 0], [1, 1]]), RangeError);
  assert.throws(() => normaliseOutline([[0, 0], ['1', 0], [1, 1]]), TypeError);
});

test('kindKey: canonical rotation and reversal, half-up rounding', () => {
  assert.equal(kindKey([90, 90, 90, 90]), '90-90-90-90');
  assert.equal(kindKey([270, 90]), '270-90');
  assert.equal(kindKey([90, 270]), '270-90');
  assert.equal(kindKey([90, 90, 180]), '180-90-90');
  assert.equal(kindKey([90, 180, 90]), '180-90-90');
  assert.equal(kindKey([180, 90, 90]), '180-90-90');
  assert.equal(kindKey([89.5, 90.5, 180]), '180-90-91');
  assert.equal(kindKey([89.49, 90.4]), '89-90');
  assert.throws(() => kindKey([]), TypeError);
});

test('one 2x2 block closes one corner of kind 90-90-90-90 and scores V(1)=30', () => {
  const t = cells(block(2, 2));
  assert.deepEqual(closedCorners(t), [{ x: H, y: H, kind: '90-90-90-90' }]);
  assert.deepEqual(bloomPotential(t), { P: 30, kinds: { '90-90-90-90': 1 } });
});

test('3x3 block is 55 in every order', () => {
  const base = cells(block(3, 3));
  assert.equal(P(base), 55);
  assert.equal(P([...base].reverse()), 55);
  for (let seed = 1; seed <= 25; seed++) assert.equal(P(shuffled(base, seed)), 55);
  assert.deepEqual(bloomPotential(base).kinds, { '90-90-90-90': 4 });
});

test('4x2 block is 50', () => {
  assert.equal(P(cells(block(4, 2))), 50);
});

test('opening sequence: deltas 0,0,0,0,40; last (3,0) instead gives 0', () => {
  const lays = [[1, 0], [2, 0], [0, 1], [2, 1], [1, 1]];
  let tiles = cells([[0, 0]]);
  let prev = P(tiles);
  const deltas = [];
  for (const [i, j] of lays) {
    tiles = [...tiles, sq(cell(i, j), i, j)];
    const now = P(tiles);
    deltas.push(now - prev);
    prev = now;
  }
  assert.deepEqual(deltas, [0, 0, 0, 0, 40]);

  const alt = cells([[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [3, 0]]);
  assert.equal(P(alt), 0);
});

test('imported 2x2 (B0=30) then add (2,0),(2,1) gives total 10 through bloomRule', () => {
  const imported = cells(block(2, 2));
  const B0 = bloomRule.open(imported);
  assert.equal(B0, 30);
  const after = [...imported, sq(cell(2, 0), 2, 0), sq(cell(2, 1), 2, 1)];
  const r = bloomRule.evaluate(after, B0);
  assert.equal(r.P, 40);
  assert.equal(r.total, 10);
  assert.deepEqual(r.kinds, { '90-90-90-90': 2 });
});

test('bloomRule.evaluate clamps at zero when potential falls below B0', () => {
  const full = cells(block(3, 3));
  const B0 = bloomRule.open(full);
  assert.equal(B0, 55);
  assert.deepEqual(bloomRule.evaluate(cells(block(2, 2)), B0), { total: 0, P: 30, kinds: { '90-90-90-90': 1 } });
  assert.throws(() => bloomRule.evaluate(full, 'x'), TypeError);
});

test('erase and replace: removing the centre drops to 0; replacing it restores 55', () => {
  const full = cells(block(3, 3));
  const erased = full.filter(t => t.id !== cell(1, 1));
  assert.equal(P(erased), 0);
  const replaced = [...erased, { id: 'replacement', polygon: sq('r', 1, 1).polygon }];
  assert.equal(P(replaced), 55);
  assert.equal(P(replaced.map(t => (t.id === 'replacement' ? { ...t, id: cell(1, 1) } : t))), 55);
});

test('invariant under rotation 37 degrees plus translation, and under mirror', () => {
  const base = cells(block(3, 3));
  const r = rotate(base, 37, 1000.25, -731.5);
  assert.equal(P(r), 55);
  assert.deepEqual(bloomPotential(r).kinds, bloomPotential(base).kinds);
  assert.equal(P(mirror(base)), 55);
  assert.deepEqual(bloomPotential(mirror([lTile(), sq('notch', 1, 1)])).kinds, { '270-90': 1 });
});

test('edge subdivisions (collinear midpoints) do not change the score', () => {
  const base = cells(block(3, 3));
  const sub = subdivide(base);
  assert.equal(sub[0].polygon.length, 8);
  assert.equal(P(sub), 55);
  assert.deepEqual(bloomPotential(sub).kinds, { '90-90-90-90': 4 });
});

test('T-junction: edge interior counts as 180, kind 180-90-90, scores V(1)=30', () => {
  const tiles = [
    sq('L1', 0, 0),
    sq('L2', 0, 1),
    { id: 'tall', polygon: [[H, -H], [3 * H, -H], [3 * H, 3 * H], [H, 3 * H]] },
  ];
  assert.deepEqual(closedCorners(tiles), [{ x: H, y: H, kind: '180-90-90' }]);
  assert.deepEqual(bloomPotential(tiles), { P: 30, kinds: { '180-90-90': 1 } });
});

test('partial-edge contact that is not a closed corner scores nothing', () => {
  // Tall tile whose edge passes a square's corner, but only one square meets it.
  const tiles = [
    sq('L1', 0, 0),
    { id: 'tall', polygon: [[H, -H], [3 * H, -H], [3 * H, 3 * H], [H, 3 * H]] },
  ];
  assert.deepEqual(closedCorners(tiles), []);
});

test('concave reflex corner closed by a two-tile pair (270 + 90) scores 30', () => {
  const tiles = [lTile(), sq('notch', 1, 1)];
  assert.deepEqual(closedCorners(tiles), [{ x: H, y: H, kind: '270-90' }]);
  assert.deepEqual(bloomPotential(tiles), { P: 30, kinds: { '270-90': 1 } });
  // Without the notch, the reflex corner is open.
  assert.equal(P([lTile()]), 0);
});

test('geometric near miss: 0.5 offset is not coincident, 0.1 offset is', () => {
  const offset = (dx) => {
    const t = cells(block(2, 2));
    t[3] = { id: t[3].id, polygon: t[3].polygon.map(([x, y]) => [x + dx, y]) };
    return t;
  };
  assert.equal(P(offset(0.5)), 0);
  assert.equal(P(offset(0.1)), 30);
  assert.equal(P(offset(-0.1)), 30);
});

test('gap between tiles never invents a closure', () => {
  const gapped = [sq('a', 0, 0), sq('b', 1, 0), sq('c', 0, 1), { id: 'd', polygon: sq('d', 1, 1).polygon.map(([x, y]) => [x + 0.5, y + 0.5]) }];
  assert.equal(P(gapped), 0);
});

test('duplicate tile (same geometry, new id) creates no overlap-closure', () => {
  const t = [...cells(block(2, 2)), { id: 'dup', polygon: sq('dup', 1, 1).polygon }];
  assert.equal(P(t), 0);
  assert.deepEqual(closedCorners(t), []);
});

test('components: sorted, live-only, absent ids excluded; islands are size 1-2', () => {
  const adj = {
    a: ['b', 'c'], b: ['a', 'c'], c: ['a', 'b', 'zz'],
    d: ['e'], e: ['d'],
    x: ['y'], y: ['x', 'z'], z: ['y'],
    ghost: ['a'],
  };
  const live = ['a', 'b', 'c', 'd', 'e', 'x', 'y', 'z', 'solo'];
  assert.deepEqual(components(adj, live), [['a', 'b', 'c'], ['d', 'e'], ['solo'], ['x', 'y', 'z']]);
  assert.deepEqual(islands(adj, live), [['d', 'e'], ['solo']]);
  assert.deepEqual(components(adj, ['a', 'b']), [['a', 'b']]);
});

test('allComplete: clique passes, path fails, empty is true', () => {
  const adj = { a: ['b', 'c'], b: ['a', 'c'], c: ['a', 'b'], x: ['y'], y: ['x', 'z'], z: ['y'] };
  assert.equal(allComplete(adj, ['a', 'b', 'c']), true);
  assert.equal(allComplete(adj, ['x', 'y']), true);
  assert.equal(allComplete(adj, ['x', 'y', 'z']), false);
  assert.equal(allComplete(adj, ['a', 'b', 'c', 'x', 'y', 'z']), false);
  assert.equal(allComplete(adj, []), true);
});

test('input errors: malformed tiles and graphs throw', () => {
  assert.throws(() => closedCorners({}), TypeError);
  assert.throws(() => closedCorners([{ polygon: sq('q', 0, 0).polygon }]), TypeError);
  assert.throws(() => closedCorners([{ id: 'x', polygon: 'nope' }]), TypeError);
  assert.throws(() => closedCorners([{ id: 'x', polygon: [[0, 0], [1, 0]] }]), RangeError);
  assert.throws(() => components(null, []), TypeError);
  assert.throws(() => components({}, 'a'), TypeError);
  assert.throws(() => allComplete({ a: 'b' }, ['a']), TypeError);
});
