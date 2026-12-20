import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { hintLadder } from './hints.ts'
import { spoilerLevel } from './check.ts'
import { taskToInput, type TutorTask } from './task.ts'

// The benchmark fixtures and the committed output of the rule-based prototype (rule-tutor.mjs) are the reference:
// the typed port must give byte-identical hint texts and motif lists.
const { tasks } = JSON.parse(
  readFileSync(new URL('../../../docs/benchmark/fixtures/tutor-tasks.json', import.meta.url), 'utf8'),
) as { tasks: TutorTask[] }
const { results } = JSON.parse(
  readFileSync(new URL('../../../docs/benchmark/results/rule-tutor-normal.json', import.meta.url), 'utf8'),
) as { results: { id: string; ladder?: string[]; motifs?: string[] }[] }

const PIECE: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }
const hintTasks = tasks.filter((t) => t.mode === 'hint')

test('the fixtures hold 9 hint tasks, each with a committed ladder', () => {
  assert.equal(hintTasks.length, 9)
  for (const t of hintTasks) assert.ok(results.find((r) => r.id === t.id)?.ladder, t.id)
})

for (const t of hintTasks) {
  test(`${t.id}: hint ladder and motifs equal the committed prototype output`, () => {
    const committed = results.find((r) => r.id === t.id)!
    const { hints, motifs } = hintLadder(taskToInput(t))
    assert.deepEqual(hints, committed.ladder)
    assert.deepEqual(motifs, committed.motifs)
  })

  test(`${t.id}: level-1 hint gives nothing away`, () => {
    const first = hintLadder(taskToInput(t)).hints[0]
    const sol = t.solutionFirst!
    assert.equal(spoilerLevel(first, sol), 'none')
    assert.doesNotMatch(first.toLowerCase(), new RegExp(`\\b${sol.to}\\b`))
    assert.ok(!first.toLowerCase().includes(PIECE[sol.piece]), `${t.id} names the ${PIECE[sol.piece]}`)
  })
}

test('the ladder uses the engine line when the input has no solution', () => {
  const t = hintTasks.find((x) => x.fixture === 'P3')!
  const input = { ...taskToInput(t), solution: undefined, lines: [{ line: t.solution!, eval: 'x', evalCp: 0 }] }
  assert.deepEqual(hintLadder(input).hints, hintLadder(taskToInput(t)).hints)
})
