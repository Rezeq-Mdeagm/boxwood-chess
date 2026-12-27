import { create } from 'zustand'

/** What is waiting for an answer: requests, challenges and games where it's your move. The main menu shows the number. */
export const useNews = create<{ count: number; words: string }>(() => ({ count: 0, words: '' }))
