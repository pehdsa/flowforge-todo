import { isPriority, isStatus, type Task } from '../domain/task'
import { isRealIsoDay } from '../domain/validation'

export const STORAGE_KEY = 'flowforge-audit-todo/tasks'
export const STORAGE_VERSION = 1

interface Envelope {
  version: number
  tasks: unknown[]
}

export class StorageUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('Não foi possível acessar o armazenamento local deste navegador.')
    this.name = 'StorageUnavailableError'
    this.cause = cause
  }
}

export class StorageCorruptError extends Error {
  constructor(cause?: unknown) {
    super('Os dados salvos neste navegador estão ilegíveis.')
    this.name = 'StorageCorruptError'
    this.cause = cause
  }
}

export interface LoadResult {
  tasks: Task[]
  /** Records that were present but unreadable, and therefore dropped. */
  dropped: number
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const asString = (value: unknown): string => (typeof value === 'string' ? value : '')

/** One stored record to one Task, or null when it cannot be trusted. */
export const parseTask = (raw: unknown): Task | null => {
  if (!isRecord(raw)) return null
  const id = asString(raw.id)
  const title = asString(raw.title)
  if (id === '' || title.trim() === '') return null
  if (!isPriority(raw.priority) || !isStatus(raw.status)) return null

  const dueDate = asString(raw.dueDate)
  const createdAt = asString(raw.createdAt)
  const updatedAt = asString(raw.updatedAt)
  const completedAt = asString(raw.completedAt)

  return {
    id,
    title,
    description: asString(raw.description),
    priority: raw.priority,
    dueDate: isRealIsoDay(dueDate) ? dueDate : null,
    status: raw.status,
    createdAt: createdAt === '' ? new Date(0).toISOString() : createdAt,
    updatedAt: updatedAt === '' ? createdAt : updatedAt,
    completedAt: raw.status === 'done' && completedAt !== '' ? completedAt : null,
  }
}

const readRaw = (storage: Storage): string | null => {
  try {
    return storage.getItem(STORAGE_KEY)
  } catch (error) {
    throw new StorageUnavailableError(error)
  }
}

/**
 * Reads the stored list.
 * Missing key -> empty list. Unreadable storage -> StorageUnavailableError.
 * Unparseable envelope -> StorageCorruptError. Bad records -> dropped, counted.
 */
export const loadTasks = (storage: Storage = window.localStorage): LoadResult => {
  const raw = readRaw(storage)
  if (raw === null) return { tasks: [], dropped: 0 }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    throw new StorageCorruptError(error)
  }

  // A bare array is the pre-version shape; accept it so no one loses a list to an upgrade.
  let envelope: Envelope
  if (Array.isArray(parsed)) {
    envelope = { version: 0, tasks: parsed }
  } else if (isRecord(parsed) && Array.isArray(parsed.tasks)) {
    envelope = {
      version: typeof parsed.version === 'number' ? parsed.version : 0,
      tasks: parsed.tasks,
    }
  } else {
    throw new StorageCorruptError()
  }

  if (envelope.version > STORAGE_VERSION) throw new StorageCorruptError()

  const tasks: Task[] = []
  let dropped = 0
  for (const record of envelope.tasks) {
    const task = parseTask(record)
    if (task === null) dropped += 1
    else tasks.push(task)
  }
  return { tasks, dropped }
}

export const saveTasks = (tasks: readonly Task[], storage: Storage = window.localStorage): void => {
  const envelope: Envelope = { version: STORAGE_VERSION, tasks: [...tasks] }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(envelope))
  } catch (error) {
    throw new StorageUnavailableError(error)
  }
}
