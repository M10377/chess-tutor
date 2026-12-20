import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Chess } from 'chess.js'
import type { EngineEval } from './engine.ts'
import { keyMoments, keyMomentSide } from './keyMoments.ts'
import { buildReview, type GameReview, type MoveLabel, type MoveReview } from './review.ts'

// Recorded depth-16 evals (see review.test.ts): labels come from these, never from a live engine.
const recorded = JSON.parse(readFileSync(new URL('./testdata/g1g2-evals-d16.json', import.meta.url), 'utf8')) as Record<
  'G1' | 'G2',
  { sans: string[]; evals: EngineEval[] }
>
const fixtureGames = JSON.parse(
  readFileSync(new URL('../../docs/benchmark/fixtures/fixtures.json', import.meta.url), 'utf8'),
) as { games: { id: string; pgn: string }[] }

function reviewFixture(id: 'G1' | 'G2'): GameReview {
  const c = new Chess()
  c.loadPgn(fixtureGames.games.find((g) => g.id === id)!.pgn)
  const moves = c.history({ verbose: true })
  assert.deepEqual(moves.map((m) => m.san), recorded[id].sans)
  const toSan = (ply: number, uci: string) =>
    new Chess(moves[ply].before).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
  return buildReview(moves, recorded[id].evals, toSan)
}

test('G1 as Black: 5...Bxd1 (blunder) then 4...g6 (inaccuracy)', () => {
  const km = keyMoments(reviewFixture('G1'), 'b')
  assert.deepEqual(
    km.map((m) => [m.ply, m.san, m.label, m.primary]),
    [
      [10, 'Bxd1', 'blunder', true],
      [8, 'g6', 'inaccuracy', false],
    ],
  )
  for (const m of km) assert.equal(m.color, 'b')
  assert.ok(km[1].lost > 10 && km[1].lost < 20, `4...g6 lost ${km[1].lost}`)
})

test('G1: the user is Black, so Black is the side whatever White did', () => {
  assert.deepEqual(keyMomentSide(reviewFixture('G1'), 'b'), { color: 'b', guessed: false })
  assert.deepEqual(keyMomentSide(reviewFixture('G1'), 'w'), { color: 'w', guessed: false })
})

// ---- Synthetic reviews --------------------------------------------------------------------------------------

/** A review of `plies` half-moves, all good, with the given moves overridden. keyMoments reads only `moves`. */
function synthetic(plies: number, errors: { ply: number; label: MoveLabel; lost: number; bestUci?: string }[]) {
  const moves: MoveReview[] = Array.from({ length: plies }, (_, i) => ({
    ply: i + 1,
    san: `m${i + 1}`,
    color: i % 2 === 0 ? 'w' : 'b',
    label: 'good',
    accuracy: 90,
    winBefore: 50,
    winAfter: 48,
    bestUci: 'a2a3',
  }))
  for (const e of errors) {
    const m = moves[e.ply - 1]
    m.label = e.label
    m.winAfter = m.winBefore - e.lost
    if ('bestUci' in e) m.bestUci = e.bestUci
  }
  return { evals: [], moves, accuracy: { w: 0, b: 0 }, counts: {} } as unknown as GameReview
}

// Six Black errors, on even plies.
const sixBlack = [
  { ply: 2, label: 'mistake', lost: 21 },
  { ply: 4, label: 'blunder', lost: 40 },
  { ply: 6, label: 'inaccuracy', lost: 15 },
  { ply: 8, label: 'miss', lost: 12 },
  { ply: 10, label: 'mistake', lost: 25 },
  { ply: 12, label: 'inaccuracy', lost: 18 },
] as const

test('cap: 3 moments under 40 full moves, 5 from 40', () => {
  // 79 plies = 40 full moves (the last one White's only), 78 plies = 39.
  assert.equal(keyMoments(synthetic(78, [...sixBlack]), 'b').length, 3)
  assert.equal(keyMoments(synthetic(79, [...sixBlack]), 'b').length, 5)
  assert.equal(keyMoments(synthetic(80, [...sixBlack]), 'b').length, 5)
})

test('order: primary first, then more lost, then earlier; good moves, the other side and no-best-move are out', () => {
  const r = synthetic(80, [
    ...sixBlack,
    { ply: 14, label: 'mistake', lost: 25 }, // same loss as ply 10: the earlier one comes first
    { ply: 16, label: 'blunder', lost: 60, bestUci: undefined }, // no best move to show: not a candidate
    { ply: 3, label: 'blunder', lost: 50 }, // White's
  ])
  assert.deepEqual(
    keyMoments(r, 'b').map((m) => [m.ply, m.label, m.primary]),
    [
      [4, 'blunder', true],
      [10, 'mistake', true],
      [14, 'mistake', true],
      [2, 'mistake', true],
      [8, 'miss', true],
    ],
  )
  assert.deepEqual(keyMoments(r, 'w').map((m) => m.ply), [3])
  assert.equal(keyMoments(synthetic(80, [...sixBlack]), 'b')[4].label, 'inaccuracy', 'inaccuracies fill the cap')
})

test('side guess when the user is unknown: more candidates, then more lost, then White', () => {
  // Black has two candidates, White one bigger one.
  const moreB = synthetic(20, [
    { ply: 1, label: 'blunder', lost: 60 },
    { ply: 2, label: 'inaccuracy', lost: 11 },
    { ply: 4, label: 'inaccuracy', lost: 11 },
  ])
  assert.deepEqual(keyMomentSide(moreB, null), { color: 'b', guessed: true })
  // One each: the larger total lost wins.
  const lostW = synthetic(20, [
    { ply: 1, label: 'mistake', lost: 25 },
    { ply: 2, label: 'mistake', lost: 21 },
  ])
  assert.deepEqual(keyMomentSide(lostW, null), { color: 'w', guessed: true })
  const lostB = synthetic(20, [
    { ply: 1, label: 'mistake', lost: 21 },
    { ply: 2, label: 'mistake', lost: 25 },
  ])
  assert.deepEqual(keyMomentSide(lostB, null), { color: 'b', guessed: true })
  // Equal on both: White.
  const tie = synthetic(20, [
    { ply: 1, label: 'mistake', lost: 21 },
    { ply: 2, label: 'mistake', lost: 21 },
  ])
  assert.deepEqual(keyMomentSide(tie, null), { color: 'w', guessed: true })
  assert.deepEqual(keyMomentSide(synthetic(20, []), null), { color: 'w', guessed: true })
})
