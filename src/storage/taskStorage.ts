import { compareAuto, isPriority, isStatus, type Task } from '../domain/task'
import { isRealIsoDay } from '../domain/validation'

export const STORAGE_KEY = 'flowforge-audit-todo/tasks'
/**
 * v1 had no `order`. v2 (#15) adds it, so a v1 list is numbered on read, in the automatic
 * order the person was already looking at, and nothing moves.
 */
export const STORAGE_VERSION = 2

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
  /** Set only when the stored envelope was older than STORAGE_VERSION and was migrated on read. */
  migratedFrom?: number
}

/** A stored record before its position is settled: `order` is null when it had none we trust. */
type Unordered = Omit<Task, 'order'> & { order: number | null }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const asString = (value: unknown): string => (typeof value === 'string' ? value : '')

/** One stored record, validated; its `order` is kept only when it is a real number. */
const readRecord = (raw: unknown): Unordered | null => {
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
    order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : null,
  }
}

/** One stored record to one Task, or null when it cannot be trusted. A missing order reads as 0. */
export const parseTask = (raw: unknown): Task | null => {
  const record = readRecord(raw)
  return record === null ? null : { ...record, order: record.order ?? 0 }
}

/**
 * v1 -> v2, pure: numbers the list 0..n-1 in the automatic order, so the migrated list
 * looks exactly as it did. The array keeps its own sequence; only `order` is added.
 */
export const migrateV1toV2 = (tasks: readonly Omit<Task, 'order'>[]): Task[] => {
  const ranked = tasks
    .map((task, index) => ({ index, task: { ...task, order: 0 } }))
    .sort((a, b) => compareAuto(a.task, b.task) || a.index - b.index)
  const rank = new Map(ranked.map((entry, position) => [entry.index, position]))
  return tasks.map((task, index) => ({ ...task, order: rank.get(index) ?? 0 }))
}

/**
 * A v2 list should already carry a unique `order` on every task. When it does not (a
 * hand-edited file, a writer that skipped it), renumber 0..n-1 keeping every position
 * that was valid and slotting the rest in automatic order; a healthy list is untouched.
 */
const settleOrder = (records: readonly Unordered[]): Task[] => {
  const seen = new Set<number>()
  const healthy = records.every((record) => {
    if (record.order === null || seen.has(record.order)) return false
    seen.add(record.order)
    return true
  })
  if (healthy) return records.map((record) => ({ ...record, order: record.order ?? 0 }))

  const ranked = records
    .map((record, index) => ({ index, record, order: record.order ?? Number.POSITIVE_INFINITY }))
    .sort(
      (a, b) =>
        (a.order === b.order ? 0 : a.order < b.order ? -1 : 1) ||
        compareAuto({ ...a.record, order: 0 }, { ...b.record, order: 0 }) ||
        a.index - b.index,
    )
  const rank = new Map(ranked.map((entry, position) => [entry.index, position]))
  return records.map((record, index) => ({ ...record, order: rank.get(index) ?? 0 }))
}

const readRaw = (storage: Storage): string | null => {
  try {
    return storage.getItem(STORAGE_KEY)
  } catch (error) {
    throw new StorageUnavailableError(error)
  }
}

export type EnvelopeRead =
  | { ok: true; version: number; records: unknown[] }
  | { ok: false; reason: 'shape' | 'future'; version?: number }

/**
 * The one reader of the versioned envelope, shared by storage and file import.
 * A bare array is the pre-version shape; accept it so no one loses a list to an upgrade.
 */
export const readEnvelope = (parsed: unknown): EnvelopeRead => {
  let envelope: Envelope
  if (Array.isArray(parsed)) {
    envelope = { version: 0, tasks: parsed }
  } else if (isRecord(parsed) && Array.isArray(parsed.tasks)) {
    envelope = {
      version: typeof parsed.version === 'number' ? parsed.version : 0,
      tasks: parsed.tasks,
    }
  } else {
    return { ok: false, reason: 'shape' }
  }
  if (envelope.version > STORAGE_VERSION) {
    return { ok: false, reason: 'future', version: envelope.version }
  }
  return { ok: true, version: envelope.version, records: envelope.tasks }
}

/**
 * Reads every record; the unreadable ones are counted, not kept. `version` is the envelope's
 * own: anything older than v2 is numbered by migrateV1toV2, anything else has its order settled.
 */
export const parseRecords = (
  records: readonly unknown[],
  version: number = STORAGE_VERSION,
): LoadResult => {
  const read: Unordered[] = []
  let dropped = 0
  for (const record of records) {
    const parsed = readRecord(record)
    if (parsed === null) dropped += 1
    else read.push(parsed)
  }
  const tasks = version < 2 ? migrateV1toV2(read) : settleOrder(read)
  return { tasks, dropped }
}

/** The versioned envelope exactly as it is stored and as it is exported. */
export const buildEnvelope = (tasks: readonly Task[]): Envelope => ({
  version: STORAGE_VERSION,
  tasks: [...tasks],
})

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

  const envelope = readEnvelope(parsed)
  if (!envelope.ok) throw new StorageCorruptError()
  const result = parseRecords(envelope.records, envelope.version)
  return envelope.version < STORAGE_VERSION ? { ...result, migratedFrom: envelope.version } : result
}

export const saveTasks = (tasks: readonly Task[], storage: Storage = window.localStorage): void => {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(buildEnvelope(tasks)))
  } catch (error) {
    throw new StorageUnavailableError(error)
  }
}
