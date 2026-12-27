// Synthetic demo fixtures. They are NOT a reconstruction of the live game at
// https://planes-cc01.imd.site/ and NOT evidence of human play: just unit squares
// (50 board units) laid in world coordinates so the examples and tests run offline.

/** One axis-aligned 50x50 square at grid cell (x, y). */
export function square(x, y, id = `${x},${y}`) {
  const a = 50 * x, b = 50 * y
  return { id, polygon: [[a, b], [a + 50, b], [a + 50, b + 50], [a, b + 50]] }
}

/** 3x2 block: two closed four-square corners (bloom P = 40). */
export const block = [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [1, 1]].map(([x, y]) => square(x, y))
/** Imported 2x2 opening: one closed corner already present (B0 = 30). */
export const imported = [block[0], block[1], block[3], block[5]]
/** Same tile count as `block`, different layout (a 6x1 row): no closed corner. */
export const row = Array.from({ length: 6 }, (_, i) => square(i, 3, `r${i}`))

/** Ten squares in a line with a stable path adjacency, for Shatter. */
export const line = Array.from({ length: 10 }, (_, i) => square(i, 0, String(i)))
export const path = Object.fromEntries(line.map(({ id }, i) =>
  [id, [i - 1, i + 1].filter(j => j >= 0 && j < 10).map(String)]))

/** w x h grid of squares with 4-neighbour adjacency (browser Shatter demo). */
export function grid(w, h, prefix = 'g') {
  const tiles = [], adjacency = {}
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const id = `${prefix}${x}_${y}`
    tiles.push(square(x, y, id))
    adjacency[id] = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]
      .filter(([i, j]) => i >= 0 && j >= 0 && i < w && j < h).map(([i, j]) => `${prefix}${i}_${j}`)
  }
  return { tiles, adjacency }
}
