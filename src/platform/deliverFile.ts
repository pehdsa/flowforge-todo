/**
 * Hands a text file to the browser as a download. Kept this thin on purpose:
 * jsdom has no createObjectURL, so tests mock this one function and the real
 * delivery is proven in a real browser (verify:browser).
 */
export const deliverFile = (name: string, text: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
