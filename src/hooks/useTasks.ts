import { useCallback, useEffect, useReducer, useRef } from 'react'
import { applyDraft, createTask, toggleStatus, type Task, type TaskDraft } from '../domain/task'
import {
  loadTasks,
  saveTasks,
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
  notice: { kind: 'info' | 'warning' | 'error'; message: string } | null
}

type Action =
  | { type: 'loaded'; tasks: Task[]; dropped: number }
  | { type: 'loadFailed'; message: string }
  | { type: 'create'; draft: TaskDraft }
  | { type: 'update'; id: string; draft: TaskDraft }
  | { type: 'toggle'; id: string }
  | { type: 'remove'; id: string }
  | { type: 'notice'; notice: TasksState['notice'] }
  | { type: 'retry' }

const initialState: TasksState = { phase: 'loading', tasks: [], error: null, notice: null }

const titleOf = (tasks: readonly Task[], id: string): string =>
  tasks.find((task) => task.id === id)?.title ?? 'Tarefa'

export const tasksReducer = (state: TasksState, action: Action): TasksState => {
  switch (action.type) {
    case 'loaded':
      return {
        phase: 'ready',
        tasks: action.tasks,
        error: null,
        notice:
          action.dropped > 0
            ? {
                kind: 'warning',
                message: `${action.dropped} registro(s) salvo(s) estavam ilegíveis e foram ignorados.`,
              }
            : null,
      }
    case 'loadFailed':
      return { ...state, phase: 'error', tasks: [], error: action.message, notice: null }
    case 'retry':
      return { ...initialState }
    case 'create': {
      const task = createTask(action.draft)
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
    case 'remove': {
      const title = titleOf(state.tasks, action.id)
      return {
        ...state,
        tasks: state.tasks.filter((task) => task.id !== action.id),
        notice: { kind: 'info', message: `Tarefa "${title}" excluída.` },
      }
    }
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

export interface UseTasks extends TasksState {
  createTask: (draft: TaskDraft) => void
  updateTask: (id: string, draft: TaskDraft) => void
  toggleTask: (id: string) => void
  removeTask: (id: string) => void
  dismissNotice: () => void
  retry: () => void
}

export const useTasks = (storage?: Storage): UseTasks => {
  const [state, dispatch] = useReducer(tasksReducer, initialState)
  // The first render must not write back what it has not read yet.
  const hydrated = useRef(false)

  useEffect(() => {
    if (state.phase !== 'loading') return
    let cancelled = false
    hydrated.current = false
    // Deferred so the loading state is a real, observable paint, not a flash.
    const handle = window.setTimeout(() => {
      if (cancelled) return
      try {
        const { tasks, dropped } = loadTasks(storage ?? window.localStorage)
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
    removeTask: useCallback((id: string) => dispatch({ type: 'remove', id }), []),
    dismissNotice: useCallback(() => dispatch({ type: 'notice', notice: null }), []),
    retry: useCallback(() => dispatch({ type: 'retry' }), []),
  }
}
