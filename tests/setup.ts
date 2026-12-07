import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

/**
 * jsdom has no matchMedia. useTheme() calls it unconditionally, so every test
 * needs a working stand-in; theme.test.tsx drives it with setPrefersDark to
 * prove the 'system' choice reacts to a live OS change.
 */
type DarkQueryListener = (event: MediaQueryListEvent) => void

const darkQueryListeners = new Set<DarkQueryListener>()
let prefersDark = false

export const setPrefersDark = (value: boolean): void => {
  if (value === prefersDark) return
  prefersDark = value
  const event = { matches: value, media: '(prefers-color-scheme: dark)' } as MediaQueryListEvent
  for (const listener of darkQueryListeners) listener(event)
}

window.matchMedia = ((query: string) => {
  const isDarkQuery = query === '(prefers-color-scheme: dark)'
  return {
    get matches() {
      return isDarkQuery && prefersDark
    },
    media: query,
    onchange: null,
    addEventListener: (type: string, listener: DarkQueryListener) => {
      if (isDarkQuery && type === 'change') darkQueryListeners.add(listener)
    },
    removeEventListener: (type: string, listener: DarkQueryListener) => {
      if (isDarkQuery && type === 'change') darkQueryListeners.delete(listener)
    },
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  } as MediaQueryList
}) as typeof window.matchMedia

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  prefersDark = false
  darkQueryListeners.clear()
})
