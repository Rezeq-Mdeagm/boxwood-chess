import { MARKS } from './marks.ts'
import type { MarkKind } from './marks.ts'
import './move-mark.css'

/** An enamel pin with a brass rim. Its size follows the text around it. */
export const Pin = ({ color, text, path, name }: { color: string; text?: string; path?: string; name?: string }) => (
  <span className="pin" style={{ ['--enamel' as string]: color }} {...(name ? { role: 'img', 'aria-label': name } : { 'aria-hidden': true })}>
    {path ? (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={path} fill="currentColor" fillRule="evenodd" />
      </svg>
    ) : (
      <b aria-hidden="true">{text}</b>
    )}
  </span>
)

/** How good a move was, as a pin. */
export const MoveMark = ({ kind, named = false }: { kind: MarkKind; named?: boolean }) => {
  const { name, color, text, path } = MARKS[kind]
  return <Pin color={color} {...(text ? { text } : {})} {...(path ? { path } : {})} {...(named ? { name } : {})} />
}
