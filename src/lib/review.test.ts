import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Chess } from 'chess.js'
import type { EngineEval } from './engine.ts'
import { buildReview, formatEval, HOPELESS_WIN, labelFor, moveAccuracy, winPercent } from './review.ts'

test('winPercent is 50 at equality and symmetric', () => {
  assert.equal(winPercent(0), 50)
  assert.ok(Math.abs(winPercent(300) + winPercent(-300) - 100) < 1e-9)
  assert.ok(winPercent(10000) > 97)
})

test('moveAccuracy is ~100 with no drop and falls with bigger drops', () => {
  assert.ok(moveAccuracy(60, 60) > 99.9)
  assert.ok(moveAccuracy(60, 30) < moveAccuracy(60, 50))
  assert.equal(moveAccuracy(30, 60), moveAccuracy(30, 30))
})

test('labelFor thresholds', () => {
  assert.equal(labelFor(35, false), 'blunder')
  assert.equal(labelFor(25, false), 'mistake')
  assert.equal(labelFor(12, false), 'inaccuracy')
  assert.equal(labelFor(5, false), 'good')
  assert.equal(labelFor(50, true), 'best')
})

test('formatEval', () => {
  assert.equal(formatEval({ cp: 134, bestMove: '', pv: [], depth: 1 }), '+1.3')
  assert.equal(formatEval({ mate: -2, bestMove: '', pv: [], depth: 1 }), '-M2')
})

test('buildReview flags a blunder and credits a best move, from each side', () => {
  const mv = (color: 'w' | 'b', from: string, to: string, san: string) => ({ color, from, to, san }) as never
  const moves = [mv('w', 'e2', 'e4', 'e4'), mv('b', 'f7', 'f6', 'f6'), mv('w', 'd1', 'h5', 'Qh5+')]
  const evals = [
    { cp: 30, bestMove: 'e2e4', pv: [], depth: 14 },
    { cp: 30, bestMove: 'e7e5', pv: [], depth: 14 },
    { cp: 600, bestMove: 'd1h5', pv: [], depth: 14 }, // Black's f6 dropped a lot
    { cp: 600, bestMove: 'g7g6', pv: [], depth: 14 },
  ]
  const r = buildReview(moves, evals, (_p, uci) => (uci === 'e7e5' ? 'e5' : undefined))
  assert.equal(r.moves[0].label, 'best')
  assert.equal(r.moves[1].label, 'blunder')
  assert.equal(r.moves[1].bestSan, 'e5')
  assert.equal(r.moves[2].label, 'best')
  assert.equal(r.counts.b.blunder, 1)
  assert.ok(r.accuracy.w > 99 && r.accuracy.b < 50)
})

test('final checkmate position counts as mate for the mover', () => {
  const moves = [{ color: 'w', from: 'h5', to: 'f7', san: 'Qxf7#' } as never]
  const evals = [
    { mate: 1, bestMove: 'h5f7', pv: [], depth: 14 },
    { bestMove: '', pv: [], depth: 0 },
  ]
  const r = buildReview(moves, evals, () => undefined)
  assert.equal(r.evals[1].mate, 1)
  assert.equal(r.moves[0].label, 'best')
})

test('cleanPgn strips clocks and keeps key headers', async () => {
  const { cleanPgn } = await import('./pgn.ts')
  const pgn = `[Event "Live Chess"]\n[Site "Chess.com"]\n[White "A"]\n[Black "B"]\n\n1. e4 {[%clk 0:09:58.1]} 1... e5 {[%clk 0:09:57]} 2. Nf3 1-0`
  assert.equal(cleanPgn(pgn), '[Event "Live Chess"]\n[White "A"]\n[Black "B"]\n\n1. e4 e5 2. Nf3 1-0')
})

// Recorded depth-16 evals of benchmark games G1 and G2 (White's view, the shape the app's engine returns), made the way
// docs/benchmark/tools/verify-fixtures.mjs does. Labels near a threshold move with the engine's hash history, so
// these tests use recorded evals, never a live engine.
type Recorded = { sans: string[]; evals: EngineEval[] }
const recorded = JSON.parse(readFileSync(new URL('./testdata/g1g2-evals-d16.json', import.meta.url), 'utf8')) as Record<
  'G1' | 'G2',
  Recorded
>
const fixtureGames = JSON.parse(
  readFileSync(new URL('../../docs/benchmark/fixtures/fixtures.json', import.meta.url), 'utf8'),
) as { games: { id: string; pgn: string }[] }

function reviewFixture(id: 'G1' | 'G2') {
  const c = new Chess()
  c.loadPgn(fixtureGames.games.find((g) => g.id === id)!.pgn)
  const moves = c.history({ verbose: true })
  const { sans, evals } = recorded[id]
  assert.deepEqual(moves.map((m) => m.san), sans, `${id} moves match the recorded evals`)
  const toSan = (ply: number, uci: string) => {
    try {
      return new Chess(moves[ply].before).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
    } catch {
      return undefined
    }
  }
  return { moves, review: buildReview(moves, evals, toSan) }
}

