import { describe, expect, it } from 'vitest'
import { createTask, moveTask, nextOrder, sortTasks, type Task } from '../src/domain/task'
import {
  loadTasks,
  migrateV1toV2,
  parseRecords,
  STORAGE_KEY,
  STORAGE_VERSION,
} from '../src/storage/taskStorage'
import { parseImport, serialize } from '../src/domain/transfer'
import { loadSortMode, saveSortMode, SORT_MODE_STORAGE_KEY } from '../src/storage/preferences'
import { tasksReducer, type TasksState } from '../src/hooks/useTasks'
import { memoryStorage } from './helpers'

/** A v1 record exactly as the previous build stored it: no `order`. */
const v1 = (
  id: string,
  over: Partial<Record<string, unknown>> = {},
): Record<string, unknown> => ({
  id,
  title: `Tarefa ${id}`,
  description: '',
  priority: 'medium',
  dueDate: null,
  status: 'open',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  completedAt: null,
  ...over,
})

// Stored in an order unrelated to how the app showed it, on purpose.
const V1_RECORDS = [
  v1('a', { priority: 'low' }),
  v1('b', { status: 'done', completedAt: '2026-12-02T10:00:00.000Z' }),
  v1('c', { priority: 'high', dueDate: '2026-12-20' }),
  v1('d', { priority: 'high', dueDate: '2026-12-10' }),
  v1('e', { priority: 'medium', createdAt: '2026-12-03T10:00:00.000Z' }),
  v1('f', { priority: 'medium', createdAt: '2026-12-01T10:00:00.000Z' }),
]
const V1_ENVELOPE = JSON.stringify({ version: 1, tasks: V1_RECORDS })
const AUTO_IDS = ['d', 'c', 'e', 'f', 'a', 'b']

const ids = (tasks: readonly Task[]) => tasks.map((task) => task.id)

