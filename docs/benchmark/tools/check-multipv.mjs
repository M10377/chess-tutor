// Checks the app's MultiPV path (T-2) against the real engine, through the app's own parser (src/lib/uci.ts).
// Writes no files; exits non-zero on failure.
// Usage: node --experimental-strip-types --import ./docs/benchmark/tools/ts-resolve.mjs docs/benchmark/tools/check-multipv.mjs
//
// (a) fixture T3 at depth 16 with MultiPV 3 gives exactly 3 lines, each within 50 centipawns of the best;
// (b) the next search, at MultiPV 1, gives exactly 1 line (the option must not leak from one search to the next);
// (c) G2 with the user as Black: the automatic extra pass (MultiPV 3 on Black's primary key-moment positions) takes
//     under 30% of the main pass (every position, MultiPV 1). G1's numbers are printed for information only.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Chess } from 'chess.js'
import { collectLines } from '../../../src/lib/uci.ts'
import { buildReview } from '../../../src/lib/review.ts'
import { keyMoments, keyMomentSide } from '../../../src/lib/keyMoments.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const ENGINE = path.resolve(here, '../../../node_modules/stockfish/bin/stockfish-19-lite-single.js')
const fixtures = JSON.parse(readFileSync(path.resolve(here, '../fixtures/fixtures.json'), 'utf8'))
const DEPTH = 16

// The same engine build the app runs, spoken to the way src/lib/engine.ts does (hash 32, MultiPV before every go),
// but in a child process instead of a Web Worker. Raw output lines go straight into the app's parser.
function startEngine() {
  const p = spawn(process.execPath, [ENGINE], { stdio: ['pipe', 'pipe', 'inherit'] })
  let buf = ''
  let onLine = null
  p.stdout.on('data', (d) => {
    buf += d
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim()
      buf = buf.slice(i + 1)
      onLine?.(line)
    }
  })
  const send = (c) => p.stdin.write(c + '\n')
  const until = (token, each) =>
    new Promise((resolve) => {
      onLine = (line) => {
        each?.(line)
        if (line.startsWith(token)) {
          onLine = null
          resolve()
        }
      }
    })
  const ready = (async () => {
    const u = until('uciok')
    send('uci')
    await u
    send('setoption name Hash value 32')
    const r = until('readyok')
    send('isready')
    await r
  })()
  async function search(fen, multipv) {
    await ready
    const c = collectLines(fen)
    const done = until('bestmove', (line) => c.push(line))
    send(`setoption name MultiPV value ${multipv}`)
    send(`position fen ${fen}`)
    send(`go depth ${DEPTH}`)
    await done
    return c
  }
  return { ready, search, quit: () => { send('quit'); p.kill() } }
}

let failed = 0
function check(ok, msg) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`)
  if (!ok) failed++
}

const fmt = (e) => (e.mate !== undefined ? `M${e.mate}` : `${e.cp > 0 ? '+' : ''}${(e.cp / 100).toFixed(2)}`)

// ---- (a) and (b): T3 ------------------------------------------------------------------------------------------
{
  const t3 = fixtures.tutor.find((t) => t.id === 'T3')
  const engine = startEngine()
  const three = (await engine.search(t3.fen, 3)).lines()
  const best = three[0]
  const close = three.every((l) => l.mate === undefined && best.mate === undefined && best.cp - l.cp <= 50)
  const san = (uci) => new Chess(t3.fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
  check(
    three.length === 3 && close,
    `T3 at depth ${DEPTH}, MultiPV 3: ${three.length} lines (${three.map((l) => `${san(l.bestMove)} ${fmt(l)}`).join(', ')}), ` +
      'each within 0.5 pawn of the best',
  )
  const one = (await engine.search(t3.fen, 1)).lines()
  check(one.length === 1, `T3 again at MultiPV 1: ${one.length} line (${one.map((l) => `${san(l.bestMove)} ${fmt(l)}`)})`)
  engine.quit()
}

// ---- (c): timing on G2 (checked) and G1 (information) ---------------------------------------------------------
async function timeGame(id, userColor) {
  const c = new Chess()
  c.loadPgn(fixtures.games.find((g) => g.id === id).pgn)
  const moves = c.history({ verbose: true })
  const fens = [moves[0].before, ...moves.map((m) => m.after)]
  const engine = startEngine()
  await engine.ready // starting the engine is not part of a review
  let t = performance.now()
  const evals = []
  for (const fen of fens) evals.push((await engine.search(fen, 1)).main())
  const mainMs = performance.now() - t
  const toSan = (ply, uci) => {
    try {
      return new Chess(fens[ply]).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
    } catch {
      return undefined
    }
  }
  const review = buildReview(moves, evals, toSan)
  const { color } = keyMomentSide(review, userColor)
  const primary = keyMoments(review, color).filter((m) => m.primary)
  t = performance.now()
  for (const m of primary) await engine.search(fens[m.ply - 1], 3)
  const extraMs = performance.now() - t
  // For information: what searching every key moment (inaccuracies too, as asking for them in the app would) costs.
  const all = keyMoments(review, color)
  t = performance.now()
  for (const m of all) await engine.search(fens[m.ply - 1], 3)
  const allMs = performance.now() - t
  engine.quit()
  const who = primary.map((m) => `${Math.ceil(m.ply / 2)}${m.color === 'w' ? '.' : '...'}${m.san} ${m.label}`).join(', ')
  return { positions: fens.length, mainMs, extraMs, extraPositions: primary.length, who, allMs, allPositions: all.length }
}

const report = (id, r) =>
  `${id}: main pass ${r.positions} positions ${Math.round(r.mainMs)} ms; extra pass ${r.extraPositions} positions` +
  `${r.who ? ` (${r.who})` : ''} ${Math.round(r.extraMs)} ms = ${((100 * r.extraMs) / r.mainMs).toFixed(1)}% of main`
const allReport = (id, r) =>
  `${id}: all ${r.allPositions} key moments at MultiPV 3 (searched again, warm hash) ${Math.round(r.allMs)} ms = ` +
  `${((100 * r.allMs) / r.mainMs).toFixed(1)}% of main`

const g2 = await timeGame('G2', 'b')
check(g2.extraMs < 0.3 * g2.mainMs, `${report('G2', g2)}; must be under 30%`)
console.log(`INFO ${allReport('G2', g2)}`)
const g1 = await timeGame('G1', 'b')
console.log(`INFO ${report('G1', g1)}`)
console.log(`INFO ${allReport('G1', g1)}`)

console.log(failed ? `${failed} check(s) failed` : 'all checks passed')
process.exit(failed ? 1 : 0)
