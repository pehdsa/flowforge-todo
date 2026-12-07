import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../src/App'

export type User = ReturnType<typeof userEvent.setup>

export const TODAY = '2026-12-07'

/** An in-memory Storage, so a flow test never leans on the host's own localStorage. */
export const memoryStorage = (seed: Record<string, string> = {}): Storage => {
  const map = new Map<string, string>(Object.entries(seed))
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  }
}

export const renderApp = async (storage: Storage = memoryStorage()) => {
  const user = userEvent.setup()
  const view = render(<App today={TODAY} storage={storage} />)
  // The loading state must clear before a flow test touches the form.
  await waitFor(() =>
    expect(screen.queryByText(/carregando suas tarefas/i)).not.toBeInTheDocument(),
  )
  return { user, storage, ...view }
}

/** The create form, or the edit form when one is open — queries stay scoped to it. */
export const taskForm = (name: RegExp = /nova tarefa/i): HTMLElement =>
  screen.getByRole('form', { name })

export const filterPanel = (): HTMLElement =>
  screen.getByRole('region', { name: /filtros e pesquisa/i })

export interface NewTask {
  title: string
  description?: string
  priority?: 'Baixa' | 'Média' | 'Alta'
  dueDate?: string
  submit?: boolean
}

export const fillForm = async (
  user: User,
  form: HTMLElement,
  { title, description, priority, dueDate }: Omit<NewTask, 'submit'>,
) => {
  const fields = within(form)
  const titleInput = fields.getByLabelText(/^título/i)
  await user.clear(titleInput)
  if (title !== '') await user.type(titleInput, title)
  if (description !== undefined) {
    const box = fields.getByLabelText(/^descrição/i)
    await user.clear(box)
    if (description !== '') await user.type(box, description)
  }
  if (priority !== undefined) {
    await user.selectOptions(fields.getByLabelText(/^prioridade/i), priority)
  }
  if (dueDate !== undefined) {
    const date = fields.getByLabelText(/^prazo/i)
    await user.clear(date)
    if (dueDate !== '') await user.type(date, dueDate)
  }
}

export const addTask = async (user: User, task: NewTask) => {
  const form = taskForm()
  await fillForm(user, form, task)
  if (task.submit !== false) {
    await user.click(within(form).getByRole('button', { name: /adicionar tarefa/i }))
  }
  return form
}

export const taskRow = (title: string): HTMLElement => {
  const list = screen.getByRole('list', { name: /lista de tarefas/i })
  const found = within(list)
    .getAllByRole('listitem')
    .find((item) => (item.textContent ?? '').includes(title))
  if (found === undefined) throw new Error(`Nenhuma tarefa com o título "${title}" na lista`)
  return found
}

export const taskTitles = (): string[] =>
  within(screen.getByRole('list', { name: /lista de tarefas/i }))
    .getAllByRole('listitem')
    .map((item) => within(item).getByRole('checkbox').getAttribute('aria-label') ?? '')
    .map((label) => label.replace(/^(Concluir|Reabrir)\s/, ''))

/**
 * A row's action button. The buttons carry the task title in their accessible
 * name (good for a screen reader), so a test matches the verb as a prefix.
 */
export const rowButton = (row: HTMLElement, verb: 'Concluir' | 'Reabrir' | 'Editar' | 'Excluir') =>
  within(row).getByRole('button', { name: new RegExp(`^${verb}\\b`, 'i') })

export const emptyState = (): HTMLElement =>
  screen.getByRole('status', { name: /sua lista está vazia|nenhuma tarefa encontrada/i })
