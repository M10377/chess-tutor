// The key moments panel (T-4): after a review, the player's worst moves are listed as cards that jump the board to
// the position before each move. G1's labels come from the real engine (see review.spec.ts for why they are stable).
import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

const fixtures = JSON.parse(
  readFileSync(new URL('../docs/benchmark/fixtures/fixtures.json', import.meta.url), 'utf8'),
) as { games: { id: string; pgn: string }[] }
const G1_PGN = fixtures.games.find((g) => g.id === 'G1')?.pgn
if (!G1_PGN) throw new Error('docs/benchmark/fixtures/fixtures.json has no game G1')
// The app's default username is InternalGuess, G1's Black player. Renaming Black makes the player unknown.
const G1_UNKNOWN = G1_PGN.replace('[Black "InternalGuess"]', '[Black "Someone"]')

/** Paste a game, analyse it, and wait for the panel: it must show within 1 s of the summary table. */
async function analyse(page: Page, pgn: string) {
  await page.goto('/')
  await page.getByText('Or paste a PGN').click()
  await page.locator('.paste textarea').fill(pgn)
  await page.getByRole('button', { name: 'Open game' }).click()
  await page.getByRole('button', { name: 'Analyze with Stockfish' }).click()
  await expect(page.locator('table.summary')).toBeVisible({ timeout: 60_000 })
  const panel = page.locator('.key-moments')
  await expect(panel).toBeVisible({ timeout: 1_000 })
  return panel
}

/** G1's two key moments for Black, in order, and never the move that should have been played. */
async function expectG1Cards(panel: ReturnType<Page['locator']>) {
  const cards = panel.locator('button.key-moment')
  await expect(cards).toHaveCount(2)
  await expect(cards.nth(0)).toContainText('5... Bxd1')
  await expect(cards.nth(0)).toContainText('Blunder')
  await expect(cards.nth(0)).toContainText('Retry')
  await expect(cards.nth(1)).toContainText('4... g6')
  await expect(cards.nth(1)).toContainText('Inaccuracy')
  for (const text of await cards.allInnerTexts()) expect(text, 'a card names the best move').not.toContain('dxe5')
  return cards
}

async function expectNoOverflow(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth, 'page is wider than the screen').toBeLessThanOrEqual(clientWidth)
}

for (const [name, viewport] of [
  ['desktop, 1280x800', { width: 1280, height: 800 }],
  ['phone, 390x844', { width: 390, height: 844 }],
] as const) {
  test.describe(name, () => {
    test.use({ viewport })

    test('G1 lists 5...Bxd1 then 4...g6, and a card jumps to the position before the move', async ({ page, guard }) => {
      const panel = await analyse(page, G1_PGN)
      await expect(panel.locator('h3')).toHaveText('Your 2 key moments')
      await expect(panel).not.toContainText('Showing')
      const cards = await expectG1Cards(panel)
      if (viewport.width === 390) await expectNoOverflow(page)

      await cards.nth(0).click()
      // Position before 5...Bxd1: Black's bishop still on g4, White's queen still on d1, last move 5. Nxe5.
      await expect(page.locator('[data-square="g4"] [data-piece="bB"]')).toHaveCount(1)
      await expect(page.locator('[data-square="d1"] [data-piece="wQ"]')).toHaveCount(1)
      await expect(page.locator('.moves .move.active')).toHaveText(/^Nxe5/)
      if (viewport.width === 390) await expectNoOverflow(page)

      expect(guard.aborted, 'requests to outside hosts').toEqual([])
      expect(await page.evaluate(() => window.__opened), 'windows the app tried to open').toEqual([])
    })

    test('with an unknown player the panel guesses the side and says so', async ({ page, guard }) => {
      const panel = await analyse(page, G1_UNKNOWN)
      await expect(panel).toContainText("Showing Black's moments (the side with more errors).")
      await expect(panel).toContainText('Set your chess.com username on the Games tab to see your own.')
      await expectG1Cards(panel)
      if (viewport.width === 390) await expectNoOverflow(page)

      // The board starts from White's side for an unknown player; a card turns it to the mover's side.
      await panel.locator('button.key-moment').nth(0).click()
      await expect(page.locator('.player').last()).toHaveText(/Someone/)

      expect(guard.aborted, 'requests to outside hosts').toEqual([])
    })
  })
}
