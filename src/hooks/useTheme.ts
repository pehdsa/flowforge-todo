import { useCallback, useEffect, useState } from 'react'
import { loadThemeChoice, saveThemeChoice, type ThemeChoice } from '../storage/preferences'

export type ResolvedTheme = 'light' | 'dark'

const DARK_QUERY = '(prefers-color-scheme: dark)'

const systemPrefersDark = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches

const resolveTheme = (choice: ThemeChoice, systemDark: boolean): ResolvedTheme =>
  choice === 'system' ? (systemDark ? 'dark' : 'light') : choice

/** The attribute drives styles.css; color-scheme and the meta tag follow it for native controls. */
const applyTheme = (choice: ThemeChoice, resolved: ResolvedTheme): void => {
  document.documentElement.setAttribute('data-theme', choice)
  document.documentElement.style.colorScheme = resolved
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', resolved)
}

export interface UseTheme {
  choice: ThemeChoice
  resolved: ResolvedTheme
  setChoice: (choice: ThemeChoice) => void
}

export const useTheme = (storage?: Storage): UseTheme => {
  const [choice, setChoiceState] = useState<ThemeChoice>(() => loadThemeChoice(storage))
  const [systemDark, setSystemDark] = useState<boolean>(systemPrefersDark)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(DARK_QUERY)
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const resolved = resolveTheme(choice, systemDark)

  // Applied on every render where choice or the resolved scheme moved, so a
  // live system change under 'system' repaints without a reload.
  useEffect(() => {
    applyTheme(choice, resolved)
  }, [choice, resolved])

  const setChoice = useCallback(
    (next: ThemeChoice) => {
      setChoiceState(next)
      saveThemeChoice(next, storage)
    },
    [storage],
  )

  return { choice, resolved, setChoice }
}
