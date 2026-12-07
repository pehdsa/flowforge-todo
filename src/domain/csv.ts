import { PRIORITY_LABELS, type Task } from './task'

export const CSV_BOM = '﻿'

const STATUS_LABELS: Record<Task['status'], string> = { open: 'Aberta', done: 'Concluída' }

export const CSV_HEADER = [
  'Título',
  'Descrição',
  'Prioridade',
  'Vencimento',
  'Status',
  'Criada em',
  'Concluída em',
] as const

/** A spreadsheet reads a leading = + - @ tab or CR as a formula; an apostrophe makes it text. */
const neutralize = (value: string): string => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value)

/** RFC 4180: a field with a quote, comma or line break is quoted, inner quotes doubled. */
const escapeField = (value: string): string => {
  const safe = neutralize(value)
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

const row = (fields: readonly string[]): string => fields.map(escapeField).join(',')

/** The whole list as CSV text: BOM, header, one record per task, CRLF line ends. */
export const tasksToCsv = (tasks: readonly Task[]): string => {
  const lines = [
    row(CSV_HEADER),
    ...tasks.map((task) =>
      row([
        task.title,
        task.description,
        PRIORITY_LABELS[task.priority],
        task.dueDate ?? '',
        STATUS_LABELS[task.status],
        task.createdAt,
        task.completedAt ?? '',
      ]),
    ),
  ]
  return CSV_BOM + lines.join('\r\n') + '\r\n'
}

export const csvFileName = (today: string): string => `flowforge-audit-todo-${today}.csv`
