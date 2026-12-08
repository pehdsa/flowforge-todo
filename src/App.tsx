import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sortTasks, todayIsoDay, type IsoDay, type Task, type TaskDraft } from './domain/task'
import {
  applyFilters,
  countTasks,
  defaultFilters,
  isFiltering,
  type Filters,
} from './domain/filtering'
import { useTasks } from './hooks/useTasks'
import { useHotkeys } from './hooks/useHotkeys'
import { useTheme } from './hooks/useTheme'
import { useSortMode } from './hooks/useSortMode'
import { TaskForm } from './components/TaskForm'
import { TaskList } from './components/TaskList'
import { FilterBar } from './components/FilterBar'
import { ConfirmDialog } from './components/ConfirmDialog'
import { Toast } from './components/Toast'
import { TransferBar } from './components/TransferBar'
import { HotkeyHelp } from './components/HotkeyHelp'
import { ThemeToggle } from './components/ThemeToggle'
import { SortModeSelect } from './components/SortModeSelect'

interface AppProps {
  /** Injected in tests so results never depend on the real clock or on the real store. */
  today?: IsoDay
  storage?: Storage
}

export const App = ({ today = todayIsoDay(), storage }: AppProps) => {
  const {
    phase,
    tasks,
    error,
    notice,
    createTask,
    updateTask,
    toggleTask,
    moveTask,
    removeTask,
    undoRemove,
    replaceTasks,
    notify,
    expireUndo,
    dismissNotice,
    retry,
  } = useTasks(storage)
  const { choice: themeChoice, setChoice: setThemeChoice } = useTheme(storage)
  const { mode: sortMode, setMode: setSortMode } = useSortMode(storage)

  const [filters, setFilters] = useState<Filters>(defaultFilters)
  const [editing, setEditing] = useState<Task | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null)
  const [focusMove, setFocusMove] = useState<{ id: string; direction: 'up' | 'down' } | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const titleRef = useRef<HTMLInputElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  // Keyboard shortcuts (#4). An open dialog owns the keyboard and closes on its own
  // Escape (useHotkeys stands down while any modal is open); without one, Escape
  // cascades one step: edit first, then the search.
  useHotkeys({
    n: () => {
      if (titleRef.current === null) return false
      titleRef.current.focus()
      return true
    },
    '/': () => {
      if (searchRef.current === null) return false
      searchRef.current.focus()
      return true
    },
    Escape: () => {
      if (editing !== null) {
        setEditing(null)
        return true
      }
      if (filters.query !== '') {
        setFilters({ ...filters, query: '' })
        return true
      }
      return false
    },
  })

  const visible = useMemo(
    () => sortTasks(applyFilters(tasks, filters, today), sortMode),
    [tasks, filters, today, sortMode],
  )
  const counts = useMemo(() => countTasks(tasks, today), [tasks, today])
  const filtering = isFiltering(filters)

  // A change from another tab can delete the task being edited or about to be deleted:
  // leave that mode instead of acting on a task that is gone. A task that still exists
  // keeps its mode untouched.
  useEffect(() => {
    if (phase !== 'ready') return
    setEditing((current) =>
      current !== null && !tasks.some((task) => task.id === current.id) ? null : current,
    )
    setPendingDelete((current) =>
      current !== null && !tasks.some((task) => task.id === current.id) ? null : current,
    )
  }, [tasks, phase])

  // Manual order (#15): a move acts on the list as it is on screen, filters included.
  const handleMove = (task: Task, direction: 'up' | 'down') => {
    const from = visible.findIndex((candidate) => candidate.id === task.id)
    const to = direction === 'up' ? from - 1 : from + 1
    if (from === -1 || to < 0 || to >= visible.length) return
    moveTask(
      task.id,
      direction,
      visible.map((candidate) => candidate.id),
    )
    setFocusMove({ id: task.id, direction })
    setAnnouncement(`"${task.title}" movida para a posição ${to + 1} de ${visible.length}.`)
  }
  const clearFocusMove = useCallback(() => setFocusMove(null), [])

  const handleCreate = (draft: TaskDraft) => createTask(draft)

  const handleUpdate = (id: string, draft: TaskDraft) => {
    updateTask(id, draft)
    setEditing(null)
  }

  const confirmDelete = () => {
    if (pendingDelete === null) return
    removeTask(pendingDelete.id)
    if (editing?.id === pendingDelete.id) setEditing(null)
    setPendingDelete(null)
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header-row">
          <div>
            <h1>FlowForge Audit Todo</h1>
            <p>Suas tarefas ficam salvas neste navegador. Sem servidor, sem conta.</p>
          </div>
          <ThemeToggle value={themeChoice} onChange={setThemeChoice} />
        </div>
      </header>

      {notice !== null && (
        <Toast
          notice={notice}
          onDismiss={dismissNotice}
          onUndo={undoRemove}
          onExpire={expireUndo}
        />
      )}

      {phase === 'loading' && (
        <div className="card loading-state" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <p>Carregando suas tarefas…</p>
        </div>
      )}

      {phase === 'error' && (
        <div className="card error-state" role="alert">
          <h2>Não foi possível carregar suas tarefas</h2>
          <p>{error}</p>
          <p className="field-hint">
            Isso acontece quando o navegador bloqueia o armazenamento local (janela privada, por
            exemplo) ou quando os dados salvos foram corrompidos.
          </p>
          <button type="button" className="primary" onClick={retry}>
            Tentar novamente
          </button>
        </div>
      )}

      {phase === 'ready' && (
        <main className="layout">
          <div className="column column-form">
            <TaskForm
              editing={editing}
              onCreate={handleCreate}
              onUpdate={handleUpdate}
              onCancelEdit={() => setEditing(null)}
              titleRef={titleRef}
            />
            <TransferBar
              tasks={tasks}
              today={today}
              onReplace={(next, dropped) => {
                replaceTasks(next, dropped)
                setEditing(null)
              }}
              onRefused={(message) => notify({ kind: 'error', message })}
            />
            <HotkeyHelp />
          </div>

          <div className="column column-list">
            <FilterBar
              filters={filters}
              counts={counts}
              onChange={setFilters}
              onClear={() => setFilters(defaultFilters())}
              canClear={filtering}
              searchRef={searchRef}
            />
            <SortModeSelect value={sortMode} onChange={setSortMode} />
            <div className="visually-hidden" aria-live="polite" aria-atomic="true">
              {announcement}
            </div>
            <TaskList
              tasks={visible}
              today={today}
              filtered={filtering}
              editingId={editing?.id ?? null}
              onToggle={toggleTask}
              onEdit={setEditing}
              onDelete={setPendingDelete}
              onClearFilters={() => setFilters(defaultFilters())}
              manual={
                sortMode === 'manual'
                  ? { onMove: handleMove, focusMove, onFocused: clearFocusMove }
                  : undefined
              }
            />
          </div>
        </main>
      )}

      {pendingDelete !== null && (
        <ConfirmDialog
          title="Excluir tarefa"
          message={`A tarefa "${pendingDelete.title}" será excluída. Você poderá desfazer por 10 segundos.`}
          confirmLabel="Excluir"
          onConfirm={confirmDelete}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  )
}
