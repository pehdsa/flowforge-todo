export const PRIORITIES = ['low', 'medium', 'high'] as const
export type Priority = (typeof PRIORITIES)[number]

export const STATUSES = ['open', 'done'] as const
export type Status = (typeof STATUSES)[number]

/** A due date is a calendar day (`YYYY-MM-DD`), never an instant: no timezone drift. */
export type IsoDay = string

export interface Task {
  id: string
  title: string
  description: string
  priority: Priority
  dueDate: IsoDay | null
  status: Status
  createdAt: string
  updatedAt: string
  completedAt: string | null
}

/** What the form holds: strings only, before validation. */
export interface TaskDraft {
  title: string
  description: string
  priority: Priority
  dueDate: string
}

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
}

export const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 }

export const emptyDraft = (): TaskDraft => ({
  title: '',
  description: '',
  priority: 'medium',
  dueDate: '',
})

export const draftFromTask = (task: Task): TaskDraft => ({
  title: task.title,
  description: task.description,
  priority: task.priority,
  dueDate: task.dueDate ?? '',
})

export const isPriority = (value: unknown): value is Priority =>
  typeof value === 'string' && (PRIORITIES as readonly string[]).includes(value)

export const isStatus = (value: unknown): value is Status =>
  typeof value === 'string' && (STATUSES as readonly string[]).includes(value)

/** Today as a calendar day in the user's own timezone. Injectable so tests never read the clock. */
export const todayIsoDay = (now: Date = new Date()): IsoDay => {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** `YYYY-MM-DD` strings sort lexicographically, so string compare is the whole comparison. */
export const isOverdue = (task: Task, today: IsoDay = todayIsoDay()): boolean =>
  task.status === 'open' && task.dueDate !== null && task.dueDate < today

export const isDueToday = (task: Task, today: IsoDay = todayIsoDay()): boolean =>
  task.status === 'open' && task.dueDate === today

const newId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `task-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export const createTask = (draft: TaskDraft, now: Date = new Date()): Task => {
  const stamp = now.toISOString()
  return {
    id: newId(),
    title: draft.title.trim(),
    description: draft.description.trim(),
    priority: draft.priority,
    dueDate: draft.dueDate.trim() === '' ? null : draft.dueDate.trim(),
    status: 'open',
    createdAt: stamp,
    updatedAt: stamp,
    completedAt: null,
  }
}

export const applyDraft = (task: Task, draft: TaskDraft, now: Date = new Date()): Task => ({
  ...task,
  title: draft.title.trim(),
  description: draft.description.trim(),
  priority: draft.priority,
  dueDate: draft.dueDate.trim() === '' ? null : draft.dueDate.trim(),
  updatedAt: now.toISOString(),
})

export const toggleStatus = (task: Task, now: Date = new Date()): Task => {
  const done = task.status === 'open'
  return {
    ...task,
    status: done ? 'done' : 'open',
    completedAt: done ? now.toISOString() : null,
    updatedAt: now.toISOString(),
  }
}

/** Open before done; then by priority; then by soonest due date (no due date last); then newest. */
export const sortTasks = (tasks: readonly Task[]): Task[] =>
  [...tasks].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'open' ? -1 : 1
    if (a.priority !== b.priority) return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]
    if (a.dueDate !== b.dueDate) {
      if (a.dueDate === null) return 1
      if (b.dueDate === null) return -1
      return a.dueDate < b.dueDate ? -1 : 1
    }
    return b.createdAt.localeCompare(a.createdAt)
  })
