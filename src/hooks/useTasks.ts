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
  | { type: 'remove'; id: string }
  | { type: 'replace'; tasks: Task[]; dropped: number }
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
    case 'undoRemove': {
      if (state.undoable === null) return state
      const { task, index } = state.undoable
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

export interface UseTasks extends TasksState {
  createTask: (draft: TaskDraft) => void
  updateTask: (id: string, draft: TaskDraft) => void
  toggleTask: (id: string) => void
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
