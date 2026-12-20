import { Chess } from 'chess.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Engine, type EngineEval } from './engine'
import { userColor, type ParsedGame } from './game'
import { keyMoments, keyMomentSide } from './keyMoments'
import { buildReview, type GameReview } from './review'
import { gameKey, loadEvals, loadLines, recordReview, saveEvals, saveLines } from './store'

export const REVIEW_DEPTH = 16
/** Extra engine lines for key positions: depth and number of lines. */
export const LINES_DEPTH = 16
export const LINES_MULTIPV = 3

let shared: Engine | null = null
/** One engine (one Web Worker) for the whole app; its searches are queued. One that has failed is replaced. */
export function getEngine(): Engine {
  if (shared?.broken) {
    shared.terminate()
    shared = null
  }
  shared ??= new Engine()
  return shared
}

export function uciToSan(fen: string, uci: string): string | undefined {
  try {
    const c = new Chess(fen)
    return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
  } catch {
    return undefined
  }
}

export function reviewFromEvals(game: ParsedGame, evals: EngineEval[]): GameReview {
  return buildReview(game.moves, evals, (ply, uci) => uciToSan(game.fens[ply], uci))
}

export function cachedReview(game: ParsedGame): GameReview | null {
  const evals = loadEvals(gameKey(game), REVIEW_DEPTH)
  return evals && evals.length === game.fens.length ? reviewFromEvals(game, evals) : null
}

/**
 * Analyze every position of a game, cache the result, and record the game summary and puzzles.
 * `shouldStop` is checked between positions so a batch can be cancelled.
 */
export async function analyzeGame(
  game: ParsedGame,
  pgn: string,
  username: string,
  onProgress?: (fraction: number) => void,
  shouldStop?: () => boolean,
  meta?: { time?: number; timeClass?: string },
): Promise<GameReview | null> {
  const engine = getEngine()
  const evals: EngineEval[] = []
  for (let i = 0; i < game.fens.length; i++) {
    if (shouldStop?.()) return null
    evals.push(await engine.evaluate(game.fens[i], REVIEW_DEPTH))
    onProgress?.((i + 1) / game.fens.length)
  }
  saveEvals(gameKey(game), REVIEW_DEPTH, evals)
  const review = reviewFromEvals(game, evals)
  recordReview(game, pgn, review, username, meta)
  return review
}

export function useReview(game: ParsedGame, pgn: string, username: string, meta?: { time?: number; timeClass?: string }) {
  const [review, setReview] = useState<GameReview | null>(() => cachedReview(game))
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const key = useMemo(() => gameKey(game), [game])
  const [lines, setLines] = useState<Record<number, EngineEval[]>>(() => loadLines(key, LINES_DEPTH))
  // The latest lines and the positions being searched, read by requestLines without waiting for a render.
  const linesRef = useRef(lines)
  const pending = useRef(new Set<number>())
  // Positions whose last search failed, so a screen waiting on their lines can say so and offer to ask again.
  const [lineErrors, setLineErrors] = useState<Record<number, boolean>>({})

  const start = useCallback(async () => {
    setError(null)
    setProgress(0)
    try {
      setReview(await analyzeGame(game, pgn, username, setProgress, undefined, meta))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The engine failed to run.')
    } finally {
      setProgress(null)
    }
  }, [game, pgn, username, meta])

  /** Compute (once) the engine's best lines for the position game.fens[positionIndex]; results land in `lines`. */
  const requestLines = useCallback(
    (positionIndex: number) => {
      const fen = game.fens[positionIndex]
      if (fen === undefined || linesRef.current[positionIndex] || pending.current.has(positionIndex)) return
      pending.current.add(positionIndex)
      setLineErrors((e) => (e[positionIndex] ? { ...e, [positionIndex]: false } : e))
      getEngine()
        .evaluateLines(fen, LINES_DEPTH, LINES_MULTIPV)
        .then((found) => {
          linesRef.current = { ...linesRef.current, [positionIndex]: found }
          saveLines(key, LINES_DEPTH, linesRef.current)
          setLines(linesRef.current)
        })
        // Extra lines are a bonus: a failed search leaves the review as it is (the main pass reports engine errors),
        // and the position can be asked for again. The failure is kept for a retry that is waiting on these lines.
        .catch((e) => {
          console.warn('engine lines failed for this position', e)
          setLineErrors((errs) => ({ ...errs, [positionIndex]: true }))
        })
        .finally(() => pending.current.delete(positionIndex))
    },
    [game, key],
  )

  const color = userColor(game.headers, username)
  const side = color === 'white' ? 'w' : color === 'black' ? 'b' : null
  useEffect(() => {
    if (!review) return
    // Only the positions before the key mistakes are searched without being asked: a 3-line search costs about four
    // single-line ones, so doing every position would slow the review down a lot. They run after the review is shown,
    // queued behind any search already running.
    const { color: who } = keyMomentSide(review, side)
    for (const m of keyMoments(review, who)) if (m.primary) requestLines(m.ply - 1)
  }, [review, side, requestLines])

  return { review, progress, error, start, lines, requestLines, lineErrors }
}
