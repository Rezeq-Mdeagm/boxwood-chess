import type { LearnStats } from './learn-store.ts'
import { LESSONS } from './lessons.ts'
import type { Lesson } from './lessons.ts'
import { OPENINGS } from './openings.ts'

export const lessonsDone = (stats: LearnStats): number => LESSONS.filter((lesson) => stats.lessons[lesson.id]).length

/** The lesson to go on with. Null once all of them are done. */
export const nextLesson = (stats: LearnStats): Lesson | null => LESSONS.find((lesson) => !stats.lessons[lesson.id]) ?? null

export const linesDone = (stats: LearnStats, opening: string): number =>
  OPENINGS.find((study) => study.id === opening)?.lines.filter((line) => stats.lines[`${opening}/${line.id}`]).length ?? 0
