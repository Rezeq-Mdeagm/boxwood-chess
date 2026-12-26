import { readJson, removeKey, writeJson } from '../state/storage.ts'

const KEY = 'boxwood.online'

export interface Resume {
  code: string
  at: number
  /** The friend hasn't joined yet. */
  waiting: boolean
}

/** An online game this device can go back to. The home screen offers it. */
export const readResume = (): Resume | null => {
  const saved = readJson<Resume>(KEY)
  return saved && typeof saved.code === 'string' && Date.now() - saved.at < 86_400_000 ? saved : null
}

export const saveResume = (resume: Resume): boolean => writeJson(KEY, resume)

export const clearResume = (code: string): void => {
  if (readJson<Resume>(KEY)?.code === code) removeKey(KEY)
}
