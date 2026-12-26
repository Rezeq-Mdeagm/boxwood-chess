import type { Color } from '../core/index.ts'

const FIGURE: Record<Color, string> = { w: '/menu/king-w.webp', b: '/menu/king-b.webp' }

/** Two kings facing each other. The far one stays in the dark until there is an opponent. */
export const Versus = ({ mine, theirs }: { mine: Color; theirs: Color | null }) => (
  <div className="versus" aria-hidden="true">
    <span>
      <img src={FIGURE[mine]} alt="" draggable={false} />
    </span>
    <b>vs</b>
    <span data-empty={theirs ? undefined : ''}>
      <img src={FIGURE[theirs ?? (mine === 'w' ? 'b' : 'w')]} alt="" draggable={false} />
    </span>
  </div>
)
