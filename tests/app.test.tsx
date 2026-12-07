import { describe, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../src/App'
import { STORAGE_KEY } from '../src/storage/taskStorage'
import {
  TODAY,
  addTask,
  fillForm,
  filterPanel,
  memoryStorage,
  renderApp,
  taskForm,
  emptyState,
  rowButton,
  taskRow,
  taskTitles,
} from './helpers'

describe('states', () => {
  it('shows the loading state first, then the empty state', async () => {
    render(<App today={TODAY} storage={memoryStorage()} />)
    expect(screen.getByText(/carregando suas tarefas/i)).toBeInTheDocument()
    expect(await screen.findByText(/sua lista está vazia/i)).toBeInTheDocument()
  })

  it('shows the error state with a retry when the stored payload is corrupt', async () => {
    const storage = memoryStorage({ [STORAGE_KEY]: '{not json' })
    render(<App today={TODAY} storage={storage} />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/não foi possível carregar suas tarefas/i)
    expect(within(alert).getByRole('button', { name: /tentar novamente/i })).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: /nova tarefa/i })).not.toBeInTheDocument()
  })

  it('warns and keeps going when some stored records are unreadable', async () => {
    const storage = memoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        version: 1,
        tasks: [
          {
            id: 'a',
            title: 'Tarefa boa',
            description: '',
            priority: 'low',
            dueDate: null,
            status: 'open',
            createdAt: '2026-12-01T10:00:00.000Z',
            updatedAt: '2026-12-01T10:00:00.000Z',
            completedAt: null,
          },
          { id: 'b', title: 'Tarefa quebrada', priority: 'urgent' },
        ],
      }),
    })
    await renderApp(storage)
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent(
      /1 registro\(s\) salvo\(s\) estavam ilegíveis/i,
    )
    expect(taskTitles()).toEqual(['Tarefa boa'])
  })

  it('reports a write failure without losing the task on screen', async () => {
    const storage = memoryStorage()
    const readOnly: Storage = {
      ...storage,
      getItem: (key) => storage.getItem(key),
      setItem: () => {
        throw new DOMException('quota', 'QuotaExceededError')
      },
    }
    const { user } = await renderApp(readOnly)
    await addTask(user, { title: 'Não vai salvar' })
    expect(await screen.findByRole('alert')).toHaveTextContent(/só nesta aba/i)
    expect(taskRow('Não vai salvar')).toBeInTheDocument()
  })
})

describe('creating a task', () => {
  it('creates a task with title, description, priority and due date', async () => {
    const { user } = await renderApp()
    await addTask(user, {
      title: 'Revisar o relatório',
      description: 'Conferir os anexos do trimestre',
      priority: 'Alta',
      dueDate: '2027-01-15',
    })

    const row = taskRow('Revisar o relatório')
    expect(within(row).getByText('Conferir os anexos do trimestre')).toBeInTheDocument()
    expect(within(row).getByText(/prioridade: alta/i)).toBeInTheDocument()
    expect(within(row).getByText(/aberta/i)).toBeInTheDocument()
    expect(within(row).getByText(/prazo: 15\/01\/2027/i)).toBeInTheDocument()
    expect(screen.queryByText(/sua lista está vazia/i)).not.toBeInTheDocument()
  })

  it('creates a task with only the title, showing it has no due date', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Só o título' })
    const row = taskRow('Só o título')
    expect(within(row).getByText(/sem prazo/i)).toBeInTheDocument()
    expect(within(row).getByText(/prioridade: média/i)).toBeInTheDocument()
  })

  it('clears the form and confirms with a visible message', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Primeira tarefa', description: 'nota' })
    const fields = within(taskForm())
    expect(fields.getByLabelText(/^título/i)).toHaveValue('')
    expect(fields.getByLabelText(/^descrição/i)).toHaveValue('')
    expect(screen.getByText(/tarefa "primeira tarefa" criada/i)).toBeInTheDocument()
  })

  it('refuses a blank title with a useful message and creates nothing', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: '   ' })
    expect(screen.getByText(/informe um título para a tarefa/i)).toBeInTheDocument()
    expect(within(taskForm()).getByLabelText(/^título/i)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText(/sua lista está vazia/i)).toBeInTheDocument()
  })

  it('refuses a title longer than the cap and names the limit', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'a'.repeat(121) })
    expect(screen.getByText(/no máximo 120 caracteres/i)).toBeInTheDocument()
    expect(screen.getByText(/sua lista está vazia/i)).toBeInTheDocument()
  })

  it('refuses a date beyond the allowed horizon', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Daqui a muito tempo', dueDate: '2099-01-01' })
    expect(screen.getByText(/a data é longe demais/i)).toBeInTheDocument()
    expect(screen.getByText(/sua lista está vazia/i)).toBeInTheDocument()
  })

  it('clears the error as soon as the field is corrected', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: '' })
    expect(screen.getByText(/informe um título/i)).toBeInTheDocument()
    await fillForm(user, taskForm(), { title: 'Agora vale' })
    expect(screen.queryByText(/informe um título/i)).not.toBeInTheDocument()
  })

  it('accepts a past due date but says it will be overdue, and marks it in the list', async () => {
    const { user } = await renderApp()
    await fillForm(user, taskForm(), { title: 'Prazo vencido', dueDate: '2026-12-01' })
    expect(screen.getByText(/essa data já passou/i)).toBeInTheDocument()
    await user.click(within(taskForm()).getByRole('button', { name: /adicionar tarefa/i }))
    expect(within(taskRow('Prazo vencido')).getByText(/atrasada/i)).toBeInTheDocument()
  })
})

