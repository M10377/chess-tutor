// Smoke test of the review flow as it ships: paste a PGN, analyse it with the real engine worker, read the verdict.
import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

interface FixtureGame {
  id: string
  pgn: string
}

// G1 is the benchmark's Legal's-mate miniature with the user as Black. The verdict comes from the real engine, and
// 5...Bxd1 is a Mistake only narrowly: an eval under +2.00 before the move (it is +2.27) would make it a Blunder.
// It is still stable: a fresh worker searching the same positions to a fixed depth on one thread gives the same
// evals on every run. A different Stockfish build may move it.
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

  const next = page.getByRole('button', { name: 'Next move' })
  for (let ply = 1; ply <= 10; ply++) await next.click()

  const verdict = page.locator('.move-verdict')
  await expect(verdict).toContainText('5... Bxd1: Mistake')
  await expect(verdict).toContainText('best was dxe5')
  await expect(verdict).toContainText('Bxf7+ Ke7 Nd5#')
}

test.describe('desktop, 1280x800', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('reviewing G1 flags 5...Bxd1 and turns it into a puzzle', async ({ page, guard }) => {
    await reviewG1ToBxd1(page)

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
