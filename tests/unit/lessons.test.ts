import { describe, expect, it } from 'vitest'
import { Game } from '../../src/core/index.ts'
import { CHAPTERS, LESSONS } from '../../src/learn/lessons.ts'
import type { Task } from '../../src/learn/lessons.ts'
import { TaskRun } from '../../src/learn/task-run.ts'

const inputs = (run: TaskRun) =>
  run.game
    .legalMoves()
    .filter((move) => !run.task.only || move.piece === run.task.only)
    .map(({ from, to, promotion }) => ({ from, to, ...(promotion ? { promotion } : {}) }))

/** The fewest moves that finish a task, found by trying everything. */
const fewest = (task: Task): number => {
  let front = [[]] as { from: never; to: never }[][]
  const seen = new Set<string>()
  for (let depth = 1; depth <= 6; depth += 1) {
    const next: typeof front = []
    for (const path of front) {
      const start = new TaskRun(task)
      for (const step of path) start.attempt(step)
      for (const input of inputs(start)) {
        const run = new TaskRun(task)
        for (const step of path) run.attempt(step)
        const tried = run.attempt(input)
        if (tried?.result === 'done') return depth
        if (!tried || tried.result === 'wrong') continue
        const key = `${run.game.fen.split(' ')[0]} ${run.left.join()}`
        if (seen.has(key)) continue
        seen.add(key)
        next.push([...path, input as never])
      }
    }
    front = next
  }
  return Infinity
}

describe('lessons', () => {
  it('have their own names, and enough to do', () => {
    expect(new Set(LESSONS.map((lesson) => lesson.id)).size).toBe(LESSONS.length)
    expect(CHAPTERS.map((chapter) => chapter.lessons.length)).toEqual([6, 9, 4])
    for (const lesson of LESSONS) expect(lesson.tasks.length).toBeGreaterThanOrEqual(2)
  })

  for (const lesson of LESSONS) {
    lesson.tasks.forEach((task, index) => {
      it(`${lesson.title}, task ${index + 1}, can be done`, () => {
        if (task.goal.kind !== 'move') {
          expect(fewest(task)).toBe(task.goal.par)
          return
        }
        const moves = inputs(new TaskRun(task))
        const right = moves.filter((move) => new TaskRun(task).attempt(move)?.result === 'done')
        expect(right.length, 'moves that do it').toBeGreaterThan(0)
        // There has to be something to find, except where one piece has one move.
        if (moves.length > 4) expect(right.length).toBeLessThan(moves.length)
        // With both kings on the board, the position could come from a real game.
        if (/k/.test(task.fen.split(' ')[0]!) && /K/.test(task.fen.split(' ')[0]!)) expect(() => Game.fromFen(task.fen)).not.toThrow()
      })
    })
  }

  it('says why a move is wrong', () => {
    const task = LESSONS.find((lesson) => lesson.id === 'stalemate')!.tasks[0]!
    const tried = new TaskRun(task).attempt({ from: 'g2', to: 'g6' })
    expect(tried).toMatchObject({ result: 'wrong' })
    expect(tried?.result === 'wrong' && tried.why).toContain('stalemate')
  })
})
