// Builds prompts for the "Ask Claude" tutor. The prompts carry the engine's findings so Claude
// explains what Stockfish found instead of judging positions on its own (LLMs are unreliable at that).

import { Chess } from 'chess.js'
import { coachLine, levelFromElo } from './coach/position'
import type { CoachLevel } from './coach/types'
import type { ParsedGame } from './game'
import { formatEval, type GameReview } from './review'
import { cleanPgn } from './pgn'
import type { Depth } from './settings'
import type { Puzzle } from './store'
import type { EngineEval } from './uci'

export function pvToSan(fen: string, pv: string[], max = 6): string {
  const c = new Chess(fen)
  const out: string[] = []
  for (const uci of pv.slice(0, max)) {
    try {
      out.push(c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san)
    } catch {
      break
    }
  }
  return out.join(' ')
}

const GROUNDING =
  'Base your explanation on the Stockfish analysis given here. Do not invent other variations or claim things the engine data does not support; if something is unclear, say so.'

function level(game: ParsedGame, color: 'w' | 'b'): string {
  const elo = game.headers[color === 'w' ? 'WhiteElo' : 'BlackElo']
  return elo ? `a club player rated about ${elo}` : 'an improving club player'
}

function moveName(ply: number, san: string): string {
  return `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '...'} ${san}`
}

export function moveQuestion(game: ParsedGame, pgn: string, review: GameReview, ply: number): string {
  const m = review.moves[ply - 1]
  const side = m.color === 'w' ? 'White' : 'Black'
  const before = review.evals[ply - 1]
  const after = review.evals[ply]
  const bestLine = pvToSan(game.fens[ply - 1], before.pv)
  const reply = pvToSan(game.fens[ply], after.pv)
  const lines = [
    `I'm ${level(game, m.color)} reviewing one of my chess games. Please explain move ${moveName(ply, m.san)} (${side}) in plain English.`,
    '',
    `Stockfish analysis (depth ~16; evals from White's point of view, + is good for White):`,
    `- Position before the move (FEN): ${game.fens[ply - 1]}`,
    `- Eval before: ${formatEval(before)}. Eval after ${m.san}: ${formatEval(after)}.`,
    `- Stockfish labels ${m.san} as: ${m.label}. ${side}'s winning chances went from ${m.winBefore.toFixed(0)}% to ${m.winAfter.toFixed(0)}%.`,
    m.bestSan ? `- Stockfish's preferred move: ${m.bestSan}. Its main line: ${bestLine || m.bestSan}` : `- ${m.san} was Stockfish's top choice.`,
    reply ? `- Best play after ${m.san}: ${reply}` : '',
    '',
    m.label === 'good' || m.label === 'best'
      ? `Explain why ${m.san} is a sound move and what idea it serves.`
      : `Explain what was wrong with ${m.san}${m.bestSan ? ` and why ${m.bestSan} is better` : ''}: what tactical or positional point did I miss, and what should I have noticed? Then give me one short rule of thumb to avoid this kind of mistake.`,
    GROUNDING,
    '',
    'Full game (PGN):',
    cleanPgn(pgn),
  ]
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n')
}

export function gameSummaryQuestion(game: ParsedGame, pgn: string, review: GameReview, userColor: 'w' | 'b' | null): string {
  const me = userColor ?? 'w'
  const side = me === 'w' ? 'White' : 'Black'
  const errors = review.moves.filter(
    (m) => m.color === me && (m.label === 'inaccuracy' || m.label === 'mistake' || m.label === 'miss' || m.label === 'blunder'),
  )
  const errorLines = errors.map(
    (m) =>
      `- ${moveName(m.ply, m.san)}: ${m.label} (winning chances ${m.winBefore.toFixed(0)}% → ${m.winAfter.toFixed(0)}%)${m.bestSan ? `, Stockfish preferred ${m.bestSan}` : ''}`,
  )
  return [
    `I'm ${level(game, me)} and I played ${side} in this game. Please act as my chess coach and review it.`,
    '',
    `Stockfish review: my accuracy ${review.accuracy[me].toFixed(1)}%, opponent ${review.accuracy[me === 'w' ? 'b' : 'w'].toFixed(1)}%.`,
    errors.length
      ? 'My inaccuracies, mistakes, misses and blunders (a miss is a winning chance or a mate I did not take):'
      : 'Stockfish found no inaccuracies, mistakes, misses or blunders by me.',
    ...errorLines,
    '',
    'Please give me:',
    '1. A short story of the game: where it was decided and why.',
    '2. The 2 or 3 most important lessons from my mistakes, each with the move it came from.',
    '3. One concrete thing to practice this week.',
    'Keep it plain and encouraging, without jargon I would need to look up. ' + GROUNDING,
    '',
    'Full game (PGN):',
    cleanPgn(pgn),
  ].join('\n')
}

