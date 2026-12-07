import { describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { App } from '../src/App'
import { memoryStorage, renderApp, TODAY } from './helpers'
import { setPrefersDark } from './setup'

const option = (label: 'Sistema' | 'Claro' | 'Escuro'): HTMLElement =>
  screen.getByRole('radio', { name: new RegExp(`^${label}$`, 'i') })

describe('theme', () => {
  it('applies the dark tokens when Escuro is chosen, even with the system on light', async () => {
    setPrefersDark(false)
    const { user } = await renderApp()
    await user.click(option('Escuro'))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
  })

  it('applies the light tokens when Claro is chosen, even with the system on dark', async () => {
    setPrefersDark(true)
    const { user } = await renderApp()
    await user.click(option('Claro'))
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(document.documentElement.style.colorScheme).toBe('light')
  })

  it('keeps the choice across a remount', async () => {
    const storage = memoryStorage()
    const first = await renderApp(storage)
    await first.user.click(option('Escuro'))

    cleanup() // a reload is a fresh mount reading the same store
    render(<App today={TODAY} storage={storage} />)
    expect(option('Escuro')).toBeChecked()
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('in Sistema, a live OS change flips the theme without a reload', async () => {
    setPrefersDark(false)
    await renderApp()
    expect(option('Sistema')).toBeChecked()
    expect(document.documentElement.getAttribute('data-theme')).toBe('system')
    expect(document.documentElement.style.colorScheme).toBe('light')

    act(() => setPrefersDark(true))
    expect(document.documentElement.getAttribute('data-theme')).toBe('system')
    expect(document.documentElement.style.colorScheme).toBe('dark')
  })

  it('a blocked store keeps the theme working for the session, without an error state', async () => {
    const base = memoryStorage()
    const broken: Storage = {
      ...base,
      getItem: (key) => base.getItem(key),
      setItem: () => {
        throw new DOMException('blocked', 'SecurityError')
      },
    }
    const { user } = await renderApp(broken)
    await user.click(option('Escuro'))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(option('Escuro')).toBeChecked()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('the control is operable by keyboard: Tab enters it, arrows move the choice', async () => {
    const { user } = await renderApp()
    expect(option('Sistema')).toBeChecked()

    await user.tab() // native radio grouping: Tab lands on the single checked radio
    expect(option('Sistema')).toHaveFocus()

    await user.keyboard('{ArrowRight}')
    expect(option('Claro')).toHaveFocus()
    expect(option('Claro')).toBeChecked()
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')

    await user.keyboard('{ArrowRight}')
    expect(option('Escuro')).toHaveFocus()
    expect(option('Escuro')).toBeChecked()
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('a blocked localStorage property itself does not crash the render (not just a blocked method)', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage')
    expect(original).toBeDefined()
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('blocked', 'SecurityError')
      },
    })
    try {
      render(<App today={TODAY} />)
      expect(await screen.findByRole('radiogroup', { name: /tema/i })).toBeInTheDocument()
      expect(document.documentElement.getAttribute('data-theme')).toBe('system')
    } finally {
      if (original !== undefined) Object.defineProperty(window, 'localStorage', original)
    }
  })
})
