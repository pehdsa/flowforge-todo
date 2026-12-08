import { useCallback, useEffect, useReducer, useRef } from 'react'
import {
  applyDraft,
  createTask,
  moveTask,
  nextOrder,
  toggleStatus,
  type Task,
  type TaskDraft,
} from '../domain/task'
import {
  loadTasks,
  saveTasks,
  STORAGE_KEY,
  StorageCorruptError,
  StorageUnavailableError,
} from '../storage/taskStorage'

export type Phase = 'loading' | 'ready' | 'error'

export interface TasksState {
  phase: Phase
  tasks: Task[]
  /** A blocking read failure: the list could not be loaded at all. */
  error: string | null
  /** A non-blocking notice: saved, dropped records, a failed write. */
  notice: { kind: 'info' | 'warning' | 'error' | 'undo'; message: string } | null
  /**
   * The last removed task and where it sat. Ephemeral by design: it lives only in
   * memory and is never part of what saveTasks writes, so a reload confirms the delete.
   */
  undoable: { task: Task; index: number } | null
}

type Action =
  | { type: 'loaded'; tasks: Task[]; dropped: number }
  | { type: 'loadFailed'; message: string }
  | { type: 'create'; draft: TaskDraft }
  | { type: 'update'; id: string; draft: TaskDraft }
  | { type: 'toggle'; id: string }
  | { type: 'move'; id: string; direction: 'up' | 'down'; visibleIds: readonly string[] }
  | { type: 'remove'; id: string }
  | { type: 'replace'; tasks: Task[]; dropped: number }
  | { type: 'externalLoaded'; tasks: Task[]; dropped: number }
  | { type: 'undoRemove' }
  | { type: 'expireUndo' }
  | { type: 'notice'; notice: TasksState['notice'] }
  | { type: 'retry' }

const initialState: TasksState = { phase: 'loading', tasks: [], error: null, notice: null, undoable: null }

const titleOf = (tasks: readonly Task[], id: string): string =>
  tasks.find((task) => task.id === id)?.title ?? 'Tarefa'

/** An undoable delete only lives while its own notice is on screen. */
const settle = (next: TasksState): TasksState =>
  next.undoable !== null && next.notice?.kind !== 'undo' ? { ...next, undoable: null } : next

export const tasksReducer = (state: TasksState, action: Action): TasksState =>
  settle(reduce(state, action))

