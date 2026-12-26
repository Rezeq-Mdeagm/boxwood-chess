import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

/** "Family: Line, Branch" can lose its last part and still make sense. */
const shorter = (name: string): string[] => {
  const result = [name]
  let rest = name
  while (/[,:][^,:]*$/.test(rest)) {
    rest = rest.replace(/[,:][^,:]*$/, '')
    result.push(rest)
  }
  return result
}

/**
 * The title over a game. Opening names can be long, so it uses a second line when it needs one,
 * and drops the end of a name that wouldn't fit even then. Nothing is ever cut off in the middle.
 */
export const FitTitle = ({ title, note }: { title: string; note: ReactNode }) => {
  const heading = useRef<HTMLHeadingElement>(null)
  const [lines, setLines] = useState(1)
  useLayoutEffect(() => {
    const element = heading.current
    if (!element?.parentElement) return
    const fit = () => {
      for (const text of shorter(title)) {
        element.textContent = text
        const count = Math.round(element.scrollHeight / Number.parseFloat(getComputedStyle(element).lineHeight))
        setLines(count)
        if (count <= 2) return
      }
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element.parentElement)
    return () => observer.disconnect()
  }, [title])
  return (
    <div className="game-title" data-lines={lines}>
      <h1 ref={heading} aria-label={title} title={title} />
      <p>{note}</p>
    </div>
  )
}
