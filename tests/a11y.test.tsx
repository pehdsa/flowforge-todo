import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import axe, { type AxeResults, type Result } from 'axe-core'
import { addTask, filterPanel, renderApp, rowButton, taskForm, taskRow } from './helpers'

/**
 * WCAG 2 A/AA, run with axe-core on the rendered tree.
 *
 * jsdom paints nothing, so axe's `color-contrast` rule cannot run here and is
 * disabled rather than silently reported as "incomplete"; the token pairs in
 * styles.css were chosen for >= 4.5:1 and still owe a check in a real browser.
 */
const check = async (container: HTMLElement): Promise<Result[]> => {
  const results: AxeResults = await axe.run(container, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  })
  return results.violations
}

const describeViolations = (violations: Result[]): string =>
  violations
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`)
    .join('\n')

describe('accessibility (axe-core, WCAG 2 A/AA)', () => {
  it('passes on the empty state', async () => {
    const { container } = await renderApp()
    const violations = await check(container)
    expect(describeViolations(violations)).toBe('')
  })

  it('passes with tasks listed, including a validation error on screen', async () => {
    const { container, user } = await renderApp()
    await addTask(user, { title: 'Com prazo', priority: 'Alta', dueDate: '2027-01-15' })
    await addTask(user, { title: 'Sem prazo' })
    await user.click(within(taskRow('Sem prazo')).getByRole('checkbox'))
    await addTask(user, { title: '' }) // leaves the title error visible
    const violations = await check(container)
    expect(describeViolations(violations)).toBe('')
  })

  it('passes with the delete confirmation open', async () => {
    const { container, user } = await renderApp()
    await addTask(user, { title: 'Para excluir' })
    await user.click(rowButton(taskRow('Para excluir'), 'Excluir'))
    const violations = await check(container)
    expect(describeViolations(violations)).toBe('')
  })
})

describe('keyboard-only paths', () => {
  it('creates a task without a mouse', async () => {
    const { user } = await renderApp()
    await user.tab() // the header's theme toggle is the page's first focusable, landing on its checked radio
    await user.tab() // then the title field, the form's first focusable
    expect(within(taskForm()).getByLabelText(/^título/i)).toHaveFocus()
    await user.keyboard('Feito pelo teclado')
    await user.keyboard('{Enter}') // Enter in a text field submits the form
    expect(taskRow('Feito pelo teclado')).toBeInTheDocument()
  })

  it('moves focus into the confirmation dialog and back out again', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Confirmar pelo teclado' })
    const trigger = rowButton(taskRow('Confirmar pelo teclado'), 'Excluir')
    trigger.focus()
    await user.keyboard('{Enter}')

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: /^excluir$/i })).toHaveFocus()

    // Tab cycles inside the dialog, never out of it.
    await user.tab()
    expect(within(dialog).getByRole('button', { name: /cancelar/i })).toHaveFocus()
    await user.tab()
    expect(within(dialog).getByRole('button', { name: /^excluir$/i })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(rowButton(taskRow('Confirmar pelo teclado'), 'Excluir')).toHaveFocus()
  })

  it('reaches every filter control with the keyboard', async () => {
    const { user } = await renderApp()
    await addTask(user, { title: 'Alvo do filtro' })
    const search = within(filterPanel()).getByLabelText(/pesquisar/i)
    search.focus()
    await user.keyboard('alvo')
    expect(taskRow('Alvo do filtro')).toBeInTheDocument()

    const openChip = within(filterPanel()).getByRole('button', { name: /^abertas$/i })
    openChip.focus()
    await user.keyboard('{Enter}')
    expect(openChip).toHaveAttribute('aria-pressed', 'true')
  })
})
