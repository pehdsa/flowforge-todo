import { useEffect, useState } from 'react'

export interface Notice {
  kind: 'info' | 'warning' | 'error' | 'undo'
  message: string
}

export const UNDO_WINDOW_MS = 10_000

interface ToastProps {
  notice: Notice
  onDismiss: () => void
  /** Errors and warnings stay until dismissed; an info note clears itself. */
  autoDismissMs?: number
  /** An undo notice: the button, and what happens when the window runs out. */
  onUndo?: () => void
  onExpire?: () => void
  undoWindowMs?: number
}

export const Toast = ({
  notice,
  onDismiss,
  autoDismissMs = 4000,
  onUndo,
  onExpire,
  undoWindowMs = UNDO_WINDOW_MS,
}: ToastProps) => {
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(undoWindowMs / 1000))

  useEffect(() => {
    // An undo notice owns its own, longer clock; it must never use the 4 s one.
    if (notice.kind !== 'info') return
    const handle = window.setTimeout(onDismiss, autoDismissMs)
    return () => window.clearTimeout(handle)
  }, [notice, onDismiss, autoDismissMs])

  useEffect(() => {
    if (notice.kind !== 'undo') return
    const deadline = Date.now() + undoWindowMs
    setSecondsLeft(Math.ceil(undoWindowMs / 1000))
    const tick = window.setInterval(() => {
      setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)))
    }, 250)
    const expire = window.setTimeout(() => (onExpire ?? onDismiss)(), undoWindowMs)
    return () => {
      window.clearInterval(tick)
      window.clearTimeout(expire)
    }
  }, [notice, onExpire, onDismiss, undoWindowMs])

  const isUndo = notice.kind === 'undo' && onUndo !== undefined

  return (
    <div
      className={`toast toast-${notice.kind}`}
      role={notice.kind === 'error' ? 'alert' : 'status'}
      aria-live={notice.kind === 'error' ? 'assertive' : 'polite'}
    >
      <span>{notice.message}</span>
      {isUndo && (
        <>
          <button type="button" className="toast-action" onClick={onUndo}>
            Desfazer
          </button>
          <span className="toast-countdown" aria-hidden="true">
            {secondsLeft} s
          </span>
        </>
      )}
      <button type="button" className="toast-close" onClick={onDismiss} aria-label="Fechar aviso">
        ×
      </button>
    </div>
  )
}
