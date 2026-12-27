import { create } from 'zustand'

/** Messages for screen readers. The counter makes repeated messages read out again. */
export const useAnnouncement = create<{ text: string; count: number }>(() => ({ text: '', count: 0 }))

export const announce = (text: string): void => {
  useAnnouncement.setState((state) => ({ text, count: state.count + 1 }))
}

interface Toast {
  id: number
  text: string
}

export const useToasts = create<{ toast: Toast | null }>(() => ({ toast: null }))

let timer = 0
export const showToast = (text: string): void => {
  const toast = { id: Date.now(), text }
  useToasts.setState({ toast })
  announce(text)
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    if (useToasts.getState().toast?.id === toast.id) useToasts.setState({ toast: null })
  }, 3600)
}

const NOTE = 'boxwood.note'

/** Leaves a message for right after the next reload. */
export const leaveNote = (text: string): void => {
  try {
    sessionStorage.setItem(NOTE, text)
  } catch {
    // It was only a message.
  }
}

export const readNote = (): void => {
  try {
    const text = sessionStorage.getItem(NOTE)
    sessionStorage.removeItem(NOTE)
    if (text) showToast(text)
  } catch {
    // It was only a message.
  }
}
