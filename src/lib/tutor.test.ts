import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Chess } from 'chess.js'
import { supportedMoves } from './coach/check.ts'
import { positionInput } from './coach/position.ts'
import type { EngineEval } from './engine.ts'
import {
  chatgptUrl,
  claudeUrl,
  handoffFromEngine,
  handoffPrompt,
  MAX_URL_PROMPT,
  moveQuestion,
  puzzleHandoff,
  puzzleQuestion,
  type HandoffEngineFacts,
} from './tutor.ts'

// Recorded depth-16 evals (see review.test.ts): never a live engine, whose lines drift with its hash history.
const recorded = JSON.parse(readFileSync(new URL('./testdata/g1g2-evals-d16.json', import.meta.url), 'utf8')) as Record<
  'G1' | 'G2',
  { sans: string[]; evals: EngineEval[] }
>

const G1_FEN_BEFORE_BXD1 = 'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P1b1/2N5/PPPP1PPP/R1BQK2R b KQkq - 0 5'
const DEPTH_TEXT = {
  short: 'Answer in at most 3 sentences.',
  normal: 'Answer in at most 120 words.',
  deep: 'Answer in at most 250 words and include the key line.',
} as const

/** G1 ply 10 (5...Bxd1) as the move verdict hands it off: the main-pass line before, and the reply after. */
function g1Bxd1(): HandoffEngineFacts {
  const c = new Chess()
  for (const s of recorded.G1.sans.slice(0, 9)) c.move(s)
  const fen = c.fen()
  c.move('Bxd1')
  return {
    fen,
    lines: [recorded.G1.evals[9]],
    played: { san: 'Bxd1', fenAfter: c.fen(), reply: recorded.G1.evals[10] },
  }
}

const ask = { level: 'improver', depth: 'normal', mode: 'explain', question: 'Why is Bxd1 a blunder?' } as const

test('G1 5...Bxd1 prompt: FEN, side to move, the engine line and the full refutation', () => {
  const facts = g1Bxd1()
  assert.equal(facts.fen, G1_FEN_BEFORE_BXD1)
  const p = handoffFromEngine(facts, ask)
  assert.ok(p.includes(`Position (FEN): ${G1_FEN_BEFORE_BXD1}`))
  assert.ok(p.includes('\nBlack to move.\n'))
  assert.ok(p.includes('Bxd1 Bxf7+ Ke7 Nd5#'))
  assert.ok(p.includes('mate in 2 for the opponent'), 'the reply eval')
  assert.match(p, /\n- Line 1: dxe5 Qxg4 Nc6 d3 h5 Qd1 Na5 Bb3 \(-2\.23 pawns\)\n/)
  assert.ok(p.includes('Learner: an improving player'))
  assert.ok(p.endsWith('Learner asks: "Why is Bxd1 a blunder?"'))
  // The SYSTEM rules of tutor-prompt.mjs come first: a chat link has no system role.
  assert.ok(p.startsWith('You are a chess tutor inside a training app.'))
  assert.ok(p.includes('Rely ONLY on the Stockfish facts given.'))
  assert.ok(p.length <= MAX_URL_PROMPT, `${p.length} characters`)
})

test('each depth carries its own instruction and no other', () => {
  for (const depth of ['short', 'normal', 'deep'] as const) {
    const p = handoffFromEngine(g1Bxd1(), { ...ask, depth })
    for (const [d, text] of Object.entries(DEPTH_TEXT)) assert.equal(p.includes(text), d === depth, `${depth}: ${text}`)
    assert.ok(!p.includes('Do NOT name the move'))
  }
})

test('hint mode: the TASK line and two sentences instead of the depth instruction', () => {
  const p = handoffFromEngine(g1Bxd1(), { ...ask, mode: 'hint', question: 'Give me a hint.' })
  assert.ok(p.includes("Do NOT name the move, the piece that moves, or its destination square."))
  assert.ok(p.includes('Answer in at most 2 sentences.'))
  for (const text of Object.values(DEPTH_TEXT)) assert.ok(!p.includes(text), text)
  assert.ok(p.endsWith('Learner asks: "Give me a hint."'))
})