describe('migrateV1toV2', () => {
  it('numbers the list so the manual order is the automatic order it replaced', () => {
    const { tasks } = parseRecords(V1_RECORDS, 1)
    expect(ids(sortTasks(tasks, 'auto'))).toEqual(AUTO_IDS)
    expect(ids(sortTasks(tasks, 'manual'))).toEqual(AUTO_IDS)
    expect(tasks.map((task) => task.order).sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('keeps the stored sequence of the array and every other field', () => {
    const { tasks } = parseRecords(V1_RECORDS, 1)
    expect(ids(tasks)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(tasks[2]).toMatchObject({ id: 'c', priority: 'high', dueDate: '2026-12-20', order: 1 })
  })

  it('is pure and round-trips: migrating what it produced changes nothing', () => {
    const once = migrateV1toV2(parseRecords(V1_RECORDS, 1).tasks)
    const snapshot = JSON.stringify(once)
    expect(JSON.stringify(migrateV1toV2(once))).toBe(snapshot)
    const reloaded = parseRecords(JSON.parse(JSON.stringify(once)), STORAGE_VERSION).tasks
    expect(reloaded).toEqual(once)
  })

  it('ignores a stray order in a v1 record: the list is numbered fresh', () => {
    const { tasks } = parseRecords([v1('x', { order: 99 }), v1('y', { order: 99 })], 1)
    expect(tasks.map((task) => task.order).sort()).toEqual([0, 1])
  })
})

describe('loadTasks across versions', () => {
  it('loads a real v1 envelope in the same visual order and says it migrated', () => {
    const result = loadTasks(memoryStorage({ [STORAGE_KEY]: V1_ENVELOPE }))
    expect(result.migratedFrom).toBe(1)
    expect(result.dropped).toBe(0)
    expect(ids(sortTasks(result.tasks, 'manual'))).toEqual(AUTO_IDS)
  })

  it('reads the pre-version bare array the same way', () => {
    const result = loadTasks(memoryStorage({ [STORAGE_KEY]: JSON.stringify(V1_RECORDS) }))
    expect(result.migratedFrom).toBe(0)
    expect(ids(sortTasks(result.tasks, 'manual'))).toEqual(AUTO_IDS)
  })

  it('does not claim a migration for a v2 envelope', () => {
    const migrated = parseRecords(V1_RECORDS, 1).tasks
    const storage = memoryStorage({
      [STORAGE_KEY]: JSON.stringify({ version: 2, tasks: migrated }),
    })
    const result = loadTasks(storage)
    expect(result.migratedFrom).toBeUndefined()
    expect(result.tasks).toEqual(migrated)
  })

  it('repairs a v2 list whose orders are missing or repeated, keeping the valid ones first', () => {
    const records = [
      { ...v1('a'), order: 5 },
      { ...v1('b'), order: 5 },
      { ...v1('c', { priority: 'high' }) },
      { ...v1('d'), order: 1 },
    ]
    const { tasks } = parseRecords(records, 2)
    expect(tasks.map((task) => task.order).sort()).toEqual([0, 1, 2, 3])
    expect(ids(sortTasks(tasks, 'manual'))[0]).toBe('d')
    expect(ids(sortTasks(tasks, 'manual'))[3]).toBe('c')
  })

  it('treats a non-numeric order as missing', () => {
    const { tasks } = parseRecords([{ ...v1('a'), order: 'first' }, { ...v1('b'), order: null }], 2)
    expect(tasks.map((task) => task.order).sort()).toEqual([0, 1])
  })
})

describe('sortTasks, nextOrder and moveTask', () => {
  const list = (): Task[] =>
    ['a', 'b', 'c', 'd'].map((id, order) =>
      createTask({ title: id, description: '', priority: 'medium', dueDate: '' }, new Date(), order),
    ).map((task, index) => ({ ...task, id: `id-${'abcd'[index]}` }))

  it('manual sorts by order and automatic ignores it', () => {
    const tasks = list().map((task, index) => ({ ...task, order: 3 - index }))
    expect(ids(sortTasks(tasks, 'manual'))).toEqual(['id-d', 'id-c', 'id-b', 'id-a'])
    expect(sortTasks(tasks)).toEqual(sortTasks(tasks, 'auto'))
  })

  it('a new task goes after every taken position', () => {
    expect(nextOrder([])).toBe(0)
    expect(nextOrder(list())).toBe(4)
  })

  it('swaps places with the neighbour in the visible list', () => {
    const moved = moveTask(list(), 'id-b', 'up', ['id-a', 'id-b', 'id-c', 'id-d'])
    expect(ids(sortTasks(moved, 'manual'))).toEqual(['id-b', 'id-a', 'id-c', 'id-d'])
    const down = moveTask(moved, 'id-b', 'down', ['id-b', 'id-a', 'id-c', 'id-d'])
    expect(ids(sortTasks(down, 'manual'))).toEqual(['id-a', 'id-b', 'id-c', 'id-d'])
  })

  it('does not mutate its input and returns the same array when there is nowhere to go', () => {
    const tasks = list()
    const before = JSON.stringify(tasks)
    const visible = ids(tasks)
    expect(moveTask(tasks, 'id-a', 'up', visible)).toBe(tasks)
    expect(moveTask(tasks, 'id-d', 'down', visible)).toBe(tasks)
    expect(moveTask(tasks, 'nope', 'up', visible)).toBe(tasks)
    moveTask(tasks, 'id-b', 'up', visible)
    expect(JSON.stringify(tasks)).toBe(before)
  })

  it('moves within a filtered view and leaves a hidden task where it was', () => {
    // id-b is hidden by a filter; id-a and id-c are what the person sees.
    const moved = moveTask(list(), 'id-c', 'up', ['id-a', 'id-c', 'id-d'])
    expect(ids(sortTasks(moved, 'manual'))).toEqual(['id-c', 'id-b', 'id-a', 'id-d'])
    expect(moved.find((task) => task.id === 'id-b')?.order).toBe(1)
  })
})

describe('export and import carry the order', () => {
  it('round-trips a manual order through the file', () => {
    const tasks = parseRecords(V1_RECORDS, 1).tasks
    const manual = moveTask(tasks, 'a', 'up', ids(sortTasks(tasks, 'manual')))
    const result = parseImport(serialize(manual))
    expect(result).toEqual({ ok: true, tasks: manual, dropped: 0 })
    expect(JSON.parse(serialize(manual)).version).toBe(STORAGE_VERSION)
    expect(JSON.parse(serialize(manual)).tasks[0]).toHaveProperty('order')
  })

  it('still imports a v1 file (from the export of issue #1) and numbers it in automatic order', () => {
    const result = parseImport(V1_ENVELOPE)
    if (!result.ok) throw new Error(result.message)
    expect(ids(sortTasks(result.tasks, 'manual'))).toEqual(AUTO_IDS)
  })

  it('still refuses a version it does not know', () => {
    expect(parseImport('{"version":3,"tasks":[]}')).toMatchObject({ ok: false })
  })
})

describe('sort mode preference', () => {
  it('defaults to auto and keeps its own key', () => {
    const storage = memoryStorage()
    expect(loadSortMode(storage)).toBe('auto')
    saveSortMode('manual', storage)
    expect(storage.getItem(SORT_MODE_STORAGE_KEY)).toBe('manual')
    expect(storage.getItem(STORAGE_KEY)).toBeNull()
    expect(loadSortMode(storage)).toBe('manual')
  })

  it('falls back to auto for garbage', () => {
    expect(loadSortMode(memoryStorage({ [SORT_MODE_STORAGE_KEY]: 'sideways' }))).toBe('auto')
  })
})

describe('undoing a delete never leaves two tasks on one position', () => {
  const make = (id: string, order: number): Task => ({
    ...createTask({ title: id, description: '', priority: 'medium', dueDate: '' }, new Date(), order),
    id,
  })
  const ready = (tasks: Task[]): TasksState => ({
    phase: 'ready',
    tasks,
    error: null,
    notice: null,
    undoable: null,
  })

  it('gives the restored task a free position when another tab took its own', () => {
    const removed = tasksReducer(ready([make('a', 0), make('b', 1), make('c', 2)]), {
      type: 'remove',
      id: 'c',
    })
    // Another tab created a task meanwhile (nextOrder of [a, b] is 2, c's own position) and
    // this tab heard about it: externalLoaded keeps the pending undo while c is still gone.
    const withNew = tasksReducer(removed, {
      type: 'externalLoaded',
      tasks: [make('a', 0), make('b', 1), make('d', 2)],
      dropped: 0,
    })
    expect(withNew.undoable).not.toBeNull()

    const restored = tasksReducer(withNew, { type: 'undoRemove' })
    const orders = restored.tasks.map((task) => task.order)
    expect(new Set(orders).size).toBe(orders.length)

    // A move on the last visible task now really moves it.
    const visible = sortTasks(restored.tasks, 'manual').map((task) => task.id)
    const last = visible[visible.length - 1] as string
    const moved = tasksReducer(restored, { type: 'move', id: last, direction: 'up', visibleIds: visible })
    expect(sortTasks(moved.tasks, 'manual').map((task) => task.id)).not.toEqual(visible)
  })

  it('keeps the original position when it is still free', () => {
    const removed = tasksReducer(ready([make('a', 0), make('b', 1), make('c', 2)]), {
      type: 'remove',
      id: 'b',
    })
    const restored = tasksReducer(removed, { type: 'undoRemove' })
    expect(restored.tasks.find((task) => task.id === 'b')?.order).toBe(1)
    expect(sortTasks(restored.tasks, 'manual').map((task) => task.id)).toEqual(['a', 'b', 'c'])
  })
})
