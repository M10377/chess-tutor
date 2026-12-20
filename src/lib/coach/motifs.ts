// Simple tactical motif detection on a line of SAN moves, ported from rule-tutor.mjs. The rules are crude on
// purpose (the benchmark measured them as they are); keep them identical so the coach's texts stay the same.

import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'

export const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

export type Motif =
  | 'skewer'
  | 'pin'
  | 'fork'
  | 'double attack'
  | 'sacrifice'
  | 'smothered mate'
  | 'back-rank mate'
  | 'checkmate'

export interface BoardPiece {
  square: Square
  type: PieceSymbol
  color: Color
}

export interface Target {
  square: Square
  type: PieceSymbol
  defended: boolean
}

export interface LineMotif {
  kind: 'skewer' | 'pin'
  front: BoardPiece
  back: BoardPiece
}

export interface Motifs {
  /** In the prototype's order: line motif, fork/double attack, sacrifice, mate pattern, checkmate. */
  list: Motif[]
  /** The line's first move; undefined when the line is empty or its first move is illegal. */
  first?: Move
  /** The legal prefix of the line. */
  ms: Move[]
  /** The position after the legal prefix. */
  end: Chess
  mated: boolean
  mateIn: number | null
  /** What the first move's piece attacks afterwards (see targets). */
  t1: Target[]
  lm: LineMotif | null
}

/** Plays as much of the line as is legal; stops at the first illegal move. */
export function applyLine(fen: string, line: string[]): { c: Chess; ms: Move[] } {
  const c = new Chess(fen)
  const ms: Move[] = []
  for (const s of line) {
    try {
      ms.push(c.move(s))
    } catch {
      break
    }
  }
  return { c, ms }
}

/** Material in pawns per side, kings not counted. */
export function material(fen: string): { w: number; b: number } {
  const board = fen.split(' ')[0]
  let w = 0
  let b = 0
  for (const ch of board) {
    const v = VALUE[ch.toLowerCase() as PieceSymbol]
    if (!v || v === 100) continue
    if (ch === ch.toUpperCase()) w += v
    else b += v
  }
  return { w, b }
}

/** Enemy pieces worth attacking that the piece on `square` attacks: the king, anything worth more, or anything loose. */
export function targets(c: Chess, square: Square): Target[] {
  const p = c.get(square)
  if (!p) return []
  const out: Target[] = []
  for (const row of c.board()) {
    for (const x of row) {
      if (!x || x.color === p.color) continue
      if (!c.attackers(x.square, p.color).includes(square)) continue
      const defended = c.attackers(x.square, x.color).length > 0
      if (x.type === 'k' || VALUE[x.type] > VALUE[p.type] || !defended) out.push({ square: x.square, type: x.type, defended })
    }
  }
  return out
}

const ROOK_DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const BISHOP_DIRS: [number, number][] = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
const DIRS: Partial<Record<PieceSymbol, [number, number][]>> = {
  r: ROOK_DIRS,
  b: BISHOP_DIRS,
  q: [...ROOK_DIRS, ...BISHOP_DIRS],
}

/** Pin or skewer by a sliding piece on `square`: the first enemy piece on a ray, then a more valuable one behind. */
export function lineMotif(c: Chess, square: Square): LineMotif | null {
  const p = c.get(square)
  const dirs = p && DIRS[p.type]
  if (!p || !dirs) return null
  for (const [df, dr] of dirs) {
    let f = square.charCodeAt(0) - 97
    let r = Number(square[1]) - 1
    const hits: BoardPiece[] = []
    for (;;) {
      f += df
      r += dr
      if (f < 0 || f > 7 || r < 0 || r > 7) break
      const at = (String.fromCharCode(97 + f) + (r + 1)) as Square
      const x = c.get(at)
      if (!x) continue
      if (x.color === p.color) break
      hits.push({ square: at, type: x.type, color: x.color })
      if (hits.length === 2) break
    }
    if (hits.length === 2) {
      const [front, back] = hits
      if (front.type === 'k' || (VALUE[front.type] > VALUE[back.type] && VALUE[back.type] >= 3)) {
        return { kind: 'skewer', front, back }
      }
      if (VALUE[back.type] > VALUE[front.type]) return { kind: 'pin', front, back }
    }
  }
  return null
}

/** The motifs a line shows, judged from its first move and, for mates, its last. */
export function motifs(fen: string, line: string[]): Motifs {
  const { c, ms } = applyLine(fen, line)
  const m = ms[0]
  if (!m) return { list: [], ms, end: c, mated: false, mateIn: null, t1: [], lm: null }
  const list: Motif[] = []
  const c1 = new Chess(m.after)
  const t1 = targets(c1, m.to)
  // The first move's piece is taken straight back on its square: a sacrifice, unless it was only a pawn.
  const sac = !!ms[1]?.captured && ms[1].to === m.to && VALUE[m.piece] > 1
  const lm = lineMotif(c1, m.to)
  if (lm) list.push(lm.kind)
  if (!sac && !lm && t1.length >= 2) list.push(t1.some((t) => t.type === 'k') ? 'fork' : 'double attack')
  if (sac) list.push('sacrifice')
  const last = ms[ms.length - 1]
  const end = new Chess(last.after)
  const mated = end.isCheckmate()
  if (mated) {
    const kSq = end.board().flat().find((x) => x && x.type === 'k' && x.color === end.turn())!.square
    const backRank = kSq[1] === (end.turn() === 'w' ? '1' : '8')
    if (last.piece === 'n') list.push('smothered mate')
    else if (backRank && (last.piece === 'r' || last.piece === 'q') && last.to[1] === kSq[1]) list.push('back-rank mate')
    list.push('checkmate')
  }
  return { list, first: m, ms, end: c, mated, mateIn: mated ? Math.ceil(ms.length / 2) : null, t1, lm }
}
