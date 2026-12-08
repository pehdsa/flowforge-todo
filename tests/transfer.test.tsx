import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../src/App'
import { STORAGE_KEY, STORAGE_VERSION } from '../src/storage/taskStorage'
import { parseImport, serialize, exportFileName } from '../src/domain/transfer'
import { tasksReducer, type TasksState } from '../src/hooks/useTasks'
import type { Task } from '../src/domain/task'
import { TODAY, memoryStorage, rowButton, taskRow, taskTitles } from './helpers'

const deliver = vi.hoisted(() => vi.fn())
vi.mock('../src/platform/deliverFile', () => ({ deliverFile: deliver }))

const make = (n: number, over: Partial<Task> = {}): Task => ({
  id: `id-${n}`,
  title: `Tarefa ${n}`,
  description: n === 1 ? 'Com descrição' : '',
  priority: n === 1 ? 'high' : 'low',
  dueDate: n === 1 ? '2026-12-20' : null,
  status: n === 2 ? 'done' : 'open',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
  completedAt: n === 2 ? '2026-12-02T10:00:00.000Z' : null,
  order: n - 1,
  ...over,
})

const envelope = (tasks: unknown[], version: number = STORAGE_VERSION) =>
  JSON.stringify({ version, tasks })
const seed = (tasks: Task[]) => memoryStorage({ [STORAGE_KEY]: envelope(tasks) })
const stored = (storage: Storage) => JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null')

const open = async (storage: Storage) => {
  const user = userEvent.setup()
  render(<App today={TODAY} storage={storage} />)
  await waitFor(() =>
    expect(screen.queryByText(/carregando suas tarefas/i)).not.toBeInTheDocument(),
  )
  return user
}

const pick = async (user: ReturnType<typeof userEvent.setup>, content: string, name = 'in.json') =>
  user.upload(
    screen.getByLabelText(/^importar tarefas$/i),
    new File([content], name, { type: 'application/json' }),
  )

beforeEach(() => deliver.mockClear())
afterEach(cleanup)

describe('transfer domain', () => {
  it('round-trips every field', () => {
    const tasks = [make(1), make(2), make(3)]
    const result = parseImport(serialize(tasks))
    expect(result).toEqual({ ok: true, tasks, dropped: 0 })
  })

  it('exports an empty list as a valid file', () => {
    expect(JSON.parse(serialize([]))).toEqual({ version: STORAGE_VERSION, tasks: [] })
    expect(parseImport(serialize([]))).toEqual({ ok: true, tasks: [], dropped: 0 })
  })

  it('accepts the legacy bare array', () => {
    expect(parseImport(JSON.stringify([make(1)]))).toMatchObject({ ok: true })
  })

  it('refuses non-JSON, wrong shape and future versions', () => {
    expect(parseImport('not json')).toEqual({ ok: false, message: 'O arquivo não é um JSON válido.' })
    expect(parseImport('{"version":1}')).toMatchObject({ ok: false, message: expect.stringContaining('"tasks"') })
    expect(parseImport(envelope([], 99))).toMatchObject({ ok: false, message: expect.stringContaining('versão 99') })
  })

  it('keeps the good records and counts the corrupt ones', () => {
    const result = parseImport(envelope([make(1), make(2), make(3), { id: 'x' }, 7]))
    expect(result).toMatchObject({ ok: true, dropped: 2 })
  })

  it('refuses a file where nothing is readable, and drops repeated ids', () => {
    expect(parseImport(envelope([{ a: 1 }]))).toMatchObject({ ok: false })
    expect(parseImport(envelope([make(1), make(1)]))).toMatchObject({ ok: true, dropped: 1 })
  })

  it('names the file by day', () => {
    expect(exportFileName('2026-12-07')).toBe('flowforge-audit-todo-2026-12-07.json')
  })
})

describe('replace in the reducer', () => {
  it('clears a pending undo so it cannot resurrect an old task', () => {
    const state: TasksState = {
      phase: 'ready',
      tasks: [make(1)],
      error: null,
      notice: { kind: 'undo', message: 'x' },
      undoable: { task: make(9), index: 0 },
    }
    const next = tasksReducer(state, { type: 'replace', tasks: [make(2)], dropped: 0 })
    expect(next.undoable).toBeNull()
    expect(next.tasks).toEqual([make(2)])
  })
})

