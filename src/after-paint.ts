/** Runs something once the next picture is on the screen, or a moment later if the page isn't being drawn. */
export const afterPaint = (action: () => void): void => {
  let waiting = true
  const run = () => {
    if (!waiting) return
    waiting = false
    action()
  }
  requestAnimationFrame(() => setTimeout(run))
  setTimeout(run, 100)
}