const reduce = (state: TasksState, action: Action): TasksState => {
  switch (action.type) {
    case 'loaded':
      return {
        phase: 'ready',
        tasks: action.tasks,
        error: null,
        undoable: null,
        notice:
          action.dropped > 0
            ? {
                kind: 'warning',
                message: `${action.dropped} registro(s) salvo(s) estavam ilegíveis e foram ignorados.`,
              }
            : null,
      }
    case 'loadFailed':
      return {
        ...state,
        phase: 'error',
        tasks: [],
        error: action.message,
        notice: null,
        undoable: null,
      }
    case 'retry':
      return { ...initialState }
    case 'create': {
      const task = createTask(action.draft, new Date(), nextOrder(state.tasks))
      return {
        ...state,
        tasks: [task, ...state.tasks],
        notice: { kind: 'info', message: `Tarefa "${task.title}" criada.` },
      }
    }
    case 'update': {
      const tasks = state.tasks.map((task) =>
        task.id === action.id ? applyDraft(task, action.draft) : task,
      )
      return {
        ...state,
        tasks,
        notice: { kind: 'info', message: `Tarefa "${titleOf(tasks, action.id)}" atualizada.` },
      }
    }
    case 'toggle': {
      const tasks = state.tasks.map((task) =>
        task.id === action.id ? toggleStatus(task) : task,
      )
      const task = tasks.find((candidate) => candidate.id === action.id)
      return {
        ...state,
        tasks,
        notice:
          task === undefined
            ? state.notice
            : {
                kind: 'info',
                message:
                  task.status === 'done'
                    ? `Tarefa "${task.title}" concluída.`
                    : `Tarefa "${task.title}" reaberta.`,
              }
      }
    }
    case 'move': {
      const tasks = moveTask(state.tasks, action.id, action.direction, action.visibleIds)
      return tasks === state.tasks ? state : { ...state, tasks: [...tasks] }
    }
    case 'remove': {
      const index = state.tasks.findIndex((task) => task.id === action.id)
      if (index === -1) return state
      const task = state.tasks[index]
      if (task === undefined) return state
      // A second delete replaces `undoable`, which makes the first one final.
      return {
        ...state,
        tasks: state.tasks.filter((candidate) => candidate.id !== action.id),
        notice: { kind: 'undo', message: `Tarefa "${task.title}" excluída.` },
        undoable: { task, index },
      }
    }
    case 'replace': {
      // An import swaps the whole list: a pending undo would resurrect a task of the old
      // list inside the new one, so it goes final here (same rule as any other notice).
      const imported = `${action.tasks.length} tarefa(s) importada(s).`
      return {
        ...state,
        tasks: action.tasks,
        undoable: null,
        notice:
          action.dropped > 0
            ? { kind: 'warning', message: `${imported} ${action.dropped} registro(s) ignorado(s).` }
            : { kind: 'info', message: imported },
      }
    }
    case 'externalLoaded': {
      // Another tab wrote this list. A pending undo stays valid only while the task is
      // still gone; if it came back in the new list, restoring it would duplicate it.
      const undoable = state.undoable
      const keepUndo =
        undoable !== null && !action.tasks.some((task) => task.id === undoable.task.id)
      return {
        phase: 'ready',
        tasks: action.tasks,
        error: null,
        undoable: keepUndo ? undoable : null,
        notice: keepUndo
          ? state.notice
          : action.dropped > 0
            ? {
                kind: 'warning',
                message: `${action.dropped} registro(s) salvo(s) estavam ilegíveis e foram ignorados.`,
              }
            : state.notice?.kind === 'undo'
              ? null
              : state.notice,
      }
    }
    case 'undoRemove': {
      if (state.undoable === null) return state
      const { index } = state.undoable
      // Another tab may have taken the position this task held while the undo was pending
      // (a new task gets the highest order + 1); two on one position would make a move a no-op.
      const task = state.tasks.some((other) => other.order === state.undoable?.task.order)
        ? { ...state.undoable.task, order: nextOrder(state.tasks) }
        : state.undoable.task
      const tasks = [...state.tasks]
      tasks.splice(Math.min(index, tasks.length), 0, task)
      return {
        ...state,
        tasks,
        undoable: null,
        notice: { kind: 'info', message: `Tarefa "${task.title}" restaurada.` },
      }
    }
    case 'expireUndo':
      return { ...state, undoable: null, notice: state.notice?.kind === 'undo' ? null : state.notice }
    case 'notice':
      return { ...state, notice: action.notice }
    default:
      return state
  }
}

const messageFor = (error: unknown): string => {
  if (error instanceof StorageUnavailableError || error instanceof StorageCorruptError) {
    return error.message
  }
  return 'Não foi possível carregar suas tarefas neste navegador.'
}

/**
 * The one place a `storage` event from another tab becomes an action (#13).
 * Returns null for anything that is not this app's list in this storage area.
 * A readable list becomes `externalLoaded`; an unreadable one becomes `loadFailed`,
 * which blocks writing, so a bad value in storage is never overwritten from here.
 * `key === null` is the event a `clear()` raises.
 */
export const actionForStorageEvent = (event: StorageEvent, area: Storage): Action | null => {
  if (event.storageArea !== area) return null
  if (event.key !== null && event.key !== STORAGE_KEY) return null
  try {
    const { tasks, dropped } = loadTasks(area)
    return { type: 'externalLoaded', tasks, dropped }
  } catch (error) {
    return { type: 'loadFailed', message: messageFor(error) }
  }
}

