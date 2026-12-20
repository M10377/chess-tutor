import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Chess } from 'chess.js'
import { supportedMoves } from './coach/check.ts'
import { positionInput } from './coach/position.ts'
import type { EngineEval } from './engine.ts'
import { whiteCp, winPercent } from './review.ts'
import {
  CHECK_DEPTH,
  initialRetry,
  judgeEval,
  judgeKnown,
  outcome,
  recordOutcome,
  refutationText,
  retryReducer,
  TOLERANCE,
  type RetryAction,
  type RetryState,
} from './retry.ts'
import type { Puzzle } from './store.ts'

// Recorded depth-16 evals (see review.test.ts): never a live engine, whose labels drift with its hash history.
const recorded = JSON.parse(readFileSync(new URL('./testdata/g1g2-evals-d16.json', import.meta.url), 'utf8')) as Record<
  'G1' | 'G2',
  { sans: string[]; evals: EngineEval[] }
>

/** FEN before and after ply `ply` (1-based) of a recorded game. */
function around(id: 'G1' | 'G2', ply: number) {
  const c = new Chess()
  for (const s of recorded[id].sans.slice(0, ply - 1)) c.move(s)
  const before = c.fen()
  const move = c.move(recorded[id].sans[ply - 1])
  return { before, after: c.fen(), san: move.san, uci: move.from + move.to + (move.promotion ?? '') }
}

test('constants moved from Puzzles.tsx keep their values', () => {
  assert.equal(TOLERANCE, 4)
  assert.equal(CHECK_DEPTH, 14)
})

test('refutationText: G1 5...Bxd1 names the whole mating line', () => {
  const { after, san } = around('G1', 10)
  assert.equal(san, 'Bxd1')
  const text = refutationText({ san, fenAfter: after, reply: recorded.G1.evals[10], moverColor: 'b' })
  assert.equal(text, 'After Bxd1, White has Bxf7+ Ke7 Nd5#: a forced mate')
})

test('refutationText: G1 4...g6 gives four reply moves and an eval-only consequence, all supported', () => {
  const { before, after, san } = around('G1', 8)
  const reply = recorded.G1.evals[8]
  const text = refutationText({ san, fenAfter: after, reply, moverColor: 'b' })
  assert.equal(text, 'After g6, White has Nxe5 dxe5 Qxg4 Nc6: that leaves White about 2.2 pawns ahead')
  const input = positionInput({ fen: before, lines: [recorded.G1.evals[7]], played: { san, fenAfter: after, reply } })
  const check = supportedMoves(input, text)
  assert.ok(check.sanMentioned >= 4, `named ${check.sanMentioned} moves`)
  assert.deepEqual(check.unsupportedSan, [])
})

test('refutationText: a White move, scored from the eval only', () => {
  // G2 7.dxe5: the reply line comes from evals[7], Black to move.
  const { before, after, san } = around('G2', 7)
  const reply = recorded.G2.evals[7]
  const text = refutationText({ san, fenAfter: after, reply, moverColor: 'w' })
  assert.match(text, /^After dxe5, Black has (\S+ ){3}\S+: that leaves White about 0\.9 pawns ahead$/)
  const input = positionInput({ fen: before, lines: [recorded.G2.evals[6]], played: { san, fenAfter: after, reply } })
  assert.deepEqual(supportedMoves(input, text).unsupportedSan, [])
})

test('refutationText: a level position and a game that is over', () => {
  const { after, san } = around('G1', 1)
  assert.equal(
    refutationText({ san, fenAfter: after, reply: { cp: -12, bestMove: 'e7e5', pv: ['e7e5'], depth: 16 }, moverColor: 'w' }),
    'After e4, Black has e5: that leaves the position about level',
  )
  const mated = around('G1', 13)
  assert.equal(
    refutationText({ san: mated.san, fenAfter: mated.after, reply: recorded.G1.evals[13], moverColor: 'w' }),
    'After Nd5#, the game is over',
  )
})

test('judgeKnown: best, tolerated, played, unknown', () => {
  const { before } = around('G1', 8)
  // Black to move before 4...g6; lines White-relative as the engine returns them.
  const lines: EngineEval[] = [
    { cp: 56, bestMove: 'g8f6', pv: ['g8f6', 'h2h3'], depth: 16 },
    { cp: 70, bestMove: 'b8c6', pv: ['b8c6', 'h2h3'], depth: 16 }, // within 4 win-% of the best
    { cp: 180, bestMove: 'h7h6', pv: ['h7h6', 'f3e5'], depth: 16 }, // far worse
  ]
  assert.ok(before.includes(' b '))
  const bestWin = winPercent(-whiteCp(lines[0]))
  const second = winPercent(-whiteCp(lines[1]))
  assert.ok(bestWin - second < TOLERANCE && bestWin - second > 0, `second line ${bestWin - second} below the best`)
  const ctx = { bestUci: 'g8f6', playedUci: 'g7g6', lines, moverColor: 'b' as const, bestWin }
  assert.equal(judgeKnown('g8f6', ctx), 'best')
  assert.equal(judgeKnown('b8c6', ctx), 'tolerated')
  assert.equal(judgeKnown('g7g6', ctx), 'played')
  assert.equal(judgeKnown('h7h6', ctx), 'unknown') // a cached line, but outside the tolerance
  assert.equal(judgeKnown('a7a6', ctx), 'unknown') // not in any line
  // Same tolerance from White's side.
  const w = [
    { cp: 100, bestMove: 'e2e4', pv: ['e2e4'], depth: 16 },
    { cp: 85, bestMove: 'd2d4', pv: ['d2d4'], depth: 16 },
  ]
  const ctxW = { bestUci: 'e2e4', playedUci: 'a2a3', lines: w, moverColor: 'w' as const, bestWin: winPercent(100) }
  assert.equal(judgeKnown('d2d4', ctxW), 'tolerated')
  assert.equal(judgeKnown('a2a3', ctxW), 'played')
})

