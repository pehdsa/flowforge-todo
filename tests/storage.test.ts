import { describe, expect, it } from 'vitest'
import {
  loadTasks,
  saveTasks,
  parseTask,
  StorageCorruptError,
  StorageUnavailableError,
  STORAGE_KEY,
  STORAGE_VERSION,
} from '../src/storage/taskStorage'
import { createTask, type Task } from '../src/domain/task'

/** A Storage double, so these tests never depend on the host's own localStorage. */
const memoryStorage = (seed: Record<string, string> = {}): Storage => {
  const map = new Map(Object.entries(seed))
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  }
}

const brokenStorage = (): Storage =>
  ({
    getItem: () => {
      throw new DOMException('denied', 'SecurityError')
    },
    setItem: () => {
      throw new DOMException('quota', 'QuotaExceededError')
    },
    removeItem: () => undefined,
    clear: () => undefined,
    key: () => null,
    length: 0,
  }) as Storage

const sample = (): Task =>
  createTask({ title: 'Revisar auditoria', description: 'nota', priority: 'high', dueDate: '2027-01-15' })

describe('saveTasks / loadTasks', () => {
  it('round-trips a list through the versioned envelope', () => {
    const storage = memoryStorage()
    const task = sample()
    saveTasks([task], storage)

    const raw = storage.getItem(STORAGE_KEY)
    expect(raw).not.toBeNull()
    expect(JSON.parse(raw as string).version).toBe(STORAGE_VERSION)

    expect(loadTasks(storage)).toEqual({ tasks: [task], dropped: 0 })
  })

  it('returns an empty list when nothing was ever saved', () => {
    expect(loadTasks(memoryStorage())).toEqual({ tasks: [], dropped: 0 })
  })

  it('reads a legacy bare array so no list is lost on upgrade', () => {
    const task = sample()
    const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify([task]) })
    expect(loadTasks(storage).tasks).toEqual([task])
  })

  it('drops unreadable records and counts them, keeping the good ones', () => {
    const task = sample()
    const storage = memoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        version: 1,
        tasks: [task, { id: 'x' }, null, { ...task, id: 'y', priority: 'urgent' }, 42],
      }),
    })
    const result = loadTasks(storage)
    expect(result.tasks).toEqual([task])
    expect(result.dropped).toBe(4)
  })

  it('raises a corrupt error for unparseable JSON', () => {
    const storage = memoryStorage({ [STORAGE_KEY]: '{not json' })
    expect(() => loadTasks(storage)).toThrow(StorageCorruptError)
  })

  it('raises a corrupt error for a payload that is not a task envelope', () => {
    expect(() => loadTasks(memoryStorage({ [STORAGE_KEY]: '"hello"' }))).toThrow(StorageCorruptError)
    expect(() => loadTasks(memoryStorage({ [STORAGE_KEY]: '{"version":1}' }))).toThrow(
      StorageCorruptError,
    )
  })

  it('raises a corrupt error for a future schema version it cannot understand', () => {
    const storage = memoryStorage({ [STORAGE_KEY]: '{"version":99,"tasks":[]}' })
    expect(() => loadTasks(storage)).toThrow(StorageCorruptError)
  })

  it('raises an unavailable error when the browser refuses storage', () => {
    expect(() => loadTasks(brokenStorage())).toThrow(StorageUnavailableError)
    expect(() => saveTasks([sample()], brokenStorage())).toThrow(StorageUnavailableError)
  })
})

describe('parseTask', () => {
  it('rejects a record with no id, no title or an unknown enum value', () => {
    const task = sample()
    expect(parseTask({ ...task, id: '' })).toBeNull()
    expect(parseTask({ ...task, title: '  ' })).toBeNull()
    expect(parseTask({ ...task, priority: 'urgent' })).toBeNull()
    expect(parseTask({ ...task, status: 'archived' })).toBeNull()
    expect(parseTask('nope')).toBeNull()
  })

  it('discards a stored due date that is not a real calendar day', () => {
    expect(parseTask({ ...sample(), dueDate: '2027-02-30' })?.dueDate).toBeNull()
  })
})
