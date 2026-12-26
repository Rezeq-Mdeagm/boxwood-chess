import { useSyncExternalStore } from 'react'
import type { AnchorHTMLAttributes, MouseEvent } from 'react'

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())
if (typeof window !== 'undefined') window.addEventListener('popstate', emit)

export const navigate = (to: string, { replace = false } = {}): void => {
  if (to === location.pathname + location.search) return
  history[replace ? 'replaceState' : 'pushState']({ inApp: true }, '', to)
  window.scrollTo(0, 0)
  emit()
}

/** Goes back inside the app, or to `fallback` when the app was opened on this page. */
export const goBack = (fallback = '/'): void => {
  if ((history.state as { inApp?: boolean } | null)?.inApp) history.back()
  else navigate(fallback, { replace: true })
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const usePath = (): string => useSyncExternalStore(subscribe, () => location.pathname)
export const useQuery = (): string => useSyncExternalStore(subscribe, () => location.search)

export const Link = ({ to, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) => (
  <a
    {...rest}
    href={to}
    onClick={(event: MouseEvent<HTMLAnchorElement>) => {
      onClick?.(event)
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      navigate(to)
    }}
  />
)
