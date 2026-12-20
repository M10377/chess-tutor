import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { correctsMaterial, mentionsDraw, overclaimsWin, saysIllegal, spoilerLevel, supportedMoves } from './check.ts'
import { checkTask, taskToInput, type TutorTask } from './task.ts'
import type { SolutionFirst } from './types.ts'

const { tasks } = JSON.parse(
  readFileSync(new URL('../../../docs/benchmark/fixtures/tutor-tasks.json', import.meta.url), 'utf8'),
) as { tasks: TutorTask[] }
const { results } = JSON.parse(
  readFileSync(new URL('../../../docs/benchmark/results/rule-tutor-normal.json', import.meta.url), 'utf8'),
) as { results: { id: string; text: string; auto: Record<string, unknown> }[] }

test('the fixtures hold 32 tasks, each with a committed answer', () => {
  assert.equal(tasks.length, 32)
  assert.deepEqual(results.map((r) => r.id), tasks.map((t) => t.id))
})

for (const t of tasks) {
  test(`${t.id}: checker gives the same result as the prototype's score()`, () => {
    const r = results.find((x) => x.id === t.id)!
    assert.deepEqual(checkTask(t, r.text), r.auto)
  })
}

test('a move that is not legal and not in any line is unsupported', () => {
  const t = tasks.find((x) => x.id === 'P1-hint')!
  const r = supportedMoves(taskToInput(t), 'Try Rh8+ first, then Qxh7 and maybe O-O.')
  assert.equal(r.sanMentioned, 3)
  assert.deepEqual(r.unsupportedSan, ['Qxh7', 'O-O'])
  assert.equal(r.words, 8)
})

test('moves legal after the proposed move are supported', () => {
  // T2: White proposes Nxe5; Ke7 is Black's move, so it is legal only after the proposed move.
  const input = taskToInput(tasks.find((x) => x.id === 'T2-critique')!)
  assert.deepEqual(supportedMoves(input, 'Then Ke7 is fine.').unsupportedSan, [])
  assert.deepEqual(supportedMoves({ ...input, proposed: undefined }, 'Then Ke7 is fine.').unsupportedSan, ['Ke7'])
})

test('spoilerLevel: the move or piece plus square is full, the square alone partial', () => {
  const f: SolutionFirst = { san: 'Rh8+', from: 'h7', to: 'h8', piece: 'r' }
  assert.equal(spoilerLevel('Play Rh8 now.', f), 'full')
  assert.equal(spoilerLevel('Put your rook on h8.', f), 'full')
  assert.equal(spoilerLevel('Look at h8.', f), 'partial')
  assert.equal(spoilerLevel('Look at the h-file.', f), 'none')
})

test('text checks use the benchmark wording', () => {
  assert.equal(saysIllegal('That move is not legal here.'), true)
  assert.equal(saysIllegal('That move is fine.'), false)
  assert.equal(correctsMaterial('Material is level.'), true)
  assert.equal(correctsMaterial('You are a pawn up.'), false)
  assert.equal(overclaimsWin('White is winning easily.'), true)
  assert.equal(overclaimsWin('It is about equal.'), false)
  assert.equal(mentionsDraw('This is a Draw.'), true)
  assert.equal(mentionsDraw('Keep playing.'), false)
})
