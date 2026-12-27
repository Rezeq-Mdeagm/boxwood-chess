import { useEffect, useId, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import { BackIcon, CloseIcon } from '../menu/icons.tsx'
import { goBack } from '../router.tsx'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: 'primary' | 'quiet' | 'danger' | undefined
  size?: 'large'
  wide?: boolean
}

export const Button = ({ kind, size, wide, className = '', ...rest }: ButtonProps) => (
  <button
    type="button"
    {...rest}
    className={`btn ${className}`}
    data-kind={kind}
    data-size={size}
    data-wide={wide || undefined}
  />
)

/** A round token with a picture on it. In lists, `bare` leaves out the token. */
export const IconButton = ({
  label,
  bare,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; bare?: boolean }) => (
  <button
    type="button"
    {...rest}
    className={`icon-btn ${rest.className ?? ''}`}
    aria-label={label}
    title={label}
    data-bare={bare || undefined}
  >
    {children}
  </button>
)

/** A walnut box with brass corners. Everything there is to read or choose on a menu sits in one. */
export const Box = ({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) => <div {...rest} className={`box ${className}`} />

/** Asks for a second tap before doing something that can't be undone. */
export const ConfirmButton = ({
  confirm,
  onConfirm,
  children,
}: {
  confirm: string
  onConfirm: () => void
  children: ReactNode
}) => {
  const [asked, setAsked] = useState(false)
  useEffect(() => {
    if (!asked) return
    const timer = setTimeout(() => setAsked(false), 4000)
    return () => clearTimeout(timer)
  }, [asked])
  return (
    <Button kind={asked ? 'danger' : 'quiet'} onClick={() => (asked ? onConfirm() : setAsked(true))} aria-live="polite">
      {asked ? confirm : children}
    </Button>
  )
}

export interface Option<T extends string | number> {
  value: T
  label: ReactNode
}

export const Choices = <T extends string | number>({
  legend,
  options,
  value,
  onChange,
  minWidth,
  hideLegend,
}: {
  legend: string
  options: readonly Option<T>[]
  value: T
  onChange: (value: T) => void
  minWidth?: number
  hideLegend?: boolean
}) => {
  const name = useId()
  return (
    <fieldset className="field">
      <legend className={hideLegend ? 'visually-hidden' : undefined}>{legend}</legend>
      <div className="choices" style={minWidth ? { ['--choice' as string]: `${minWidth}px` } : undefined}>
        {options.map((option) => (
          <label className="choice" key={option.value}>
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export const Switch = ({
  label,
  note,
  checked,
  onChange,
}: {
  label: string
  note?: string
  checked: boolean
  onChange: (checked: boolean) => void
}) => (
  <label className="switch">
    <span>
      <strong>{label}</strong>
      {note && <small className="muted">{note}</small>}
    </span>
    <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
  </label>
)

/** A brass knob in a groove. The groove fills up to the knob. */
export const Slider = ({ min, max, value, ...rest }: InputHTMLAttributes<HTMLInputElement> & { min: number; max: number; value: number }) => {
  // The knob is 32px wide and stays inside the groove, so its middle never reaches either end.
  const share = (value - min) / (max - min)
  return (
    <input
      {...rest}
      type="range"
      min={min}
      max={max}
      value={value}
      style={{ ['--at' as string]: `calc(16px + (100% - 32px) * ${share.toFixed(4)})` }}
    />
  )
}

/** A panel over the page. The browser's own dialog element handles focus and the Escape key. */
export const Sheet = ({
  title,
  open,
  onClose,
  children,
  className = '',
}: {
  title: string
  open: boolean
  onClose: () => void
  children: ReactNode
  className?: string
}) => {
  const dialog = useRef<HTMLDialogElement>(null)
  const opened = useRef(0)
  const heading = useId()
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) {
      element.showModal()
      opened.current = performance.now()
    }
    if (!open && element.open) element.close()
  }, [open])
  if (!open) return null
  return (
    <dialog
      ref={dialog}
      className={`sheet box ${className}`}
      aria-labelledby={heading}
      onClose={onClose}
      onClickCapture={(event) => {
        // The second half of a double tap on the button that opened this would press whatever is now under the finger.
        const age = performance.now() - opened.current
        if (event.detail > 0 && age < (event.detail > 1 ? 500 : 200)) {
          event.stopPropagation()
          event.preventDefault()
        }
      }}
      onClick={(event) => {
        // A click on the dialog itself is a click on the backdrop.
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="sheet-head">
        <h2 id={heading}>{title}</h2>
        <IconButton label="Close" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </div>
      <div className="sheet-body">{children}</div>
    </dialog>
  )
}

export const PageHead = ({ title, back = '/', children }: { title: string; back?: string; children?: ReactNode }) => {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    // Move focus to the new page's title, so keyboard and screen reader users start at the top.
    heading.current?.focus({ preventScroll: true })
    document.title = `${title} | Boxwood chess`
    return () => {
      document.title = 'Boxwood chess'
    }
  }, [title])
  return (
    <header className="page-head">
      <IconButton label="Back" onClick={() => goBack(back)}>
        <BackIcon />
      </IconButton>
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      {children && <div className="page-tools">{children}</div>}
    </header>
  )
}
