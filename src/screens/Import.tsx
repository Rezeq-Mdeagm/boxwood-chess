import { useState } from 'react'
import { Game, ImportError } from '../core/index.ts'
import type { Outcome } from '../core/index.ts'
import { navigate } from '../router.tsx'
import { showToast } from '../state/announce.ts'
import { saveToArchive } from '../state/archive.ts'
import type { SavedGame } from '../state/archive.ts'
import { newId } from '../state/storage.ts'
import { Button, PageHead } from '../ui/controls.tsx'
import './people.css'
import './profile.css'

const MOST = 200

/** A FEN is a single line that starts with eight ranks. */
const isPosition = (text: string): boolean => /^\s*([1-8pnbrqk]+\/){7}[1-8pnbrqk]+(\s|$)/i.test(text)

const headersOf = (pgn: string): Record<string, string> =>
  Object.fromEntries([...pgn.matchAll(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]/gm)].map(([, name, value]) => [name, (value ?? '').replace(/\\(.)/g, '$1')]))

/** One file can hold many games. Each starts with its own block of headers. */
const splitGames = (text: string): string[] => {
  const parts = text.replace(/\r\n?/g, '\n').split(/\n(?=\s*\[Event\s)/)
  return parts.map((part) => part.trim()).filter(Boolean)
}

/** The result, in the headers or after the last move. */
const RESULTS = /(1-0|0-1|1\/2-1\/2)\s*$/

const readOutcome = (game: Game, headers: Record<string, string>, pgn: string): Outcome | null => {
  const natural = game.outcome()
  if (natural) return natural
  const winner = { '1-0': 'w', '0-1': 'b', '1/2-1/2': null }[RESULTS.exec(headers['Result'] ?? '')?.[0] ?? RESULTS.exec(pgn)?.[0] ?? ''] as 'w' | 'b' | null | undefined
  if (winner === undefined) return null
  const how = `${headers['Termination'] ?? ''}`
  const reason = /time/i.test(how) ? (winner ? 'timeout' : 'timeout-insufficient') : /resign/i.test(how) ? 'resignation' : /agree/i.test(how) ? 'agreement' : 'imported'
  return { winner, reason: winner && reason === 'agreement' ? 'imported' : reason }
}

const toSaved = (pgn: string, at: number): SavedGame => {
  const game = Game.fromPgn(pgn)
  if (!game.ply) throw new ImportError('The game has no moves.')
  const headers = headersOf(pgn)
  const outcome = readOutcome(game, headers, pgn)
  const name = (key: 'White' | 'Black') => (headers[key] && headers[key] !== '?' ? headers[key] : key)
  return {
    id: newId(),
    mode: 'import',
    createdAt: at,
    updatedAt: at,
    pgn: game.toPgn({ headers: { ...headers, White: name('White'), Black: name('Black') }, outcome }),
    ply: game.ply,
    players: { w: name('White'), b: name('Black') },
    control: null,
    clock: null,
    clockHistory: [],
    outcome,
  }
}

export const Import = () => {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  const open = async () => {
    setProblem('')
    try {
      if (isPosition(text)) {
        const game = Game.fromFen(text)
        navigate(`/explore?fen=${encodeURIComponent(game.fen)}&side=${game.turn}`)
        return
      }
      const parts = splitGames(text).slice(0, MOST)
      if (!parts.length) throw new ImportError('Paste a game or a position first.')
      setBusy(true)
      const now = Date.now()
      const games: SavedGame[] = []
      let failure: Error | null = null
      for (const [index, part] of parts.entries()) {
        try {
          games.push(toSaved(part, now - index))
        } catch (error) {
          failure ??= error as Error
        }
      }
      if (!games.length) throw failure ?? new ImportError("That isn't a game this app can read.")
      for (const game of games) await saveToArchive(game)
      const only = games.length === 1 && parts.length === 1 ? games[0] : null
      if (only) navigate(`/review/${only.id}`)
      else {
        const skipped = parts.length - games.length
        showToast(`${games.length} ${games.length === 1 ? 'game' : 'games'} imported${skipped ? `, ${skipped} couldn't be read` : ''}`)
        navigate('/profile/games')
      }
    } catch (error) {
      setProblem(error instanceof ImportError ? error.message : "That isn't a game this app can read.")
      setBusy(false)
    }
  }

  return (
    <main className="page" data-narrow="">
      <PageHead title="Import" back="/profile/games" />
      <form
        className="box stack"
        data-gap="large"
        onSubmit={(event) => {
          event.preventDefault()
          void open()
        }}
      >
        <div className="name-field">
          <label htmlFor="import-text">Paste a game (PGN) or a position (FEN)</label>
          <textarea
            id="import-text"
            className="text-input"
            value={text}
            spellCheck={false}
            autoCapitalize="none"
            placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5"
            aria-invalid={Boolean(problem)}
            aria-describedby="import-problem"
            onChange={(event) => {
              setText(event.target.value)
              setProblem('')
            }}
          />
          <p id="import-problem" role="alert" className={problem ? 'form-problem' : 'visually-hidden'}>
            {problem}
          </p>
        </div>
        <div className="name-field">
          <label htmlFor="import-file">Or choose a file</label>
          <input
            id="import-file"
            className="file-input"
            type="file"
            accept=".pgn,.txt,.fen,application/x-chess-pgn,text/plain"
            onChange={async (event) => {
              const file = event.target.files?.[0]
              if (!file) return
              if (file.size > 3_000_000) setProblem('That file is too large. Choose one under 3 MB.')
              else setText(await file.text())
            }}
          />
        </div>
        <Button type="submit" kind="primary" size="large" wide disabled={busy}>
          {busy ? 'Reading the games' : 'Open'}
        </Button>
      </form>
    </main>
  )
}
