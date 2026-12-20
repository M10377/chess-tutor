import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { userColor, type ParsedGame } from '../lib/game'
import { formatEval, type MoveLabel } from '../lib/review'
import { REVIEW_DEPTH, uciToSan, useReview } from '../lib/useReview'
import { keyMomentSide, type KeyMoment } from '../lib/keyMoments'
import { gameSummaryQuestion, moveQuestion } from '../lib/tutor'
import { AskClaude } from './AskClaude'
import { EvalBar } from './EvalBar'
import { EvalGraph } from './EvalGraph'
import { KeyMoments } from './KeyMoments'

const PLURAL = { inaccuracy: 'Inaccuracies', mistake: 'Mistakes', miss: 'Misses', blunder: 'Blunders' } as const
const SYMBOL: Partial<Record<MoveLabel, string>> = { inaccuracy: '?!', mistake: '?', miss: '\u2717', blunder: '??' }
const LABEL_TEXT: Record<MoveLabel, string> = {
  best: 'Best move',
  good: 'Good move',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  miss: 'Miss',
  blunder: 'Blunder',
}

interface Props {
  game: ParsedGame
  pgn: string
  username: string
  meta?: { time?: number; timeClass?: string }
  orientation: 'white' | 'black'
  onBack: () => void
}

export function Replay({ game, pgn, username, meta, orientation: initialOrientation, onBack }: Props) {
  // ply = number of half-moves played; 0 = start position.
  const [ply, setPly] = useState(0)
  const [orientation, setOrientation] = useState(initialOrientation)
  const last = game.moves.length
  const activeRef = useRef<HTMLButtonElement | null>(null)
  const movesRef = useRef<HTMLDivElement | null>(null)
  const { review, progress, error, start } = useReview(game, pgn, username, meta)

  const go = useCallback((p: number) => setPly(Math.max(0, Math.min(last, p))), [last])
  const userSide = userColor(game.headers, username)?.[0] as 'w' | 'b' | undefined
  const side = useMemo(() => (review ? keyMomentSide(review, userSide ?? null) : null), [review, userSide])
  // A key moment is studied from the mover's seat, in the position they had to find a move in.
  const selectMoment = useCallback(
    (m: KeyMoment) => {
      go(m.ply - 1)
      setOrientation(m.color === 'w' ? 'white' : 'black')
    },
    [go],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowLeft') go(ply - 1)
      else if (e.key === 'ArrowRight') go(ply + 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(last)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ply, last, go])

  useEffect(() => {
    // Keep the current move visible by scrolling only the move list, never the page,
    // so on phones the board stays on screen while stepping through moves.
    const box = movesRef.current
    const el = activeRef.current
    if (!box) return
    if (!el) {
      box.scrollTop = 0
      return
    }
    const top = el.offsetTop
    const bottom = top + el.offsetHeight
    if (top < box.scrollTop) box.scrollTop = top
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight
  }, [ply])

  const lastMove = ply > 0 ? game.moves[ply - 1] : null
  const moveReview = review && ply > 0 ? review.moves[ply - 1] : null
  const evalNow = review?.evals[ply]
  const arrows = useMemo(
    () =>
      moveReview?.bestUci && moveReview.label !== 'good'
        ? [{ startSquare: moveReview.bestUci.slice(0, 2), endSquare: moveReview.bestUci.slice(2, 4), color: 'rgba(40, 140, 60, 0.8)' }]
        : [],
    [moveReview],
  )
  const bestLine = useMemo(() => {
    if (!evalNow?.pv.length) return ''
    // Convert the engine's line from the current position to SAN, stopping at the first bad move.
    const out: string[] = []
    let fen = game.fens[ply]
    for (const uci of evalNow.pv.slice(0, 6)) {
      const san = uciToSan(fen, uci)
      if (!san) break
      out.push(san)
      const c = new Chess(fen)
      c.move(san)
      fen = c.fen()
    }
    return out.join(' ')
  }, [evalNow, game, ply])
  const squareStyles = useMemo(
    () =>
      lastMove
        ? {
            [lastMove.from]: { background: 'rgba(255, 213, 0, 0.4)' },
            [lastMove.to]: { background: 'rgba(255, 213, 0, 0.5)' },
          }
        : {},
    [lastMove],
  )

  const h = game.headers
  const top = orientation === 'white' ? 'Black' : 'White'
  const bottom = orientation === 'white' ? 'White' : 'Black'
  const player = (c: string) => `${h[c] ?? c}${h[`${c}Elo`] ? ` (${h[`${c}Elo`]})` : ''}`

  const rows: { n: number; white?: number; black?: number }[] = []
  game.moves.forEach((m, i) => {
    const n = Math.floor(i / 2) + 1
    if (m.color === 'w' || rows.length === 0) rows.push({ n, white: m.color === 'w' ? i + 1 : undefined })
    if (m.color === 'b') rows[rows.length - 1].black = i + 1
  })

  return (
    <div className="replay">
      <div className="board-col">
        <div className="player">{player(top)}</div>
        <div className="board-row">
        {review && <EvalBar evaluation={evalNow} orientation={orientation} />}
        <div className="board">
          <Chessboard
            options={{
              position: game.fens[ply],
              boardOrientation: orientation,
              allowDragging: false,
              squareStyles,
              arrows,
              allowDrawingArrows: false,
              animationDurationInMs: 150,
            }}
          />
        </div>
        </div>
        <div className="player">{player(bottom)}</div>
        <div className="controls">
          <button onClick={() => go(0)} aria-label="Start">⏮</button>
          <button onClick={() => go(ply - 1)} aria-label="Previous move">◀</button>
          <button onClick={() => go(ply + 1)} aria-label="Next move">▶</button>
          <button onClick={() => go(last)} aria-label="End">⏭</button>
          <button onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}>Flip</button>
        </div>
      </div>
      <div className="side-col">
        <button className="link" onClick={onBack}>← Back to games</button>
        <h2>
          {h.White ?? 'White'} vs {h.Black ?? 'Black'}
        </h2>
        <p className="muted small">
          {[h.Result, h.Termination, h.Date?.includes('?') ? undefined : h.Date?.replaceAll('.', '-'), h.ECOUrl?.split('/').pop()?.replaceAll('-', ' ')]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {review ? (
          <div className="review">
            <table className="summary">
              <thead>
                <tr><th></th><th>{h.White ?? 'White'}</th><th>{h.Black ?? 'Black'}</th></tr>
              </thead>
              <tbody>
                <tr><td>Accuracy</td><td className="acc">{review.accuracy.w.toFixed(1)}</td><td className="acc">{review.accuracy.b.toFixed(1)}</td></tr>
                {(['inaccuracy', 'mistake', 'miss', 'blunder'] as const).map((l) => (
                  <tr key={l}>
                    <td><span className={`sym ${l}`}>{SYMBOL[l]}</span> {PLURAL[l]}</td>
                    <td>{review.counts.w[l]}</td>
                    <td>{review.counts.b[l]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <EvalGraph review={review} ply={ply} onSelect={go} />
            <div className="move-verdict">
              {moveReview ? (
                <>
                  <strong className={moveReview.label}>
                    {Math.ceil(moveReview.ply / 2)}{moveReview.color === 'w' ? '.' : '...'} {moveReview.san}: {LABEL_TEXT[moveReview.label]}
                  </strong>
                  {moveReview.bestSan && moveReview.label !== 'good' && <span> · best was <b>{moveReview.bestSan}</b> (green arrow)</span>}
                </>
              ) : (
                <span className="muted">Start position</span>
              )}
              {evalNow && (
                <div className="muted small">
                  Eval {formatEval(evalNow)}{bestLine && <> · engine line: {bestLine}</>}
                </div>
              )}
            </div>
            <div className="row">
              {moveReview && (
                <AskClaude label="Ask Claude about this move" prompt={() => moveQuestion(game, pgn, review, ply)} />
              )}
              <AskClaude
                label="Ask Claude to coach this game"
                prompt={() => gameSummaryQuestion(game, pgn, review, userSide ?? null)}
              />
            </div>
          </div>
        ) : (
          <div className="review-start">
            {progress === null ? (
              <button className="primary" onClick={start}>Analyze with Stockfish</button>
            ) : (
              <>
                <div className="progress"><div style={{ width: `${progress * 100}%` }} /></div>
                <p className="muted small">Analyzing… {Math.round(progress * 100)}% (depth {REVIEW_DEPTH})</p>
              </>
            )}
            {error && <p className="error">{error}</p>}
          </div>
        )}
        {review && side && <KeyMoments review={review} side={side} onSelect={selectMoment} />}
        <div className="moves" ref={movesRef}>
          {rows.map((r) => (
            <div className="move-row" key={r.n}>
              <span className="num">{r.n}.</span>
              {[r.white, r.black].map((p, k) =>
                p ? (
                  <button
                    key={k}
                    ref={p === ply ? activeRef : undefined}
                    className={`move ${p === ply ? 'active' : ''} ${review?.moves[p - 1].label ?? ''}`}
                    onClick={() => go(p)}
                  >
                    {game.moves[p - 1].san}
                    {review && SYMBOL[review.moves[p - 1].label]}
                  </button>
                ) : (
                  <span key={k} className="move">{k === 0 ? '…' : ''}</span>
                ),
              )}
            </div>
          ))}
        </div>
        <p className="muted small">Tip: use the ← and → keys to step through moves.</p>
      </div>
    </div>
  )
}
