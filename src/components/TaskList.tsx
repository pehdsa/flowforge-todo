import { useId } from 'react'
import type { IsoDay, Task } from '../domain/task'
import { TaskItem } from './TaskItem'

interface TaskListProps {
  tasks: readonly Task[]
  today: IsoDay
  /** True when the empty list is the result of filters, not of an empty store. */
  filtered: boolean
  editingId: string | null
  onToggle: (id: string) => void
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
  onClearFilters: () => void
  /** Manual mode (#15). Absent in automatic mode, where no move button is drawn. */
  manual?: {
    onMove: (task: Task, direction: 'up' | 'down') => void
    focusMove: { id: string; direction: 'up' | 'down' } | null
    onFocused: () => void
  }
}

export const TaskList = ({
  tasks,
  today,
  filtered,
  editingId,
  onToggle,
  onEdit,
  onDelete,
  onClearFilters,
  manual,
}: TaskListProps) => {
  const headingId = useId()

  if (tasks.length === 0) {
    return (
      <div className="card empty-state" role="status" aria-labelledby={headingId}>
        {filtered ? (
          <>
            <h2 id={headingId}>Nenhuma tarefa encontrada</h2>
            <p>Nenhuma tarefa corresponde aos filtros atuais.</p>
            <button type="button" className="ghost" onClick={onClearFilters}>
              Limpar filtros
            </button>
          </>
        ) : (
          <>
            <h2 id={headingId}>Sua lista está vazia</h2>
            <p>Crie a primeira tarefa no formulário ao lado para começar.</p>
          </>
        )}
      </div>
    )
  }

  return (
    <ul className="task-list" aria-label="Lista de tarefas">
      {tasks.map((task, index) => (
        <TaskItem
          key={task.id}
          task={task}
          today={today}
          onToggle={onToggle}
          onEdit={onEdit}
          onDelete={onDelete}
          isEditing={task.id === editingId}
          move={
            manual === undefined
              ? undefined
              : {
                  canMoveUp: index > 0,
                  canMoveDown: index < tasks.length - 1,
                  onMove: manual.onMove,
                  focusAfterMove: manual.focusMove?.id === task.id ? manual.focusMove : null,
                  onFocused: manual.onFocused,
                }
          }
        />
      ))}
    </ul>
  )
}
