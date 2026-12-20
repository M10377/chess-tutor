// The board-aware handoff (T-7): 'Ask Claude' and 'Ask ChatGPT' open a chat with the position, the engine's lines and
// the learner's question in the link. window.open is stubbed by the fixture, so the links are only recorded: nothing
// reaches claude.ai or chatgpt.com. G1's lines come from the real engine (see review.spec.ts for why they are stable).
import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

const fixtures = JSON.parse(
  readFileSync(new URL('../docs/benchmark/fixtures/fixtures.json', import.meta.url), 'utf8'),
) as { games: { id: string; pgn: string }[] }
const G1_PGN = fixtures.games.find((g) => g.id === 'G1')?.pgn
if (!G1_PGN) throw new Error('docs/benchmark/fixtures/fixtures.json has no game G1')

const FEN_BEFORE_BXD1 = 'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P1b1/2N5/PPPP1PPP/R1BQK2R b KQkq - 0 5'
const REFUTATION = 'Bxd1 Bxf7+ Ke7 Nd5#'
const CLAUDE = 'https://claude.ai/new?q='
const CHATGPT = 'https://chatgpt.com/?q='

/** The URL the app last asked to open, and its prefilled prompt. */
async function lastOpened(page: Page, count: number) {
  await expect.poll(() => page.evaluate(() => window.__opened.length)).toBe(count)
  const url = await page.evaluate(() => window.__opened[window.__opened.length - 1])
  return { url, q: new URL(url).searchParams.get('q') ?? '' }
}

async function noOverflow(page: Page) {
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
  const phone = viewport.width === 390

  test.describe(name, () => {
    test.use({ viewport })

    test('hint handoff during a retry, both buttons on the explanation card, and the move verdict', async ({
      page,
      guard,
    }) => {
      await page.goto('/')
      await page.getByText('Or paste a PGN').click()
      await page.locator('.paste textarea').fill(G1_PGN!)
      await page.getByRole('button', { name: 'Open game' }).click()
      await page.getByRole('button', { name: 'Analyze with Stockfish' }).click()
      await expect(page.locator('table.summary')).toBeVisible({ timeout: 60_000 })

      // While the retry is being solved only the hint handoff is offered; the move and game prompts would name the
      // answer.
      await page.locator('.key-moments button.key-moment').nth(0).click()
      const panel = page.locator('.retry')
      await expect(panel).not.toContainText('Analyzing this position', { timeout: 30_000 })
      await expect(page.getByRole('button', { name: /about this move|coach this game/ })).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^Ask (Claude|ChatGPT)$/ })).toHaveCount(0)
      await panel.getByRole('button', { name: 'Ask Claude for a hint' }).click()
      let opened = await lastOpened(page, 1)
      expect(opened.url.startsWith(CLAUDE), opened.url).toBe(true)
      expect(opened.q).toContain('Do NOT name the move')
      expect(opened.q).toContain(`Position (FEN): ${FEN_BEFORE_BXD1}`)
      await panel.getByRole('button', { name: 'Ask ChatGPT for a hint' }).click()
      opened = await lastOpened(page, 2)
      expect(opened.url.startsWith(CHATGPT), opened.url).toBe(true)
      expect(opened.q).toContain('Do NOT name the move')
      // Still solving: the handoff gave nothing away on the page.
      expect(await page.evaluate(() => document.body.textContent ?? '')).not.toContain('dxe5')
      if (phone) await noOverflow(page)

      // The explanation card: explain mode at the chosen depth (Normal by default).
      await panel.getByRole('button', { name: 'Show answer' }).click()
      const card = page.locator('.explain-card')
      await expect(card).toBeVisible()
      await card.getByRole('button', { name: 'Ask Claude', exact: true }).click()
      opened = await lastOpened(page, 3)
      expect(opened.url.startsWith(CLAUDE), opened.url).toBe(true)
      expect(opened.q).toContain(FEN_BEFORE_BXD1)
      expect(opened.q).toContain(REFUTATION)
      expect(opened.q).toContain('Answer in at most 120 words.')
      expect(opened.q).not.toContain('Do NOT name the move')
      await card.getByRole('button', { name: 'Ask ChatGPT', exact: true }).click()
      opened = await lastOpened(page, 4)
      expect(opened.url.startsWith(CHATGPT), opened.url).toBe(true)
      expect(opened.q).toContain(FEN_BEFORE_BXD1)
      expect(opened.q).toContain(REFUTATION)
      if (phone) await noOverflow(page)

      // The move verdict for 5...Bxd1, and the game summary which gained a ChatGPT button.
      await panel.getByRole('button', { name: 'Back to review' }).click()
      await page.locator('.moves button.move', { hasText: 'Bxd1' }).click()
      await expect(page.locator('.move-verdict')).toContainText('5... Bxd1')
      await page.getByRole('button', { name: 'Ask ChatGPT about this move' }).click()
      opened = await lastOpened(page, 5)
      expect(opened.url.startsWith(CHATGPT), opened.url).toBe(true)
      expect(opened.q).toContain(FEN_BEFORE_BXD1)
      expect(opened.q).toContain(REFUTATION)
      await page.getByRole('button', { name: 'Ask ChatGPT to coach this game' }).click()
      opened = await lastOpened(page, 6)
      expect(opened.url.startsWith(CHATGPT), opened.url).toBe(true)
      expect(opened.q).toContain('act as my chess coach')

      expect(guard.aborted, 'requests to outside hosts').toEqual([])
    })
  })
}
