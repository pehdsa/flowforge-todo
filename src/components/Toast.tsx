import { useEffect } from 'react'

export interface Notice {
  kind: 'info' | 'warning' | 'error'
  message: string
}

interface ToastProps {
  notice: Notice
  onDismiss: () => void
  /** Errors and warnings stay until dismissed; an info note clears itself. */
  autoDismissMs?: number
}

export const Toast = ({ notice, onDismiss, autoDismissMs = 4000 }: ToastProps) => {
  useEffect(() => {
    if (notice.kind !== 'info') return
    const handle = window.setTimeout(onDismiss, autoDismissMs)
    return () => window.clearTimeout(handle)
  }, [notice, onDismiss, autoDismissMs])

  return (
    <div
      className={`toast toast-${notice.kind}`}
      role={notice.kind === 'error' ? 'alert' : 'status'}
      aria-live={notice.kind === 'error' ? 'assertive' : 'polite'}
    >
      <span>{notice.message}</span>
      <button type="button" className="toast-close" onClick={onDismiss} aria-label="Fechar aviso">
        ×
      </button>
    </div>
  )
}
