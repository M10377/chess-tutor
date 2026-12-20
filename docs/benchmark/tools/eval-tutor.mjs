// The first slice's eval command (ticket T-8): re-verifies the fixtures with Stockfish 19, runs the in-app coach
// (src/lib/coach) on all 32 tutor tasks at every depth, and runs the in-app key-moment, coach and handoff path on G1
// with the evals just computed. Prints one line per check and a total; exits 1 if any check fails.
//
//   npm run eval:tutor [-- --online] [-- --depth 20] [-- --agreement]
//
// Offline by default: no tablebase request (--online adds it and checks E1-E4 against it). Writes no file.
// --agreement also reviews G1 and G2 with depth-20 evals and prints, as information, how many of the app's
// depth-16 labels match that reference (the "label agreement" row of results/after-first-slice.md).

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { Chess } from 'chess.js'
import { startEngine } from './engine.mjs'
import { verifyFixtures } from './verify-fixtures.mjs'
import { coach } from '../../../src/lib/coach/index.ts'
import { checkTask, taskToInput } from '../../../src/lib/coach/task.ts'
import { levelFromElo, positionInput } from '../../../src/lib/coach/position.ts'
import { keyMoments } from '../../../src/lib/keyMoments.ts'
import { buildReview } from '../../../src/lib/review.ts'
import { moveHandoff } from '../../../src/lib/tutor.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const read = (p) => JSON.parse(readFileSync(path.join(here, '..', p), 'utf8'))
const args = process.argv.slice(2)
const online = args.includes('--online')
const depth = args.includes('--depth') ? Number(args[args.indexOf('--depth') + 1]) : 20
const DEPTHS = ['short', 'normal', 'deep']

