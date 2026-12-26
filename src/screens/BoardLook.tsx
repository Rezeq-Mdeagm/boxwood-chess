import { Check, Link2, RotateCcw, Shuffle, Trash2, TriangleAlert } from 'lucide-react'
import { memo, startTransition, useDeferredValue, useEffect, useMemo, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { CloseIcon } from '../menu/icons.tsx'
import { PlayBoard } from '../board/PlayBoard.tsx'
import type { Color } from '../core/index.ts'
import { planImages } from '../pieces/images.ts'
import { PIECE_SETS } from '../pieces/sets.ts'
import { goBack, navigate, useQuery } from '../router.tsx'
import { readCurrent } from '../state/archive.ts'
import { showToast } from '../state/announce.ts'
import { applyTheme, changeTheme, deleteTheme, saveTheme, useTheme } from '../state/theme-store.ts'
import { BACKGROUNDS, BOARDS, HIGHLIGHTS, TEXTURES } from '../theme/boards.ts'
import { isHex } from '../theme/color.ts'
import { PRESETS, surpriseTheme } from '../theme/presets.ts'
import { MAX_NAME, themeFromCode, themeLink } from '../theme/share.ts'
import {
  COORDINATES,
  DEFAULT_THEME,
  FRAMES,
  PIECE_SIZE,
  boardFields,
  boardVars,
  sameTheme,
  themePaint,
} from '../theme/theme.ts'
import type { Theme } from '../theme/theme.ts'
import { findProblems, fixTheme } from '../theme/visibility.ts'
import { BoardTools } from '../ui/BoardTools.tsx'
import { Button, Choices, IconButton, PageHead, Slider } from '../ui/controls.tsx'
import { copyText } from '../ui/share.ts'
import './board-look.css'

/** Every kind of piece on both shades of square, with a last move to show the highlight. */
const SAMPLE = 'r1bqk2r/pp1n1ppp/2pb1n2/3p4/3P4/2NBPN2/PPQ2PPP/R1B1K2R w KQkq - 0 1'
const SAMPLE_MOVE = { from: 'f8', to: 'd6' } as const

type Tab = 'themes' | 'board' | 'pieces' | 'colors'
const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'themes', label: 'Themes' },
  { id: 'board', label: 'Board' },
  { id: 'pieces', label: 'Pieces' },
  { id: 'colors', label: 'Colors' },
]

