// Smoke test of the review flow as it ships: paste a PGN, analyse it with the real engine worker, read the verdict.
import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

interface FixtureGame {
  id: string
  pgn: string
}

// G1 is the benchmark's Legal's-mate miniature with the user as Black. The verdict comes from the real engine:
// 5...Bxd1 allows Bxf7+ Ke7 Nd5#, a forced mate from a position Black was not lost in, so it is a Blunder whatever
// the win-% lost (by that alone it is only a Mistake). The rest of the verdict is stable too: a fresh worker
// searching the same positions to a fixed depth on one thread gives the same evals on every run.
const fixtures = JSON.parse(
  readFileSync(new URL('../docs/benchmark/fixtures/fixtures.json', import.meta.url), 'utf8'),
) as { games: FixtureGame[] }
const g1 = fixtures.games.find((g) => g.id === 'G1')
if (!g1) throw new Error('docs/benchmark/fixtures/fixtures.json has no game G1')
const G1_PGN = g1.pgn

/** Paste G1, analyse it, and step to Black's 5...Bxd1 (ply 10). */
async function reviewG1ToBxd1(page: Page) {
  await page.goto('/')
  await page.getByText('Or paste a PGN').click()
  await page.locator('.paste textarea').fill(G1_PGN)
  await page.getByRole('button', { name: 'Open game' }).click()
  await page.getByRole('button', { name: 'Analyze with Stockfish' }).click()
  await expect(page.locator('table.summary')).toBeVisible({ timeout: 60_000 })
  // Columns: label, White, Black. Black's one error that counts is the blunder; nobody missed anything.
  await expect(page.locator('table.summary tr', { hasText: 'Blunders' }).locator('td')).toHaveText([/Blunders/, '0', '1'])
  await expect(page.locator('table.summary tr', { hasText: 'Mistakes' }).locator('td')).toHaveText([/Mistakes/, '0', '0'])
  await expect(page.locator('table.summary tr', { hasText: 'Misses' }).locator('td')).toHaveText([/Misses/, '0', '0'])

  const next = page.getByRole('button', { name: 'Next move' })
  for (let ply = 1; ply <= 10; ply++) await next.click()

  const verdict = page.locator('.move-verdict')
  await expect(verdict).toContainText('5... Bxd1: Blunder')
  await expect(verdict).toContainText('best was dxe5')
  await expect(verdict).toContainText('Bxf7+ Ke7 Nd5#')
}

test.describe('desktop, 1280x800', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('reviewing G1 flags 5...Bxd1 and turns it into a puzzle', async ({ page, guard }) => {
    await reviewG1ToBxd1(page)

    // After the review, the app searches the position before each key mistake again with 3 lines, in the background
    // (the only test of the Web Worker's MultiPV path). For G1 that is 5...Bxd1: position 9, best line 5...dxe5.
    const linesFor9 = () =>
      page.evaluate(() => {
        const key = Object.keys(localStorage).find((k) => k.startsWith('chess-tutor:lines:d16:'))
        const lines = key ? (JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, { bestMove: string }[]>) : {}
        return lines['9']?.map((l) => l.bestMove) ?? null
      })
    await expect.poll(linesFor9, { timeout: 30_000 }).toHaveLength(3)
    expect((await linesFor9())?.[0], 'best of the 3 lines before 5...Bxd1').toBe('d6e5')

    await page.locator('nav.tabs').getByRole('button', { name: 'Puzzles' }).click()
    await expect(page.locator('.puzzles-home')).toContainText('1 due now · 1 total')

    expect(guard.aborted, 'requests to outside hosts').toEqual([])
    expect(await page.evaluate(() => window.__opened), 'windows the app tried to open').toEqual([])
  })
})

test.describe('phone, 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('reviewing G1 fits the screen with a full board', async ({ page, guard }) => {
    await reviewG1ToBxd1(page)

    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    expect(scrollWidth, 'page is wider than the screen').toBeLessThanOrEqual(clientWidth)
    await expect(page.locator('[data-square]')).toHaveCount(64)

    expect(guard.aborted, 'requests to outside hosts').toEqual([])
    expect(await page.evaluate(() => window.__opened), 'windows the app tried to open').toEqual([])
  })
})
