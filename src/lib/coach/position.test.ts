import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Chess } from 'chess.js'
import { coach } from './index.ts'
import { levelFromElo, positionInput } from './position.ts'
import type { EngineEval } from '../uci.ts'

// Recorded depth-16 evals (White's point of view), so the test never depends on a live engine.
const recorded = JSON.parse(readFileSync(new URL('../testdata/g1g2-evals-d16.json', import.meta.url), 'utf8')) as Record<
  string,
  { sans: string[]; evals: EngineEval[] }
>

function fensOf(sans: string[]): string[] {
  const c = new Chess()
  const fens = [c.fen()]
  for (const s of sans) {
    c.move(s)
    fens.push(c.fen())
  }
  return fens
}

test('G1 5...Bxd1: the in-app path explains the allowed mate and hints at the pawn capture', () => {
  const { sans, evals } = recorded.G1
  const fens = fensOf(sans)
  assert.equal(sans[9], 'Bxd1')
  const input = positionInput({
    fen: fens[9],
    lines: [evals[9]],
    played: { san: 'Bxd1', fenAfter: fens[10], reply: evals[10] },
  })
  const out = coach(input)
  assert.ok(
    out.explanation.normal.startsWith('Bxd1 is a serious mistake: it allows a forced checkmate, Bxd1 Bxf7+ Ke7 Nd5#.'),
    out.explanation.normal,
  )
  assert.ok(out.explanation.normal.includes('Better is dxe5 (-2.23 pawns for you)'), out.explanation.normal)
  assert.equal(out.hints[0], "Something of your opponent's is loose. Count attackers and defenders.")
  assert.ok(!out.hints[0].includes('pawn') && !out.hints[0].includes('e5'))
  assert.equal(out.hints[1], 'Use your pawn.')
  assert.ok(out.hints[2].startsWith('The move is dxe5'), out.hints[2])
})

test('positionInput turns scores to the mover\'s view and formats them like the benchmark', () => {
  const { sans, evals } = recorded.G1
  const fens = fensOf(sans)
  const input = positionInput({
    fen: fens[9],
    lines: [evals[9]],
    played: { san: 'Bxd1', fenAfter: fens[10], reply: evals[10] },
  })
  // Black to move, +2.23 for White: -2.23 for Black.
  assert.equal(input.lines[0].eval, '-2.23 pawns')
  assert.equal(input.lines[0].evalCp, -223)
  assert.deepEqual(input.lines[0].line.slice(0, 2), ['dxe5', 'Qxg4'])
  assert.equal(input.level, 'improver')
  // The reply is White's mate, seen from White's side.
  assert.deepEqual(input.proposed, {
    san: 'Bxd1',
    legal: true,
    fenAfter: fens[10],
    opponentBest: { line: ['Bxf7+', 'Ke7', 'Nd5#'], eval: 'mate in 2', evalCp: 10000 },
  })
  // White to move at index 8, White mated from Black's view at index 11 (Black to move, gets mated).
  assert.equal(positionInput({ fen: fens[8], lines: [evals[8]] }).lines[0].eval, '+2.24 pawns')
  const mated = positionInput({ fen: fens[11], lines: [evals[11]] }).lines[0]
  assert.equal(mated.eval, 'gets mated in 1')
  assert.equal(mated.evalCp, -10000)
})

test('positionInput stops the SAN line at the first illegal move', () => {
  const fen = new Chess().fen()
  const input = positionInput({ fen, lines: [{ cp: 30, bestMove: 'e2e4', pv: ['e2e4', 'e7e5', 'e1e3', 'g8f6'], depth: 10 }] })
  assert.deepEqual(input.lines[0].line, ['e4', 'e5'])
  assert.equal(input.lines[0].eval, '+0.30 pawns')
})

test('levelFromElo: below 900 beginner, 1700 and above club, otherwise or unknown improver', () => {
  assert.equal(levelFromElo('850'), 'beginner')
  assert.equal(levelFromElo('899'), 'beginner')
  assert.equal(levelFromElo('900'), 'improver')
  assert.equal(levelFromElo('1699'), 'improver')
  assert.equal(levelFromElo('1700'), 'club')
  assert.equal(levelFromElo('2100'), 'club')
  assert.equal(levelFromElo(undefined), 'improver')
  assert.equal(levelFromElo(''), 'improver')
  assert.equal(levelFromElo('?'), 'improver')
})
