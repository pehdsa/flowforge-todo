import { isOverdue, todayIsoDay, type IsoDay, type Priority, type Status, type Task } from './task'

export type StatusFilter = Status | 'all' | 'overdue'
export type PriorityFilter = Priority | 'all'

export interface Filters {
  status: StatusFilter
  priority: PriorityFilter
  query: string
}

export const defaultFilters = (): Filters => ({ status: 'all', priority: 'all', query: '' })

export const isFiltering = (filters: Filters): boolean =>
  filters.status !== 'all' || filters.priority !== 'all' || filters.query.trim() !== ''

/** Accent- and case-insensitive, so "pacao" finds "paçao" and "Ação" finds "acao". */
const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

const matchesQuery = (task: Task, query: string): boolean => {
  const needle = normalize(query)
  if (needle === '') return true
  return normalize(task.title).includes(needle) || normalize(task.description).includes(needle)
}

const matchesStatus = (task: Task, filter: StatusFilter, today: IsoDay): boolean => {
  switch (filter) {
    case 'all':
      return true
    case 'overdue':
      return isOverdue(task, today)
    default:
      return task.status === filter
  }
}

export const applyFilters = (
  tasks: readonly Task[],
  filters: Filters,
  today: IsoDay = todayIsoDay(),
): Task[] =>
  tasks.filter(
    (task) =>
      matchesStatus(task, filters.status, today) &&
      (filters.priority === 'all' || task.priority === filters.priority) &&
      matchesQuery(task, filters.query),
  )

export interface TaskCounts {
  total: number
  open: number
  done: number
  overdue: number
}

export const countTasks = (tasks: readonly Task[], today: IsoDay = todayIsoDay()): TaskCounts => ({
  total: tasks.length,
  open: tasks.filter((task) => task.status === 'open').length,
  done: tasks.filter((task) => task.status === 'done').length,
  overdue: tasks.filter((task) => isOverdue(task, today)).length,
})
