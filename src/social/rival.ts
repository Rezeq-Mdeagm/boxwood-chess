import type { Card, Relation } from './api.ts'
import { useSocial } from './social-store.ts'

/** What is known about the other player of an online game: a friend, or someone with an account met before. Null for guests. */
export const useRival = (id: string | null): { card: Card; relation: Relation } | null => {
  const friend = useSocial((state) => (id && state.data?.friends.find((who) => who.id === id)) || null)
  const met = useSocial((state) => (id && state.data?.rivals.find((who) => who.id === id)) || null)
  return friend ? { card: friend, relation: 'friends' } : met ? { card: met, relation: met.relation } : null
}
