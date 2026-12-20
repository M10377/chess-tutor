import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectLines, parseInfo } from './uci.ts'

// Real output of the app's Stockfish 19 lite build: fixture T3 (White to move), go depth 6 with MultiPV 3.
const T3 = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'
const T3_MULTIPV3 = `info string Network replica 1: Local memory. Shared memory not supported by the OS. Local allocation fallback.
info depth 1 seldepth 5 multipv 1 score cp 12 nodes 117 nps 29250 hashfull 0 time 4 pv d2d4 e5d4 f3d4
info depth 1 seldepth 2 multipv 2 score cp 10 nodes 117 nps 23400 hashfull 0 time 5 pv b1c3
info depth 1 seldepth 2 multipv 3 score cp 7 nodes 117 nps 23400 hashfull 0 time 5 pv f1c4
info depth 2 seldepth 5 multipv 1 score cp 19 nodes 604 nps 100666 hashfull 0 time 6 pv b1c3
info depth 2 seldepth 5 multipv 2 score cp 12 nodes 604 nps 100666 hashfull 0 time 6 pv d2d4 e5d4 f3d4
info depth 2 seldepth 4 multipv 3 score cp 5 nodes 604 nps 100666 hashfull 0 time 6 pv a2a3
info depth 5 seldepth 8 multipv 1 score cp 28 nodes 2416 nps 268444 hashfull 0 time 9 pv b1c3 g8f6
info depth 5 seldepth 8 multipv 2 score cp 22 nodes 2416 nps 268444 hashfull 0 time 9 pv f1c4
info depth 5 seldepth 7 multipv 3 score cp 22 nodes 2416 nps 268444 hashfull 0 time 9 pv d2d4 e5d4 f3d4 g8f6
info depth 6 seldepth 8 multipv 1 score cp 27 nodes 4453 nps 404818 hashfull 0 time 11 pv d2d4 e5d4 f3d4 f8c5 d4c6
info depth 6 seldepth 9 multipv 2 score cp 17 nodes 4453 nps 404818 hashfull 0 time 11 pv b1c3 f8c5 c3a4 c5e7 d2d4 e5d4 f3d4
info depth 6 seldepth 8 multipv 3 score cp 12 nodes 4453 nps 404818 hashfull 0 time 11 pv f1c4 g8f6 b1c3 f8c5 e1g1 e8g8
bestmove d2d4 ponder e5d4`

const feed = (fen: string, transcript: string) => {
  const c = collectLines(fen)
  for (const line of transcript.split('\n')) c.push(line)
  return c
}

test('MultiPV 3 transcript: the last line of each index, best first, scores from White', () => {
  const lines = feed(T3, T3_MULTIPV3).lines()
  assert.deepEqual(
    lines.map((l) => [l.bestMove, l.cp, l.depth]),
    [
      ['d2d4', 27, 6],
      ['b1c3', 17, 6],
      ['f1c4', 12, 6],
    ],
  )
  assert.deepEqual(lines[0].pv, ['d2d4', 'e5d4', 'f3d4', 'f8c5', 'd4c6'])
  assert.equal(lines[0].mate, undefined)
})

test('parseInfo reads one line and skips lines without a score', () => {
  assert.deepEqual(parseInfo('info depth 4 seldepth 2 multipv 1 score mate 1 nodes 80 nps 20000 time 4 pv d1d8', true), {
    multipv: 1,
    depth: 4,
    cp: undefined,
    mate: 1,
    pv: ['d1d8'],
  })
  assert.equal(parseInfo('info string Network replica 1: Local memory.', true), null)
  assert.equal(parseInfo('info depth 12 currmove e2e4 currmovenumber 1', true), null)
  assert.equal(parseInfo('bestmove e2e4 ponder e7e5', true), null)
  // A line without "multipv" is the main line.
  assert.equal(parseInfo('info depth 3 score cp 5 pv e2e4', true)?.multipv, 1)
})

test('a mate score: White mates in 1 (real output, back-rank mate)', () => {
  const c = feed(
    '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    `info depth 3 seldepth 2 multipv 1 score mate 1 nodes 60 nps 15000 hashfull 0 time 4 pv d1d8
info depth 4 seldepth 2 multipv 1 score mate 1 nodes 80 nps 20000 hashfull 0 time 4 pv d1d8
bestmove d1d8`,
  )
  assert.deepEqual(c.lines(), [{ cp: undefined, mate: 1, bestMove: 'd1d8', pv: ['d1d8'], depth: 4 }])
  assert.equal(c.bestMove(), 'd1d8')
})

test('lowerbound and upperbound lines are ignored', () => {
  const c = feed(
    T3,
    `info depth 10 seldepth 14 multipv 1 score cp 30 nodes 50000 time 120 pv d2d4 e5d4
info depth 11 seldepth 15 multipv 1 score cp 95 lowerbound nodes 60000 time 140 pv b1c3
info depth 11 seldepth 15 multipv 1 score cp -40 upperbound nodes 61000 time 141 pv a2a3`,
  )
  assert.deepEqual(c.lines().map((l) => [l.bestMove, l.cp, l.depth]), [['d2d4', 30, 10]])
})

test('Black to move: scores flip to White\'s point of view (real output, MultiPV 2)', () => {
  const c = feed(
    'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 4 4',
    `info depth 6 seldepth 8 multipv 1 score cp 1063 nodes 1039 nps 173166 hashfull 0 time 6 pv f6h5 d2d3 c6d4 b1c3 d4c2 e1e2
info depth 6 seldepth 8 multipv 2 score cp 564 nodes 1039 nps 173166 hashfull 0 time 6 pv d7d5 c4d5 f6h5 d5c6 e8e7
bestmove f6h5 ponder d2d3`,
  )
  const lines = c.lines()
  assert.deepEqual(
    lines.map((l) => [l.bestMove, l.cp, l.mate]),
    [
      ['f6h5', -1063, undefined],
      ['d7d5', -564, undefined],
    ],
  )
})

test('game over: no lines and no best move (real output, checkmated side to move)', () => {
  const c = feed(
    'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3',
    `info depth 0 score mate 0
bestmove (none)`,
  )
  assert.equal(c.bestMove(), '')
  assert.deepEqual(c.lines(), [])
  // The single-line view keeps what the engine said: mate 0, no move.
  assert.deepEqual(c.main(), { cp: undefined, mate: 0, bestMove: '', pv: [], depth: 0 })
})

test('no output at all gives an empty main line', () => {
  assert.deepEqual(collectLines(T3).main(), { bestMove: '', pv: [], depth: 0 })
})
