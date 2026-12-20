// Retrying a key moment (T-5): a card puts the position before the move on a live board, the learner looks for a
// better move with hints if they want them, and the outcome feeds the puzzle's spaced repetition. G1's labels and
// lines come from the real engine (see review.spec.ts for why they are stable). Every test starts in a fresh browser
// context, so localStorage holds only this test's review and puzzle.
import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

const fixtures = JSON.parse(
  readFileSync(new URL('../docs/benchmark/fixtures/fixtures.json', import.meta.url), 'utf8'),
) as { games: { id: string; pgn: string }[] }
const G1_PGN = fixtures.games.find((g) => g.id === 'G1')?.pgn
if (!G1_PGN) throw new Error('docs/benchmark/fixtures/fixtures.json has no game G1')

/** The engine's better move for Black instead of 5...Bxd1: the one text that must not show before hint 3. */
const BEST = 'dxe5'

/** Paste G1, analyse it, and open the retry of its first key moment, 5...Bxd1. */
async function retryBxd1(page: Page, phone: boolean) {
  await page.goto('/')
  await page.getByText('Or paste a PGN').click()
  await page.locator('.paste textarea').fill(G1_PGN!)
  await page.getByRole('button', { name: 'Open game' }).click()
  await page.getByRole('button', { name: 'Analyze with Stockfish' }).click()
  await expect(page.locator('table.summary')).toBeVisible({ timeout: 60_000 })
  await page.locator('.key-moments button.key-moment').nth(0).click()
  const panel = page.locator('.retry')
  await expect(panel).toContainText('You played Bxd1 here. Find something better.')
  // The lines for this position come from the background pass; the board stays locked until they are there.
  await expect(panel).not.toContainText('Analyzing this position', { timeout: 30_000 })
  // The board is the position before the move (Black's bishop still on g4), with its move animation finished: a tap
  // during the animation lands on a piece that is still sliding.
  await expect(page.locator('[data-square="g4"] [data-piece="bB"]')).toHaveCount(1)
  await expect(page.locator('[data-square="d1"] [data-piece="wQ"]')).toHaveCount(1)
  await expectNoSpoiler(page)
  await check(page, phone)
  return panel
}

async function expectNoSpoiler(page: Page) {
  // textContent, not innerText: hidden text counts too.
  const text = await page.evaluate(() => document.body.textContent ?? '')
  expect(text, 'the page names the answer').not.toContain(BEST)
  await expect(page.locator('.move-verdict')).toHaveCount(0)
}

async function check(page: Page, phone: boolean) {
  if (!phone) return
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth, 'page is wider than the screen').toBeLessThanOrEqual(clientWidth)
}

async function tap(page: Page, from: string, to: string) {
  await page.locator(`[data-square="${from}"]`).click()
  await page.locator(`[data-square="${to}"]`).click()
}

/** G1's puzzle for 5...Bxd1 (ply 10) as saved in localStorage. */
async function bxd1Puzzle(page: Page) {
  return page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('chess-tutor:puzzles') ?? '[]') as {
      id: string
      box: number
      solved: number
      attempts: number
    }[]
    return list.find((p) => p.id.endsWith(':10')) ?? null
  })
}

