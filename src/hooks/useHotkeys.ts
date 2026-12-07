import { useEffect, useRef } from 'react'

/** The keys the app answers to. Letters are matched case-insensitively. */
export type Hotkey = 'n' | '/' | 'Escape'

/** A handler returns true when it acted; only then is the browser default suppressed. */
export type HotkeyHandlers = Partial<Record<Hotkey, () => boolean>>

/** Input types that do not take typed text, so a shortcut there steals nothing. */
const NON_TEXT_INPUTS = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
])

/**
 * True when the target is a place where a key press writes text: a text-like
 * input, a textarea, a select (type-ahead) or anything content-editable.
 */
export const isTextEntry = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  if (target instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(target.type)
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  if (target.isContentEditable) return true
  return target.closest('[contenteditable]:not([contenteditable="false"])') !== null
}

/**
 * True while any modal dialog is on screen, whichever component owns it. The
 * dialog owns the keyboard then (its own Escape closes it), so no global
 * shortcut may move focus behind it or run the Escape cascade.
 */
export const isModalOpen = (): boolean =>
  document.querySelector('[role="dialog"][aria-modal="true"]') !== null

const toHotkey = (key: string): Hotkey | null => {
  if (key === 'Escape') return 'Escape'
  if (key === '/') return '/'
  if (key === 'n' || key === 'N') return 'n'
  return null
}

/**
 * One global keydown listener on the document. It never fires inside a text
 * field (except Escape), never with Ctrl/Cmd/Alt (the browser's shortcuts stay
 * the browser's), never while a modal dialog is open, and never for an event a
 * component already handled — the confirmation dialog stops its own Escape
 * before it reaches the document.
 */
export const useHotkeys = (handlers: HotkeyHandlers): void => {
  const latest = useRef(handlers)

  useEffect(() => {
    latest.current = handlers
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const hotkey = toHotkey(event.key)
      if (hotkey === null) return
      if (isModalOpen()) return
      if (hotkey !== 'Escape' && isTextEntry(event.target)) return
      const handler = latest.current[hotkey]
      if (handler !== undefined && handler()) event.preventDefault()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])
}
