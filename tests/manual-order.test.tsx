import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../src/App'
import { STORAGE_KEY, STORAGE_VERSION } from '../src/storage/taskStorage'
import { SORT_MODE_STORAGE_KEY } from '../src/storage/preferences'
import { TODAY, memoryStorage, taskRow, taskTitles } from './helpers'

/** A v1 record as the previous build stored it: no `order`. */
const v1 = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: id,
  description: '',
  priority: 'medium',
  dueDate: null,
  status: 'open',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  completedAt: null,
  ...over,
})

// Stored out of display order on purpose; the app showed: Alta, Media nova, Media velha, Baixa, Feita.
const V1_ENVELOPE = JSON.stringify({
  version: 1,
  tasks: [
    v1('Baixa', { priority: 'low' }),
    v1('Feita', { status: 'done', completedAt: '2026-12-02T10:00:00.000Z' }),
    v1('Alta', { priority: 'high' }),
    v1('Media velha'),
    v1('Media nova', { createdAt: '2026-12-03T10:00:00.000Z' }),
  ],
})
const AUTO = ['Alta', 'Media nova', 'Media velha', 'Baixa', 'Feita']

const stored = (storage: Storage) => JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null')
const storedByOrder = (storage: Storage): string[] =>
  [...stored(storage).tasks]
    .sort((a: { order: number }, b: { order: number }) => a.order - b.order)
    .map((task: { title: string }) => task.title)

const setup = async (storage: Storage) => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  const view = render(<App today={TODAY} storage={storage} />)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10)
  })
  expect(screen.queryByText(/carregando suas tarefas/i)).not.toBeInTheDocument()
  return { user, ...view }
}

const sortSelect = () => screen.getByLabelText(/^ordenar$/i)
const moveButton = (title: string, direction: 'cima' | 'baixo') =>
  within(taskRow(title)).getByRole('button', {
    name: new RegExp(`^Mover para ${direction}: ${title}$`),
  })
const moveButtons = () => screen.queryAllByRole('button', { name: /^mover para (cima|baixo)/i })

const g = globalThis as unknown as { jest?: { advanceTimersByTime: (ms: number) => void } }
beforeEach(() => {
  vi.useFakeTimers()
  g.jest = { advanceTimersByTime: (ms) => void vi.advanceTimersByTime(ms) }
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete g.jest
})

describe('a real v1 list', () => {
  it('opens in the same visual order and is rewritten as v2 with order', async () => {
    const storage = memoryStorage({ [STORAGE_KEY]: V1_ENVELOPE })
    const { user } = await setup(storage)

    expect(taskTitles()).toEqual(AUTO)
    expect(stored(storage).version).toBe(STORAGE_VERSION)
    expect(stored(storage).tasks.every((t: { order: unknown }) => typeof t.order === 'number')).toBe(true)

    // Switching to manual for the first time changes nothing the person sees.
    await user.selectOptions(sortSelect(), 'manual')
    expect(taskTitles()).toEqual(AUTO)
    expect(storedByOrder(storage)).toEqual(AUTO)
  })

  it('is not rewritten while unreadable records are in it: a plain read deletes nothing', async () => {
    const broken = JSON.stringify({ version: 1, tasks: [v1('Boa'), { id: 'x', priority: 'urgent' }] })
    const storage = memoryStorage({ [STORAGE_KEY]: broken })
    await setup(storage)
    expect(storage.getItem(STORAGE_KEY)).toBe(broken)
    expect(taskTitles()).toEqual(['Boa'])
  })
})

describe('the sort mode', () => {
  it('starts automatic, with no move buttons, and the choice survives a reload', async () => {
    const storage = memoryStorage({ [STORAGE_KEY]: V1_ENVELOPE })
    const { user, unmount } = await setup(storage)
    expect(sortSelect()).toHaveValue('auto')
    expect(moveButtons()).toHaveLength(0)

    await user.selectOptions(sortSelect(), 'manual')
    expect(moveButtons()).toHaveLength(AUTO.length * 2)
    expect(storage.getItem(SORT_MODE_STORAGE_KEY)).toBe('manual')

    unmount()
    await setup(storage)
    expect(sortSelect()).toHaveValue('manual')
  })

  it('keeps automatic order in automatic mode even after a manual reorder', async () => {
    const storage = memoryStorage({ [STORAGE_KEY]: V1_ENVELOPE })
    const { user } = await setup(storage)
    await user.selectOptions(sortSelect(), 'manual')
    await user.click(moveButton('Baixa', 'cima'))
    expect(taskTitles()).toEqual(['Alta', 'Media nova', 'Baixa', 'Media velha', 'Feita'])
    await user.selectOptions(sortSelect(), 'auto')
    expect(taskTitles()).toEqual(AUTO)
  })
})

