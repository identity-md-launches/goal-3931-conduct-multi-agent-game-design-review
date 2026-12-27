// Offline browser demo of the author hook. Serve with `node examples/serve.mjs`.
// Only this demo reads performance.now and the DOM; the scorer never does.
// Board: a 6x4 grid of synthetic 50-unit squares (examples/fixtures.mjs).
import { createScorer, attachAuthorHook, MODE_MAP } from '../../scoring/index.mjs'
import { square, grid } from '../fixtures.mjs'

const $ = id => document.getElementById(id)
const W = 6, H = 4
const colours = '011200112201220011200112'   // fixed synthetic colour pattern for Shatter
const cueOptions = { muted: false, audioEnabled: false, calmCues: false,
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches }
$('reducedMotion').checked = cueOptions.reducedMotion
for (const key of ['calmCues', 'audioEnabled', 'muted', 'reducedMotion'])
  $(key).onchange = e => { cueOptions[key] = e.target.checked }

let scorer, hook, game, loads = 0, boards = 0, entries = 0
const entry = () => `e${++entries}`

// Game-side history: the author's own undo stack, mirrored to the hook.
function start() {
  scorer = createScorer({ pace: $('pace').value })
  hook = attachAuthorHook(scorer, { now: () => performance.now(), sessionId: `load-${++loads}-${Date.now()}`, cueOptions })
  open('opening')
}

function open(cause) {
  const mode = $('mode').value
  const shatter = mode === 'Shatter'
  const full = grid(W, H, `b${boards + 1}_`)
  // A calm reset keeps the same tile count: only this explicit call marks it a reset.
  const tiles = shatter ? full.tiles : cause === 'reset' ? game.tiles : []
  game = { mode, boardId: `board-${++boards}`, tiles, adjacency: full.adjacency, past: [], future: [] }
  game.entry = entry()
  show(hook.boardOpened({ boardId: game.boardId, historyEntryId: game.entry, mode, setIndex: 0,
    tiles, adjacency: shatter ? full.adjacency : undefined, cause }))
}

function colourOf(id) {
  const [x, y] = id.split('_').slice(-2).map(Number)
  return Number(colours[y * W + x])
}

// Same-colour connected group among live tiles (Shatter removal).
function group(id) {
  const live = new Set(game.tiles.map(t => t.id)), seen = new Set([id]), todo = [id]
  while (todo.length) for (const n of game.adjacency[todo.pop()])
    if (live.has(n) && !seen.has(n) && colourOf(n) === colourOf(id)) { seen.add(n); todo.push(n) }
  return [...seen]
}

function play(cause, nextTiles, removedIds) {
  const gate = hook.canAct()              // BEFORE mutating
  show(gate)
  if (!gate.ok) return
  hook.turnOpened({ cause })
  game.past.push({ tiles: game.tiles, entry: game.entry })
  game.future = []
  game.tiles = nextTiles                  // state assignment, then commit
  hook.commit(removedIds ? { tiles: game.tiles, removedIds } : { tiles: game.tiles })
  game.entry = entry()
  show(hook.turnFinished({ historyEntryId: game.entry }))
}

function cellClick(x, y) {
  if (game.mode === 'Shatter') return
  const at = game.tiles.find(t => t.id === `${x},${y}`)
  if (at) play('playerErase', game.tiles.filter(t => t !== at))
  else play(game.mode === 'Fill' ? 'playerTap' : 'playerLay', [...game.tiles, square(x, y)])
}

function tileClick(id) {
  if (game.mode !== 'Shatter') { const [x, y] = id.split(',').map(Number); return cellClick(x, y) }
  const ids = group(id)
  play('playerTap', game.tiles.filter(t => !ids.includes(t.id)), ids)
}

function step(direction) {
  const [from, to] = direction === 'undo' ? [game.past, game.future] : [game.future, game.past]
  if (!from.length) return
  const dest = from.pop()
  to.push({ tiles: game.tiles, entry: game.entry })
  game.tiles = dest.tiles
  game.entry = dest.entry
  show(hook.historyRestored({ direction, historyEntryId: dest.entry }))
}

const NS = 'http://www.w3.org/2000/svg'
function el(name, attrs, parent) {
  const node = document.createElementNS(NS, name)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  parent.append(node)
  return node
}

function draw(rings = []) {
  const svg = $('board')
  svg.replaceChildren()
  if (game.mode !== 'Shatter') for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    el('rect', { x: x * 50, y: y * 50, width: 50, height: 50, class: 'cell' }, svg).onclick = () => cellClick(x, y)
  for (const t of game.tiles) {
    const p = el('polygon', { points: t.polygon.map(q => q.join(',')).join(' '),
      class: `tile c${game.mode === 'Shatter' ? colourOf(t.id) : 0}` }, svg)
    p.onclick = () => tileClick(t.id)
  }
  for (const r of rings) el('rect', { x: 2, y: 2, width: 296, height: 196, class: r.motion ? 'ring fade' : 'ring' }, svg)
}

function show(reply) {
  const v = reply.view, p = v.pot
  const policy = MODE_MAP[v.mode] ?? {}
  const svg = $('board')
  const rings = []
  for (const c of reply.cues) {
    $('cues').prepend(`${c.channel}:${c.name} ${JSON.stringify(c.data)}\n`)
    if (c.name === 'slowRingFade' || c.name === 'staticOutline') rings.push(c)
    if (c.name === 'dashedIslands') svg.classList.add('dashed')
    if (c.name === 'cleanOutline' || c.name === 'bankText') { svg.classList.remove('dashed'); svg.classList.add('clean') }
    if (c.name === 'lowClock') svg.classList.add('low')
    if (c.name === 'settledBarFade' || c.name === 'settledBar') {
      $('bar').style.width = '100%'
      $('bar').className = c.motion ? 'fade' : ''
    }
  }
  if (reply.delta?.type === 'turnFinished' && !reply.cues.some(c => c.name === 'cleanOutline')) svg.classList.remove('clean')
  if (!p || p.expired || p.settled || p.ms >= 3000) svg.classList.remove('low')
  draw(rings)
  // Calm modes keep the score in a closed drawer: just a quiet line, no counters.
  $('status').textContent = p
    ? `bank ${p.bank}  held ${p.held}  clock ${p.ms === null ? 'off' : (p.ms / 1000).toFixed(1) + 's'}` +
      `${p.started ? '' : ' (starts on first tap)'}${p.expired ? '  — time is up; cleanup is free' : ''}` +
      `${p.settled ? '  — settled' : ''}${v.inputBlocked ? '  — paused' : ''}`
    : `${v.mode}: ${policy.scored ? `total ${v.total}` : 'unscored, untimed'}  tiles ${game.tiles.length}`
}

$('new').onclick = () => start()
$('mode').onchange = () => start()
$('pace').onchange = () => start()
$('reset').onclick = () => open('reset')
$('undo').onclick = () => step('undo')
$('redo').onclick = () => step('redo')
$('menu').onchange = e => show(e.target.checked ? hook.pause('menu') : hook.resume('menu'))
document.addEventListener('visibilitychange', () => show(document.hidden ? hook.pause('hidden') : hook.resume('hidden')))
// Ticks are transition-only: polling 4x a second never floods cues.
setInterval(() => { if (game?.mode === 'Shatter') show(hook.tick()) }, 250)
start()
