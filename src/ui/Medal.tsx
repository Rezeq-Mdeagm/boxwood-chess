import './medal.css'

/** A round brass plate with a number on it. */
export const Medal = ({ value, label, size }: { value: number | string; label?: string; size?: 'large' }) => (
  <span className="medal" data-size={size} data-long={String(value).length > 3 || String(value).endsWith('%') || undefined}>
    <b>{value}</b>
    {label && <small>{label}</small>}
  </span>
)
