import type { Tally } from '../progress/game-stats.ts'

export const percent = (share: number): string => `${Math.round(share * 100)}%`
export const average = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length
export const sayTally = ({ win, draw, loss }: Tally): string => `${win} won, ${draw} drawn, ${loss} lost`
