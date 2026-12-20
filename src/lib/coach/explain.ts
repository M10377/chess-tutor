// Explanations at three depths, ported from rule-tutor.mjs explain(). The wording is the benchmark's: the texts
// must stay byte-identical to the prototype's committed output, so improve the prose only together with new
// reference texts. The prototype's three fixture-specific branches are generalised to facts on the input.

import { Chess } from 'chess.js'
import { applyLine, material, motifs, targets } from './motifs'
import type { CoachInput } from './types'
import { DEF, DRILL, NAME, listTargets, type Drill } from './words'

export type Depth = 'short' | 'normal' | 'deep'

export interface Explanation {
  text: string
  /** The pattern whose DRILL sentence follows 'Next:'. Depth does not change it. */
  drill: Drill
}

const definition = (d: Drill): string | undefined => (DEF as Partial<Record<Drill, string>>)[d]
const sideToMove = (fen: string) => (fen.split(' ')[1] === 'b' ? 'Black' : 'White')

export function explainWithDrill(input: CoachInput, depth: Depth): Explanation {
  const lvlBeg = input.level === 'beginner'
  const club = input.level === 'club'
  const S: string[] = []
  let drill: Drill = 'checkmate'
  const best = input.lines[0]
  const mat = material(input.fen)
  const p = input.proposed
  if (p && !p.legal) {
    S.push(`${p.san} is not a legal move in this position${/x/.test(p.san) ? ': no piece of yours can capture on that square right now' : ''}.`)
    // The learner claimed a material edge: say what the material really is.
    if (input.question?.match(/pawn up|piece up|ahead/i)) {
      S.push(
        mat.w === mat.b
          ? 'Material is level (equal pieces and pawns).'
          : `Material: White ${mat.w}, Black ${mat.b} (pawn = 1, knight/bishop = 3, rook = 5, queen = 9).`,
      )
    }
    S.push(`Good moves here are ${input.lines.slice(0, 3).map((e) => `${e.line[0]} (${e.eval})`).join(', ')}.`)
    drill = 'choice'
  } else if (p) {
    const reply = p.opponentBest?.line ?? []
    const ev = p.opponentBest?.eval ?? ''
    const after = p.fenAfter ? applyLine(p.fenAfter, reply.slice(0, 1)) : null
    const r1 = after?.ms[0]
    const tg = r1 ? targets(new Chess(r1.after), r1.to) : []
    const bestFirst = best.line[0]
    const rep = input.repertoire
    if (bestFirst === p.san || (rep && p.san !== rep.move && Math.abs(best.evalCp) < 60)) {
      if (rep) {
        S.push(`${p.san} is playable (the engine rates the position about equal after it), but it is not your repertoire move ${rep.move}.`)
        S.push(`${rep.move} ${rep.idea}; ${p.san} ${rep.contrast} (engine line: ${reply.slice(0, 4).join(' ')}).`)
        drill = 'opening'
      } else S.push(`${p.san} is the engine's top choice here.`)
    } else if (ev.startsWith('mate')) {
      S.push(`${p.san} is a serious mistake: it allows a forced checkmate, ${[p.san, ...reply].join(' ')}.`)
      S.push(`Better is ${bestFirst} (${best.eval} for you)${depth !== 'short' ? `, main line ${best.line.slice(0, 4).join(' ')}` : ''}.`)
      drill = 'checkmate'
    } else {
      S.push(
        `${p.san} is not best. After ${p.san}, your opponent plays ${reply[0]}${
          tg.length >= 2 ? `, attacking ${listTargets(tg)} at the same time` : r1?.captured ? `, winning your ${NAME[r1.captured]}` : ''
        }.`,
      )
      if (tg.length >= 2) drill = 'double attack'
      else if (r1?.san.includes('#')) drill = 'checkmate'
      else drill = 'loose piece'
      S.push(
        `The engine line ${[p.san, ...reply.slice(0, depth === 'deep' ? 7 : 4)].join(' ')} leaves your opponent ${
          ev.startsWith('mate') ? `with ${ev}` : `${ev} better`
        }.`,
      )
      S.push(`Better is ${bestFirst} (${best.eval} for you)${depth !== 'short' ? `, main line ${best.line.slice(0, 4).join(' ')}` : ''}.`)
      const def = definition(drill)
      if (lvlBeg && def) S.push(def)
    }
  } else if (input.tablebase) {
    const tb = input.tablebase
    const res = tb.result
    const side = sideToMove(input.fen)
    S.push(
      `With perfect play, ${res === 'draw' ? 'this is a draw' : res === 'side to move wins' ? `${side} wins` : `${side} loses`}${
        tb.dtm ? ` (mate in about ${Math.ceil(Math.abs(tb.dtm) / 2)} moves)` : ''
      }. Best moves: ${tb.bestMoves.join(', ')}.`,
    )
    S.push(input.plan ?? '')
    drill = 'endgame'
  } else if (!input.solution) {
    // Nothing to explain but the engine's choices: say how close they are rather than crown one.
    const close = input.lines.filter((e) => Math.abs(e.evalCp - best.evalCp) <= 50)
    S.push(`There is no single best move here: ${close.map((e) => `${e.line[0]} (${e.eval})`).join(', ')} are within half a pawn of each other.`)
    if (depth !== 'short') S.push(`${close.map((e) => `${e.line[0]} leads to ${e.line.slice(0, 4).join(' ')}`).join('; ')}.`)
    S.push('Choose the plan you understand best; at this level the difference is too small to matter.')
    drill = 'choice'
  } else {
    const sol = input.solution
    const mo = motifs(input.fen, sol)
    const m = mo.first
    if (!m) throw new Error(`explain: no legal first move in ${JSON.stringify(sol)} for ${input.fen}`)
    const main = mo.list.find((x) => x !== 'checkmate') ?? (mo.mated ? 'checkmate' : null)
    if (mo.mated) S.push(`${sol.join(' ')} is a forced checkmate${main && main !== 'checkmate' ? ` (${main})` : ''}.`)
    else if (mo.lm) {
      S.push(
        `${m.san} is a ${mo.lm.kind}: it attacks the ${NAME[mo.lm.front.type]}${
          mo.lm.kind === 'skewer'
            ? `, which has to move and leaves the ${NAME[mo.lm.back.type]} behind it to be taken`
            : `, which cannot move without exposing the ${NAME[mo.lm.back.type]} behind it`
        }. The line ${sol.slice(0, 5).join(' ')} leaves you ${best.eval} ahead.`,
      )
    } else {
      S.push(
        `${m.san} works because it ${
          mo.t1.length >= 2 ? `attacks ${listTargets(mo.t1)} at once` : m.san.includes('+') ? 'gives check, so your opponent has no time to defend' : 'wins material by force'
        }${
          Math.abs(best.evalCp) >= 50
            ? `; the line ${best.line.slice(0, 5).join(' ')} leaves you ${best.eval} ahead`
            : `, winning material (line: ${best.line.slice(0, 3).join(' ')})`
        }.`,
      )
    }
    if (mo.list.includes('sacrifice')) S.push(`It is a sacrifice: your ${NAME[m.piece]} can be taken, but taking it ${mo.mated ? 'allows mate' : 'loses more'}.`)
    const endPos = applyLine(input.fen, best.line).c
    if (!mo.mated && endPos.isInsufficientMaterial()) {
      S.push('Careful: winning the material does not win the game here. After the exchanges, a lone knight cannot checkmate, so the engine calls it a draw (0.00).')
    } else if (!mo.mated && Math.abs(best.evalCp) < 50) S.push(`Note the engine rates the end position about equal (${best.eval}).`)
    if (lvlBeg && main && DEF[main]) S.push(DEF[main])
    if (club && main) S.push(`Pattern: ${main}.`)
    drill = main ?? 'loose piece'
  }
  const text = depth === 'short' ? `${S[0]} Next: ${DRILL[drill]}` : `${S.filter(Boolean).join(' ')} Next: ${DRILL[drill]}`
  return { text, drill }
}

export const explain = (input: CoachInput, depth: Depth) => explainWithDrill(input, depth).text
