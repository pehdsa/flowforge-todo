import { describe, expect, it } from 'vitest'
import {
  applyDraft,
  createTask,
  isOverdue,
  sortTasks,
  toggleStatus,
  todayIsoDay,
  type Task,
  type TaskDraft,
} from '../src/domain/task'
import { isRealIsoDay, validateTaskDraft, dueDateWarning } from '../src/domain/validation'
import { applyFilters, countTasks, defaultFilters } from '../src/domain/filtering'

const draft = (over: Partial<TaskDraft> = {}): TaskDraft => ({
  title: 'Revisar auditoria',
  description: '',
  priority: 'medium',
  dueDate: '',
  ...over,
})

const task = (over: Partial<Task> = {}): Task => ({
  id: 'id-1',
  title: 'Revisar auditoria',
  description: '',
  priority: 'medium',
  dueDate: null,
  status: 'open',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  completedAt: null,
  order: 0,
  ...over,
})

describe('createTask', () => {
  it('trims the title and description and normalises an empty due date to null', () => {
    const result = createTask(draft({ title: '  Fechar o mês  ', description: '  nota  ' }))
    expect(result.title).toBe('Fechar o mês')
    expect(result.description).toBe('nota')
    expect(result.dueDate).toBeNull()
    expect(result.status).toBe('open')
    expect(result.completedAt).toBeNull()
    expect(result.id).not.toBe('')
  })

  it('keeps a due date given as a calendar day', () => {
    expect(createTask(draft({ dueDate: '2027-01-15' })).dueDate).toBe('2027-01-15')
  })
})

describe('toggleStatus', () => {
  it('closes an open task and stamps completedAt', () => {
    const done = toggleStatus(task())
    expect(done.status).toBe('done')
    expect(done.completedAt).not.toBeNull()
  })

  it('reopens a done task and clears completedAt', () => {
    const reopened = toggleStatus(task({ status: 'done', completedAt: '2026-12-02T10:00:00.000Z' }))
    expect(reopened.status).toBe('open')
    expect(reopened.completedAt).toBeNull()
  })
})

describe('applyDraft', () => {
  it('replaces the editable fields and keeps identity and status', () => {
    const edited = applyDraft(
      task({ status: 'done', completedAt: '2026-12-02T10:00:00.000Z' }),
      draft({ title: 'Novo título', priority: 'high', dueDate: '2027-02-01' }),
    )
    expect(edited.id).toBe('id-1')
    expect(edited.title).toBe('Novo título')
    expect(edited.priority).toBe('high')
    expect(edited.dueDate).toBe('2027-02-01')
    expect(edited.status).toBe('done')
  })

  it('clears the due date when the field is emptied', () => {
    expect(applyDraft(task({ dueDate: '2027-02-01' }), draft({ dueDate: '' })).dueDate).toBeNull()
  })
})

describe('todayIsoDay', () => {
  it('uses the local calendar day, not the UTC one', () => {
    // 23:30 local on 7 December is still 7 December, even though UTC has rolled over.
    expect(todayIsoDay(new Date(2026, 11, 7, 23, 30))).toBe('2026-12-07')
  })
})

describe('isOverdue', () => {
  it('is true only for an open task whose day is already past', () => {
    expect(isOverdue(task({ dueDate: '2026-12-06' }), '2026-12-07')).toBe(true)
    expect(isOverdue(task({ dueDate: '2026-12-07' }), '2026-12-07')).toBe(false)
    expect(isOverdue(task({ dueDate: null }), '2026-12-07')).toBe(false)
    expect(isOverdue(task({ dueDate: '2026-12-06', status: 'done' }), '2026-12-07')).toBe(false)
  })
})

describe('sortTasks', () => {
  it('puts open before done, then high priority, then the soonest due date', () => {
    const ordered = sortTasks([
      task({ id: 'done', status: 'done', priority: 'high' }),
      task({ id: 'low', priority: 'low' }),
      task({ id: 'high-late', priority: 'high', dueDate: '2027-03-01' }),
      task({ id: 'high-soon', priority: 'high', dueDate: '2027-01-01' }),
    ])
    expect(ordered.map((item) => item.id)).toEqual(['high-soon', 'high-late', 'low', 'done'])
  })
})

