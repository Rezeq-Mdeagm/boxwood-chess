/** Pages with a board of their own. The room behind the menus stays away there, and so does everything that could cover them. */
export const hasBoard = (path: string): boolean =>
  /^\/(game|play|match|review|explore|setup|board|puzzles\/(daily|rated|theme|mixed|rush|streak|mistakes|own)|learn\/(lesson|opening|find))(\/|$)/.test(path)
