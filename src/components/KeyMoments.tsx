import { useMemo } from 'react'
import { keyMoments, type KeyMoment } from '../lib/keyMoments'
import type { GameReview, MoveLabel } from '../lib/review'

const SEVERITY: Partial<Record<MoveLabel, string>> = {
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  miss: 'Miss',
  blunder: 'Blunder',
}
const SIDE = { w: 'White', b: 'Black' } as const

interface Props {
  review: GameReview
  side: { color: 'w' | 'b'; guessed: boolean }
  onSelect: (moment: KeyMoment) => void
  /** What a card does: retry the move, or (with 'Show answer right away') show the answer. */
  action?: string
  /** The ply of the moment being retried, if any: its card is marked as the current one. */
  activePly?: number
}

/** The player's few worst moves as cards. A card never names the better move: finding it is the exercise. */
export function KeyMoments({ review, side, onSelect, action = 'Retry', activePly }: Props) {
  const moments = useMemo(() => keyMoments(review, side.color), [review, side.color])
  const name = SIDE[side.color]

  return (
    <section className="key-moments">
      <h3>
        {moments.length === 0 ? 'Your key moments' : moments.length === 1 ? 'Your key moment' : `Your ${moments.length} key moments`}
      </h3>
      {side.guessed && (
        <p className="muted small">
          Showing {name}'s moments (the side with more errors). Set your chess.com username on the Games tab to see
          your own.
        </p>
      )}
      {moments.length === 0 ? (
        <p className="muted small">No key moments for {name}: no inaccuracies, mistakes, misses or blunders.</p>
      ) : (
        <div className="key-moment-list">
          {moments.map((m) => (
            <button
              key={m.ply}
              className="key-moment"
              aria-current={m.ply === activePly ? 'true' : undefined}
              onClick={() => onSelect(m)}
            >
              <span className="km-move">
                {Math.ceil(m.ply / 2)}{m.color === 'w' ? '.' : '...'} {m.san}
              </span>
              <strong className={m.label}>{SEVERITY[m.label]}</strong>
              <span className="muted small">−{Math.round(m.lost)}% win chance</span>
              <span className="km-retry">{m.ply === activePly ? 'Open above' : action}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
