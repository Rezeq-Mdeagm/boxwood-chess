import { useEffect } from 'react'

/** Arrow keys step through the moves, unless they are moving around the board or inside a text box. */
export const useBoardKeys = (ply: number, atLive: boolean, view: (ply: number | null) => void): void => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, select, dialog, [role="grid"]')) return
      if (event.key === 'ArrowLeft') view(ply - 1)
      else if (event.key === 'ArrowRight') view(ply + 1)
      else if (event.key === 'ArrowUp' || event.key === 'Home') view(0)
      else if (event.key === 'ArrowDown' || event.key === 'End') view(null)
      else if (/^[a-hNBRQKO]$/.test(event.key) && atLive) {
        // Start typing a move from anywhere on the page.
        const box = document.querySelector<HTMLInputElement>('.type-move input')
        if (!box || !box.offsetParent) return
        box.focus()
        return
      } else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ply, atLive, view])
}
