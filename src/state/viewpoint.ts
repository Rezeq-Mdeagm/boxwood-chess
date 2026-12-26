import { create } from 'zustand'

/** Where the 3D camera is: at the player's side, straight above, or wherever the player has turned it. */
export type Viewpoint = 'side' | 'top' | 'free'

export const useViewpoint = create<{ from: Viewpoint }>(() => ({ from: 'side' }))
export const setViewpoint = (from: Viewpoint): void => {
  if (useViewpoint.getState().from !== from) useViewpoint.setState({ from })
}
