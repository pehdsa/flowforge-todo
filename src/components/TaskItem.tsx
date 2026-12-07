import { isDueToday, isOverdue, PRIORITY_LABELS, type IsoDay, type Task } from '../domain/task'

const formatDay = (day: IsoDay): string => {
  const [year, month, date] = day.split('-')
  return `${date}/${month}/${year}`
}

interface TaskItemProps {
  task: Task
  today: IsoDay
  onToggle: (id: string) => void
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
  isEditing: boolean
}

export const TaskItem = ({ task, today, onToggle, onEdit, onDelete, isEditing }: TaskItemProps) => {
  const overdue = isOverdue(task, today)
  const dueToday = isDueToday(task, today)
  const done = task.status === 'done'

  // Built as whole strings: a badge must be one text node so it reads as one phrase.
  const dueLabel =
    task.dueDate === null
      ? 'Sem prazo'
      : `Prazo: ${formatDay(task.dueDate)}${overdue ? ' (atrasada)' : ''}${
          dueToday ? ' (hoje)' : ''
        }`

  return (
    <li className={`task-item${done ? ' is-done' : ''}${isEditing ? ' is-editing' : ''}`}>
      <label className="task-check">
        <input
          type="checkbox"
          checked={done}
          onChange={() => onToggle(task.id)}
          aria-label={done ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
        />
        <span className="task-title">{task.title}</span>
      </label>

      {task.description !== '' && <p className="task-description">{task.description}</p>}

      <p className="task-meta">
        <span className={`badge priority-${task.priority}`}>
          {`Prioridade: ${PRIORITY_LABELS[task.priority]}`}
        </span>
        <span className={`badge status-${task.status}`}>{done ? 'Concluída' : 'Aberta'}</span>
        <span
          className={`badge due${task.dueDate === null ? ' is-none' : ''}${
            overdue ? ' is-overdue' : ''
          }${dueToday ? ' is-today' : ''}`}
        >
          {dueLabel}
        </span>
      </p>

      <div className="task-actions">
        <button
          type="button"
          className="ghost"
          onClick={() => onToggle(task.id)}
          aria-label={done ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
        >
          {done ? 'Reabrir' : 'Concluir'}
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() => onEdit(task)}
          aria-label={`Editar ${task.title}`}
        >
          Editar
        </button>
        <button
          type="button"
          className="danger"
          onClick={() => onDelete(task)}
          aria-label={`Excluir ${task.title}`}
        >
          Excluir
        </button>
      </div>
    </li>
  )
}