describe('completing and reopening', () => {
  it('completes a task from the checkbox and reopens it from the button', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Fechar o mês' })

    await user.click(within(taskRow('Fechar o mês')).getByRole('checkbox'))
    let row = taskRow('Fechar o mês')
    expect(within(row).getByRole('checkbox')).toBeChecked()
    expect(within(row).getByText(/concluída/i)).toBeInTheDocument()
    expect(screen.getByText(/tarefa "fechar o mês" concluída/i)).toBeInTheDocument()

    await user.click(rowButton(row, 'Reabrir'))
    row = taskRow('Fechar o mês')
    expect(within(row).getByRole('checkbox')).not.toBeChecked()
    expect(within(row).getByText(/aberta/i)).toBeInTheDocument()
    expect(screen.getByText(/tarefa "fechar o mês" reaberta/i)).toBeInTheDocument()
  })

  it('stops counting a completed task as overdue', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Atrasada', dueDate: '2026-12-01' })
    expect(within(filterPanel()).getByText(/1 atrasada\(s\)/)).toBeInTheDocument()
    await user.click(within(taskRow('Atrasada')).getByRole('checkbox'))
    expect(within(filterPanel()).getByText(/0 atrasada\(s\)/)).toBeInTheDocument()
  })
})

describe('editing', () => {
  it('loads the task into the form and saves the new values', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Título antigo', description: 'nota antiga', priority: 'Baixa' })

    await user.click(rowButton(taskRow('Título antigo'), 'Editar'))
    const form = taskForm(/editar tarefa/i)
    expect(within(form).getByLabelText(/^título/i)).toHaveValue('Título antigo')
    expect(within(form).getByLabelText(/^descrição/i)).toHaveValue('nota antiga')

    await fillForm(user, form, {
      title: 'Título novo',
      description: 'nota nova',
      priority: 'Alta',
      dueDate: '2027-03-10',
    })
    await user.click(within(form).getByRole('button', { name: /salvar alterações/i }))

    const row = taskRow('Título novo')
    expect(within(row).getByText('nota nova')).toBeInTheDocument()
    expect(within(row).getByText(/prioridade: alta/i)).toBeInTheDocument()
    expect(within(row).getByText(/prazo: 10\/03\/2027/i)).toBeInTheDocument()
    expect(screen.queryByText('Título antigo')).not.toBeInTheDocument()
    // The form went back to create mode.
    expect(taskForm()).toBeInTheDocument()
  })

  it('refuses to save an edit that empties the title', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Mantém o título' })
    await user.click(rowButton(taskRow('Mantém o título'), 'Editar'))
    const form = taskForm(/editar tarefa/i)
    await fillForm(user, form, { title: '' })
    await user.click(within(form).getByRole('button', { name: /salvar alterações/i }))
    expect(screen.getByText(/informe um título para a tarefa/i)).toBeInTheDocument()
    expect(taskRow('Mantém o título')).toBeInTheDocument()
  })

  it('drops the edit on cancel', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Intocada' })
    await user.click(rowButton(taskRow('Intocada'), 'Editar'))
    const form = taskForm(/editar tarefa/i)
    await fillForm(user, form, { title: 'Alteração descartada' })
    await user.click(within(form).getByRole('button', { name: /cancelar/i }))
    expect(taskRow('Intocada')).toBeInTheDocument()
    expect(screen.queryByText('Alteração descartada')).not.toBeInTheDocument()
  })

  it('keeps a completed task completed after an edit', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Já concluída' })
    await user.click(within(taskRow('Já concluída')).getByRole('checkbox'))
    await user.click(rowButton(taskRow('Já concluída'), 'Editar'))
    const form = taskForm(/editar tarefa/i)
    await fillForm(user, form, { title: 'Já concluída (revisada)' })
    await user.click(within(form).getByRole('button', { name: /salvar alterações/i }))
    expect(within(taskRow('Já concluída (revisada)')).getByRole('checkbox')).toBeChecked()
  })
})