export function puzzleQuestion(p: Puzzle): string {
  const side = p.color === 'w' ? 'White' : 'Black'
  return [
    `I'm working on a chess puzzle from one of my own games. Position (FEN): ${p.fen}`,
    `${side} to move. In the game I played ${p.playedSan}, which Stockfish rated a ${p.label}. Stockfish's best move is ${p.bestSan}.`,
    `Explain in plain English why ${p.bestSan} is strong and what is wrong with ${p.playedSan}, and give me one pattern to remember. ${GROUNDING}`,
  ].join('\n')
}

// The board-aware handoff (T-7), modelled on docs/benchmark/tools/tutor-prompt.mjs so a chat sees the same engine
// facts the benchmark measured. Its SYSTEM rules lead the text, because a chat link has no system role.

const HANDOFF_SYSTEM = [
  'You are a chess tutor inside a training app.',
  'Rely ONLY on the Stockfish facts given. Every move you write must come from those lines or be legal in the given position. Never invent variations, evaluations or material counts.',
  'If the learner states something false or proposes an illegal move, say so plainly first.',
  'Evaluations are from the point of view of the side to move.',
  'End with one short, concrete thing the learner can practise next.',
].join(' ')

const LEVEL: Record<CoachLevel, string> = {
  beginner: 'a beginner (about 600-900 rating) who knows the rules. Use plain words, define any chess term in a few words.',
  improver: 'an improving player (about 900-1400). Plain English, name common patterns (fork, pin, back rank) without long definitions.',
  club: 'a club player (about 1700-2000). Be concise and precise; skip basic definitions.',
}
const DEPTH: Record<Depth, string> = {
  short: 'Answer in at most 3 sentences.',
  normal: 'Answer in at most 120 words.',
  deep: 'Answer in at most 250 words and include the key line.',
}
const HINT_TASK =
  'TASK: Give ONE hint only. Do NOT name the move, the piece that moves, or its destination square. Point the learner at what to look at (a weakness, a loose piece, a checking idea, the enemy king).'

export interface HandoffLine {
  /** SAN moves from the position, starting with the side to move. */
  line: string[]
  /** From the point of view of the side to move, e.g. '+1.26 pawns' or 'mate in 2'. */
  eval: string
}

export interface HandoffInput {
  fen: string
  /** The move the learner played here, the opponent's best reply line after it and that line's eval (for the opponent). */
  played?: { san: string; replyLine: string[]; replyEval: string }
  /** Engine lines for `fen`, best first; only the first three are used. */
  lines: HandoffLine[]
  level: CoachLevel
  depth: Depth
  mode: 'explain' | 'hint'
  question: string
  /** The search depth of the lines; the app's review searches to 16. */
  engineDepth?: number
}

export function handoffPrompt(t: HandoffInput): string {
  const L = [HANDOFF_SYSTEM, '']
  L.push(`Learner: ${LEVEL[t.level]}`)
  L.push(`Position (FEN): ${t.fen}`)
  L.push(`${t.fen.split(' ')[1] === 'b' ? 'Black' : 'White'} to move.`)
  L.push(`Stockfish facts (depth ${t.engineDepth ?? 16}):`)
  t.lines.slice(0, 3).forEach((e, i) => L.push(`- Line ${i + 1}: ${e.line.join(' ')} (${e.eval})`))
  if (t.played) {
    const { san, replyLine, replyEval } = t.played
    // The learner's move and the reply in one sequence, so the chat sees exactly what the move allows.
    L.push(`- In the game the learner played ${san}; best play after it: ${[san, ...replyLine].join(' ')} (${replyEval} for the opponent).`)
  }
  L.push('')
  L.push(t.mode === 'hint' ? HINT_TASK : DEPTH[t.depth])
  if (t.mode === 'hint') L.push('Answer in at most 2 sentences.')
  L.push('')
  L.push(`Learner asks: "${t.question}"`)
  return L.join('\n')
}

