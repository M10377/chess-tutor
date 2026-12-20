import assert from 'node:assert/strict'
import { test } from 'node:test'
import { computeStats, studyPlanQuestion } from './stats.ts'

const zero = { best: 0, good: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 }
const g = (i: number, color: 'w' | 'b', outcome: 'win' | 'loss' | 'draw', acc: number, opening: string, blunders: number) => ({
  key: 'k' + i, pgn: '', white: 'a', black: 'b', userColor: color, outcome, result: '*', date: null, time: i,
  opening, timeClass: null, accuracy: { w: acc, b: acc },
  counts: { w: { ...zero, blunder: blunders }, b: { ...zero, blunder: blunders } },
  errorsByPhase: { opening: 0, middlegame: blunders, endgame: 0 }, plies: 40,
})

test('computeStats aggregates results, openings and trend', () => {
  const games = [
    ...Array.from({ length: 10 }, (_, i) => g(i, 'w', 'loss', 60, 'Italian Game', 2)),
    ...Array.from({ length: 10 }, (_, i) => g(10 + i, 'b', 'win', 80, 'Sicilian Defense', 0)),
    { ...g(99, 'w', 'win', 99, 'X', 0), userColor: null },
  ]
  const s = computeStats(games)!
  assert.equal(s.games.length, 20)
  assert.deepEqual([s.win, s.draw, s.loss], [10, 0, 10])
  assert.equal(s.avgAccuracy, 70)
  assert.equal(s.recentAccuracy! - s.earlierAccuracy!, 20)
  assert.equal(s.perGame.blunder, 1)
  assert.equal(s.openings.length, 2)
  assert.ok(s.tips.some((t) => t.includes('Italian Game')))
  assert.ok(s.tips.some((t) => t.includes('middlegame')))
})

test('computeStats returns null without user games', () => {
  assert.equal(computeStats([]), null)
})

test('summaries saved before Miss existed count as zero misses, with no NaN', () => {
  const { miss: _miss, ...legacyZero } = zero
  const legacy = (i: number) => {
    const s = g(i, 'w', 'loss', 60, 'Italian Game', 1)
    return { ...s, counts: { w: { ...legacyZero, blunder: 1 }, b: { ...legacyZero, blunder: 1 } } } as unknown as typeof s
  }
  const fresh = { ...g(9, 'w', 'win', 80, 'Italian Game', 0), counts: { w: { ...zero, miss: 2 }, b: { ...zero } } }
  const s = computeStats([legacy(1), legacy(2), legacy(3), fresh])!
  for (const [k, v] of Object.entries(s.perGame)) assert.ok(Number.isFinite(v), `perGame.${k} is ${v}`)
  assert.equal(s.perGame.miss, 0.5)
  assert.equal(computeStats([legacy(1)])!.perGame.miss, 0)
  const q = studyPlanQuestion(s)
  assert.ok(!q.includes('NaN'), q)
  assert.ok(q.includes('0.5 misses'))
})