describe('deleting', () => {
  it('asks for confirmation and deletes only after the confirm', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Para excluir' })

    await user.click(rowButton(taskRow('Para excluir'), 'Excluir'))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAccessibleName(/excluir tarefa/i)
    expect(within(dialog).getByText(/poderá desfazer por 10 segundos/i)).toBeInTheDocument()
    // Still there while the question is open.
    expect(taskRow('Para excluir')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: /^excluir$/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText(/sua lista está vazia/i)).toBeInTheDocument()
    expect(screen.getByText(/tarefa "para excluir" excluída/i)).toBeInTheDocument()
  })

  it('keeps the task when the confirmation is cancelled', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Fica na lista' })
    await user.click(rowButton(taskRow('Fica na lista'), 'Excluir'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /cancelar/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(taskRow('Fica na lista')).toBeInTheDocument()
  })

  it('cancels the confirmation with the Escape key', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Escape me salva' })
    await user.click(rowButton(taskRow('Escape me salva'), 'Excluir'))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(taskRow('Escape me salva')).toBeInTheDocument()
  })

  it('deletes only the task that was asked for', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Primeira' })
    await addTask(user, { title: 'Segunda' })
    await user.click(rowButton(taskRow('Primeira'), 'Excluir'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^excluir$/i }))
    expect(taskTitles()).toEqual(['Segunda'])
  })
})

describe('filters and search', () => {
  const seed = async (user: Awaited<ReturnType<typeof renderApp>>['user']) => {
    await addTask(user, { title: 'Revisar relatório', priority: 'Alta', dueDate: '2026-12-01' })
    await addTask(user, { title: 'Pagar fornecedor', priority: 'Baixa' })
    await addTask(user, { title: 'Ação corretiva', description: 'conferir o anexo', priority: 'Média' })
    await user.click(within(taskRow('Pagar fornecedor')).getByRole('checkbox'))
  }

  it('filters by status', async () => {
    const { user } = await renderApp()
    await seed(user)
    const panel = within(filterPanel())

    await user.click(panel.getByRole('button', { name: /^abertas$/i }))
    expect(taskTitles()).toEqual(['Revisar relatório', 'Ação corretiva'])

    await user.click(panel.getByRole('button', { name: /^concluídas$/i }))
    expect(taskTitles()).toEqual(['Pagar fornecedor'])

    await user.click(panel.getByRole('button', { name: /^atrasadas$/i }))
    expect(taskTitles()).toEqual(['Revisar relatório'])

    await user.click(panel.getByRole('button', { name: /^todas$/i }))
    expect(taskTitles()).toHaveLength(3)
  })

  it('filters by priority', async () => {
    const { user } = await renderApp()
    await seed(user)
    await user.selectOptions(within(filterPanel()).getByLabelText(/^prioridade/i), 'Alta')
    expect(taskTitles()).toEqual(['Revisar relatório'])
  })

  it('combines a status filter with a priority filter', async () => {
    const { user } = await renderApp()
    await seed(user)
    const panel = within(filterPanel())
    await user.click(panel.getByRole('button', { name: /^concluídas$/i }))
    await user.selectOptions(panel.getByLabelText(/^prioridade/i), 'Alta')
    expect(screen.getByText(/nenhuma tarefa encontrada/i)).toBeInTheDocument()
  })

  it('searches title and description, ignoring case and accents', async () => {
    const { user } = await renderApp()
    await seed(user)
    const search = within(filterPanel()).getByLabelText(/pesquisar/i)

    await user.type(search, 'acao')
    expect(taskTitles()).toEqual(['Ação corretiva'])

    await user.clear(search)
    await user.type(search, 'ANEXO')
    expect(taskTitles()).toEqual(['Ação corretiva'])

    await user.clear(search)
    await user.type(search, 'inexistente')
    expect(screen.getByText(/nenhuma tarefa encontrada/i)).toBeInTheDocument()
  })

  it('separates the filtered-empty state from the truly-empty state, and clears filters', async () => {
    const { user } = await renderApp()
    await seed(user)
    await user.type(within(filterPanel()).getByLabelText(/pesquisar/i), 'zzz')
    const panel = emptyState()
    expect(within(panel).getByText(/nenhuma tarefa corresponde aos filtros/i)).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: /limpar filtros/i }))
    expect(taskTitles()).toHaveLength(3)
  })

  it('counts open, done and overdue tasks', async () => {
    const { user } = await renderApp()
    await seed(user)
    const counts = within(filterPanel()).getByText(/tarefa\(s\)/)
    expect(counts).toHaveTextContent('3 tarefa(s)')
    expect(counts).toHaveTextContent('2 aberta(s)')
    expect(counts).toHaveTextContent('1 concluída(s)')
    expect(counts).toHaveTextContent('1 atrasada(s)')
  })
})

