import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../src/App'
import { STORAGE_KEY } from '../src/storage/taskStorage'
import { tasksReducer, type TasksState } from '../src/hooks/useTasks'
import { TODAY, addTask, memoryStorage, rowButton, taskRow, taskTitles } from './helpers'

const setup = async (storage: Storage = memoryStorage()) => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(<App today={TODAY} storage={storage} />)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10)
  })
  expect(screen.queryByText(/carregando suas tarefas/i)).not.toBeInTheDocument()
  return { user, storage }
}

const deleteTask = async (user: ReturnType<typeof userEvent.setup>, title: string) => {
  await user.click(rowButton(taskRow(title), 'Excluir'))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^excluir$/i }))
}

const undoButton = () => screen.getByRole('button', { name: /^desfazer/i })
const stored = (storage: Storage) => JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null')

// RTL's async wrapper only advances fake timers when it sees a `jest` global;
// under vitest it would await a faked setTimeout(0) forever. Shim it narrowly.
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

describe('undo delete', () => {
  it('shows Desfazer with a visible countdown after a delete', async () => {
    const { user } = await setup()
    await addTask(user, { title: 'Alvo' })
    await deleteTask(user, 'Alvo')
    expect(undoButton()).toBeInTheDocument()
    expect(screen.getByText(/^10 s$/)).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000)
    })
    expect(screen.getByText(/^7 s$/)).toBeInTheDocument()
  })

  it('restores the same task, with id, status, priority, due date and position, and persists it', async () => {
    const { user, storage } = await setup()
    await addTask(user, { title: 'Terceira' })
    await addTask(user, { title: 'Meio', priority: 'Alta', dueDate: '2026-12-20' })
    await addTask(user, { title: 'Primeira' })
    await user.click(within(taskRow('Meio')).getByRole('checkbox'))
    const before = stored(storage)

    await deleteTask(user, 'Meio')
    expect(taskTitles()).not.toContain('Meio')
    await user.click(undoButton())

    expect(taskTitles()).toContain('Meio')
    expect(JSON.stringify(stored(storage))).toBe(JSON.stringify(before))
    expect(JSON.stringify(before)).toContain('Meio')
    expect(screen.queryByRole('button', { name: /^desfazer/i })).not.toBeInTheDocument()

    cleanup()
    await setup(storage)
    expect(taskTitles()).toContain('Meio')
  })

  it('lets the task go for good after 10 s, and the notice disappears', async () => {
    const { user, storage } = await setup()
    await addTask(user, { title: 'Some' })
    await deleteTask(user, 'Some')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9000)
    })
    expect(undoButton()).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100)
    })
    expect(screen.queryByRole('button', { name: /^desfazer/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/tarefa "some" excluída/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: /lista de tarefas/i })).not.toBeInTheDocument()
    expect(JSON.stringify(stored(storage))).not.toContain('Some')
  })

  it('does not dismiss the delete notice at the 4 s mark of an info notice', async () => {
    const { user } = await setup()
    await addTask(user, { title: 'Quatro' })
    await deleteTask(user, 'Quatro')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(undoButton()).toBeInTheDocument()
  })

  it('confirms the delete on reload inside the window and never persists the undo state', async () => {
    const { user, storage } = await setup()
    await addTask(user, { title: 'Fantasma' })
    await addTask(user, { title: 'Fica' })
    await deleteTask(user, 'Fantasma')
    const raw = storage.getItem(STORAGE_KEY) ?? ''
    expect(raw).not.toContain('Fantasma')
    expect(raw).not.toMatch(/undo/i)

    cleanup()
    await setup(storage)
    expect(taskTitles()).toEqual(['Fica'])
    expect(screen.queryByRole('button', { name: /^desfazer/i })).not.toBeInTheDocument()
  })

  it('makes A final and B undoable when B is deleted inside A\'s window', async () => {
    const { user } = await setup()
    await addTask(user, { title: 'Alfa' })
    await addTask(user, { title: 'Beta' })
    await deleteTask(user, 'Alfa')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000)
    })
    await deleteTask(user, 'Beta')
    // the window restarted for B
    expect(screen.getByText(/^10 s$/)).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000)
    })
    expect(undoButton()).toBeInTheDocument()
    await user.click(undoButton())
    expect(taskTitles()).toEqual(['Beta'])
  })

  it('exposes Desfazer to the keyboard and announces it in a status region', async () => {
    const { user } = await setup()
    await addTask(user, { title: 'Teclado' })
    await deleteTask(user, 'Teclado')
    // Tab, pressed from wherever focus is, must be able to reach Desfazer.
    const button = undoButton()
    expect(button.tagName).toBe('BUTTON')
    expect(button).not.toHaveAttribute('tabindex', '-1')
    for (let i = 0; i < 30 && document.activeElement !== button; i += 1) await user.tab()
    expect(button).toHaveFocus()
    // Announced: it sits inside a polite live region that also carries the message.
    const region = button.closest('[aria-live="polite"]')
    expect(region).not.toBeNull()
    expect(region).toHaveTextContent(/tarefa "teclado" excluída/i)
    await user.keyboard('{Enter}')
    expect(taskTitles()).toEqual(['Teclado'])
  })
})

describe('tasksReducer undo', () => {
  const task = (id: string) => ({
    id,
    title: id,
    description: '',
    priority: 'medium' as const,
    status: 'open' as const,
    dueDate: null,
    completedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    order: 0,
  })
  const ready = (ids: string[]): TasksState => ({
    phase: 'ready',
    tasks: ids.map(task),
    error: null,
    notice: null,
    undoable: null,
  })

  it('removes, remembers the index, and puts the task back at it', () => {
    const removed = tasksReducer(ready(['a', 'b', 'c']), { type: 'remove', id: 'b' })
    expect(removed.undoable).toMatchObject({ index: 1, task: { id: 'b' } })
    const back = tasksReducer(removed, { type: 'undoRemove' })
    expect(back.tasks.map((t) => t.id)).toEqual(['a', 'b', 'c'])
    expect(back.undoable).toBeNull()
  })

  it('a second remove replaces the first undoable', () => {
    const first = tasksReducer(ready(['a', 'b']), { type: 'remove', id: 'a' })
    const second = tasksReducer(first, { type: 'remove', id: 'b' })
    expect(second.undoable?.task.id).toBe('b')
  })

  it('expireUndo clears the undoable and its notice', () => {
    const removed = tasksReducer(ready(['a']), { type: 'remove', id: 'a' })
    const expired = tasksReducer(removed, { type: 'expireUndo' })
    expect(expired.undoable).toBeNull()
    expect(expired.notice).toBeNull()
    expect(expired.tasks).toEqual([])
  })

  it('any other notice confirms the delete', () => {
    const removed = tasksReducer(ready(['a']), { type: 'remove', id: 'a' })
    const next = tasksReducer(removed, { type: 'notice', notice: null })
    expect(next.undoable).toBeNull()
  })
})

