// Retry mode (T-5): a key moment on a live board. The learner looks for a better move than the one they played, with
// the coach's hint ladder if they want it; the first outcome feeds the moment's puzzle in spaced repetition. The
// judging rules and the attempt's state live in retry.ts, where they are tested; the panel is components/Retry.tsx.

import { Chess } from 'chess.js'
import { useCallback, useMemo, useRef, useState } from 'react'
import { coach, levelFromElo, positionInput, type CoachInput } from './coach'
import type { EngineEval } from './engine'
import type { ParsedGame } from './game'
import type { KeyMoment } from './keyMoments'
import {
  CHECK_DEPTH,
  initialRetry,
  judgeEval,
  judgeKnown,
  outcome,
  recordOutcome,
  refutationText,
  retryReducer,
  type RetryAction,
  type RetryState,
} from './retry'
import type { GameReview } from './review'
import { listPuzzles, savePuzzles } from './store'
import { getEngine } from './useReview'

const ARROW = 'rgba(40, 140, 60, 0.85)'

interface Options {
  game: ParsedGame
  review: GameReview | null
  gameKey: string
  /** Cached engine lines by position index, and the way to ask for more (from useReview). */
  lines: Record<number, EngineEval[]>
  requestLines: (positionIndex: number) => void
}

/** Moves that still decide the outcome: while one is pending the learner has not finished this retry. */
export const isSolving = (s: RetryState) => s.status === 'solving' || s.status === 'checking' || s.status === 'wrong'

/**
 * The state of one retry and what the review screen needs to show it: options for its board and the panel for its
 * side column. Not a component, because the board and the panel sit in different columns of the review layout.
 */
