/**
 * Hands a text file to the browser as a download. Kept this thin on purpose:
 * jsdom has no createObjectURL, so tests mock this one function and the real
 * delivery is proven in a real browser (verify:browser).
 *
 * The object URL is revoked later, not right after click(): outside Chromium the
 * download can start after click() returns, and a revoked URL cancels it.
 */
export const REVOKE_DELAY_MS = 1000

export const deliverFile = (name: string, text: string, type = 'application/json'): void => {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
}
