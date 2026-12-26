import type { Color } from '../core/index.ts'

/** Two kings facing each other across a rank. The far square stays empty until there is an opponent. */
export const Versus = ({ mine, theirs }: { mine: Color; theirs: Color | null }) => (
  <div className="versus" aria-hidden="true">
    <span>
      <i className="pc-still" data-p={`${mine}k`} />
    </span>
    <span />
    <span />
    <span>{theirs && <i className="pc-still" data-p={`${theirs}k`} />}</span>
  </div>
)
