export type ThemeChoice = 'system' | 'light' | 'dark'

/** Own key, separate from STORAGE_KEY in taskStorage.ts — losing this never costs a task. */
export const THEME_STORAGE_KEY = 'flowforge-audit-todo/theme'

const isThemeChoice = (value: unknown): value is ThemeChoice =>
  value === 'system' || value === 'light' || value === 'dark'

/**
 * Reads the stored theme choice. The preference is secondary: a blocked or
 * corrupt store falls back to 'system' instead of raising, unlike taskStorage's
 * errors, which the app does need to know about.
 */
export const loadThemeChoice = (storage: Storage = window.localStorage): ThemeChoice => {
  try {
    const value = storage.getItem(THEME_STORAGE_KEY)
    return isThemeChoice(value) ? value : 'system'
  } catch {
    return 'system'
  }
}

/** Swallows a blocked or full store: the choice still applies for this tab. */
export const saveThemeChoice = (choice: ThemeChoice, storage: Storage = window.localStorage): void => {
  try {
    storage.setItem(THEME_STORAGE_KEY, choice)
  } catch {
    // Storage is unavailable; the in-memory choice already applied.
  }
}
