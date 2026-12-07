import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../src/App'
import { createTask } from '../src/domain/task'
import { STORAGE_KEY, buildEnvelope } from '../src/storage/taskStorage'
import { TODAY, memoryStorage, rowButton, taskRow, taskTitles } from './helpers'

const seed = (...titles: string[]) =>
  titles.map((title) => createTask({ title, description: '', priority: 'medium', dueDate: '' }))

const envelope = (tasks: ReturnType<typeof seed>) => JSON.stringify(buildEnvelope(tasks))

/** A spy on the storage the app writes to; the reads stay real. */
const spied = (initial: Record<string, string>) => {
  const storage = memoryStorage(initial)
  const setItem = vi.spyOn(storage, 'setItem')
  return { storage, setItem }
}

/**
 * What another tab does: it writes to the shared storage, then the browser tells every
 * OTHER tab with a `storage` event. jsdom only builds a StorageEvent around a real
 * Storage, and these tests use an in-memory one, so the event is shaped by hand.
 */
const otherTabWrites = async (storage: Storage, value: string | null, key: string | null = STORAGE_KEY) => {
  if (value === null) storage.removeItem(STORAGE_KEY)
  else storage.setItem(STORAGE_KEY, value)
  // That write is the OTHER tab's, not this app's: keep it out of the spy's count.
  if (vi.isMockFunction(storage.setItem)) vi.mocked(storage.setItem).mockClear()
  const event = new Event('storage')
  Object.defineProperties(event, {
    key: { value: key },
    storageArea: { value: storage },
    newValue: { value },
  })
  await act(async () => {
    window.dispatchEvent(event)
    await vi.advanceTimersByTimeAsync(0)
  })
}

const setup = async (storage: Storage) => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  const view = render(<App today={TODAY} storage={storage} />)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10)
  })
  expect(screen.queryByText(/carregando suas tarefas/i)).not.toBeInTheDocument()
  return { user, ...view }
}

const g = globalThis as unknown as { jest?: { advanceTimersByTime: (ms: number) => void } }

beforeEach(() => {
  vi.useFakeTimers()
  g.jest = { advanceTimersByTime: (ms) => void vi.advanceTimersByTime(ms) }
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  delete g.jest
})

const storedTitles = (storage: Storage): string[] =>
  (JSON.parse(storage.getItem(STORAGE_KEY) ?? '{"tasks":[]}').tasks as { title: string }[]).map(
    (task) => task.title,
  )

