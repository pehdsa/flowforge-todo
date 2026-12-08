import type { Task } from './task'
import { buildEnvelope, parseRecords, readEnvelope, STORAGE_VERSION } from '../storage/taskStorage'

export type ImportResult =
  | { ok: true; tasks: Task[]; dropped: number }
  | { ok: false; message: string }

/** The exported file: the very envelope the app keeps in localStorage. */
export const serialize = (tasks: readonly Task[]): string =>
  JSON.stringify(buildEnvelope(tasks), null, 2)

export const exportFileName = (today: string): string => `flowforge-audit-todo-${today}.json`

/**
 * Text of a file to a list. Validation is storage's own (readEnvelope + parseTask);
 * nothing here judges a record. A file that holds records but no readable one is
 * refused, so a wrong file can never replace a list with an empty one.
 */
export const parseImport = (text: string): ImportResult => {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, message: 'O arquivo não é um JSON válido.' }
  }

  const envelope = readEnvelope(parsed)
  if (!envelope.ok) {
    if (envelope.reason === 'future') {
      return {
        ok: false,
        message: `O arquivo foi gerado por uma versão mais nova (versão ${envelope.version}); este app lê até a versão ${STORAGE_VERSION}.`,
      }
    }
    return {
      ok: false,
      message: 'O arquivo não tem o formato esperado: falta a lista "tasks".',
    }
  }

  const { tasks: read, dropped } = parseRecords(envelope.records, envelope.version)
  // A repeated id would break the list; the later copy counts as ignored.
  const seen = new Set<string>()
  const tasks = read.filter((task) => {
    if (seen.has(task.id)) return false
    seen.add(task.id)
    return true
  })
  const ignored = dropped + (read.length - tasks.length)

  if (tasks.length === 0 && ignored > 0) {
    return {
      ok: false,
      message: `Nenhuma tarefa legível no arquivo: ${ignored} registro(s) ignorado(s).`,
    }
  }
  return { ok: true, tasks, dropped: ignored }
}
