import { Component, Suspense, lazy, useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { showToast } from '../state/announce.ts'
import { useSettings } from '../state/settings.ts'
import { Board } from './Board.tsx'
import type { BoardProps } from './types.ts'

export const loadBoard3D = () => import('../board3d/Board3D.tsx').then((module) => ({ default: module.Board3D }))
const Board3D = lazy(loadBoard3D)

/** Goes back to the flat board if a device can't draw in 3D, or loses its graphics midway. */
class Fallback extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch() {
    this.props.onFail()
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}

const giveUp = () => {
  useSettings.getState().set({ view3d: false })
  showToast("The 3D board can't open here right now")
}

/** The board in the player's chosen view. The flat board stays up until the 3D one is ready, so the game never pauses. */
export const PlayBoard = (props: BoardProps) => {
  const view3d = useSettings((state) => state.view3d)
  const [ready, setReady] = useState(false)
  const onReady = useCallback(() => setReady(true), [])
  if (!view3d) {
    if (ready) setReady(false)
    return <Board {...props} />
  }
  return (
    <div className="play-board">
      {!ready && <Board {...props} />}
      <Fallback onFail={giveUp}>
        <Suspense fallback={null}>
          <Board3D {...props} onReady={onReady} />
        </Suspense>
      </Fallback>
    </div>
  )
}