describe('isRealIsoDay', () => {
  it('accepts a real day and rejects a rolled-over or malformed one', () => {
    expect(isRealIsoDay('2027-02-28')).toBe(true)
    expect(isRealIsoDay('2028-02-29')).toBe(true)
    expect(isRealIsoDay('2027-02-29')).toBe(false)
    expect(isRealIsoDay('2027-13-01')).toBe(false)
    expect(isRealIsoDay('2027-00-10')).toBe(false)
    expect(isRealIsoDay('15/01/2027')).toBe(false)
    expect(isRealIsoDay('')).toBe(false)
  })
})

describe('validateTaskDraft', () => {
  it('requires a non-blank title', () => {
    expect(validateTaskDraft(draft({ title: '' })).title).toMatch(/título/i)
    expect(validateTaskDraft(draft({ title: '   ' })).title).toMatch(/título/i)
  })

  it('caps the title and the description', () => {
    expect(validateTaskDraft(draft({ title: 'a'.repeat(121) })).title).toMatch(/120/)
    expect(validateTaskDraft(draft({ description: 'a'.repeat(1001) })).description).toMatch(/1000/)
  })

  it('rejects an impossible date and accepts an empty one', () => {
    expect(validateTaskDraft(draft({ dueDate: '2027-02-30' })).dueDate).toMatch(/AAAA-MM-DD/)
    expect(validateTaskDraft(draft({ dueDate: '' })).dueDate).toBeUndefined()
  })

  it('rejects a date far beyond the allowed horizon', () => {
    expect(validateTaskDraft(draft({ dueDate: '2099-01-01' }), { today: '2026-12-07' }).dueDate)
      .toMatch(/2036/)
  })

  it('accepts a valid draft with no errors', () => {
    expect(validateTaskDraft(draft({ dueDate: '2027-01-15' }), { today: '2026-12-07' })).toEqual({})
  })

  it('allows a past date but warns about it', () => {
    expect(validateTaskDraft(draft({ dueDate: '2020-01-01' }), { today: '2026-12-07' })).toEqual({})
    expect(dueDateWarning(draft({ dueDate: '2020-01-01' }), '2026-12-07')).toMatch(/já passou/i)
    expect(dueDateWarning(draft({ dueDate: '2027-01-01' }), '2026-12-07')).toBeNull()
  })
})

describe('applyFilters', () => {
  const list = [
    task({ id: 'a', title: 'Revisar relatório', priority: 'high', dueDate: '2026-12-01' }),
    task({ id: 'b', title: 'Pagar fornecedor', priority: 'low', status: 'done' }),
    task({ id: 'c', title: 'Ação corretiva', description: 'conferir anexo', priority: 'medium' }),
  ]
  const today = '2026-12-07'

  it('filters by status, including the derived overdue status', () => {
    expect(applyFilters(list, { ...defaultFilters(), status: 'open' }, today).map((t) => t.id))
      .toEqual(['a', 'c'])
    expect(applyFilters(list, { ...defaultFilters(), status: 'done' }, today).map((t) => t.id))
      .toEqual(['b'])
    expect(applyFilters(list, { ...defaultFilters(), status: 'overdue' }, today).map((t) => t.id))
      .toEqual(['a'])
  })

  it('filters by priority', () => {
    expect(applyFilters(list, { ...defaultFilters(), priority: 'low' }, today).map((t) => t.id))
      .toEqual(['b'])
  })

  it('searches title and description, ignoring case and accents', () => {
    expect(applyFilters(list, { ...defaultFilters(), query: 'acao' }, today).map((t) => t.id))
      .toEqual(['c'])
    expect(applyFilters(list, { ...defaultFilters(), query: 'ANEXO' }, today).map((t) => t.id))
      .toEqual(['c'])
    expect(applyFilters(list, { ...defaultFilters(), query: 'zzz' }, today)).toEqual([])
  })

  it('combines filters', () => {
    const result = applyFilters(
      list,
      { status: 'open', priority: 'high', query: 'relat' },
      today,
    )
    expect(result.map((t) => t.id)).toEqual(['a'])
  })
})

describe('countTasks', () => {
  it('counts total, open, done and overdue', () => {
    expect(
      countTasks(
        [
          task({ id: 'a', dueDate: '2026-12-01' }),
          task({ id: 'b', status: 'done' }),
          task({ id: 'c' }),
        ],
        '2026-12-07',
      ),
    ).toEqual({ total: 3, open: 2, done: 1, overdue: 1 })
  })
})