export function useRetry({ game, review, gameKey, lines, requestLines }: Options) {
  const [moment, setMoment] = useState<KeyMoment | null>(null)
  const [state, setState] = useState<RetryState>(initialRetry)
  const [fen, setFen] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  // Read by async engine callbacks, which must see the state of now, not of when the search started.
  const stateRef = useRef(state)
  const recorded = useRef(false)
  // Bumped on every new retry or exit, so a check that finishes after the learner has moved on is dropped.
  const session = useRef(0)

  const ply = moment?.ply ?? 0
  const move = review && moment ? review.moves[ply - 1] : undefined
  const before = moment ? game.fens[ply - 1] : ''
  const positionLines = moment ? lines[ply - 1] : undefined
  const ready = !!positionLines?.length

  const dispatch = useCallback(
    (a: RetryAction) => {
      const next = retryReducer(stateRef.current, a)
      stateRef.current = next
      setState(next)
      // The first outcome counts, as on the Puzzles tab: a wrong move or a reveal is final for the schedule even if
      // the learner then finds the move.
      if (!recorded.current && moment && next.status !== 'solving' && next.status !== 'checking') {
        recorded.current = true
        const puzzles = listPuzzles()
        const updated = recordOutcome(puzzles, `${gameKey}:${moment.ply}`, outcome(next), Date.now())
        if (updated !== puzzles) savePuzzles(updated)
      }
    },
    [moment, gameKey],
  )

  const begin = useCallback(
    (m: KeyMoment) => {
      session.current++
      recorded.current = false
      stateRef.current = initialRetry
      setState(initialRetry)
      setMoment(m)
      setFen(game.fens[m.ply - 1])
      setSelected(null)
      requestLines(m.ply - 1)
    },
    [game, requestLines],
  )

  const leave = useCallback(() => {
    session.current++
    setMoment(null)
    setSelected(null)
  }, [])

  // The coach sees the position, the cached lines and the game move with the main pass's reply to it.
  const coached = useMemo(() => {
    if (!moment || !move || !positionLines?.length) return null
    const elo = game.headers[`${moment.color === 'w' ? 'White' : 'Black'}Elo`]
    const input: CoachInput = positionInput({
      fen: before,
      lines: positionLines,
      played: review ? { san: move.san, fenAfter: game.fens[ply], reply: review.evals[ply] } : undefined,
      level: levelFromElo(elo),
    })
    try {
      return coach(input)
    } catch (e) {
      // A coach failure must not blank the retry: the learner can still play and be judged without its words.
      console.warn('coach failed for this position', e)
      return null
    }
  }, [moment, move, positionLines, before, review, game, ply])

  const solved = (san: string, how: string) =>
    dispatch({ type: 'judged', correct: true, message: `Correct! ${san} ${how}` })

  const tryMove = (from: string, to: string): boolean => {
    if (!moment || !move || !review || !ready || stateRef.current.status !== 'solving') return false
    const chess = new Chess(before)
    const best = move.bestUci ?? ''
    const promotion = best.slice(0, 4) === from + to && best[4] ? best[4] : 'q'
    let played
    try {
      played = chess.move({ from, to, promotion })
    } catch {
      return false
    }
    const fenAfter = chess.fen()
    setFen(fenAfter)
    setSelected(null)
    const uci = played.from + played.to + (played.promotion ?? '')
    const gameMove = game.moves[ply - 1]
    const verdict = judgeKnown(uci, {
      bestUci: best,
      playedUci: gameMove.from + gameMove.to + (gameMove.promotion ?? ''),
      lines: positionLines ?? [],
      moverColor: moment.color,
      bestWin: move.winBefore,
    })
    if (verdict === 'best') {
      solved(played.san, "is the engine's top move.")
    } else if (verdict === 'tolerated') {
      solved(played.san, 'keeps nearly all of your winning chances.')
    } else if (verdict === 'played') {
      // The game move was searched in the main pass: say what it allows without asking the engine again.
      dispatch({
        type: 'judged',
        correct: false,
        message: refutationText({ san: played.san, fenAfter, reply: review.evals[ply], moverColor: moment.color }),
      })
    } else {
      dispatch({ type: 'checking', message: 'Checking your move…' })
      const mine = session.current
      const san = played.san
      getEngine()
        .evaluate(fenAfter, CHECK_DEPTH)
        .then((reply) => {
          if (session.current !== mine) return
          const finished = !reply.bestMove
          const mateDelivered = finished && chess.isCheckmate()
          if (judgeEval(reply, moment.color, move.winBefore, { finished, mateDelivered })) {
            solved(san, 'works too.')
          } else {
            dispatch({ type: 'judged', correct: false, message: refutationText({ san, fenAfter, reply, moverColor: moment.color }) })
          }
        })
        .catch(() => {
          if (session.current !== mine) return
          // Not judged, so not counted: back to solving with the position reset.
          stateRef.current = { ...stateRef.current, status: 'solving', message: 'Could not check that move. Try another.' }
          setState(stateRef.current)
          setFen(before)
        })
    }
    return true
  }

  const tryAgain = () => {
    dispatch({ type: 'tryAgain' })
    setFen(before)
    setSelected(null)
  }

  const reveal = () => {
    dispatch({ type: 'reveal', message: `The answer was ${move?.bestSan ?? '?'}.` })
    setFen(before)
    setSelected(null)
  }

  const onSquareClick = ({ square, piece }: { square: string; piece: { pieceType: string } | null }) => {
    if (!moment || !ready || state.status !== 'solving') return
    const mine = piece && piece.pieceType[0] === moment.color
    if (selected && !mine) {
      tryMove(selected, square)
      return
    }
    setSelected(mine ? square : null)
  }

  const showArrow = !!moment && (state.hintLevel === 3 || state.status === 'revealed') && !!move?.bestUci
  const boardOptions = moment
    ? {
        position: fen,
        allowDragging: ready && state.status === 'solving',
        canDragPiece: ({ piece }: { piece: { pieceType: string } }) => piece.pieceType[0] === moment.color,
        onPieceDrop: ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) =>
          targetSquare ? tryMove(sourceSquare, targetSquare) : false,
        onSquareClick,
        squareStyles: selected ? { [selected]: { background: 'rgba(255, 213, 0, 0.5)' } } : {},
        arrows: showArrow && move?.bestUci ? [{ startSquare: move.bestUci.slice(0, 2), endSquare: move.bestUci.slice(2, 4), color: ARROW }] : [],
      }
    : null

  return { moment, state, begin, leave, boardOptions, ready, coached, tryAgain, reveal, hint: () => dispatch({ type: 'hint' }) }
}

export type RetryController = ReturnType<typeof useRetry>