for (const [name, viewport] of [
  ['desktop, 1280x800', { width: 1280, height: 800 }],
  ['phone, 390x844', { width: 390, height: 844 }],
] as const) {
  const phone = viewport.width === 390

  test.describe(name, () => {
    test.use({ viewport })

    test('replaying the game move shows the refutation, hint 1 gives nothing away, then dxe5 solves it', async ({
      page,
      guard,
    }) => {
      const panel = await retryBxd1(page, phone)
      await tap(page, 'g4', 'd1')
      await expect(panel).toContainText('After Bxd1, White has Bxf7+ Ke7 Nd5#: a forced mate')
      await expect(page.locator('[data-square="d1"] [data-piece="bB"]')).toHaveCount(1)
      await expectNoSpoiler(page)
      await check(page, phone)

      await panel.getByRole('button', { name: 'Hint', exact: true }).click()
      const hints = panel.locator('.retry-hints li')
      await expect(hints).toHaveCount(1)
      const first = await hints.nth(0).innerText()
      expect(first.length, 'hint 1 is empty').toBeGreaterThan(10)
      expect(first, 'hint 1 names the piece').not.toContain('pawn')
      expect(first, 'hint 1 names the square').not.toContain('e5')
      await expectNoSpoiler(page)
      await check(page, phone)

      await panel.getByRole('button', { name: 'Try again' }).click()
      await expect(page.locator('[data-square="g4"] [data-piece="bB"]')).toHaveCount(1)
      // Arrow keys must not step away from a retry that is being solved.
      await page.keyboard.press('ArrowRight')
      await expect(panel).toBeVisible()
      await tap(page, 'd6', 'e5')
      await expect(panel.locator('.puzzle-msg.correct')).toContainText(BEST)
      await expect(hints).toHaveCount(1)
      // The hint came before the answer, so it stays above the verdict and the explanation card.
      await expect(panel.locator('.explain-card')).toBeVisible()
      const hintFirst = await panel.evaluate((el) => {
        const list = el.querySelector('.retry-hints')
        const after = [el.querySelector('.puzzle-msg'), el.querySelector('.explain-card')]
        return !!list && after.every((n) => !!n && !!(list.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING))
      })
      expect(hintFirst, 'the revealed hint is listed above the verdict and the explanation').toBe(true)
      await check(page, phone)

      // A wrong first move counts: back to box 0, one attempt, nothing solved.
      expect(await bxd1Puzzle(page)).toMatchObject({ box: 0, attempts: 1, solved: 0 })

      await panel.getByRole('button', { name: 'Next key moment' }).click()
      await expect(panel).toContainText('You played g6 here. Find something better.')
      // Leaving a retry that is being solved takes ordinary navigation, here a move in the list.
      await page.locator('.moves button.move', { hasText: /^Nxe5/ }).click()
      await expect(page.locator('.retry')).toHaveCount(0)
      await expect(page.locator('.move-verdict')).toContainText('5. Nxe5')

      expect(guard.aborted, 'requests to outside hosts').toEqual([])
      expect(await page.evaluate(() => window.__opened), 'windows the app tried to open').toEqual([])
    })

    test('finding dxe5 at once is a clean solve', async ({ page, guard }) => {
      const panel = await retryBxd1(page, phone)
      await tap(page, 'd6', 'e5')
      await expect(panel.locator('.puzzle-msg.correct')).toContainText(BEST)
      // The success message is followed by the coach's short explanation of the game move.
      await expect(panel).toContainText('Bxd1 is a serious mistake')
      await check(page, phone)
      expect(await bxd1Puzzle(page)).toMatchObject({ box: 1, solved: 1, attempts: 1 })

      await panel.getByRole('button', { name: 'Back to review' }).click()
      await expect(page.locator('.retry')).toHaveCount(0)
      await expect(page.locator('.move-verdict')).toBeVisible()

      expect(guard.aborted, 'requests to outside hosts').toEqual([])
    })

    test('a move the cached lines do not cover is checked by the engine', async ({ page, guard }) => {
      const panel = await retryBxd1(page, phone)
      // 5...a6 leaves the bishop on g4 and the f7 square to White; it is in no cached line and is not the game move.
      await tap(page, 'a7', 'a6')
      await expect(panel.locator('.puzzle-msg.wrong')).toContainText('After a6, White has', { timeout: 30_000 })
      await expect(panel.getByRole('button', { name: 'Try again' })).toBeVisible()
      await check(page, phone)
      expect(await bxd1Puzzle(page)).toMatchObject({ box: 0, attempts: 1, solved: 0 })

      expect(guard.aborted, 'requests to outside hosts').toEqual([])
    })

    test('Show answer names dxe5 and explains why Bxd1 loses', async ({ page, guard }) => {
      const panel = await retryBxd1(page, phone)
      await panel.getByRole('button', { name: 'Show answer' }).click()
      await expect(panel).toContainText('The answer was dxe5.')
      await expect(panel).toContainText('Bxd1 Bxf7+ Ke7 Nd5#')
      await check(page, phone)
      // One position, one engine line: the line under the graph starts as the card's main line does.
      await expect(page.locator('.explain-line .line-move').first()).toBeVisible()
      const cardLine = (await page.locator('.explain-line .line-move').allInnerTexts()).slice(0, 6).join(' ')
      await expect(page.locator('.move-verdict')).toContainText(`engine line: ${cardLine}`)
      expect(await bxd1Puzzle(page)).toMatchObject({ box: 0, attempts: 1, solved: 0 })
      // A reveal is final: playing the answer now does not turn it into a solve.
      await expect(panel.getByRole('button', { name: 'Show answer' })).toHaveCount(0)
      await expect(panel.getByRole('button', { name: 'Hint', exact: true })).toHaveCount(0)

      // Navigation leaves retry mode.
      await page.getByRole('button', { name: 'Previous move' }).click()
      await expect(page.locator('.retry')).toHaveCount(0)

      expect(guard.aborted, 'requests to outside hosts').toEqual([])
    })
  })
}
