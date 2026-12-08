import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Papa from 'papaparse'
import { App } from '../src/App'
import { STORAGE_KEY } from '../src/storage/taskStorage'
import { CSV_BOM, CSV_HEADER, csvFileName, tasksToCsv } from '../src/domain/csv'
import type { Task } from '../src/domain/task'
import { REVOKE_DELAY_MS } from '../src/platform/deliverFile'
import { TODAY, memoryStorage } from './helpers'

const deliver = vi.hoisted(() => vi.fn())
vi.mock('../src/platform/deliverFile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/platform/deliverFile')>()),
  deliverFile: deliver,
}))

const make = (over: Partial<Task> = {}): Task => ({
  id: 'id-1',
  title: 'Tarefa',
  description: '',
  priority: 'medium',
  dueDate: null,
  status: 'open',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
  completedAt: null,
  order: 0,
  ...over,
})

/** Parse with a real CSV parser (BOM stripped, as a spreadsheet does). */
const parse = (csv: string): string[][] =>
  Papa.parse<string[]>(csv.replace(/^﻿/, ''), { skipEmptyLines: true }).data

beforeEach(() => deliver.mockClear())
afterEach(cleanup)

describe('tasksToCsv', () => {
  it('starts with the UTF-8 BOM and the header', () => {
    const csv = tasksToCsv([])
    expect(csv.startsWith(CSV_BOM)).toBe(true)
    expect(parse(csv)).toEqual([[...CSV_HEADER]])
  })

  it('uses Portuguese labels and empty cells for missing dates', () => {
    const rows = parse(tasksToCsv([make({ priority: 'high' }), make({ status: 'done', priority: 'low', dueDate: '2026-12-20', completedAt: '2026-12-03T10:00:00.000Z' })]))
    expect(rows[1]).toEqual(['Tarefa', '', 'Alta', '', 'Aberta', '2026-12-01T10:00:00.000Z', ''])
    expect(rows[2]).toEqual(['Tarefa', '', 'Baixa', '2026-12-20', 'Concluída', '2026-12-01T10:00:00.000Z', '2026-12-03T10:00:00.000Z'])
  })

  it.each([
    ['comma', 'a,b', '"a,b"'],
    ['quote', 'diz "oi"', '"diz ""oi"""'],
    ['LF', 'a\nb', '"a\nb"'],
    ['CRLF', 'a\r\nb', '"a\r\nb"'],
    ['plain', 'simples', 'simples'],
    ['accent', 'ação', 'ação'],
  ])('escapes %s per RFC 4180', (_name, title, cell) => {
    expect(tasksToCsv([make({ title })])).toContain(`\r\n${cell},`)
  })

  it('round-trips a title with comma, quotes and a line break as one cell', () => {
    const title = 'Comprar "pão", leite\ne ovos'
    const rows = parse(tasksToCsv([make({ title, description: 'a,b\r\n"c"' })]))
    expect(rows).toHaveLength(2)
    expect(rows[1]![0]).toBe(title)
    expect(rows[1]![1]).toBe('a,b\r\n"c"')
    expect(rows[1]).toHaveLength(CSV_HEADER.length)
  })

  it.each([
    ['=1+1', "'=1+1"],
    ['+1', "'+1"],
    ['-1', "'-1"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['\tx', "'\tx"],
    ['\rx', "'\rx"],
    ['a=1', 'a=1'],
  ])('neutralizes formula start %j', (title, expected) => {
    expect(parse(tasksToCsv([make({ title })]))[1]![0]).toBe(expected)
  })

  it('neutralizes the description as well', () => {
    expect(parse(tasksToCsv([make({ description: '=HYPERLINK("x")' })]))[1]![1]).toBe(`'=HYPERLINK("x")`)
  })

  it('names the file by day', () => {
    expect(csvFileName('2026-12-07')).toBe('flowforge-audit-todo-2026-12-07.csv')
  })
})

describe('deliverFile revoke', () => {
  it('does not revoke the object URL synchronously after click()', async () => {
    const real = await vi.importActual<typeof import('../src/platform/deliverFile')>('../src/platform/deliverFile')
    vi.useFakeTimers()
    const create = vi.fn(() => 'blob:fake')
    const revoke = vi.fn()
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    try {
      real.deliverFile('a.csv', 'x', 'text/csv')
      expect(click).toHaveBeenCalledTimes(1)
      expect(revoke).not.toHaveBeenCalled()
      vi.advanceTimersByTime(REVOKE_DELAY_MS)
      expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:fake')
    } finally {
      click.mockRestore()
      vi.useRealTimers()
    }
  })
})

describe('Exportar CSV button', () => {
  const open = async (tasks: Task[]) => {
    const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ version: 1, tasks }) })
    const user = userEvent.setup()
    render(<App today={TODAY} storage={storage} />)
    await waitFor(() => expect(screen.queryByText(/carregando suas tarefas/i)).not.toBeInTheDocument())
    return user
  }

  it('delivers the whole list as a dated .csv', async () => {
    const user = await open([make({ id: 'a', title: 'Um' }), make({ id: 'b', title: 'Dois', status: 'done' })])
    await user.click(screen.getByRole('button', { name: /^exportar csv$/i }))
    expect(deliver).toHaveBeenCalledTimes(1)
    const [name, text, type] = deliver.mock.calls[0] as [string, string, string]
    expect(name).toBe('flowforge-audit-todo-2026-12-07.csv')
    expect(type).toMatch(/^text\/csv/)
    expect(parse(text).map((r) => r[0])).toEqual(['Título', 'Um', 'Dois'])
  })

  it('is disabled and explains why when the list is empty', async () => {
    await open([])
    const button = screen.getByRole('button', { name: /^exportar csv$/i })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription(/ao menos uma tarefa/i)
  })
})
