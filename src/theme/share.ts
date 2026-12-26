import { DEFAULT_THEME, cleanTheme } from './theme.ts'
import type { Theme } from './theme.ts'

const toBase64Url = (text: string): string =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

const fromBase64Url = (text: string): string =>
  new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0)))

export const MAX_NAME = 40

/** Only what differs from the default goes in the link, which keeps it short. */
export const themeToCode = (name: string, theme: Theme): string => {
  const changes = Object.fromEntries(
    (Object.keys(DEFAULT_THEME) as (keyof Theme)[]).filter((key) => theme[key] !== DEFAULT_THEME[key]).map((key) => [key, theme[key]]),
  )
  return toBase64Url(JSON.stringify({ n: name.slice(0, MAX_NAME), ...changes }))
}

export const themeFromCode = (code: string): { name: string; theme: Theme } | null => {
  try {
    const data = JSON.parse(fromBase64Url(code)) as Record<string, unknown>
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null
    const name = typeof data['n'] === 'string' ? data['n'].replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : ''
    return { name: name || 'Shared theme', theme: cleanTheme({ ...DEFAULT_THEME, ...data }) }
  } catch {
    return null
  }
}

export const themeLink = (name: string, theme: Theme): string => `${location.origin}/board?theme=${themeToCode(name, theme)}`
