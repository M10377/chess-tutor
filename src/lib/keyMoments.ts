// Picks the few moves of a reviewed game worth learning from ("key moments"). Pure, so it runs in Node too.

import type { GameReview, MoveLabel, MoveReview } from './review'

export interface KeyMoment {
  ply: number
  san: string
  color: 'w' | 'b'
  label: MoveLabel
  /** Mover's win-% lost by the move (winBefore - winAfter). */
  lost: number
  /** Mistake, miss or blunder; inaccuracies only fill the remaining places. */
  primary: boolean
}

const PRIMARY: ReadonlySet<MoveLabel> = new Set(['mistake', 'miss', 'blunder'])
// Inaccuracies are candidates too: the plan's T-4 acceptance names 4...g6, an inaccuracy (14 win-% lost), as G1's
// second key moment. They rank after every primary moment, so they only show when there are few real errors.
const CANDIDATE: ReadonlySet<MoveLabel> = new Set(['inaccuracy', 'mistake', 'miss', 'blunder'])

/** A short game has few lessons in it; a long one may hold more. */
const capFor = (review: GameReview) => (Math.ceil(review.moves.length / 2) < 40 ? 3 : 5)

function candidates(review: GameReview, color: 'w' | 'b'): KeyMoment[] {
  return review.moves
    .filter((m: MoveReview) => m.color === color && CANDIDATE.has(m.label) && m.bestUci)
    .map((m) => ({
      ply: m.ply,
      san: m.san,
      color: m.color,
      label: m.label,
      lost: m.winBefore - m.winAfter,
      primary: PRIMARY.has(m.label),
    }))
}

/** The side to pick key moments for: the user's when known, otherwise a guess at the side with more to learn. */
export function keyMomentSide(review: GameReview, userColor: 'w' | 'b' | null): { color: 'w' | 'b'; guessed: boolean } {
  if (userColor) return { color: userColor, guessed: false }
  const w = candidates(review, 'w')
  const b = candidates(review, 'b')
  if (w.length !== b.length) return { color: w.length > b.length ? 'w' : 'b', guessed: true }
  const total = (xs: KeyMoment[]) => xs.reduce((s, m) => s + m.lost, 0)
  return { color: total(b) > total(w) ? 'b' : 'w', guessed: true }
}

/** That side's key moments: primary first, then the larger loss, then the earlier move; at most 3 (5 from move 40). */
export function keyMoments(review: GameReview, color: 'w' | 'b'): KeyMoment[] {
  return candidates(review, color)
    .sort((a, b) => Number(b.primary) - Number(a.primary) || b.lost - a.lost || a.ply - b.ply)
    .slice(0, capFor(review))
}
