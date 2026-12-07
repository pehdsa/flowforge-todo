import { useId } from 'react'
import { PRIORITIES, PRIORITY_LABELS, type Priority } from '../domain/task'
import type { Filters, PriorityFilter, StatusFilter, TaskCounts } from '../domain/filtering'

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'open', label: 'Abertas' },
  { value: 'done', label: 'Concluídas' },
  { value: 'overdue', label: 'Atrasadas' },
]

interface FilterBarProps {
  filters: Filters
  counts: TaskCounts
  onChange: (filters: Filters) => void
  onClear: () => void
  canClear: boolean
  /** Forwarded to the search field, so the / shortcut can focus it (#4). */
  searchRef?: React.Ref<HTMLInputElement>
}

const isPriorityFilter = (value: string): value is PriorityFilter =>
  value === 'all' || (PRIORITIES as readonly string[]).includes(value)

export const FilterBar = ({
  filters,
  counts,
  onChange,
  onClear,
  canClear,
  searchRef,
}: FilterBarProps) => {
  const searchId = useId()
  const priorityId = useId()

  return (
    <section className="card filter-bar" aria-label="Filtros e pesquisa">
      <div className="field">
        <label htmlFor={searchId}>Pesquisar</label>
        <input
          id={searchId}
          ref={searchRef}
          type="search"
          aria-keyshortcuts="/"
          value={filters.query}
          placeholder="Título ou descrição"
          onChange={(event) => onChange({ ...filters, query: event.target.value })}
        />
      </div>

      <fieldset className="status-filter">
        <legend>Status</legend>
        <div className="chips" role="group">
          {STATUS_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className="chip"
              aria-pressed={filters.status === option.value}
              onClick={() => onChange({ ...filters, status: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor={priorityId}>Prioridade</label>
        <select
          id={priorityId}
          value={filters.priority}
          onChange={(event) => {
            const value = event.target.value
            if (isPriorityFilter(value)) onChange({ ...filters, priority: value })
          }}
        >
          <option value="all">Todas</option>
          {PRIORITIES.map((priority: Priority) => (
            <option key={priority} value={priority}>
              {PRIORITY_LABELS[priority]}
            </option>
          ))}
        </select>
      </div>

      <p className="counts" aria-live="polite">
        {counts.total} tarefa(s) · {counts.open} aberta(s) · {counts.done} concluída(s) ·{' '}
        {counts.overdue} atrasada(s)
      </p>

      {canClear && (
        <button type="button" className="ghost" onClick={onClear}>
          Limpar filtros
        </button>
      )}
    </section>
  )
}
