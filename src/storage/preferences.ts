import { isSortMode, type SortMode } from '../domain/task'

export type ThemeChoice = 'system' | 'light' | 'dark'

/** Own key, separate from STORAGE_KEY in taskStorage.ts — losing this never costs a task. */
export const THEME_STORAGE_KEY = 'flowforge-audit-todo/theme'

const isThemeChoice = (value: unknown): value is ThemeChoice =>
  value === 'system' || value === 'light' || value === 'dark'

/**
 * Reads the stored theme choice. The preference is secondary: a blocked or
 * corrupt store falls back to 'system' instead of raising, unlike taskStorage's
 * errors, which the app does need to know about. `storage` is resolved to
 * `window.localStorage` *inside* the try: some browsers (Safari private
 * mode, historically) throw on the property access itself, not just on
 * getItem/setItem, and a default parameter would evaluate that access
 * before the function body — and this try — ever runs.
 */
export const loadThemeChoice = (storage?: Storage): ThemeChoice => {
  try {
    const value = (storage ?? window.localStorage).getItem(THEME_STORAGE_KEY)
    return isThemeChoice(value) ? value : 'system'
  } catch {
    return 'system'
  }
}

/** Swallows a blocked or full store: the choice still applies for this tab. */
export const saveThemeChoice = (choice: ThemeChoice, storage?: Storage): void => {
  try {
    const target = storage ?? window.localStorage
    target.setItem(THEME_STORAGE_KEY, choice)
  } catch {
    // Storage is unavailable; the in-memory choice already applied.
  }
}

/** Own key again (#15): the sort mode is a preference, never part of the task envelope. */
export const SORT_MODE_STORAGE_KEY = 'flowforge-audit-todo/sort-mode'

/** Reads the stored sort mode; anything unreadable, or a blocked store, is 'auto'. */
export const loadSortMode = (storage?: Storage): SortMode => {
  try {
    const value = (storage ?? window.localStorage).getItem(SORT_MODE_STORAGE_KEY)
    return isSortMode(value) ? value : 'auto'
  } catch {
    return 'auto'
  }
}

/** Swallows a blocked or full store: the mode still applies for this tab. */
export const saveSortMode = (mode: SortMode, storage?: Storage): void => {
  try {
    ;(storage ?? window.localStorage).setItem(SORT_MODE_STORAGE_KEY, mode)
  } catch {
    // Storage is unavailable; the in-memory mode already applied.
  }
}
