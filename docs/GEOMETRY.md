# Geometry and bloom scoring (scoring/geometry.mjs, scoring/bloom.mjs)

Zero-dependency ESM for the tiling scorer. No network, no runtime dependencies, Node built-ins only.
Tests: `node --test test/scoring/geometry.test.mjs` (offline, 21 tests).

## Provenance

This component implements the repaired Latch & Pot default. Its inputs are the brief's pinned
contract, tolerances, V table and fixtures. The `e02-default-spec/default` and
`e02-design-checks/calm` artifacts the brief cites are not present in this checkout (the repository
has one commit and no `artifacts/` tree at the time of writing), so they were not consulted. If they
later differ from the numbers below, the numbers here are the ones pinned by the brief and the tests.

## Input contract

- `tile = {id, polygon}`. `id` is any non-undefined value. `polygon` is an array of `[x, y]` in world
  board units. Winding (CW or CCW) and a repeated closing point are both accepted.
- Adjacency is a record `{ [id: string]: string[] }` supplied by the game. Live IDs are a string array.

Errors: wrong container or point shape throws `TypeError`. Non-finite coordinates, fewer than 3 corners
after cleanup, zero-area outlines, and degenerate tiles throw `RangeError`. Non-string live IDs throw
`TypeError`. Duplicate tile IDs are not rejected; overlap rejection covers their geometry.
Self-intersecting polygons are not detected.

## Tolerances (all in board units or degrees)

| Constant | Value | Meaning |
|---|---|---|
| `COINCIDENCE_TOL` | 0.3 | Points closer than this coincide (single-linkage clustering). |
| `STRAIGHT_TOL_DEG` | 0.5 | Vertex with unsigned angle 180 ± 0.5 is deleted. |
| `CORNER_TOL_DEG` | 1.5 | Closure sector sum must be 360 ± 1.5. Each consecutive gap or overlap must also be within 1.5. |

Tile area in the fixtures is 2600 (side √2600 ≈ 50.99). Tolerance is therefore about 0.6% of a side.

## Algorithm

1. `normaliseOutline` merges points within 0.3 (including a closing repeat), deletes straight vertices
   until stable, orients CCW, and starts at the lowest (x, then y) corner.
2. Vertex clusters: all outline vertices are single-linkage clustered within 0.3 (grid hashed).
   Components do not depend on input order. Each cluster's representative is the centroid of its members,
   summed in sorted order.
3. For each representative point `p` and each tile:
   - If a tile vertex is within 0.3 of `p`, the tile contributes that vertex's interior wedge (CCW from
     `w−v` to `u−v`). This is a *vertex sector*.
   - Otherwise, if `p` lies strictly inside one of the tile's edges (more than 0.3 from both ends and
     within 0.3 of the segment), the tile contributes a 180° half-plane on its interior side. This is an
     *edge sector*, counted as 180.
4. A point is a **closed corner** when it has at least one vertex sector, the sorted sectors sum to
   360 ± 1.5, and every consecutive gap or overlap is within ±1.5. Gaps therefore never close, and
   overlapping sectors (duplicate tiles) never close.
   Concave and reflex corners work naturally (a 270° wedge plus a 90° wedge closes). Two-tile concave
   closures are included.

## Kind

`kindKey(angles)`: sector angles in spatial (CCW-sorted) order, each rounded half-up to an integer
degree with `floor(a + 0.5)`. The kind is the lexicographically smallest hyphen-joined string over all
rotations and the reversal. Examples:

- `[90,90,90,90]` → `90-90-90-90`
- `[270,90]` → `270-90`
- T-junction `[90,90,180]` → `180-90-90`

Tile identity and prototype are not part of the kind.

## Bloom potential

`P = Σ_k V(count_k)` over closed-corner kinds, with `V = [0, 30, 40, 50, 55, 60, 65]` and flat after 6.
`bloomPotential(tiles)` returns `{P, kinds}`, where `kinds` maps kind → count with sorted keys.

`bloomRule` (scoring/bloom.mjs):

- `open(tiles)` returns `B0 = P`.
- `evaluate(tiles, B0)` returns `{total: max(0, P − B0), P, kinds}`. `B0` must be a finite number.

No time, ledger, joint or per-tap bonus.

Reference values (fixtures use centres at `(i·S, j·S)`, side `S = √2600`):

| Board | P |
|---|---|
| 2×2 | 30 |
| 3×3 | 55 (any order) |
| 4×2 | 50 |
| Opening + lays (1,0),(2,0),(0,1),(2,1),(1,1) | deltas 0,0,0,0,40 |
| Same, last lay (3,0) instead of (1,1) | 0 |
| Imported 2×2 (B0 = 30) + (2,0),(2,1) | 40, total 10 |

## Components

- `components(adjacency, liveIds)`: connected components over live IDs only. Absent IDs and
  non-live neighbours are excluded. Adjacency is treated as undirected. Each component is sorted, and
  the list is sorted by smallest member. Live IDs with no adjacency entry are singletons.
- `islands(adjacency, liveIds)`: components of size 1–2.
- `allComplete(adjacency, liveIds)`: true when every component is a clique. An empty live set is true.

## Verified by tests

- Erase and replace (3×3 minus centre → 0, replacing it → 55).
- Permutation invariance (reversed and 25 deterministic shuffles).
- Rotation by 37° plus translation, and mirror.
- Edge subdivision with collinear midpoints.
- Open corners, T-junctions (180-90-90), reflex corners (270-90), near misses (0.5 offset → 0; 0.1 → closes).
- Gaps and duplicate tiles do not invent closures.
- Clique versus path, absent IDs, islands, and error paths.

## Known limits

- Single-linkage clustering can chain vertices more than 0.3 apart; membership is then tested against
  the centroid. This only matters for pathological clusters.
- Angles are computed from tile-own vertices, so position error (≤ 0.3) does not change sector sizes.
  Gap tolerance is ±1.5°.