test('every move the prompt names is in an engine line or legal (tests.md)', () => {
  const facts = g1Bxd1()
  const input = positionInput(facts)
  for (const mode of ['explain', 'hint'] as const) {
    const check = supportedMoves(input, handoffFromEngine(facts, { ...ask, mode }))
    assert.ok(check.sanMentioned >= 8, `named ${check.sanMentioned} moves`)
    assert.deepEqual(check.unsupportedSan, [])
  }
})

test('up to three lines, numbered; White to move; the level sentence follows the level', () => {
  const p = handoffPrompt({
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    lines: [
      { line: ['e4', 'e5'], eval: '+0.30 pawns' },
      { line: ['d4'], eval: '+0.25 pawns' },
      { line: ['c4'], eval: '+0.20 pawns' },
      { line: ['Nf3'], eval: '+0.20 pawns' },
    ],
    level: 'club',
    depth: 'short',
    mode: 'explain',
    question: 'What should White play?',
  })
  assert.ok(p.includes('\nWhite to move.\n'))
  assert.ok(p.includes('- Line 1: e4 e5 (+0.30 pawns)\n- Line 2: d4 (+0.25 pawns)\n- Line 3: c4 (+0.20 pawns)'))
  assert.ok(!p.includes('Line 4'))
  assert.ok(!p.includes('the learner played'))
  assert.ok(p.includes('Learner: a club player'))
})

test('a played move that ends the game has no reply moves to add', () => {
  const p = handoffPrompt({
    fen: G1_FEN_BEFORE_BXD1,
    played: { san: 'Qh4', replyLine: [], replyEval: 'game over' },
    lines: [{ line: ['dxe5'], eval: '-2.23 pawns' }],
    ...ask,
  })
  assert.match(p, /: Qh4 \(game over for the opponent\)/)
})

test('chatgptUrl and claudeUrl carry the prompt up to MAX_URL_PROMPT characters, and drop it over', () => {
  const at = 'a&b ?'.repeat(MAX_URL_PROMPT / 5)
  assert.equal(at.length, MAX_URL_PROMPT)
  assert.equal(chatgptUrl(at), 'https://chatgpt.com/?q=' + encodeURIComponent(at))
  assert.equal(claudeUrl(at), 'https://claude.ai/new?q=' + encodeURIComponent(at))
  assert.equal(chatgptUrl(at + 'x'), 'https://chatgpt.com/')
  assert.equal(claudeUrl(at + 'x'), 'https://claude.ai/new')
  assert.equal(new URL(chatgptUrl(at)).searchParams.get('q'), at)
})

test('moveQuestion and puzzleQuestion stay exported for verify-fixtures.mjs', () => {
  assert.equal(typeof moveQuestion, 'function')
  assert.equal(typeof puzzleQuestion, 'function')
})

test('puzzleHandoff: the position, the best move as the one line, and the depth from settings', () => {
  const p = puzzleHandoff(
    {
      id: 'x:10',
      gameKey: 'x',
      fen: G1_FEN_BEFORE_BXD1,
      color: 'b',
      bestUci: 'd6e5',
      bestSan: 'dxe5',
      playedSan: 'Bxd1',
      label: 'blunder',
      bestWin: 37.6,
      moveNumber: 5,
      opponent: 'Someone',
      date: null,
      box: 0,
      due: 0,
      attempts: 0,
      solved: 0,
    },
    'short',
  )
  assert.ok(p.includes(`Position (FEN): ${G1_FEN_BEFORE_BXD1}`))
  assert.ok(p.includes('- Line 1: dxe5 (about 38% winning chances)'))
  assert.ok(p.includes(DEPTH_TEXT.short))
  assert.ok(p.includes('I played Bxd1 here, which Stockfish rated a blunder'))
})
