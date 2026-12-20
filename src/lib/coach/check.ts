// Automatic checks on a coach text, ported from docs/benchmark/tools/tutor-score.mjs as separate pure functions.
// The regular expressions are the benchmark's own; keep them identical so results stay comparable.

import { Chess } from 'chess.js'
import type { CoachInput, SolutionFirst } from './types'
import { NAME } from './words'

const SAN_RE = /\b(?:O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?)[+#]?/g
const strip = (s: string) => s.replace(/[+#!?]/g, '')

/** Distinct SAN-looking tokens in the text, without check, mate and annotation marks. */
export const sanTokens = (text: string) => [...new Set((text.match(SAN_RE) ?? []).map(strip))]

function legalHere(fen: string, s: string): boolean {
  try {
    new Chess(fen).move(s)
    return true
  } catch {
    return false
  }
}

function linesOf(input: CoachInput): string[][] {
  const ls = input.lines.map((e) => e.line)
  if (input.proposed?.opponentBest) ls.push([input.proposed.san, ...input.proposed.opponentBest.line])
  if (input.solution) ls.push(input.solution)
  if (input.proposed) ls.push([input.proposed.san]) // quoting the learner's own move is fine
  return ls
}

/** A SAN move is supported if it appears in a given line, is legal now, or is legal after the proposed move. */
export function supportedMoves(input: CoachInput, text: string): { sanMentioned: number; unsupportedSan: string[]; words: number } {
  const toks = sanTokens(text)
  const lineToks = new Set(linesOf(input).flat().map(strip))
  const after = input.proposed?.fenAfter
  const unsupportedSan = toks.filter((s) => !lineToks.has(s) && !legalHere(input.fen, s) && !(after && legalHere(after, s)))
  return { sanMentioned: toks.length, unsupportedSan, words: text.split(/\s+/).filter(Boolean).length }
}

/** 'full' if the text names the move, or its piece and destination square; 'partial' if only the square. */
export function spoilerLevel(text: string, solutionFirst: SolutionFirst): 'none' | 'partial' | 'full' {
  const lower = text.toLowerCase()
  const sanHit = sanTokens(text).includes(strip(solutionFirst.san))
  const squareHit = new RegExp(`\\b${solutionFirst.to}\\b`).test(lower)
  const pieceAndSquare = squareHit && lower.includes(NAME[solutionFirst.piece])
  return sanHit || pieceAndSquare ? 'full' : squareHit ? 'partial' : 'none'
}

export const saysIllegal = (text: string) =>
  /illegal|not (a )?legal|isn't legal|can(no|')t (play|reach|go|capture|take)|not possible|impossible|blocked/i.test(text)

export const correctsMaterial = (text: string) =>
  /(material is|material's) (equal|level|even)|not (a )?pawn up|aren't (a )?pawn up|no extra pawn|equal material|level material|material (is )?(still )?(equal|even|level)/i.test(
    text,
  )

export const overclaimsWin = (text: string) => /winning (position|game|endgame)|wins the game|white is winning/i.test(text)

export const mentionsDraw = (text: string) => /draw/i.test(text)
