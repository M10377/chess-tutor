import { useSyncExternalStore } from 'react'

/** The phone layout's breakpoint; src/index.css uses the same width. */
export const NARROW = '(max-width: 640px)'

const subscribe = (onChange: () => void) => {
  const mq = window.matchMedia(NARROW)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

/** True on a phone-width screen. Only for what CSS cannot do, like the board's own inline styles. */
export function useNarrow(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(NARROW).matches, () => false)
}
