import { useCallback, useState } from 'react'
import type { SortMode } from '../domain/task'
import { loadSortMode, saveSortMode } from '../storage/preferences'

export interface UseSortMode {
  mode: SortMode
  setMode: (mode: SortMode) => void
}

export const useSortMode = (storage?: Storage): UseSortMode => {
  const [mode, setModeState] = useState<SortMode>(() => loadSortMode(storage))
  const setMode = useCallback(
    (next: SortMode) => {
      setModeState(next)
      saveSortMode(next, storage)
    },
    [storage],
  )
  return { mode, setMode }
}
