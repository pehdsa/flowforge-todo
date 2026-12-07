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
      {tasks.map((task) => (
        <TaskItem
          key={task.id}
          task={task}
          today={today}
          onToggle={onToggle}
          onEdit={onEdit}
          onDelete={onDelete}
          isEditing={task.id === editingId}
        />
      ))}
    </ul>
  )
}
