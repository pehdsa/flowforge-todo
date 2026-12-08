import { useEffect, useRef } from 'react'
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
  /** Manual mode (#15): the move buttons show, and the ends of the visible list disable one. */
  move?: {
    canMoveUp: boolean
    canMoveDown: boolean
    onMove: (task: Task, direction: 'up' | 'down') => void
    /**
     * Set right after this task moved: the button that moved it takes focus back. A new
     * object per move, so two moves in a row are two requests even in the same direction.
     */
    focusAfterMove: { direction: 'up' | 'down' } | null
    onFocused: () => void
  }
}

export const TaskItem = ({
  task,
  today,
  onToggle,
  onEdit,
  onDelete,
  isEditing,
  move,
}: TaskItemProps) => {
  const upRef = useRef<HTMLButtonElement>(null)
  const downRef = useRef<HTMLButtonElement>(null)
  const focusAfterMove = move?.focusAfterMove ?? null
  const onFocused = move?.onFocused

  // A moved row keeps the keyboard where it was. At the end of the list the button that
  // just moved it is disabled and cannot hold focus, so the opposite one takes it.
  useEffect(() => {
    if (focusAfterMove === null) return
    const up = focusAfterMove.direction === 'up'
    const same = up ? upRef.current : downRef.current
    const other = up ? downRef.current : upRef.current
    const target = same !== null && !same.disabled ? same : other
    target?.focus()
    onFocused?.()
  }, [focusAfterMove, onFocused])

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
        {move !== undefined && (
          <>
            <button
              ref={upRef}
              type="button"
              className="ghost"
              disabled={!move.canMoveUp}
              onClick={() => move.onMove(task, 'up')}
              aria-label={`Mover para cima: ${task.title}`}
            >
              Mover para cima
            </button>
            <button
              ref={downRef}
              type="button"
              className="ghost"
              disabled={!move.canMoveDown}
              onClick={() => move.onMove(task, 'down')}
              aria-label={`Mover para baixo: ${task.title}`}
            >
              Mover para baixo
            </button>
          </>
        )}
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