export interface UseTasks extends TasksState {
  createTask: (draft: TaskDraft) => void
  updateTask: (id: string, draft: TaskDraft) => void
  toggleTask: (id: string) => void
  moveTask: (id: string, direction: 'up' | 'down', visibleIds: readonly string[]) => void
  removeTask: (id: string) => void
  replaceTasks: (tasks: Task[], dropped: number) => void
  notify: (notice: NonNullable<TasksState['notice']>) => void
  undoRemove: () => void
  expireUndo: () => void
  dismissNotice: () => void
  retry: () => void
}

export const useTasks = (storage?: Storage): UseTasks => {
  const [state, dispatch] = useReducer(tasksReducer, initialState)
  // The first render must not write back what it has not read yet.
  const hydrated = useRef(false)
  // The exact list another tab wrote: only that array is skipped (no echo). A local change
  // committed in the same render produces a new array, so it is still written.
  const fromOtherTab = useRef<Task[] | null>(null)

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      // Resolved per event: touching `window.localStorage` can itself throw when blocked.
      let area: Storage
      try {
        area = storage ?? window.localStorage
      } catch {
        return
      }
      const action = actionForStorageEvent(event, area)
      if (action === null) return
      if (action.type === 'externalLoaded') fromOtherTab.current = action.tasks
      dispatch(action)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [storage])

  useEffect(() => {
    if (state.phase !== 'loading') return
    let cancelled = false
    hydrated.current = false
    // Deferred so the loading state is a real, observable paint, not a flash.
    const handle = window.setTimeout(() => {
      if (cancelled) return
      try {
        const area = storage ?? window.localStorage
        const { tasks, dropped, migratedFrom } = loadTasks(area)
        // An older list is rewritten as the current version, so the next reader needs no
        // migration. Not when records were dropped: a mere read must not delete data.
        if (migratedFrom !== undefined && dropped === 0) {
          try {
            saveTasks(tasks, area)
          } catch {
            // Still readable as before; it migrates again on the next load.
          }
        }
        dispatch({ type: 'loaded', tasks, dropped })
      } catch (error) {
        dispatch({ type: 'loadFailed', message: messageFor(error) })
      }
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [state.phase, storage])

  useEffect(() => {
    if (state.phase !== 'ready') return
    const external = fromOtherTab.current
    fromOtherTab.current = null
    if (external !== null && state.tasks === external) {
      hydrated.current = true
      return
    }
    if (!hydrated.current) {
      hydrated.current = true
      return
    }
    try {
      saveTasks(state.tasks, storage ?? window.localStorage)
    } catch (error) {
      dispatch({
        type: 'notice',
        notice: {
          kind: 'error',
          message: `${messageFor(error)} As alterações valem só nesta aba.`,
        },
      })
    }
  }, [state.tasks, state.phase, storage])

  return {
    ...state,
    createTask: useCallback((draft: TaskDraft) => dispatch({ type: 'create', draft }), []),
    updateTask: useCallback(
      (id: string, draft: TaskDraft) => dispatch({ type: 'update', id, draft }),
      [],
    ),
    toggleTask: useCallback((id: string) => dispatch({ type: 'toggle', id }), []),
    moveTask: useCallback(
      (id: string, direction: 'up' | 'down', visibleIds: readonly string[]) =>
        dispatch({ type: 'move', id, direction, visibleIds }),
      [],
    ),
    removeTask: useCallback((id: string) => dispatch({ type: 'remove', id }), []),
    replaceTasks: useCallback(
      (tasks: Task[], dropped: number) => dispatch({ type: 'replace', tasks, dropped }),
      [],
    ),
    notify: useCallback(
      (notice: NonNullable<TasksState['notice']>) => dispatch({ type: 'notice', notice }),
      [],
    ),
    undoRemove: useCallback(() => dispatch({ type: 'undoRemove' }), []),
    expireUndo: useCallback(() => dispatch({ type: 'expireUndo' }), []),
    dismissNotice: useCallback(() => dispatch({ type: 'notice', notice: null }), []),
    retry: useCallback(() => dispatch({ type: 'retry' }), []),
  }
}
