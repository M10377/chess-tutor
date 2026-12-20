// The learner's coaching settings (T-6): how much the explanation says, and how the retry treats hints. Stored in
// localStorage like everything else; pure apart from that, so it is tested in Node with a fake storage.

import { readJson, writeJson } from './store'

export type Depth = 'short' | 'normal' | 'deep'
/** 'first': retry with the hint ladder. 'answer': skip the retry and show the answer. 'none': retry without hints. */
export type HintMode = 'first' | 'answer' | 'none'

export interface Settings {
  depth: Depth
  hints: HintMode
}

export const DEPTHS: readonly Depth[] = ['short', 'normal', 'deep']
export const HINT_MODES: readonly HintMode[] = ['first', 'answer', 'none']
export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({ depth: 'normal', hints: 'first' })

const KEY = 'settings'

// includes() on the lists, not `in` on an object, so a stored 'toString' is not taken for a valid value.
const pick = <T extends string>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback

/** The stored settings, with the default in place of anything missing or unknown (an old or hand-edited value). */
export function loadSettings(): Settings {
  const raw = readJson<unknown>(KEY, null)
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  return {
    depth: pick(DEPTHS, o.depth, DEFAULT_SETTINGS.depth),
    hints: pick(HINT_MODES, o.hints, DEFAULT_SETTINGS.hints),
  }
}

/** False when storage is blocked or full: the setting still applies until the page is closed. */
export function saveSettings(s: Settings): boolean {
  return writeJson(KEY, { depth: s.depth, hints: s.hints })
}