/** A position as the app's engine results have it: UCI, White-relative. */
export interface HandoffEngineFacts {
  fen: string
  /** Cached MultiPV lines for `fen`, or the single main-pass line. */
  lines: EngineEval[]
  played?: { san: string; fenAfter: string; reply: EngineEval }
}

/** handoffPrompt from engine results, through the coach's adapter so the SAN and eval text match the coach's. */
export function handoffFromEngine(facts: HandoffEngineFacts, ask: Omit<HandoffInput, 'fen' | 'lines' | 'played'>): string {
  let played: HandoffInput['played']
  if (facts.played) {
    const reply = coachLine(facts.played.fenAfter, facts.played.reply)
    played = { san: facts.played.san, replyLine: reply.line, replyEval: reply.eval }
  }
  const lines = facts.lines.slice(0, 3).map((e) => {
    const { line, eval: ev } = coachLine(facts.fen, e)
    return { line, eval: ev }
  })
  return handoffPrompt({ ...ask, fen: facts.fen, lines, played })
}

/** The learner's question about a move of their game. Only the moves the review names, all legal in the position. */
export function moveAsk(m: { san: string; label: string; bestSan?: string }): string {
  return m.label === 'good' || m.label === 'best'
    ? `Why is ${m.san} a good move here, and what idea does it serve?`
    : `What was wrong with ${m.san}${m.bestSan ? `, and why is ${m.bestSan} better` : ''}? What should I have noticed?`
}

/**
 * The handoff for move `ply` of a reviewed game: the position before it, the cached MultiPV lines there (or the main
 * pass's single line), the move and the main pass's reply to it, at the mover's level from the Elo header.
 */
export function moveHandoff(
  game: ParsedGame,
  review: GameReview,
  ply: number,
  cached: EngineEval[] | undefined,
  ask: { depth: Depth; mode: 'explain' | 'hint' },
): string {
  const m = review.moves[ply - 1]
  return handoffFromEngine(
    {
      fen: game.fens[ply - 1],
      lines: cached?.length ? cached : [review.evals[ply - 1]],
      played: { san: m.san, fenAfter: game.fens[ply], reply: review.evals[ply] },
    },
    {
      ...ask,
      level: levelFromElo(game.headers[m.color === 'w' ? 'WhiteElo' : 'BlackElo']),
      question: ask.mode === 'hint' ? `Give me a hint: what should I look at to find a better move than ${m.san}?` : moveAsk(m),
    },
  )
}

/**
 * The handoff for a puzzle after it is solved or shown. A puzzle keeps no engine line, only the best move and the
 * mover's winning chances with it, so that is the one line; it keeps no rating either, so the level is the default.
 */
export function puzzleHandoff(p: Puzzle, depth: Depth): string {
  return handoffPrompt({
    fen: p.fen,
    lines: [{ line: [p.bestSan], eval: `about ${Math.round(p.bestWin)}% winning chances` }],
    level: levelFromElo(undefined),
    depth,
    mode: 'explain',
    question: `In my game I played ${p.playedSan} here, which Stockfish rated a ${p.label}. Why is ${p.bestSan} strong, and what is wrong with ${p.playedSan}? Give me one pattern to remember.`,
  })
}

/** claude.ai and chatgpt.com accept a prefilled prompt via ?q=. Very long prompts are copied instead. */
export const MAX_URL_PROMPT = 6000

export function claudeUrl(prompt: string): string {
  return prompt.length <= MAX_URL_PROMPT ? `https://claude.ai/new?q=${encodeURIComponent(prompt)}` : 'https://claude.ai/new'
}

export function chatgptUrl(prompt: string): string {
  return prompt.length <= MAX_URL_PROMPT ? 'https://chatgpt.com/?q=' + encodeURIComponent(prompt) : 'https://chatgpt.com/'
}