describe('export / import in the app', () => {
  it('has labelled, keyboard-reachable buttons', async () => {
    const user = await open(seed([make(1)]))
    const exportBtn = screen.getByRole('button', { name: /^exportar tarefas$/i })
    const importBtn = screen.getByLabelText(/^importar tarefas$/i)
    await user.tab()
    const reached = new Set<Element | null>()
    for (let i = 0; i < 10; i += 1) {
      reached.add(document.activeElement)
      await user.tab()
    }
    expect(reached.has(exportBtn)).toBe(true)
    expect(reached.has(importBtn)).toBe(true)
  })

  it('delivers the envelope under a dated name', async () => {
    const user = await open(seed([make(1), make(2)]))
    await user.click(screen.getByRole('button', { name: /^exportar tarefas$/i }))
    expect(deliver).toHaveBeenCalledTimes(1)
    const [name, text] = deliver.mock.calls[0] as [string, string]
    expect(name).toBe('flowforge-audit-todo-2026-12-07.json')
    expect(JSON.parse(text)).toEqual({ version: STORAGE_VERSION, tasks: [make(1), make(2)] })
  })

  it('exports an empty list', async () => {
    const user = await open(memoryStorage())
    await user.click(screen.getByRole('button', { name: /^exportar tarefas$/i }))
    expect(JSON.parse((deliver.mock.calls[0] as [string, string])[1]).tasks).toEqual([])
  })

  it('imports after confirmation, says in/out counts, and persists', async () => {
    const storage = seed([make(1), make(2)])
    const user = await open(storage)
    await pick(user, envelope([make(3), make(4), make(5)]))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/substituir as 2 tarefa\(s\) atuais por 3 tarefa\(s\)/i)
    await user.click(within(dialog).getByRole('button', { name: /substituir lista/i }))
    expect(taskTitles().sort()).toEqual(['Tarefa 3', 'Tarefa 4', 'Tarefa 5'])
    expect(stored(storage).tasks.map((t: Task) => t.id).sort()).toEqual(['id-3', 'id-4', 'id-5'])
  })

  it('cancel changes nothing', async () => {
    const storage = seed([make(1)])
    const user = await open(storage)
    await pick(user, envelope([make(3)]))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /cancelar/i }))
    expect(taskTitles()).toEqual(['Tarefa 1'])
    expect(stored(storage).tasks).toHaveLength(1)
  })

  it.each([
    ['not json', 'O arquivo não é um JSON válido.'],
    ['{"version":1}', 'falta a lista "tasks"'],
    [envelope([], 5), 'versão mais nova'],
  ])('refuses a bad file and leaves the list intact (%s)', async (content, text) => {
    const storage = seed([make(1)])
    const user = await open(storage)
    await pick(user, content)
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(taskTitles()).toEqual(['Tarefa 1'])
    expect(stored(storage).tasks).toHaveLength(1)
  })

  it('imports 3 good of 5 and warns about 2 ignored', async () => {
    const user = await open(memoryStorage())
    await pick(user, envelope([make(1), make(2), make(3), { id: 'bad' }, null]))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /substituir lista/i }))
    expect(screen.getByRole('status')).toHaveTextContent('2 registro(s) ignorado(s)')
    expect(taskTitles()).toHaveLength(3)
  })

  it('an import within the undo window does not let Desfazer revive the old task', async () => {
    const user = await open(seed([make(1), make(2)]))
    await user.click(rowButton(taskRow('Tarefa 1'), 'Excluir'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^excluir$/i }))
    expect(screen.getByRole('button', { name: /^desfazer/i })).toBeInTheDocument()
    await pick(user, envelope([make(7)]))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /substituir lista/i }))
    expect(screen.queryByRole('button', { name: /^desfazer/i })).not.toBeInTheDocument()
    expect(taskTitles()).toEqual(['Tarefa 7'])
  })
})
