import type { TrophyGroup } from './trophies.ts'
import { logDay } from './today.ts'
import type { DayLog } from './today.ts'

/** Tells the progress pages that something was finished. The trophies load only when they are needed. */
export const noticeProgress = (group: TrophyGroup, log: keyof DayLog | null = null, wait?: number): void => {
  if (log) logDay(log)
  if (typeof window === 'undefined') return
  if (group === 'games' && log === 'games') import('../review/queue.ts').then((queue) => queue.reviewLatest()).catch(() => {})
  import('./trophy-store.ts').then(
    (trophies) => trophies.checkTrophies(group, wait),
    // Offline before this part was saved. The profile page catches up later.
    () => {},
  )
}