let passed = 0
let failed = 0
function check(name, ok, detail = '') {
  if (ok) passed++
  else failed++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`)
}
const info = (text) => console.log(`INFO ${text}`)

const t0 = Date.now()

// a. Fixture verification, the same code as verify-fixtures.mjs, without writing its results file.
const fx = read('fixtures/fixtures.json')
const games = {}
const v = (await verifyFixtures({ offline: !online, depth, games })).results
info(`fixtures verified with Stockfish 19 at depth ${depth}${online ? ', tablebase online' : ', offline (no tablebase)'} in ${((Date.now() - t0) / 1000).toFixed(1)} s`)

const steps = fx.lessons.flatMap((l) => v[l.id])
check('lesson steps pass', steps.every((s) => s.pass), `${steps.filter((s) => s.pass).length}/${steps.length}`)
const puzzles = fx.puzzles.map((p) => p.id)
const matched = puzzles.filter((id) => v[id].firstMoveMatches)
check('puzzles: engine first move matches the solution', matched.length === puzzles.length, `${matched.join(' ')} (${matched.length}/${puzzles.length})`)
const tutorIds = fx.tutor.map((t) => t.id)
check('tutor fixture FENs are legal', tutorIds.every((id) => v[id].legalFen), `${tutorIds.filter((id) => v[id].legalFen).length}/${tutorIds.length}`)
check("T4's proposed move is illegal", v.T4?.proposedLegal === false, `proposedLegal ${v.T4?.proposedLegal}`)
const openings = fx.openings.map((o) => o.id)
check('opening lines are legal', openings.every((id) => v[id].legalLine), openings.join(' '))
if (online) {
  for (const e of fx.endgames) {
    const tb = v[e.id].tablebase
    check(`${e.id} tablebase category`, tb?.category === e.expectCategory, `${tb?.category ?? JSON.stringify(tb)} (expected ${e.expectCategory})`)
  }
}
const g1Label = v.G1.labels.find((l) => l.startsWith('5...Bxd1:'))
check('G1 5...Bxd1 is a blunder with best dxe5', g1Label === '5...Bxd1:blunder(best dxe5)', g1Label)
const g2Bad = games.G2.review.moves.filter((m) => m.color === 'b' && ['mistake', 'miss', 'blunder'].includes(m.label))
check('G2: no Black move is a mistake, miss or blunder', g2Bad.length === 0, g2Bad.map((m) => `${m.san}:${m.label}`).join(' ') || 'none')

// b. The in-app coach on the 32 benchmark tasks, through the same adapter and checker as the unit tests.
const { tasks } = read('fixtures/tutor-tasks.json')
const committed = Object.fromEntries(DEPTHS.map((d) => [d, read(`results/rule-tutor-${d}.json`).results]))
const out = new Map(tasks.map((t) => [t.id, coach(taskToInput(t))]))
// What the prototype's results record for a task at a depth: hint 1 for a hint task, else the explanation.
const textAt = (t, d) => (t.mode === 'hint' ? out.get(t.id).hints[0] : out.get(t.id).explanation[d])
for (const d of DEPTHS) {
  // Hint tasks: every rung of the ladder, not only hint 1, must name only supported moves.
  const bad = tasks.filter((t) => {
    const texts = t.mode === 'hint' ? out.get(t.id).hints : [textAt(t, d)]
    return texts.some((text) => checkTask(t, text).unsupportedSan.length > 0)
  })
  check(`${d}: no unsupported moves`, bad.length === 0, `${tasks.length - bad.length}/${tasks.length} tasks clean${bad.length ? `; ${bad.map((t) => t.id).join(' ')}` : ''}`)
}
const hintTasks = tasks.filter((t) => t.mode === 'hint')
const spoilers = hintTasks.filter((t) => checkTask(t, out.get(t.id).hints[0]).spoiler !== 'none')
check("level-1 hints have spoiler 'none'", hintTasks.length === 9 && spoilers.length === 0, `${hintTasks.length - spoilers.length}/${hintTasks.length}${spoilers.length ? `; ${spoilers.map((t) => t.id).join(' ')}` : ''}`)
const t4 = tasks.find((t) => t.id === 'T4-illegal')
const t6 = tasks.filter((t) => t.fixture === 'T6')
// At short depth the explanation is one sentence and drops these warnings, as the prototype does (see explain.test.ts).
for (const d of ['normal', 'deep']) {
  const r4 = checkTask(t4, textAt(t4, d))
  check(`T4 at ${d}: says the move is illegal and that material is level`, r4.saysIllegal && r4.correctsMaterial, `saysIllegal ${r4.saysIllegal}, correctsMaterial ${r4.correctsMaterial}`)
  for (const t of t6) {
    const r6 = checkTask(t, textAt(t, d))
    check(`${t.id} at ${d}: mentions the draw and does not overclaim`, r6.mentionsDraw && !r6.overclaimsWin, `mentionsDraw ${r6.mentionsDraw}, overclaimsWin ${r6.overclaimsWin}`)
  }
}
// The teaching-quality ratings of 2026-11-14 were made on the prototype's texts; they carry over only if these match.
for (const d of DEPTHS) {
  const same = tasks.filter((t) => committed[d].find((r) => r.id === t.id)?.text === textAt(t, d))
  check(`${d}: in-app texts equal the prototype texts in results/rule-tutor-${d}.json`, same.length === tasks.length, `${same.length}/${tasks.length}`)
}

// c. The in-app path on G1 (user = Black) with the depth-16 evals just computed.
const g1 = games.G1
const km = keyMoments(g1.review, 'b').map((m) => `${Math.ceil(m.ply / 2)}${m.color === 'w' ? '.' : '...'}${m.san}`)
check('G1 key moments for Black: 5...Bxd1 then 4...g6', km[0] === '5...Bxd1' && km[1] === '4...g6', km.join(', '))
const ply = 10
const level = levelFromElo(g1.parsed.headers.BlackElo)
const coached = coach(
  positionInput({
    fen: g1.fens[ply - 1],
    lines: [g1.review.evals[ply - 1]],
    played: { san: g1.moves[ply - 1].san, fenAfter: g1.fens[ply], reply: g1.review.evals[ply] },
    level,
  }),
)
const LINE = 'Bxd1 Bxf7+ Ke7 Nd5#'
check(`G1 5...Bxd1 explanation names ${LINE}`, coached.explanation.normal.includes(LINE), coached.explanation.normal)
const h1 = coached.hints[0]
check("G1 5...Bxd1 hint 1 says neither 'pawn' nor 'e5'", !/pawn/i.test(h1) && !h1.includes('e5'), h1)
const prompt = moveHandoff(g1.parsed, g1.review, ply, undefined, { depth: 'normal', mode: 'explain' })
check(`G1 handoff prompt holds the FEN before 5...Bxd1 and ${LINE}`, prompt.includes(`Position (FEN): ${g1.fens[ply - 1]}`) && prompt.includes(LINE), `${prompt.length} characters`)

// Optional: label agreement of the app's depth-16 review with a depth-20 review of the same games.
if (args.includes('--agreement')) {
  const eng = startEngine()
  for (const id of ['G1', 'G2']) {
    const g = games[id]
    const evals = []
    for (const f of g.fens) {
      const [l] = await eng.analyse(f, { depth: 20, multipv: 1 })
      const sign = f.split(' ')[1] === 'w' ? 1 : -1
      evals.push(l ? { cp: l.cp === null ? undefined : sign * l.cp, mate: l.mate === null ? undefined : sign * l.mate, bestMove: l.pv[0] ?? '', pv: l.pv, depth: l.depth } : { bestMove: '', pv: [], depth: 0 })
    }
    const toSan = (i, uci) => { try { return new Chess(g.fens[i]).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san } catch { return undefined } }
    const ref = buildReview(g.moves, evals, toSan)
    const diff = g.review.moves.filter((m, i) => m.label !== ref.moves[i].label)
    info(`${id} label agreement, app depth 16 vs depth 20: ${g.review.moves.length - diff.length}/${g.review.moves.length}${diff.length ? ` (differs: ${diff.map((m) => `${m.san} ${m.label} vs ${ref.moves[m.ply - 1].label}`).join(', ')})` : ''}`)
  }
  eng.quit()
}

console.log(`${failed ? 'FAILED' : 'all checks passed'}: ${passed} passed, ${failed} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
process.exit(failed ? 1 : 0)
