import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from './controls.tsx'

/** A box for typing moves such as Nf3. `onMove` returns a message when it can't use the text. */
export const TypeMove = ({
  open = false,
  disabled,
  onMove,
}: {
  open?: boolean
  disabled: boolean
  onMove: (text: string) => string | null
}) => {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  useEffect(() => {
    if (open) input.current?.focus()
  }, [open])
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const message = onMove(text)
    setProblem(message ?? '')
    if (!message) setText('')
  }
  return (
    <form className="type-move" data-open={open || undefined} onSubmit={submit}>
      <label className="visually-hidden" htmlFor={id}>
        Type a move
      </label>
      <input
        ref={input}
        id={id}
        className="text-input"
        value={text}
        placeholder="Type a move, such as Nf3"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="go"
        // Stay focusable while the other side moves, so a keyboard player never loses their place.
        aria-disabled={disabled}
        readOnly={disabled}
        aria-invalid={Boolean(problem)}
        aria-describedby={`${id}-problem`}
        onChange={(event) => {
          setText(event.target.value)
          setProblem('')
        }}
      />
      <Button type="submit" disabled={disabled}>
        Play
      </Button>
      <span id={`${id}-problem`} role="alert" className={problem ? 'type-problem' : 'visually-hidden'}>
        {problem}
      </span>
    </form>
  )
}