/** The label the rule before T-1 gave: win-% lost only. */
const oldLabel = (m: { winBefore: number; winAfter: number; bestUci?: string }) =>
  labelFor(m.winBefore - m.winAfter, m.bestUci === undefined)

test('G1: 5...Bxd1 allows mate and is a blunder; every other move keeps its label', () => {
  const { review } = reviewFixture('G1')
  const bxd1 = review.moves[9]
  assert.equal(bxd1.ply, 10)
  assert.equal(bxd1.san, 'Bxd1')
  assert.equal(bxd1.label, 'blunder')
  assert.equal(bxd1.bestSan, 'dxe5')
  assert.equal(oldLabel(bxd1), 'mistake', 'the old rule called it a mistake')
  for (const m of review.moves) if (m.ply !== 10) assert.equal(m.label, oldLabel(m), `G1 ply ${m.ply} ${m.san}`)
  assert.equal(review.counts.b.blunder, 1)
  assert.equal(review.counts.b.mistake, 0)
  assert.equal(review.counts.w.miss + review.counts.b.miss, 0)
})

test('G2: every label is unchanged, including 15...Nxd7 (allows mate from a lost position)', () => {
  const { review } = reviewFixture('G2')
  const nxd7 = review.moves[29]
  assert.equal(nxd7.san, 'Nxd7')
  assert.ok(nxd7.winBefore < HOPELESS_WIN, 'Black was already lost before 15...Nxd7')
  for (const m of review.moves) assert.equal(m.label, oldLabel(m), `G2 ply ${m.ply} ${m.san}`)
})

/**
 * One position for the mover: `prev` before the opponent's last move, `before` and `after` around the mover's move.
 * Evals are given from the mover's point of view and flipped for Black, so each case runs for both colours.
 */
type View = { cp?: number; mate?: number }
function labelAt(color: 'w' | 'b', prev: View, before: View, after: View) {
  const s = color === 'w' ? 1 : -1
  const ev = (v: View): EngineEval => ({
    cp: v.cp === undefined ? undefined : s * v.cp,
    mate: v.mate === undefined ? undefined : s * v.mate,
    bestMove: 'a1a2',
    pv: ['a1a2'],
    depth: 16,
  })
  const other = color === 'w' ? 'b' : 'w'
  const moves = [
    { color: other, from: 'h7', to: 'h6', san: 'h6' },
    { color, from: 'b1', to: 'b2', san: 'Rb2' },
  ] as never[]
  const r = buildReview(moves, [ev(prev), ev(before), ev(after)], () => 'Ra2')
  return { move: r.moves[1], counts: r.counts[color] }
}

for (const color of ['w', 'b'] as const) {
  test(`constructed label cases (${color === 'w' ? 'White' : 'Black'} to move)`, () => {
    // c1: level game, the opponent's move hands the mover mate in 2, the mover plays on at +0.5
    const c1 = labelAt(color, { cp: 0 }, { mate: 2 }, { cp: 50 })
    assert.equal(c1.move.label, 'miss')
    assert.equal(c1.counts.miss, 1)
    assert.equal(c1.counts.blunder, 0)
    // c2: already winning at +9, mate in 2 available, the mover keeps +8: the chance is gone, the game is not
    assert.equal(labelAt(color, { cp: 900 }, { mate: 2 }, { cp: 800 }).move.label, 'miss')
    // c3: level game, +6 available, the mover keeps only +0.5
    assert.equal(labelAt(color, { cp: 0 }, { cp: 600 }, { cp: 50 }).move.label, 'miss')
    // c4: same chance, but the move leaves -6: worse than before the chance arose, so it is an ordinary blunder
    assert.equal(labelAt(color, { cp: 0 }, { cp: 600 }, { cp: -600 }).move.label, 'blunder')
    // c5: same chance, the mover keeps +3, more than half of the gain: an inaccuracy, not a miss
    assert.equal(labelAt(color, { cp: 0 }, { cp: 600 }, { cp: 300 }).move.label, 'inaccuracy')
    // c6: already facing mate in 5, the move allows mate in 2: not relabelled as a blunder
    const c6 = labelAt(color, { mate: -5 }, { mate: -5 }, { mate: -2 })
    assert.equal(c6.move.label, labelFor(c6.move.winBefore - c6.move.winAfter, false))
    assert.notEqual(c6.move.label, 'blunder')
    // c7: allows mate from -5, below the hopeless floor: keeps its ordinary label
    const c7 = labelAt(color, { cp: -500 }, { cp: -500 }, { mate: -3 })
    assert.ok(c7.move.winBefore < HOPELESS_WIN)
    assert.equal(c7.move.label, 'inaccuracy')
    // and the same allowed mate from a level position is a blunder
    assert.equal(labelAt(color, { cp: 0 }, { cp: 0 }, { mate: -3 }).move.label, 'blunder')
  })
}
