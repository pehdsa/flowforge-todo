import { isPriority, todayIsoDay, type IsoDay, type TaskDraft } from './task'

export const TITLE_MAX = 120
export const DESCRIPTION_MAX = 1000

export type FieldErrors = Partial<Record<keyof TaskDraft, string>>

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/** True only for a real calendar day: rejects 2026-02-30, which `new Date` would roll over. */
export const isRealIsoDay = (value: string): value is IsoDay => {
  if (!ISO_DAY.test(value)) return false
  const [year, month, day] = value.split('-').map(Number) as [number, number, number]
  if (month < 1 || month > 12 || day < 1) return false
  const parsed = new Date(year, month - 1, day)
  return (
    parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day
  )
}

/** How far ahead a due date may be set — a typo like 20226 should not pass silently. */
const MAX_YEARS_AHEAD = 10

export const validateTaskDraft = (
  draft: TaskDraft,
  options: { today?: IsoDay } = {},
): FieldErrors => {
  const errors: FieldErrors = {}
  const today = options.today ?? todayIsoDay()

  const title = draft.title.trim()
  if (title === '') {
    errors.title = 'Informe um título para a tarefa.'
  } else if (title.length > TITLE_MAX) {
    errors.title = `O título deve ter no máximo ${TITLE_MAX} caracteres (tem ${title.length}).`
  }

  const description = draft.description.trim()
  if (description.length > DESCRIPTION_MAX) {
    errors.description = `A descrição deve ter no máximo ${DESCRIPTION_MAX} caracteres (tem ${description.length}).`
  }

  if (!isPriority(draft.priority)) {
    errors.priority = 'Escolha uma prioridade: baixa, média ou alta.'
  }

  const dueDate = draft.dueDate.trim()
  if (dueDate !== '') {
    if (!isRealIsoDay(dueDate)) {
      errors.dueDate = 'Use uma data válida no formato AAAA-MM-DD.'
    } else {
      const maxYear = Number(today.slice(0, 4)) + MAX_YEARS_AHEAD
      if (Number(dueDate.slice(0, 4)) > maxYear) {
        errors.dueDate = `A data é longe demais: use até ${maxYear}.`
      }
    }
  }

  return errors
}

export const hasErrors = (errors: FieldErrors): boolean => Object.keys(errors).length > 0

/** A past due date is allowed (it becomes "atrasada"), but the form says so once. */
export const dueDateWarning = (draft: TaskDraft, today: IsoDay = todayIsoDay()): string | null => {
  const dueDate = draft.dueDate.trim()
  if (dueDate === '' || !isRealIsoDay(dueDate)) return null
  return dueDate < today ? 'Essa data já passou — a tarefa entrará como atrasada.' : null
}
