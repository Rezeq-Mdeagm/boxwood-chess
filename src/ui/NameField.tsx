import { useId, useState } from 'react'
import { NAME_LIMIT, cleanName, useIdentity } from '../online/identity.ts'
import { useSettings } from '../state/settings.ts'

/** The name other players see. It is optional: without one, the player is a guest with a number. */
export const NameField = ({ note }: { note?: string }) => {
  const saved = useSettings((state) => state.name)
  const me = useIdentity((state) => state.me)
  const [text, setText] = useState(saved)
  const id = useId()
  return (
    <div className="name-field">
      <label htmlFor={id}>Your name</label>
      <input
        id={id}
        className="text-input"
        value={text}
        maxLength={NAME_LIMIT}
        placeholder={me?.name ?? 'Guest'}
        autoComplete="nickname"
        enterKeyHint="done"
        aria-describedby={note ? `${id}-note` : undefined}
        onChange={(event) => {
          setText(event.target.value)
          useSettings.getState().set({ name: cleanName(event.target.value) })
        }}
        onBlur={() => setText(cleanName(text))}
      />
      {note && (
        <small id={`${id}-note`} className="muted">
          {note}
        </small>
      )}
    </div>
  )
}
