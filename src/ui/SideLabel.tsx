import type { SideChoice } from '../state/settings.ts'
import './side-label.css'

const Kings = ({ pieces }: { pieces: readonly ('wk' | 'bk')[] }) => (
  <span className="side-kings" aria-hidden="true">
    {pieces.map((piece) => (
      <i key={piece} className="pc-still" data-p={piece} />
    ))}
  </span>
)

const label = (text: string, pieces: readonly ('wk' | 'bk')[]) => (
  <span className="side-label">
    <Kings pieces={pieces} />
    {text}
  </span>
)

/** White, random or black, each with the king you would play. */
export const SIDE_LABELS: readonly { value: SideChoice; label: ReturnType<typeof label> }[] = [
  { value: 'white', label: label('White', ['wk']) },
  { value: 'random', label: label('Random', ['wk', 'bk']) },
  { value: 'black', label: label('Black', ['bk']) },
]
