import { create } from 'zustand'
import { FUNCTIONS, hasServer } from './client.ts'

/** Whether the game server answers. Free servers can be paused, so it is worth asking before offering a game. */
export const useServer = create<{ state: 'unknown' | 'up' | 'down'; checking: boolean }>(() => ({
  state: hasServer ? 'unknown' : 'down',
  checking: false,
}))

export const checkServer = async (): Promise<void> => {
  if (!hasServer || useServer.getState().checking) return
  useServer.setState({ checking: true })
  let up = false
  try {
    up = (await fetch(`${FUNCTIONS}/play`, { method: 'OPTIONS', signal: AbortSignal.timeout(8000) })).ok
  } catch {
    // No answer at all: the project is paused, or there is no internet.
  }
  useServer.setState({ state: up ? 'up' : 'down', checking: false })
}
