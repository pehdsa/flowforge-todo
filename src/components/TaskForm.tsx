import { useEffect, useId, useState } from 'react'
import {
  emptyDraft,
  draftFromTask,
  isPriority,
  PRIORITIES,
  PRIORITY_LABELS,
  type Task,
  type TaskDraft,
} from '../domain/task'
import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  dueDateWarning,
  hasErrors,
  validateTaskDraft,
  type FieldErrors,
} from '../domain/validation'

interface TaskFormProps {
  /** When set, the form edits that task instead of creating one. */
  editing: Task | null
  onCreate: (draft: TaskDraft) => void
  onUpdate: (id: string, draft: TaskDraft) => void
  onCancelEdit: () => void
  disabled?: boolean
  /** Forwarded to the title field, so the N shortcut can focus it (#4). */
  titleRef?: React.Ref<HTMLInputElement>
}

export const TaskForm = ({
  editing,
  onCreate,
  onUpdate,
  onCancelEdit,
  disabled = false,
  titleRef,
}: TaskFormProps) => {
  const [draft, setDraft] = useState<TaskDraft>(emptyDraft)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [submitted, setSubmitted] = useState(false)
  const headingId = useId()
  const ids = {
    title: useId(),
    description: useId(),
    priority: useId(),
    dueDate: useId(),
  }

  useEffect(() => {
    setDraft(editing === null ? emptyDraft() : draftFromTask(editing))
    setErrors({})
    setSubmitted(false)
  }, [editing])

  const set = <K extends keyof TaskDraft>(field: K, value: TaskDraft[K]) => {
    const next = { ...draft, [field]: value }
    setDraft(next)
    if (submitted) setErrors(validateTaskDraft(next))
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    const found = validateTaskDraft(draft)
    setErrors(found)
    if (hasErrors(found)) return
    if (editing === null) {
      onCreate(draft)
      setDraft(emptyDraft())
      setSubmitted(false)
    } else {
      onUpdate(editing.id, draft)
    }
  }

  const warning = dueDateWarning(draft)
  const errorId = (field: keyof TaskDraft) => (errors[field] ? `${ids[field]}-error` : undefined)

  return (
    <form
      className="card task-form"
      onSubmit={handleSubmit}
      noValidate
      aria-busy={disabled}
      aria-labelledby={headingId}
    >
      <h2 id={headingId}>{editing === null ? 'Nova tarefa' : 'Editar tarefa'}</h2>

      <div className="field">
        <label htmlFor={ids.title}>
          Título <span aria-hidden="true">*</span>
        </label>
        <input
          id={ids.title}
          ref={titleRef}
          name="title"
          aria-keyshortcuts="N"
          value={draft.title}
          maxLength={TITLE_MAX + 20}
          required
          aria-required="true"
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errorId('title')}
          placeholder="Ex.: Revisar o relatório de auditoria"
          onChange={(event) => set('title', event.target.value)}
          disabled={disabled}
        />
        {errors.title && (
          <p className="field-error" id={`${ids.title}-error`} role="alert">
            {errors.title}
          </p>
        )}
      </div>

      <div className="field">
        <label htmlFor={ids.description}>Descrição (opcional)</label>
        <textarea
          id={ids.description}
          name="description"
          value={draft.description}
          rows={3}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errorId('description')}
          onChange={(event) => set('description', event.target.value)}
          disabled={disabled}
        />
        <p className="field-hint">
          {draft.description.trim().length}/{DESCRIPTION_MAX}
        </p>
        {errors.description && (
          <p className="field-error" id={`${ids.description}-error`} role="alert">
            {errors.description}
          </p>
        )}
      </div>

      <div className="field-row">
        <div className="field">
          <label htmlFor={ids.priority}>Prioridade</label>
          <select
            id={ids.priority}
            name="priority"
            value={draft.priority}
            onChange={(event) => {
              const value = event.target.value
              if (isPriority(value)) set('priority', value)
            }}
            disabled={disabled}
          >
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {PRIORITY_LABELS[priority]}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor={ids.dueDate}>Prazo (opcional)</label>
          <input
            id={ids.dueDate}
            name="dueDate"
            type="date"
            value={draft.dueDate}
            aria-invalid={errors.dueDate ? true : undefined}
            aria-describedby={errorId('dueDate')}
            onChange={(event) => set('dueDate', event.target.value)}
            disabled={disabled}
          />
          {errors.dueDate && (
            <p className="field-error" id={`${ids.dueDate}-error`} role="alert">
              {errors.dueDate}
            </p>
          )}
          {!errors.dueDate && warning && <p className="field-hint warn">{warning}</p>}
        </div>
      </div>

      <div className="actions">
        <button type="submit" className="primary" disabled={disabled}>
          {editing === null ? 'Adicionar tarefa' : 'Salvar alterações'}
        </button>
        {editing !== null && (
          <button type="button" className="ghost" onClick={onCancelEdit}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  )
}
