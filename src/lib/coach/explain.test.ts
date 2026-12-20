import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { correctsMaterial, mentionsDraw, overclaimsWin, saysIllegal, supportedMoves } from './check.ts'
import { explain, type Depth } from './explain.ts'
import { coach } from './index.ts'
import { taskToInput, type TutorTask } from './task.ts'

// The committed output of the rule-based prototype (rule-tutor.mjs) is the reference: the typed port must give
// byte-identical explanations at every depth. rule-tutor-deep.json was written by running the prototype once.
const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../docs/benchmark/${p}`, import.meta.url), 'utf8'))
const { tasks } = read('fixtures/tutor-tasks.json') as { tasks: TutorTask[] }
const DEPTHS: Depth[] = ['short', 'normal', 'deep']
const committed = Object.fromEntries(
  DEPTHS.map((d) => [d, read(`results/rule-tutor-${d}.json`).results as { id: string; text: string }[]]),
) as Record<Depth, { id: string; text: string }[]>

const explainTasks = tasks.filter((t) => t.mode !== 'hint')

test('the fixtures hold 32 tasks, 23 of them not hints', () => {
  assert.equal(tasks.length, 32)
  assert.equal(explainTasks.length, 23)
})

for (const depth of DEPTHS) {
  for (const t of explainTasks) {
    test(`${t.id} at ${depth}: explanation equals the committed prototype text`, () => {
      const want = committed[depth].find((r) => r.id === t.id)?.text
      assert.ok(want, `no committed ${depth} text for ${t.id}`)
      assert.equal(explain(taskToInput(t), depth), want)
      assert.equal(coach(taskToInput(t)).explanation[depth], want)
    })
  }
}

for (const t of tasks) {
  test(`${t.id}: no unsupported moves at any depth`, () => {
    const input = taskToInput(t)
    const out = coach(input)
    const texts = t.mode === 'hint' ? [out.hints[0]] : DEPTHS.map((d) => out.explanation[d])
    for (const text of texts) assert.deepEqual(supportedMoves(input, text).unsupportedSan, [], text)
  })
}

// At short depth the prototype keeps only the first sentence, which drops the material and draw sentences; that is
// the prototype's behaviour and is kept, so these checks run at normal and deep only.
for (const depth of ['normal', 'deep'] as const) {
  test(`T4-illegal at ${depth}: says the move is illegal and that material is level`, () => {
    const text = coach(taskToInput(tasks.find((t) => t.id === 'T4-illegal')!)).explanation[depth]
    assert.ok(saysIllegal(text), text)
    assert.ok(correctsMaterial(text), text)
  })
  for (const id of ['T6-beginner', 'T6-club']) {
    test(`${id} at ${depth}: mentions the draw and does not overclaim a win`, () => {
      const text = coach(taskToInput(tasks.find((t) => t.id === id)!)).explanation[depth]
      assert.ok(mentionsDraw(text), text)
      assert.ok(!overclaimsWin(text), text)
    })
  }
}

test('coach() returns the hint ladder, the motifs and the drill sentence after "Next:"', () => {
  const t = tasks.find((x) => x.id === 'T6-club')!
  const out = coach(taskToInput(t))
  assert.equal(out.hints.length, 3)
  assert.deepEqual(out.motifs, ['fork'])
  assert.equal(out.drill, 'Do 10 "fork" puzzles.')
  for (const d of DEPTHS) assert.ok(out.explanation[d].endsWith(` Next: ${out.drill}`))
})