describe('persistence', () => {
  it('keeps tasks after a reload, with their status, priority and prazo', async () => {
    const storage = memoryStorage()
    const first = await renderApp(storage)
    await addTask(first.user, { title: 'Sobrevive ao reload', priority: 'Alta', dueDate: '2027-01-15' })
    await addTask(first.user, { title: 'Concluída antes do reload' })
    await first.user.click(
      within(taskRow('Concluída antes do reload')).getByRole('checkbox'),
    )

    // A reload is a fresh mount reading the same store.
    cleanup()
    render(<App today={TODAY} storage={storage} />)
    await waitFor(() =>
      expect(screen.queryByText(/carregando suas tarefas/i)).not.toBeInTheDocument(),
    )

    const kept = taskRow('Sobrevive ao reload')
    expect(within(kept).getByText(/prioridade: alta/i)).toBeInTheDocument()
    expect(within(kept).getByText(/prazo: 15\/01\/2027/i)).toBeInTheDocument()
    expect(within(taskRow('Concluída antes do reload')).getByRole('checkbox')).toBeChecked()
  })

  it('persists an edit and a deletion across a reload', async () => {
    const storage = memoryStorage()
    const first = await renderApp(storage)
    await addTask(first.user, { title: 'Vai mudar' })
    await addTask(first.user, { title: 'Vai sumir' })

    await first.user.click(rowButton(taskRow('Vai mudar'), 'Editar'))
    const form = taskForm(/editar tarefa/i)
    await fillForm(first.user, form, { title: 'Mudou mesmo' })
    await first.user.click(within(form).getByRole('button', { name: /salvar alterações/i }))

    await first.user.click(rowButton(taskRow('Vai sumir'), 'Excluir'))
    await first.user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /^excluir$/i }),
    )

    cleanup()
    render(<App today={TODAY} storage={storage} />)
    await waitFor(() =>
      expect(screen.queryByText(/carregando suas tarefas/i)).not.toBeInTheDocument(),
    )
    expect(taskTitles()).toEqual(['Mudou mesmo'])
  })

  it('writes through the real localStorage of the browser', async () => {
    const user = userEvent.setup()
    render(<App today={TODAY} />)
    await waitFor(() =>
      expect(screen.queryByText(/carregando suas tarefas/i)).not.toBeInTheDocument(),
    )
    await addTask(user, { title: 'Direto no localStorage' })
    await waitFor(() => expect(window.localStorage.getItem(STORAGE_KEY)).not.toBeNull())
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) as string)
    expect(stored.tasks.map((task: { title: string }) => task.title)).toEqual([
      'Direto no localStorage',
    ])
  })
})
