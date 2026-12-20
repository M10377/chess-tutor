import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { userColor, type ParsedGame } from '../lib/game'
import { formatEval, type MoveLabel } from '../lib/review'
import { REVIEW_DEPTH, uciToSan, useReview } from '../lib/useReview'
import { keyMoments, keyMomentSide, type KeyMoment } from '../lib/keyMoments'
import { gameKey } from '../lib/store'
import { loadSettings, saveSettings, type Settings } from '../lib/settings'
import { isSolving, useRetry } from '../lib/useRetry'
import { useNarrow } from '../lib/useNarrow'
import { gameSummaryQuestion, moveHandoff } from '../lib/tutor'
import { AskClaude } from './AskClaude'
import { EvalBar } from './EvalBar'
import { EvalGraph } from './EvalGraph'
import { KeyMoments } from './KeyMoments'
import { RetryPanel } from './Retry'
import { SettingsButton } from './Settings'

const PLURAL = { inaccuracy: 'Inaccuracies', mistake: 'Mistakes', miss: 'Misses', blunder: 'Blunders' } as const
const SYMBOL: Partial<Record<MoveLabel, string>> = { inaccuracy: '?!', mistake: '?', miss: '\u2717', blunder: '??' }
// On a phone the default 13px coordinates sit on the pieces of the edge squares. Smaller and in the top corners, the
// emptiest part of a square (pieces are widest at their base), they clear them; the file letter moves up from the
// bottom right corner, where every piece's base reaches.
const NARROW_ALPHA = { fontSize: '9px', lineHeight: 1, top: 1, bottom: 'auto', right: 2 }
const NARROW_NUMERIC = { fontSize: '9px', lineHeight: 1, top: 1, left: 2 }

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
  const { review, progress, error, start, lines, requestLines, lineErrors } = useReview(game, pgn, username, meta)
  const key = useMemo(() => gameKey(game), [game])
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const changeSettings = useCallback((s: Settings) => {
    setSettings(s)
    saveSettings(s)
  }, [])
  const retry = useRetry({ game, review, gameKey: key, lines, requestLines, lineErrors })
  const { leave: leaveRetry, begin: beginRetry } = retry
  const retrying = retry.moment !== null
  // While a move is still to be found, the verdict, the engine line and the arrow would give the answer away.
  const hideAnswer = retrying && isSolving(retry.state)

  const setPlyClamped = useCallback((p: number) => setPly(Math.max(0, Math.min(last, p))), [last])
  // Every way of moving through the game leaves retry mode: the board is the game's again.
  const go = useCallback(
    (p: number) => {
      leaveRetry()
      setPlyClamped(p)
    },
    [leaveRetry, setPlyClamped],
  )
  const userSide = userColor(game.headers, username)?.[0] as 'w' | 'b' | undefined
  const side = useMemo(() => (review ? keyMomentSide(review, userSide ?? null) : null), [review, userSide])
  const moments = useMemo(() => (review && side ? keyMoments(review, side.color) : []), [review, side])
  // A key moment is retried from the mover's seat, in the position they had to find a move in.
  const selectMoment = useCallback(
    (m: KeyMoment) => {
      setPlyClamped(m.ply - 1)
      setOrientation(m.color === 'w' ? 'white' : 'black')
      beginRetry(m, settings.hints === 'answer')
    },
    [setPlyClamped, beginRetry, settings.hints],
  )
  // The chat handoff for move `p`, with the cached lines of the position before it when the background pass has them.
  const handoff = (p: number, mode: 'explain' | 'hint') =>
    review ? moveHandoff(game, review, p, lines[p - 1], { depth: settings.depth, mode }) : ''
  const narrow = useNarrow()
  const stickyRef = useRef<HTMLDivElement | null>(null)
  const panelRef = useRef<HTMLElement | null>(null)
  const momentPly = retry.moment?.ply
  // On a phone the board sticks to the top during a retry; bring the panel up under it, so the board and the
  // buttons that act on it are on screen together.
  useEffect(() => {
    if (!narrow || momentPly === undefined || !panelRef.current || !stickyRef.current) return
    const top = panelRef.current.getBoundingClientRect().top + window.scrollY
    window.scrollTo({ top: Math.max(0, top - stickyRef.current.offsetHeight - 8) })
  }, [narrow, momentPly])
  const nextMoment = retry.moment ? moments[moments.findIndex((m) => m.ply === retry.moment?.ply) + 1] : undefined

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      // A stray key press must not throw away a retry that is still being solved.
      if (hideAnswer) return
      if (e.key === 'ArrowLeft') go(ply - 1)
      else if (e.key === 'ArrowRight') go(ply + 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(last)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ply, last, go, hideAnswer])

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
  // Where the three-line search has this position, its first line stands in for the main pass's: the explanation card
  // shows that line, and one screen must not show two different engine lines for one position.
  const evalNow = lines[ply]?.[0] ?? review?.evals[ply]
  const arrows = useMemo(
    () =>
      !hideAnswer && moveReview?.bestUci && moveReview.label !== 'good'
        ? [{ startSquare: moveReview.bestUci.slice(0, 2), endSquare: moveReview.bestUci.slice(2, 4), color: 'rgba(40, 140, 60, 0.8)' }]
        : [],
    [moveReview, hideAnswer],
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
    <div className={`replay${retrying ? ' retrying' : ''}`}>
      <div className="board-col">
        <div className="board-sticky" ref={stickyRef}>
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
                  ...(narrow && { alphaNotationStyle: NARROW_ALPHA, numericNotationStyle: NARROW_NUMERIC }),
                  ...retry.boardOptions,
                }}
              />
            </div>
          </div>
          <div className="player">{player(bottom)}</div>
        </div>
        <div className="controls">
          <button onClick={() => go(0)} aria-label="Start">⏮</button>
          <button onClick={() => go(ply - 1)} aria-label="Previous move">◀</button>
          <button onClick={() => go(ply + 1)} aria-label="Next move">▶</button>
          <button onClick={() => go(last)} aria-label="End">⏭</button>
          <button onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}>Flip</button>
        </div>
      </div>
      <div className="side-col">
        <div className="side-top">
          <button className="link" onClick={onBack}>← Back to games</button>
          <SettingsButton settings={settings} onChange={changeSettings} />
        </div>
        <h2>
          {h.White ?? 'White'} vs {h.Black ?? 'Black'}
        </h2>
        <p className="muted small game-meta">
          {[h.Result, h.Termination, h.Date?.includes('?') ? undefined : h.Date?.replaceAll('.', '-'), h.ECOUrl?.split('/').pop()?.replaceAll('-', ' ')]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {retrying && (
          <RetryPanel
            ref={panelRef}
            retry={retry}
            next={nextMoment}
            onNext={selectMoment}
            onBack={leaveRetry}
            settings={settings}
            ask={(mode) => (retry.moment ? handoff(retry.moment.ply, mode) : '')}
          />
        )}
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
            {!hideAnswer && (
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
            )}
            {/* While a retry is being solved these prompts would name the answer; the retry panel offers a hint. */}
            {!hideAnswer && (
              <div className="row">
                {moveReview && <AskClaude context="about this move" prompt={() => handoff(ply, 'explain')} />}
                <AskClaude context="to coach this game" prompt={() => gameSummaryQuestion(game, pgn, review, userSide ?? null)} />
              </div>
            )}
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
        {review && side && <KeyMoments
            review={review}
            side={side}
            onSelect={selectMoment}
            action={settings.hints === 'answer' ? 'See the answer' : 'Retry'}
            activePly={retry.moment?.ply}
          />}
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
        <p className="muted small keys-tip">Tip: use the ← and → keys to step through moves.</p>
      </div>
    </div>
  )
}
