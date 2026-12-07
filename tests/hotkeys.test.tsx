import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import { addTask, filterPanel, renderApp, rowButton, taskForm, taskRow } from './helpers'

const titleField = (name?: RegExp) => within(taskForm(name)).getByLabelText(/^título/i)
const searchField = () => within(filterPanel()).getByLabelText(/^pesquisar/i)

describe('keyboard shortcuts (#4)', () => {
  it('N moves focus to the title field when focus is outside any text field', async () => {
    const { user } = await renderApp()
    expect(document.body).toHaveFocus()
    await user.keyboard('n')
    expect(titleField()).toHaveFocus()
    expect(titleField()).toHaveValue('')
  })

  it('N works from a focused button too, and Shift+N is the same key', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Alguma tarefa' })
    rowButton(taskRow('Alguma tarefa'), 'Editar').focus()
    await user.keyboard('N')
    expect(titleField()).toHaveFocus()
  })

  it('/ moves focus to the search field without typing the slash into it', async () => {
    const { user } = await renderApp()
    await user.keyboard('/')
    expect(searchField()).toHaveFocus()
    expect(searchField()).toHaveValue('')
  })

  it('typing n or / inside a text field writes the character and keeps focus', async () => {
    const { user } = await renderApp()
    await user.click(titleField())
    await user.keyboard('n/N')
    expect(titleField()).toHaveFocus()
    expect(titleField()).toHaveValue('n/N')

    const description = within(taskForm()).getByLabelText(/^descrição/i)
    await user.click(description)
    await user.keyboard('/n')
    expect(description).toHaveFocus()
    expect(description).toHaveValue('/n')

    await user.click(searchField())
    await user.keyboard('n/')
    expect(searchField()).toHaveFocus()
    expect(searchField()).toHaveValue('n/')
  })

  it('does not hijack browser shortcuts with Ctrl, Cmd or Alt', async () => {
    const { user } = await renderApp()
    await user.keyboard('{Control>}n{/Control}')
    await user.keyboard('{Meta>}/{/Meta}')
    await user.keyboard('{Alt>}n{/Alt}')
    expect(document.body).toHaveFocus()
  })

  it('Esc with no dialog and an edit open leaves edit mode without saving', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Original' })
    await user.click(rowButton(taskRow('Original'), 'Editar'))
    const field = titleField(/editar tarefa/i)
    await user.clear(field)
    await user.type(field, 'Alterado')
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('form', { name: /editar tarefa/i })).not.toBeInTheDocument()
    expect(taskForm()).toBeInTheDocument()
    expect(taskRow('Original')).toBeInTheDocument()
    expect(screen.queryByText('Alterado')).not.toBeInTheDocument()
  })

  it('Esc with no dialog and no edit clears the search, from inside or outside the field', async () => {
    const { user } = await renderApp()
    await user.type(searchField(), 'relatório')
    await user.keyboard('{Escape}')
    expect(searchField()).toHaveValue('')

    await user.type(searchField(), 'outra')
    searchField().blur()
    await user.keyboard('{Escape}')
    expect(searchField()).toHaveValue('')
  })

  it('Esc cascades one step at a time: edit first, then the search', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Cascata' })
    await user.type(searchField(), 'Cas')
    await user.click(rowButton(taskRow('Cascata'), 'Editar'))

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('form', { name: /editar tarefa/i })).not.toBeInTheDocument()
    expect(searchField()).toHaveValue('Cas')

    await user.keyboard('{Escape}')
    expect(searchField()).toHaveValue('')
  })

  it('Esc with the dialog open only closes the dialog and returns focus to its trigger', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Excluir depois' })
    await user.type(searchField(), 'Excluir')
    await user.click(rowButton(taskRow('Excluir depois'), 'Editar'))
    await user.click(rowButton(taskRow('Excluir depois'), 'Excluir'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(rowButton(taskRow('Excluir depois'), 'Excluir')).toHaveFocus()
    // The cascade stopped at the dialog: the edit and the search are untouched.
    expect(screen.getByRole('form', { name: /editar tarefa/i })).toBeInTheDocument()
    expect(searchField()).toHaveValue('Excluir')
  })

  it('N and / do nothing while the confirmation dialog is open', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Modal' })
    await user.click(rowButton(taskRow('Modal'), 'Excluir'))
    const dialog = screen.getByRole('dialog')
    const confirm = within(dialog).getByRole('button', { name: /^excluir$/i })
    expect(confirm).toHaveFocus()

    await user.keyboard('n/')
    expect(confirm).toHaveFocus()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('N and / never break out of the import confirmation dialog either', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Antes do import' })
    await user.upload(
      screen.getByLabelText(/^importar tarefas$/i),
      new File([JSON.stringify({ version: 1, tasks: [] })], 'backup.json', {
        type: 'application/json',
      }),
    )
    const dialog = await screen.findByRole('dialog', { name: /importar tarefas/i })
    const replace = within(dialog).getByRole('button', { name: /substituir lista/i })
    expect(replace).toHaveFocus()

    await user.keyboard('n')
    expect(replace).toHaveFocus()
    await user.keyboard('/')
    expect(replace).toHaveFocus()
    expect(screen.getByRole('dialog', { name: /importar tarefas/i })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(taskRow('Antes do import')).toBeInTheDocument()
  })

  it('while any modal dialog is open, Esc from behind it never runs the cascade', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Atrás do modal' })
    await user.type(searchField(), 'Atrás')
    await user.click(rowButton(taskRow('Atrás do modal'), 'Editar'))
    await user.upload(
      screen.getByLabelText(/^importar tarefas$/i),
      new File([JSON.stringify({ version: 1, tasks: [] })], 'backup.json', {
        type: 'application/json',
      }),
    )
    await screen.findByRole('dialog', { name: /importar tarefas/i })
    // Focus forced behind the modal (e.g. by a script or assistive tech).
    searchField().focus()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('form', { name: /editar tarefa/i })).toBeInTheDocument()
    expect(searchField()).toHaveValue('Atrás')
  })

  it('lists the shortcuts visibly, in a labelled region a screen reader can reach', async () => {
    await renderApp()
    const help = screen.getByRole('region', { name: /atalhos de teclado/i })
    const items = within(help).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(help).toHaveTextContent(/N.*título/i)
    expect(help).toHaveTextContent(/\/.*pesquisa/i)
    expect(help).toHaveTextContent(/Esc.*fecha/i)
  })

  it('announces the shortcut on the two fields it targets', async () => {
    await renderApp()
    expect(titleField()).toHaveAttribute('aria-keyshortcuts', 'N')
    expect(searchField()).toHaveAttribute('aria-keyshortcuts', '/')
  })
})