describe('moving a task', () => {
  const manual = async () => {
    const storage = memoryStorage({ [STORAGE_KEY]: V1_ENVELOPE })
    const view = await setup(storage)
    await view.user.selectOptions(sortSelect(), 'manual')
    return { storage, ...view }
  }

  it('reorders up and down, persists, and survives a reload', async () => {
    const { storage, user, unmount } = await manual()
    await user.click(moveButton('Media velha', 'cima'))
    expect(taskTitles()).toEqual(['Alta', 'Media velha', 'Media nova', 'Baixa', 'Feita'])
    await user.click(moveButton('Alta', 'baixo'))
    expect(taskTitles()).toEqual(['Media velha', 'Alta', 'Media nova', 'Baixa', 'Feita'])
    expect(storedByOrder(storage)).toEqual(taskTitles())

    unmount()
    await setup(storage)
    expect(taskTitles()).toEqual(['Media velha', 'Alta', 'Media nova', 'Baixa', 'Feita'])
  })

  it('disables the up button on the first row and the down button on the last', async () => {
    await manual()
    expect(moveButton('Alta', 'cima')).toBeDisabled()
    expect(moveButton('Alta', 'baixo')).toBeEnabled()
    expect(moveButton('Feita', 'baixo')).toBeDisabled()
    expect(moveButton('Feita', 'cima')).toBeEnabled()
  })

  it('names the task in each button and announces the new position', async () => {
    const { user } = await manual()
    await user.click(moveButton('Baixa', 'cima'))
    const live = screen.getByText(/movida para a posição/i)
    expect(live).toHaveTextContent('"Baixa" movida para a posição 3 de 5.')
    expect(live).toHaveAttribute('aria-live', 'polite')
  })

  it('works from the keyboard alone and leaves focus on the moved task', async () => {
    const { user } = await manual()
    moveButton('Media velha', 'cima').focus()
    await user.keyboard('{Enter}')
    expect(moveButton('Media velha', 'cima')).toHaveFocus()
    await user.keyboard(' ')
    // Reached the top (the task above it was "Alta"): the up button is now disabled, so the
    // opposite button on the same task takes the focus instead of dropping it on <body>.
    expect(taskTitles()[0]).toBe('Media velha')
    expect(moveButton('Media velha', 'cima')).toBeDisabled()
    expect(moveButton('Media velha', 'baixo')).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(taskTitles().slice(0, 2)).toEqual(['Alta', 'Media velha'])
    expect(moveButton('Media velha', 'baixo')).toHaveFocus()
  })

  it('moves inside the visible list when a filter hides tasks', async () => {
    const { user, storage } = await manual()
    await user.type(screen.getByLabelText(/^pesquisar$/i), 'Media')
    expect(taskTitles()).toEqual(['Media nova', 'Media velha'])
    await user.click(moveButton('Media velha', 'cima'))
    expect(taskTitles()).toEqual(['Media velha', 'Media nova'])
    await user.clear(screen.getByLabelText(/^pesquisar$/i))
    // Hidden tasks kept their places: only the two that were seen traded.
    expect(taskTitles()).toEqual(['Alta', 'Media velha', 'Media nova', 'Baixa', 'Feita'])
    expect(storedByOrder(storage)).toEqual(taskTitles())
  })

  it('puts a new task at the end of the manual list', async () => {
    const { user } = await manual()
    const form = screen.getByRole('form', { name: /nova tarefa/i })
    await user.type(within(form).getByLabelText(/^título/i), 'Recém criada')
    await user.click(within(form).getByRole('button', { name: /adicionar tarefa/i }))
    expect(taskTitles()).toEqual([...AUTO, 'Recém criada'])
  })
})

describe('another tab', () => {
  it('shows a reorder made in another tab (#13 sync)', async () => {
    const storage = memoryStorage({ [STORAGE_KEY]: V1_ENVELOPE })
    const { user } = await setup(storage)
    await user.selectOptions(sortSelect(), 'manual')
    expect(taskTitles()).toEqual(AUTO)

    // The other tab moved "Feita" to the top and saved: the order lives in the shared envelope.
    const next = stored(storage)
    next.tasks = next.tasks.map((task: { title: string; order: number }) => ({
      ...task,
      order: task.title === 'Feita' ? -1 : task.order,
    }))
    storage.setItem(STORAGE_KEY, JSON.stringify(next))
    const event = new Event('storage')
    Object.defineProperties(event, {
      key: { value: STORAGE_KEY },
      storageArea: { value: storage },
    })
    await act(async () => {
      window.dispatchEvent(event)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(taskTitles()).toEqual(['Feita', ...AUTO.slice(0, 4)])
  })

  it('does not echo a reorder it only received', async () => {
    const storage = memoryStorage({ [STORAGE_KEY]: V1_ENVELOPE })
    const setItem = vi.spyOn(storage, 'setItem')
    await setup(storage)
    setItem.mockClear()
    const event = new Event('storage')
    Object.defineProperties(event, {
      key: { value: STORAGE_KEY },
      storageArea: { value: storage },
    })
    await act(async () => {
      window.dispatchEvent(event)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(setItem).not.toHaveBeenCalled()
  })
})