test('judgeEval: the Puzzles formula', () => {
  const e = (cp: number): EngineEval => ({ cp, bestMove: 'e2e4', pv: ['e2e4'], depth: 14 })
  const open = { finished: false, mateDelivered: false }
  const bestWin = winPercent(200)
  assert.equal(judgeEval(e(200), 'w', bestWin, open), true)
  assert.equal(judgeEval(e(160), 'w', bestWin, open), true) // within 4
  assert.equal(judgeEval(e(100), 'w', bestWin, open), false)
  assert.equal(judgeEval(e(-200), 'b', bestWin, open), true) // Black's point of view
  assert.equal(judgeEval(e(200), 'b', bestWin, open), false)
  const over: EngineEval = { bestMove: '', pv: [], depth: 0 }
  assert.equal(judgeEval(over, 'w', 99, { finished: true, mateDelivered: true }), true)
  assert.equal(judgeEval(over, 'w', 60, { finished: true, mateDelivered: false }), false) // stalemate = 50
  assert.equal(judgeEval(over, 'w', 54, { finished: true, mateDelivered: false }), true)
})

const run = (...actions: RetryAction[]): RetryState => actions.reduce(retryReducer, initialRetry)
const right = { type: 'judged', correct: true, message: 'Correct!' } as const
const wrong = { type: 'judged', correct: false, message: 'Not it.' } as const

test('reducer: a clean solve', () => {
  const s = run({ type: 'checking' }, right)
  assert.deepEqual(s, { status: 'correct', hintLevel: 0, attempts: 1, message: 'Correct!' })
  assert.equal(outcome(s), 'clean')
})

test('reducer: wrong, try again, solve = helped', () => {
  const w = run({ type: 'checking' }, wrong)
  assert.equal(w.status, 'wrong')
  assert.equal(w.message, 'Not it.')
  const s = run({ type: 'checking' }, wrong, { type: 'tryAgain' }, right)
  assert.equal(s.status, 'correct')
  assert.equal(s.attempts, 2)
  assert.equal(outcome(s), 'helped')
})

test('reducer: hint then solve = helped; hint level stops at 3', () => {
  const s = run({ type: 'hint' }, right)
  assert.equal(s.hintLevel, 1)
  assert.equal(s.attempts, 1)
  assert.equal(outcome(s), 'helped')
  const h = run({ type: 'hint' }, { type: 'hint' }, { type: 'hint' }, { type: 'hint' }, { type: 'hint' })
  assert.equal(h.hintLevel, 3)
})

test('reducer: reveal = helped, and a reveal is final', () => {
  const s = run({ type: 'reveal', message: 'The answer was dxe5.' })
  assert.equal(s.status, 'revealed')
  assert.equal(s.message, 'The answer was dxe5.')
  assert.equal(outcome(s), 'helped')
  // A move played after the reveal does not turn it into a clean solve.
  assert.equal(outcome(run({ type: 'reveal', message: '' }, right, { type: 'tryAgain' }, right)), 'helped')
})

test('reducer: judged moves are ignored once solved', () => {
  const s = run(right, wrong)
  assert.equal(s.status, 'correct')
  assert.equal(outcome(s), 'clean')
})

const puzzle = (id: string, box: number): Puzzle => ({
  id,
  gameKey: 'g',
  fen: '8/8/8/8/8/8/8/8 w - - 0 1',
  color: 'w',
  bestUci: 'e2e4',
  bestSan: 'e4',
  playedSan: 'a3',
  label: 'mistake',
  bestWin: 60,
  moveNumber: 1,
  opponent: 'x',
  date: null,
  box,
  due: 0,
  attempts: 0,
  solved: 0,
})

test('recordOutcome: clean moves a new puzzle to box 1, helped to box 0, missing id changes nothing', () => {
  const now = 1_000_000
  const list = [puzzle('a', 0), puzzle('b', 2)]
  const clean = recordOutcome(list, 'a', 'clean', now)
  assert.equal(clean[0].box, 1)
  assert.equal(clean[0].due, now + 86400000)
  assert.equal(clean[0].solved, 1)
  assert.deepEqual(clean[1], list[1])
  const helped = recordOutcome(list, 'b', 'helped', now)
  assert.equal(helped[1].box, 0)
  assert.equal(helped[1].due, now + 10 * 60 * 1000)
  assert.equal(helped[1].solved, 0)
  assert.equal(helped[1].attempts, 1)
  assert.equal(recordOutcome(list, 'nope', 'clean', now), list)
})
