import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { applyLine, material, motifs, targets } from './motifs.ts'
import type { TutorTask } from './task.ts'

const { tasks } = JSON.parse(
  readFileSync(new URL('../../../docs/benchmark/fixtures/tutor-tasks.json', import.meta.url), 'utf8'),
) as { tasks: TutorTask[] }
const task = (id: string) => tasks.find((t) => t.id === id)!

test('P1: Rh8+ skewers the king to the bishop on c8', () => {
  const t = task('P1-hint')
  const mo = motifs(t.fen, t.solution!)
  assert.deepEqual(mo.list, ['skewer'])
  assert.equal(mo.lm?.kind, 'skewer')
  assert.equal(mo.lm?.front.type, 'k')
  assert.equal(mo.mated, false)
  assert.equal(mo.mateIn, null)
})

test('P3: Bc5+ forks the king and another target', () => {
  const t = task('P3-hint')
  const mo = motifs(t.fen, t.solution!)
  assert.deepEqual(mo.list, ['fork'])
  assert.equal(mo.lm, null)
  assert.ok(mo.t1.length >= 2)
  assert.ok(mo.t1.some((x) => x.type === 'k'))
})

test('P5: Qa5+ is a pin', () => {
  const t = task('P5-hint')
  const mo = motifs(t.fen, t.solution!)
  assert.deepEqual(mo.list, ['pin'])
  assert.equal(mo.lm?.kind, 'pin')
})

test('T1: the queen sacrifice ends in a smothered mate in 2', () => {
  const t = task('T1-hint')
  const mo = motifs(t.fen, t.solution!)
  assert.deepEqual(mo.list, ['sacrifice', 'smothered mate', 'checkmate'])
  assert.equal(mo.mated, true)
  assert.equal(mo.mateIn, 2)
  assert.equal(mo.first?.san, 'Qg8+')
})

test('applyLine stops at the first illegal move', () => {
  const { ms } = applyLine('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e4', 'e5', 'Ke3', 'Nf6'])
  assert.deepEqual(ms.map((m) => m.san), ['e4', 'e5'])
})

test('an empty or illegal line has no motifs', () => {
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  assert.deepEqual(motifs(fen, []).list, [])
  assert.deepEqual(motifs(fen, ['Ke2']).list, [])
})

test('material counts pawn 1, minor 3, rook 5, queen 9 and ignores kings', () => {
  assert.deepEqual(material('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), { w: 39, b: 39 })
  assert.deepEqual(material('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'), { w: 8, b: 3 })
})

test('targets lists undefended pieces and more valuable ones, not defended equals', () => {
  // White knight on d5 attacks the undefended rook on c7 and the pawn on b6 (defended by a7), and the black king is
  // nowhere near: only the rook counts.
  const c = applyLine('4k3/p1r5/1p6/3N4/8/8/8/4K3 w - - 0 1', []).c
  assert.deepEqual(targets(c, 'd5'), [{ square: 'c7', type: 'r', defended: false }])
  assert.deepEqual(targets(c, 'e4'), [])
})
