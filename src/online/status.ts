import { create } from 'zustand'
import { FUNCTIONS, hasServer } from './client.ts'

/** Whether the game server answers. Free servers can be paused, so it is worth asking before offering a game. */
export const useServer = create<{ state: 'unknown' | 'up' | 'down' }>(() => ({ state: hasServer ? 'unknown' : 'down' }))

export const checkServer = async (): Promise<void> => {
  if (!hasServer) return
  try {
    const answer = await fetch(`${FUNCTIONS}/play`, { method: 'OPTIONS', signal: AbortSignal.timeout(8000) })
    useServer.setState({ state: answer.ok ? 'up' : 'down' })
  } catch {
    useServer.setState({ state: 'down' })
  }
}
