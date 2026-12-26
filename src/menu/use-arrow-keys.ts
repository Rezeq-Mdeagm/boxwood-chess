import { useEffect } from 'react'
import type { RefObject } from 'react'

const STEP: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }

/** Walks through a menu with the arrow keys, the way games do. Tab keeps working too. */
export const useArrowKeys = (menu: RefObject<HTMLElement | null>): void => {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const step = STEP[event.key]
      if (!step || !menu.current || event.altKey || event.ctrlKey || event.metaKey) return
      const items = [...menu.current.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)')]
      if (!items.length) return
      event.preventDefault()
      const at = items.indexOf(document.activeElement as HTMLElement)
      const next = at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length
      items[next]?.focus()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [menu])
}