export const BoardLook = () => {
  const { theme, painting, problem } = useTheme()
  const [tab, setTab] = useState<Tab>('themes')
  const query = useQuery()
  const shared = useMemo(() => {
    const code = new URLSearchParams(query).get('theme')
    return code ? themeFromCode(code) : null
  }, [query])
  const inGame = useMemo(() => {
    const current = readCurrent()
    return current && !current.outcome && current.ply > 0
  }, [])

  return (
    <main className="look">
      <div className="look-preview">
        <PageHead title="Board and pieces" back={inGame ? '/game' : '/'}>
          <BoardTools palette={false} />
        </PageHead>
        <div className="look-board">
          <PlayBoard
            fen={SAMPLE}
            orientation="w"
            lastMove={SAMPLE_MOVE}
            coordinates={theme.coordinates}
            frame={theme.frame}
            label="Preview of your board"
          />
        </div>
        <p className="look-status" role="status">
          {problem ?? (painting ? 'Repainting the pieces…' : '')}
        </p>
      </div>
      <div className="look-panel box">
        {shared && <SharedTheme name={shared.name} theme={shared.theme} />}
        <Warnings theme={theme} />
        <div className="tabs" role="tablist" aria-label="What to change">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls="look-choices"
              tabIndex={tab === id ? 0 : -1}
              onClick={() => setTab(id)}
              onKeyDown={(event) => {
                const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
                if (!step) return
                const next = TABS[(TABS.findIndex((entry) => entry.id === id) + step + TABS.length) % TABS.length]
                if (!next) return
                setTab(next.id)
                document.getElementById(`tab-${next.id}`)?.focus()
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div id="look-choices" role="tabpanel" aria-labelledby={`tab-${tab}`} className="look-choices">
          {tab === 'themes' && <ThemesTab theme={theme} />}
          {tab === 'board' && <BoardTab theme={theme} />}
          {tab === 'pieces' && <PiecesTab theme={theme} />}
          {tab === 'colors' && <ColorsTab theme={theme} />}
        </div>
        <div className="look-done">
          <Button kind="primary" size="large" wide onClick={() => goBack(inGame ? '/game' : '/')}>
            Done
          </Button>
        </div>
      </div>
    </main>
  )
}

const Warnings = ({ theme }: { theme: Theme }) => {
  const problems = useMemo(() => findProblems(theme), [theme])
  if (!problems.length) return null
  return (
    <div className="look-warning" role="alert">
      <TriangleAlert aria-hidden="true" />
      <div>
        {problems.map((entry) => (
          <p key={entry.message}>{entry.message}</p>
        ))}
      </div>
      <Button onClick={() => applyTheme(fixTheme(theme))}>Fix the colors</Button>
    </div>
  )
}

const SharedTheme = ({ name, theme }: { name: string; theme: Theme }) => (
  <div className="look-shared">
    <ThemeScope theme={theme}>
      <MiniBoard />
    </ThemeScope>
    <p>
      Someone shared <strong>{name}</strong> with you.
    </p>
    <Button
      kind="primary"
      onClick={() => {
        applyTheme(theme)
        saveTheme(name)
        navigate('/board', { replace: true })
        showToast(`${name} is on your board and saved in your themes`)
      }}
    >
      Use this theme
    </Button>
    <IconButton bare label="Dismiss" onClick={() => navigate('/board', { replace: true })}>
      <CloseIcon />
    </IconButton>
  </div>
)

/** Gives everything inside it another theme's colors and pieces. */
const ThemeScope = memo(function ThemeScope({ theme, children }: { theme: Theme; children: ReactNode }) {
  const vars = useMemo(() => {
    const plan = planImages(theme)
    return boardVars(theme, plan.images, plan.large) as CSSProperties
  }, [theme])
  return (
    <span className="theme-scope" style={vars}>
      {children}
    </span>
  )
})

/** Four squares and three pieces: enough to judge a theme at the size of a button. */
const MiniBoard = () => (
  <span className="mini" aria-hidden="true">
    <span className="mini-sq mini-light">
      <span className="pc-still" data-p="bn" />
    </span>
    <span className="mini-sq mini-dark">
      <span className="pc-still" data-p="bk" />
    </span>
    <span className="mini-sq mini-dark">
      <span className="pc-still" data-p="wq" />
    </span>
    <span className="mini-sq mini-light">
      <span className="pc-still" data-p="wn" />
    </span>
  </span>
)

const ThemesTab = ({ theme }: { theme: Theme }) => {
  const saved = useTheme((state) => state.saved)
  const [name, setName] = useState('')
  // The preview comes first. The small boards follow a moment later, in pieces too short to notice.
  const [drawn, setDrawn] = useState(false)
  useEffect(() => startTransition(() => setDrawn(true)), [])
  const save = (event: FormEvent) => {
    event.preventDefault()
    const clean = name.replace(/\s+/g, ' ').trim()
    if (!clean) return
    saveTheme(clean)
    setName('')
    showToast(`Saved as ${clean}`)
  }
  const share = async (themeName: string, shared: Theme) => {
    const link = themeLink(themeName, shared)
    if (typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: `${themeName}, a Boxwood theme`, url: link })
        return
      } catch (error) {
        if ((error as Error).name === 'AbortError') return
      }
    }
    showToast((await copyText(link)) ? 'Link copied' : "Couldn't copy the link")
  }
  return (
    <div className="stack" data-gap="large">
      <div className="theme-list">
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="theme-card"
            aria-pressed={sameTheme(theme, preset.theme)}
            onClick={() => applyTheme(preset.theme)}
          >
            {drawn ? (
              <ThemeScope theme={preset.theme}>
                <MiniBoard />
              </ThemeScope>
            ) : (
              <span className="mini" aria-hidden="true" />
            )}
            <span>{preset.name}</span>
          </button>
        ))}
      </div>
      <div className="row">
        <Button onClick={() => applyTheme(surpriseTheme())}>
          <Shuffle aria-hidden="true" size={20} />
          Surprise me
        </Button>
        <Button onClick={() => applyTheme(DEFAULT_THEME)} disabled={sameTheme(theme, DEFAULT_THEME)}>
          <RotateCcw aria-hidden="true" size={20} />
          Reset
        </Button>
        <Button onClick={() => void share('My board', theme)}>
          <Link2 aria-hidden="true" size={20} />
          Share this look
        </Button>
      </div>
      <form className="stack" onSubmit={save}>
        <label>
          <span className="field-label">Save this look</span>
          <span className="save-row">
            <input
              className="text-input"
              value={name}
              maxLength={MAX_NAME}
              placeholder="Name your theme"
              onChange={(event) => setName(event.target.value)}
            />
            <Button type="submit" disabled={!name.trim()}>
              Save
            </Button>
          </span>
        </label>
      </form>
      {saved.length > 0 && (
        <section className="stack" aria-label="Your themes">
          <h2>Your themes</h2>
          <ul className="own-themes">
            {saved.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className="own-theme"
                  aria-pressed={sameTheme(theme, entry.theme)}
                  onClick={() => applyTheme(entry.theme)}
                >
                  <ThemeScope theme={entry.theme}>
                    <MiniBoard />
                  </ThemeScope>
                  <span>{entry.name}</span>
                </button>
                <IconButton bare label={`Share ${entry.name}`} onClick={() => void share(entry.name, entry.theme)}>
                  <Link2 aria-hidden="true" />
                </IconButton>
                <IconButton
                  bare
                  label={`Delete ${entry.name}`}
                  onClick={() => {
                    deleteTheme(entry.id)
                    showToast(`${entry.name} deleted`)
                  }}
                >
                  <Trash2 aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

const Swatch = ({
  label,
  selected,
  onClick,
  children,
}: {
  label: string
  selected: boolean
  onClick: () => void
  children: ReactNode
}) => (
  <button type="button" className="swatch" aria-pressed={selected} onClick={onClick}>
    <span className="swatch-art" aria-hidden="true">
      {children}
      {selected && (
        <i className="swatch-check">
          <Check size={16} strokeWidth={3.5} />
        </i>
      )}
    </span>
    <span>{label}</span>
  </button>
)

const BoardTab = ({ theme }: { theme: Theme }) => (
  <div className="stack" data-gap="large">
    <section aria-label="Board">
      <span className="field-label">Board</span>
      <div className="swatches">
        {BOARDS.map((board) => (
          <Swatch
            key={board.id}
            label={board.name}
            selected={theme.board === board.id && theme.light === board.light && theme.dark === board.dark}
            onClick={() => changeTheme(boardFields(board.id))}
          >
            <span
              className="checker"
              style={{ ['--a' as string]: board.light, ['--b' as string]: board.dark }}
            />
          </Swatch>
        ))}
      </div>
    </section>
    <Choices
      legend="Square texture"
      minWidth={110}
      options={TEXTURES.map((entry) => ({ value: entry.id, label: entry.name }))}
      value={theme.texture}
      onChange={(texture) => changeTheme({ texture })}
    />
    <Choices legend="Frame" options={FRAMES} value={theme.frame} onChange={(frame) => changeTheme({ frame })} />
    <Choices
      legend="Coordinates"
      options={COORDINATES}
      value={theme.coordinates}
      onChange={(coordinates) => changeTheme({ coordinates })}
    />
    <section aria-label="Background">
      <span className="field-label">Background</span>
      <div className="swatches">
        {BACKGROUNDS.map((entry) => (
          <Swatch
            key={entry.id}
            label={entry.name}
            selected={theme.background === entry.id}
            onClick={() => changeTheme({ background: entry.id })}
          >
            <span className="room" style={{ ['--hue' as string]: entry.hue, ['--tint' as string]: entry.chroma }} />
          </Swatch>
        ))}
      </div>
    </section>
  </div>
)

const PiecesTab = ({ theme }: { theme: Theme }) => (
  <div className="stack" data-gap="large">
    <div className="set-list">
      {PIECE_SETS.map((set) => (
        <SetCard key={set.id} set={set} theme={theme} />
      ))}
    </div>
    <label>
      <span className="field-label">Piece size</span>
      <Slider
        min={PIECE_SIZE.min}
        max={PIECE_SIZE.max}
        value={theme.pieceSize}
        aria-valuetext={`${theme.pieceSize}% of the square`}
        onChange={(event) => changeTheme({ pieceSize: Number(event.target.value) })}
      />
    </label>
  </div>
)

const SetCard = ({ set, theme }: { set: (typeof PIECE_SETS)[number]; theme: Theme }) => {
  // The cards don't need to keep up with a color being dragged, so let the preview go first.
  const { light, dark, board, texture } = useDeferredValue(theme)
  const sample = useMemo<Theme>(
    () => ({ ...DEFAULT_THEME, light, dark, board, texture: texture === 'linen' ? texture : 'none', set: set.id }),
    [light, dark, board, texture, set.id],
  )
  return (
    <button
      type="button"
      className="set-card"
      aria-pressed={theme.set === set.id}
      onClick={() => changeTheme({ set: set.id, whiteFill: null, blackFill: null, whiteOutline: null, blackOutline: null })}
    >
      <ThemeScope theme={sample}>
        <MiniBoard />
      </ThemeScope>
      <span>
        <strong>{set.name}</strong>
        <small>{set.note}</small>
      </span>
    </button>
  )
}

const ColorField = ({
  label,
  value,
  onChange,
  onReset,
}: {
  label: string
  value: string
  onChange: (color: string) => void
  onReset?: (() => void) | undefined
}) => (
  <div className="color-field">
    <label>
      <input
        type="color"
        value={value.toLowerCase()}
        onChange={(event) => {
          if (isHex(event.target.value)) onChange(event.target.value)
        }}
      />
      <span>{label}</span>
    </label>
    {onReset && (
      <IconButton bare label={`Reset ${label.toLowerCase()}`} onClick={onReset}>
        <RotateCcw aria-hidden="true" size={18} />
      </IconButton>
    )}
  </div>
)

const ColorsTab = ({ theme }: { theme: Theme }) => {
  const paint = themePaint(theme)
  const standard = boardFields(theme.board)
  const sides: readonly { color: Color; name: string; fill: 'whiteFill' | 'blackFill'; outline: 'whiteOutline' | 'blackOutline' }[] = [
    { color: 'w', name: 'White', fill: 'whiteFill', outline: 'whiteOutline' },
    { color: 'b', name: 'Black', fill: 'blackFill', outline: 'blackOutline' },
  ]
  return (
    <div className="stack" data-gap="large">
      <section>
        <span className="field-label">Squares</span>
        <div className="color-grid">
          <ColorField
            label="Light squares"
            value={theme.light}
            onChange={(light) => changeTheme({ light })}
            onReset={theme.light === standard.light ? undefined : () => changeTheme({ light: standard.light })}
          />
          <ColorField
            label="Dark squares"
            value={theme.dark}
            onChange={(dark) => changeTheme({ dark })}
            onReset={theme.dark === standard.dark ? undefined : () => changeTheme({ dark: standard.dark })}
          />
        </div>
      </section>
      <section>
        <span className="field-label">Pieces</span>
        <div className="color-grid">
          {sides.map((side) => (
            <ColorField
              key={side.fill}
              label={`${side.name} pieces`}
              value={paint[side.color].fill}
              onChange={(color) => changeTheme({ [side.fill]: color })}
              onReset={theme[side.fill] ? () => changeTheme({ [side.fill]: null }) : undefined}
            />
          ))}
          {sides.map((side) => (
            <ColorField
              key={side.outline}
              label={`${side.name} outline`}
              value={paint[side.color].outline}
              onChange={(color) => changeTheme({ [side.outline]: color })}
              onReset={theme[side.outline] ? () => changeTheme({ [side.outline]: null }) : undefined}
            />
          ))}
        </div>
      </section>
      <section>
        <span className="field-label">Highlights</span>
        <div className="swatches">
          {HIGHLIGHTS.map((entry) => (
            <Swatch
              key={entry.id}
              label={entry.name}
              selected={theme.highlight.toLowerCase() === entry.color.toLowerCase()}
              onClick={() => changeTheme({ highlight: entry.color })}
            >
              <span className="dot-swatch" style={{ background: entry.color }} />
            </Swatch>
          ))}
        </div>
        <div className="color-grid color-own">
          <ColorField label="Your own highlight" value={theme.highlight} onChange={(highlight) => changeTheme({ highlight })} />
        </div>
      </section>
    </div>
  )
}

