import { useState } from 'react'
import type { Task } from '../domain/task'
import { csvFileName, tasksToCsv } from '../domain/csv'
import { exportFileName, parseImport, serialize } from '../domain/transfer'
import { deliverFile } from '../platform/deliverFile'
import { ConfirmDialog } from './ConfirmDialog'

interface TransferBarProps {
  tasks: readonly Task[]
  today: string
  onReplace: (tasks: Task[], dropped: number) => void
  onRefused: (message: string) => void
}

interface Pending {
  fileName: string
  tasks: Task[]
  dropped: number
}

export const TransferBar = ({ tasks, today, onReplace, onRefused }: TransferBarProps) => {
  const [pending, setPending] = useState<Pending | null>(null)

  const handleExport = () => deliverFile(exportFileName(today), serialize(tasks))

  const handleExportCsv = () =>
    deliverFile(csvFileName(today), tasksToCsv(tasks), 'text/csv;charset=utf-8')

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Reset so choosing the same file twice still fires a change.
    event.target.value = ''
    if (file === undefined) return
    let text: string
    try {
      text = await file.text()
    } catch {
      onRefused('Não foi possível ler o arquivo escolhido.')
      return
    }
    const result = parseImport(text)
    if (!result.ok) {
      onRefused(result.message)
      return
    }
    setPending({ fileName: file.name, tasks: result.tasks, dropped: result.dropped })
  }

  const confirm = () => {
    if (pending === null) return
    onReplace(pending.tasks, pending.dropped)
    setPending(null)
  }

  const message =
    pending === null
      ? ''
      : `Importar "${pending.fileName}" vai substituir as ${tasks.length} tarefa(s) atuais por ${pending.tasks.length} tarefa(s) do arquivo.` +
        (pending.dropped > 0 ? ` ${pending.dropped} registro(s) do arquivo serão ignorados.` : '') +
        ' Isso não pode ser desfeito.'

  return (
    <section className="transfer-bar" aria-label="Backup das tarefas">
      <button type="button" onClick={handleExport}>
        Exportar tarefas
      </button>
      <button
        type="button"
        onClick={handleExportCsv}
        disabled={tasks.length === 0}
        aria-describedby={tasks.length === 0 ? 'csv-empty-hint' : undefined}
      >
        Exportar CSV
      </button>
      <label className="transfer-import">
        Importar tarefas
        <input type="file" accept="application/json" onChange={handleFile} />
      </label>
      <p className="field-hint">
        Baixe um arquivo JSON para guardar sua lista ou levá-la a outro navegador.
      </p>
      {tasks.length === 0 && (
        <p className="field-hint" id="csv-empty-hint">
          Exportar CSV fica disponível quando houver ao menos uma tarefa.
        </p>
      )}
      {pending !== null && (
        <ConfirmDialog
          title="Importar tarefas"
          message={message}
          confirmLabel="Substituir lista"
          onConfirm={confirm}
          onCancel={() => setPending(null)}
        />
      )}
    </section>
  )
}
