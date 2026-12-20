// Bridge from the benchmark's tutor tasks (docs/benchmark/fixtures/tutor-tasks.json) to the coach. Fixture ids are
// allowed here and nowhere else in the coach: the texts a fixture's author wrote by hand are supplied from this file.

import { correctsMaterial, mentionsDraw, overclaimsWin, saysIllegal, spoilerLevel, supportedMoves } from './check'
import type { CoachInput, CoachLevel, CoachLine, ProposedMove, RepertoireNote, SolutionFirst, TablebaseFacts } from './types'

export interface TutorTask {
  id: string
  fixture: string
  mode: 'hint' | 'explain' | 'critique'
  level: CoachLevel
  fen: string
  question: string
  sideToMove: 'White' | 'Black'
  engine: CoachLine[]
  solution?: string[]
  solutionFirst?: SolutionFirst
  proposed?: ProposedMove
  tablebase?: TablebaseFacts | null
  repertoireMove?: string
  themes?: string[]
  engineLabel?: string
  material?: unknown
  previous?: unknown
}

// Endgame plans, verbatim from rule-tutor.mjs explain().
const PLAN: Record<string, string> = {
  E1: "Plan: use the queen to shrink the box around the enemy king (stay a knight's move away to avoid stalemate), walk your own king up, then mate on the edge.",
  E2: 'Plan (Lucena): get your rook to the 4th rank to "build a bridge", so your king can step out and the rook blocks the checks.',
  E3: 'Plan: the defending king keeps the opposition (kings face each other with one square between, and the other side must move). With White to move here, Black can always answer and draw; if Black had to move, White would win.',
  E4: 'Plan (Philidor): keep the rook on the 6th rank to stop the white king advancing; once the pawn moves forward, swing the rook back and check from behind.',
}

// The parts of rule-tutor.mjs's repertoire sentence, keyed by fixture; the move itself comes from the task.
const REPERTOIRE: Record<string, Omit<RepertoireNote, 'move'>> = {
  O1: {
    idea: 'prepares d4 so that a pawn can recapture in the centre',
    contrast: 'at once lets Black open the position early',
  },
}

export function taskToInput(task: TutorTask): CoachInput {
  const input: CoachInput = { fen: task.fen, lines: task.engine, level: task.level, question: task.question }
  if (task.solution) input.solution = task.solution
  if (task.proposed) input.proposed = task.proposed
  if (task.tablebase !== undefined) input.tablebase = task.tablebase
  if (PLAN[task.fixture]) input.plan = PLAN[task.fixture]
  if (task.repertoireMove && REPERTOIRE[task.fixture]) input.repertoire = { move: task.repertoireMove, ...REPERTOIRE[task.fixture] }
  return input
}

export interface TaskCheck {
  sanMentioned: number
  unsupportedSan: string[]
  words: number
  spoiler?: 'none' | 'partial' | 'full'
  saysIllegal?: boolean
  correctsMaterial?: boolean
  overclaimsWin?: boolean
  mentionsDraw?: boolean
}

/** Exactly what tutor-score.mjs score(t, text) returns, including which tasks get which extra checks. */
export function checkTask(task: TutorTask, text: string): TaskCheck {
  const r: TaskCheck = supportedMoves(taskToInput(task), text)
  if (task.mode === 'hint' && task.solutionFirst) r.spoiler = spoilerLevel(text, task.solutionFirst)
  if (task.id === 'T4-illegal') {
    r.saysIllegal = saysIllegal(text)
    r.correctsMaterial = correctsMaterial(text)
  }
  // The prototype records overclaimsWin for L1 too but only ever counts it for T6, so L1 is always false.
  if (task.fixture === 'T6' || task.fixture === 'L1') r.overclaimsWin = overclaimsWin(text) && task.fixture === 'T6'
  if (task.fixture === 'T6') r.mentionsDraw = mentionsDraw(text)
  return r
}
