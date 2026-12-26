import './stars.css'

const STAR = 'M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3l-5.3-5 7.2-.9z'

/** Up to three brass stars. */
export const Stars = ({ value, size }: { value: number; size?: 'large' }) => (
  <span className="stars" data-size={size} role="img" aria-label={`${value} of 3 stars`}>
    {[1, 2, 3].map((star) => (
      <svg key={star} viewBox="0 0 24 24" data-lit={star <= value || undefined} aria-hidden="true">
        <path d={STAR} />
      </svg>
    ))}
  </span>
)