describe('two tabs, one storage', () => {
  it('shows a task another tab created, without a reload', async () => {
    const { storage } = spied({ [STORAGE_KEY]: envelope(seed('Antiga')) })
    await setup(storage)
    expect(taskTitles()).toEqual(['Antiga'])

    await otherTabWrites(storage, envelope(seed('Da aba A', 'Antiga')))
    expect(taskTitles().sort()).toEqual(['Antiga', 'Da aba A'])
  })

  it('does not erase what the other tab created when this tab edits another task (the data-loss regression)', async () => {
    const [antiga, outra] = seed('Antiga', 'Outra')
    const { storage } = spied({ [STORAGE_KEY]: envelope([antiga!, outra!]) })
    const { user } = await setup(storage)

    const [daAbaA] = seed('Da aba A')
    await otherTabWrites(storage, envelope([daAbaA!, antiga!, outra!]))

    await user.click(within(taskRow('Outra')).getByRole('checkbox'))

    expect(storedTitles(storage)).toContain('Da aba A')
    expect(storedTitles(storage)).toHaveLength(3)
    expect(taskTitles()).toContain('Da aba A')
  })

  it('never writes back a list it received from another tab (no echo)', async () => {
    const { storage, setItem } = spied({ [STORAGE_KEY]: envelope(seed('Antiga')) })
    await setup(storage)
    setItem.mockClear()

    await otherTabWrites(storage, envelope(seed('Nova', 'Antiga')))
    await otherTabWrites(storage, envelope(seed('Nova')))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })

    expect(taskTitles()).toEqual(['Nova'])
    expect(setItem).not.toHaveBeenCalled()
  })

  it('still saves this tab\'s own next change after receiving an external one', async () => {
    const { storage, setItem } = spied({ [STORAGE_KEY]: envelope(seed('Antiga')) })
    const { user } = await setup(storage)
    await otherTabWrites(storage, envelope(seed('Nova')))
    setItem.mockClear()

    await user.click(within(taskRow('Nova')).getByRole('checkbox'))
    expect(setItem).toHaveBeenCalledTimes(1)
  })

  it('saves a local change that lands in the same render as an external list (no silent loss)', async () => {
    const tasks = seed('Antiga')
    const { storage } = spied({ [STORAGE_KEY]: envelope(tasks) })
    await setup(storage)
    const checkbox = within(taskRow('Antiga')).getByRole('checkbox')

    // The other tab rewrites the same list; this tab's toggle commits in the same batch.
    storage.setItem(STORAGE_KEY, envelope(tasks))
    const event = new Event('storage')
    Object.defineProperties(event, {
      key: { value: STORAGE_KEY },
      storageArea: { value: storage },
      newValue: { value: storage.getItem(STORAGE_KEY) },
    })
    await act(async () => {
      window.dispatchEvent(event)
      checkbox.click()
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(within(taskRow('Antiga')).getByRole('checkbox')).toBeChecked()
    const stored = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{"tasks":[]}').tasks as { status: string }[]
    expect(stored.map((task) => task.status)).toEqual(['done'])
  })

  it('shows the unreadable-data notice for garbage from another tab and leaves the storage alone', async () => {
    const { storage, setItem } = spied({ [STORAGE_KEY]: envelope(seed('Antiga')) })
    await setup(storage)
    setItem.mockClear()

    await otherTabWrites(storage, '{isto não é json')

    expect(screen.getByText(/os dados salvos neste navegador estão ilegíveis/i)).toBeInTheDocument()
    expect(setItem).not.toHaveBeenCalled()
    expect(storage.getItem(STORAGE_KEY)).toBe('{isto não é json')
  })

  it('recovers when the other tab later writes readable data', async () => {
    const { storage } = spied({ [STORAGE_KEY]: envelope(seed('Antiga')) })
    await setup(storage)
    await otherTabWrites(storage, '{isto não é json')
    await otherTabWrites(storage, envelope(seed('Curada')))
    expect(taskTitles()).toEqual(['Curada'])
  })

  it('treats a clear() in another tab (null key) as an empty list, without writing', async () => {
    const { storage, setItem } = spied({ [STORAGE_KEY]: envelope(seed('Antiga')) })
    await setup(storage)
    setItem.mockClear()

    await otherTabWrites(storage, null, null)
    expect(screen.getByRole('status', { name: /sua lista está vazia/i })).toBeInTheDocument()
    expect(setItem).not.toHaveBeenCalled()
  })

  it('ignores events for another key and for another storage area', async () => {
    const { storage } = spied({ [STORAGE_KEY]: envelope(seed('Antiga')) })
    await setup(storage)
    storage.setItem(STORAGE_KEY, envelope(seed('Silenciosa')))

    await otherTabWrites(storage, envelope(seed('Silenciosa')), 'outra/chave')
    expect(taskTitles()).toEqual(['Antiga'])

    const foreign = new Event('storage')
    Object.defineProperties(foreign, {
      key: { value: STORAGE_KEY },
      storageArea: { value: memoryStorage() },
    })
    await act(async () => {
      window.dispatchEvent(foreign)
    })
    expect(taskTitles()).toEqual(['Antiga'])
  })

  it('leaves edit mode when the task being edited was deleted in the other tab', async () => {
    const [alvo, resto] = seed('Alvo', 'Resto')
    const { storage } = spied({ [STORAGE_KEY]: envelope([alvo!, resto!]) })
    const { user } = await setup(storage)
    await user.click(rowButton(taskRow('Alvo'), 'Editar'))
    expect(screen.getByRole('form', { name: /editar tarefa/i })).toBeInTheDocument()

    await otherTabWrites(storage, envelope([resto!]))

    expect(screen.queryByRole('form', { name: /editar tarefa/i })).not.toBeInTheDocument()
    expect(screen.getByRole('form', { name: /nova tarefa/i })).toBeInTheDocument()
    expect(taskTitles()).toEqual(['Resto'])
  })

  it('stays in edit mode when the edited task still exists after the external change', async () => {
    const [alvo, resto] = seed('Alvo', 'Resto')
    const { storage } = spied({ [STORAGE_KEY]: envelope([alvo!, resto!]) })
    const { user } = await setup(storage)
    await user.click(rowButton(taskRow('Alvo'), 'Editar'))

    await otherTabWrites(storage, envelope([alvo!]))

    expect(screen.getByRole('form', { name: /editar tarefa/i })).toBeInTheDocument()
  })

  it('closes the delete confirmation when the task was deleted in the other tab', async () => {
    const [alvo, resto] = seed('Alvo', 'Resto')
    const { storage } = spied({ [STORAGE_KEY]: envelope([alvo!, resto!]) })
    const { user } = await setup(storage)
    await user.click(rowButton(taskRow('Alvo'), 'Excluir'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await otherTabWrites(storage, envelope([resto!]))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps the delete confirmation when the task still exists', async () => {
    const [alvo, resto] = seed('Alvo', 'Resto')
    const { storage } = spied({ [STORAGE_KEY]: envelope([alvo!, resto!]) })
    const { user } = await setup(storage)
    await user.click(rowButton(taskRow('Alvo'), 'Excluir'))

    await otherTabWrites(storage, envelope([alvo!]))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('drops a pending undo whose task came back in the external list, and keeps one that did not', async () => {
    const [alvo, resto] = seed('Alvo', 'Resto')
    const { storage } = spied({ [STORAGE_KEY]: envelope([alvo!, resto!]) })
    const { user } = await setup(storage)
    await user.click(rowButton(taskRow('Alvo'), 'Excluir'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^excluir$/i }))
    expect(screen.getByRole('button', { name: /^desfazer/i })).toBeInTheDocument()

    const [extra] = seed('Extra')
    await otherTabWrites(storage, envelope([extra!, resto!]))
    expect(screen.getByRole('button', { name: /^desfazer/i })).toBeInTheDocument()

    await otherTabWrites(storage, envelope([alvo!, resto!]))
    expect(screen.queryByRole('button', { name: /^desfazer/i })).not.toBeInTheDocument()
    expect(taskTitles().filter((title) => title === 'Alvo')).toHaveLength(1)
  })

  it('registers the storage listener once and removes the same one on unmount', async () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    const { storage } = spied({})
    const { unmount } = await setup(storage)

    const added = add.mock.calls.filter(([type]) => type === 'storage')
    expect(added).toHaveLength(1)
    unmount()
    const removed = remove.mock.calls.filter(([type]) => type === 'storage')
    expect(removed).toHaveLength(1)
    expect(removed[0]![1]).toBe(added[0]![1])
  })
})
