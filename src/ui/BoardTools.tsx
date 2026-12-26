import { SwitchCamera } from 'lucide-react'
import { BoardIcon } from '../menu/icons.tsx'
import { loadBoard3D } from '../board/PlayBoard.tsx'
import { navigate } from '../router.tsx'
import { useSettings } from '../state/settings.ts'
import { setViewpoint, useViewpoint } from '../state/viewpoint.ts'
import { IconButton } from './controls.tsx'

/** How the board is seen: flat or in 3D, from which side, and in which colors. */
export const BoardTools = ({ palette = true }: { palette?: boolean }) => {
  const view3d = useSettings((state) => state.view3d)
  const from = useViewpoint((state) => state.from)
  return (
    <>
      {view3d && (
        <IconButton
          label={from === 'side' ? 'Look from above' : 'Look from your side'}
          onClick={() => setViewpoint(from === 'side' ? 'top' : 'side')}
        >
          <SwitchCamera aria-hidden="true" />
        </IconButton>
      )}
      <button
        type="button"
        className="icon-btn icon-text"
        aria-label={view3d ? 'Show the flat board' : 'Show the 3D board'}
        title={view3d ? 'Flat board' : '3D board'}
        onPointerEnter={() => {
          if (!view3d) void loadBoard3D()
        }}
        onClick={() => {
          setViewpoint('side')
          useSettings.getState().set({ view3d: !view3d })
        }}
      >
        <span aria-hidden="true">{view3d ? '2D' : '3D'}</span>
      </button>
      {palette && (
        <IconButton label="Board and pieces" onClick={() => navigate('/board')}>
          <BoardIcon />
        </IconButton>
      )}
    </>
  )
}
