import { MARKS } from './marks.ts'
import type { MarkKind } from './marks.ts'
import './move-mark.css'

/** An enamel pin with a brass rim. Its size follows the text around it. */
export const MoveMark = ({ kind, named = false }: { kind: MarkKind; named?: boolean }) => {
  const { name, color, text, path } = MARKS[kind]
  return (
    <span className="mark" style={{ ['--enamel' as string]: color }} {...(named ? { role: 'img', 'aria-label': name } : { 'aria-hidden': true })}>
      {path ? (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={path} fill="currentColor" fillRule="evenodd" />
        </svg>
      ) : (
        <b aria-hidden="true">{text}</b>
      )}
    </span>
  )
}
