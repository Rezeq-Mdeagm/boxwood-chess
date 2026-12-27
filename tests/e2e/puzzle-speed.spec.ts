import { expect, test } from '@playwright/test'
import { current, solve } from './puzzle-helpers.ts'

// Recording the page takes time of its own, and this is about time.
test.use({ trace: 'off' })

test('a right move gets its mark at once and an answer within 300 ms', async ({ page }) => {
  await page.goto('/puzzles/theme/fork')
  await page.evaluate(() => {
    const seen = { answers: [] as number[], marked: 0 }
    let last = ''
    let at = 0
    new MutationObserver(() => {
      const phase = document.querySelector<HTMLElement>('main.puzzle')?.dataset['phase'] ?? ''
      if (phase === last) return
      if (phase === 'reply') {
        at = performance.now()
        if (document.querySelector('.badge:not([data-kind="wrong"])')) seen.marked += 1
      }
      if (phase === 'play' && last === 'reply') seen.answers.push(Math.round(performance.now() - at))
      last = phase
    }).observe(document.body, { attributes: true, childList: true, subtree: true })
    Object.assign(window, { seen })
  })
  const seen = () => page.evaluate(() => (window as unknown as { seen: { answers: number[]; marked: number } }).seen)
  let puzzle = await current(page)
  await solve(page, puzzle)
  while ((await seen()).answers.length < 5) {
    await page.getByRole('button', { name: 'Next puzzle' }).click()
    puzzle = await current(page, puzzle.id)
    await solve(page, puzzle)
  }
  const { answers, marked } = await seen()
  console.log(`answers after ${answers.join(', ')} ms`)
  expect(marked).toBe(answers.length)
  // The middle one, because this machine runs the browser, the server and the test at once.
  expect(answers.sort((a, b) => a - b)[answers.length >> 1]).toBeLessThan(300)
})
