import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { memo, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { CanvasTexture, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap, PlaneGeometry, RingGeometry, SRGBColorSpace, Shape as Path, ShapeGeometry } from 'three'
import type { BufferGeometry, DirectionalLight, Group, Material, Mesh, PerspectiveCamera, Texture } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { PromotionPicker } from '../board/PromotionPicker.tsx'
import { SCREEN_ROWS, isLight, squareOf } from '../board/geometry.ts'
import type { TrackedPiece } from '../board/track-pieces.ts'
import { MARKS } from '../board/marks.ts'
import type { Badge, BoardProps, Shape } from '../board/types.ts'
import { MOVE_MS, NO_SHAPES, reducedMotion, useBoardInput } from '../board/use-board-input.ts'
import type { BoardInput } from '../board/use-board-input.ts'
import type { Color, PieceType, Square } from '../core/index.ts'
import { setDetail } from '../pieces/models/load.ts'
import type { Detail } from '../pieces/models/load.ts'
import { STUDIO, roomTexture } from '../pieces/models/studio.ts'
import { useTheme } from '../state/theme-store.ts'
import { setViewpoint, useViewpoint } from '../state/viewpoint.ts'
import { mix } from '../theme/color.ts'
import { PIECE_SIZE, themePaint } from '../theme/theme.ts'
import type { Coordinates, Frame, Theme } from '../theme/theme.ts'
import { boardFinish, createLook, setFade } from './looks.ts'
import type { SetLook, SideLook } from './looks.ts'
import { MarkBook } from './marks.ts'
import type { Mark } from './marks.ts'
import { FrameWatch, QUALITIES, chooseQuality, compile, prepareThree } from './quality.ts'
import { Reach3D, ReachWarmUp, useReachMaterials } from './Reach3D.tsx'
import { Rig, placeOf } from './rig.ts'
import { paintLabels, paintSquares } from './surface.ts'
import './board3d.css'

prepareThree()

const FLAT = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
const NOTHING = () => null

/** How far the wooden edge reaches past the squares. */
const borderFor = (frame: Frame, coordinates: Coordinates): number =>
  Math.max({ none: 0.14, thin: 0.26, wide: 0.6 }[frame], coordinates === 'outside' ? 0.46 : 0)

export interface Board3DProps extends BoardProps {
  /** Called when the first full picture is on the screen. */
  onReady?: () => void
}

/** The 3D board. It takes the same instructions as the 2D board, so either one can show any game. */
export const Board3D = memo(function Board3D({ onReady, ...props }: Board3DProps) {
  const {
    orientation,
    movable = null,
    premovable = null,
    premove = null,
    shapes = NO_SHAPES,
    badge = null,
    drawable = false,
    coordinates = 'inside',
    frame = 'none',
    onPremove,
    label = 'Chessboard',
    ref,
  } = props
  const uid = useId()
  const stage = useRef<HTMLDivElement>(null)
  const grid = useRef<HTMLDivElement>(null)
  const input = useBoardInput(props)
  const [rig] = useState(() => new Rig())
  const [focused, setFocused] = useState<Square | null>(null)
  const [ready, setReady] = useState(false)
  const hover = useRef<(square: Square | null) => void>(() => {})
  const { pieces, promotion, selected, cursor, canPick, resolveTarget, commit } = input
  const { mate = false, check = null, lastMove = null } = props
  // The picked piece rises. A checkmated king falls away from the piece that got it.
  const picked = selected && !promotion ? (pieces.find((piece) => piece.square === selected && !piece.leaving)?.id ?? null) : null
  const loser = mate && check ? (pieces.find((piece) => piece.square === check && !piece.leaving)?.id ?? null) : null
  const side = check ? placeOf(check)[0] : 0
  const away = Math.abs(side) > 3 ? -Math.sign(side) : lastMove && placeOf(lastMove.to)[0] > side ? -1 : 1
  useEffect(() => rig.lift(picked), [rig, picked])
  useEffect(() => rig.topple(loser, away), [rig, loser, away])
  const interactive = Boolean(movable || premovable)

  const onShown = useCallback(() => {
    setReady(true)
    onReady?.()
  }, [onReady])
  const focusSquare = (square: Square) => grid.current?.querySelector<HTMLElement>(`[data-sq="${square}"]`)?.focus()
  useImperativeHandle(ref, () => ({
    focus: () => grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus(),
    clearSelection: () => input.setSelected(null),
  }))

  useLayoutEffect(() => {
    rig.setMotion(reducedMotion())
    rig.setBorder(borderFor(frame, coordinates))
  }, [rig, frame, coordinates])
  const seated = useRef(false)
  useLayoutEffect(() => {
    rig.sit(orientation, !seated.current)
    seated.current = true
  }, [rig, orientation])

  // The header's camera button and the fingers on the board share one viewpoint.
  const from = useViewpoint((state) => state.from)
  const looked = useRef(false)
  useLayoutEffect(() => {
    if (from !== 'free') rig.look(from, !looked.current)
    looked.current = true
  }, [rig, from])

  /** Lays the invisible squares over the drawn ones, for screen readers and for tests. */
  const placeCells = useCallback(() => {
    for (const cell of grid.current?.querySelectorAll<HTMLElement>('[data-sq]') ?? []) {
      const [x, z] = placeOf(cell.dataset['sq'] as Square)
      const corners = [-0.5, 0.5].flatMap((dx) => [-0.5, 0.5].map((dz) => rig.project(x + dx, 0, z + dz)))
      const [left, right] = [Math.min(...corners.map((p) => p[0])), Math.max(...corners.map((p) => p[0]))]
      const [top, bottom] = [Math.min(...corners.map((p) => p[1])), Math.max(...corners.map((p) => p[1]))]
      cell.style.left = `${left * 100}%`
      cell.style.top = `${top * 100}%`
      cell.style.width = `${(right - left) * 100}%`
      cell.style.height = `${(bottom - top) * 100}%`
    }
  }, [rig])
  useLayoutEffect(placeCells, [placeCells, orientation])

  // ---- Fingers and mouse ----

  const drag = useRef<{ from: Square; id: number; x: number; y: number; moved: boolean; wasSelected: boolean; over: Square | null } | null>(null)
  const orbit = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const drawing = useRef<{ from: Square; tone: Shape['tone'] } | null>(null)
  const fingers = useRef(new Map<number, { x: number; y: number }>())

  const locate = (event: { clientX: number; clientY: number }): [number, number] => {
    const box = stage.current?.getBoundingClientRect()
    if (!box) return [0, 0]
    return [((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2]
  }
  const letGo = () => {
    drag.current = null
    hover.current(null)
    rig.drop(MOVE_MS)
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (promotion) return
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (fingers.current.size > 1) {
      // A second finger means zooming, not moving a piece.
      if (drag.current) letGo()
      orbit.current = null
      return
    }
    const square = rig.pick(...locate(event))
    if (event.button === 2) {
      if (drawable && square) drawing.current = { from: square, tone: event.shiftKey || event.altKey ? 'alt' : 'main' }
      return
    }
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    input.clearShapes()
    if (square && selected && selected !== square) {
      const target = resolveTarget(selected, square)
      if (target) {
        event.preventDefault()
        commit(selected, target)
        return
      }
    }
    if (premove) onPremove?.(null)
    const piece = square && canPick(square) ? pieces.find((entry) => entry.square === square && !entry.leaving) : undefined
    if (!square || !piece) {
      input.setSelected(null)
      orbit.current = { x: event.clientX, y: event.clientY, moved: false }
      return
    }
    event.preventDefault()
    drag.current = {
      from: square,
      id: piece.id,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      wasSelected: selected === square,
      over: null,
    }
    input.setSelected(square)
    input.setCursor(square)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const finger = fingers.current.get(event.pointerId)
    if (!finger) return
    if (fingers.current.size === 2) {
      const [other] = [...fingers.current].filter(([id]) => id !== event.pointerId).map(([, point]) => point)
      if (other) {
        const before = Math.hypot(finger.x - other.x, finger.y - other.y)
        const after = Math.hypot(event.clientX - other.x, event.clientY - other.y)
        if (before > 10 && after > 10) rig.zoomBy(before / after)
      }
    }
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const slack = event.pointerType === 'mouse' ? 3 : 6
    const held = drag.current
    if (held) {
      if (!held.moved) {
        if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < slack) return
        held.moved = true
        rig.hold(held.id)
      }
      const over = rig.carry(...locate(event))
      if (over !== held.over) {
        held.over = over
        hover.current(over && over !== held.from && resolveTarget(held.from, over) ? over : null)
      }
      return
    }
    const turning = orbit.current
    const width = stage.current?.clientWidth
    if (!turning || !width) return
    const [dx, dy] = [event.clientX - turning.x, event.clientY - turning.y]
    if (!turning.moved && Math.hypot(dx, dy) < slack) return
    turning.moved = true
    turning.x = event.clientX
    turning.y = event.clientY
    rig.orbit((dx / width) * 2.6, (dy / width) * 2)
    setViewpoint('free')
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    fingers.current.delete(event.pointerId)
    if (event.button === 2 && drawing.current) {
      const { from: start, tone } = drawing.current
      drawing.current = null
      const to = rig.pick(...locate(event))
      if (to) input.toggleShape({ from: start, to, tone })
      return
    }
    if (orbit.current) {
      if (orbit.current.moved) setViewpoint(rig.settle() ?? 'free')
      orbit.current = null
      return
    }
    const held = drag.current
    if (!held) return
    if (!held.moved) {
      drag.current = null
      if (held.wasSelected) input.setSelected(null)
      return
    }
    const target = held.over && held.over !== held.from ? resolveTarget(held.from, held.over) : null
    letGo()
    if (target) commit(held.from, target)
  }

  const onPointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    fingers.current.delete(event.pointerId)
    drawing.current = null
    orbit.current = null
    if (drag.current) letGo()
  }

  // The mouse wheel zooms during a game. On pages that scroll, only a pinch on a trackpad does.
  useEffect(() => {
    const element = stage.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !element.closest('.game')) return
      event.preventDefault()
      rig.zoomBy(Math.exp(event.deltaY * (event.ctrlKey ? 0.01 : 0.0012)))
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [rig])

  useLayoutEffect(() => {
    // If the piece in hand was captured or the board changed under it, let go.
    if (drag.current && !canPick(drag.current.from)) letGo()
  })

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const square = (event.target as HTMLElement).closest<HTMLElement>('[data-sq]')?.dataset['sq'] as Square | undefined
    if (square && event.detail === 0) input.activate(square)
  }

  const states = new Map<Square, { words: string; label: string }>()
  for (const y of SCREEN_ROWS) for (const x of SCREEN_ROWS) {
    const square = squareOf(x, y, orientation) as Square
    states.set(square, input.stateOf(square))
  }

  return (
    <div className="board board3d" data-ready={ready || undefined}>
      <div
        ref={stage}
        className="board3d-stage"
        aria-hidden="true"
        data-interactive={interactive || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={(event) => event.preventDefault()}
      >
        <Canvas
          frameloop="demand"
          dpr={1}
          camera={{ fov: 27, near: 0.5, far: 80 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: NeutralToneMapping, toneMappingExposure: 0.95 }}
          shadows={{ enabled: true, type: PCFShadowMap, autoUpdate: false }}
          resize={{ scroll: false, debounce: 0 }}
          tabIndex={-1}
        >
          <Scene
            rig={rig}
            input={input}
            states={states}
            focused={focused}
            orientation={orientation}
            coordinates={coordinates}
            frame={frame}
            shapes={shapes}
            badge={badge}
            hover={hover}
            onRest={placeCells}
            onReady={onShown}
          />
        </Canvas>
      </div>
      <div
        ref={grid}
        className="board3d-cells"
        role="grid"
        aria-label={label}
        aria-readonly={!interactive}
        onKeyDown={interactive ? (event) => input.onKeyDown(event, focusSquare) : undefined}
        onClick={interactive ? onClick : undefined}
        onFocus={(event) => {
          const cell = event.target as HTMLElement
          if (cell.matches(':focus-visible')) setFocused(cell.dataset['sq'] as Square)
        }}
        onBlur={() => setFocused(null)}
      >
        {SCREEN_ROWS.map((y) => (
          <div role="row" key={y}>
            {SCREEN_ROWS.map((x) => {
              const square = squareOf(x, y, orientation) as Square
              const state = states.get(square)
              return (
                <div
                  key={square}
                  id={`${uid}-${square}`}
                  role="gridcell"
                  data-sq={square}
                  data-state={state?.words || undefined}
                  aria-label={state?.label}
                  aria-selected={selected === square}
                  tabIndex={interactive && square === cursor ? 0 : -1}
                />
              )
            })}
          </div>
        ))}
      </div>
      {promotion && (
        <PromotionPicker
          color={input.board.get(promotion.from)?.color ?? input.turn}
          from="middle"
          onPick={(piece) => commit(promotion.from, promotion.to, piece)}
          onCancel={input.cancelPromotion}
        />
      )}
    </div>
  )
})

// ---- The scene ----

interface SceneProps {
  rig: Rig
  input: BoardInput
  states: ReadonlyMap<Square, { words: string }>
  focused: Square | null
  orientation: Color
  coordinates: Coordinates
  frame: Frame
  shapes: readonly Shape[]
  badge: Badge | null
  hover: { current: (square: Square | null) => void }
  onRest: () => void
  onReady: () => void
}

const Scene = ({ rig, input, states, focused, orientation, coordinates, frame, shapes, badge, hover, onRest, onReady }: SceneProps) => {
  const { gl, scene, camera, invalidate, setDpr, size } = useThree()
  const theme = useTheme((state) => state.theme)
  const [look, setLook] = useState<SetLook | null>(null)
  const [level, setLevel] = useState(QUALITIES.length - 1)
  const [book] = useState(() => new MarkBook())
  const contact = useMemo(
    () => new MeshBasicMaterial({ map: book.shade(), transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -9 }),
    [book],
  )
  const [painted, setPainted] = useState(false)
  const lights = useRef<Group>(null)
  const sun = useRef<DirectionalLight>(null)
  const current = useRef<SetLook | null>(null)
  const detail = useRef<Detail>('fine')
  const [watch] = useState(() => new FrameWatch())
  const quality = QUALITIES[level] as (typeof QUALITIES)[number]
  const border = borderFor(frame, coordinates)

  // Connect the rig before the first frame.
  useLayoutEffect(() => {
    rig.camera = camera as PerspectiveCamera
    rig.invalidate = invalidate
    rig.onShadows = () => {
      gl.shadowMap.needsUpdate = true
    }
    rig.onRest = onRest
    rig.onFade = (solid) => {
      if (current.current) setFade(current.current, solid)
    }
    rig.onSeat = (angle) => {
      // The lamps stay with the player, so light always comes from the upper left.
      if (lights.current && lights.current.rotation.y !== angle) {
        lights.current.rotation.y = angle
        scene.environmentRotation.y = angle
        gl.shadowMap.needsUpdate = true
      }
    }
    rig.onSeat(orientation === 'w' ? 0 : Math.PI)
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [rig, camera, invalidate, gl, scene, onRest])

  useLayoutEffect(() => {
    rig.aim()
    onRest()
    invalidate()
  }, [rig, size, onRest, invalidate])

  useEffect(() => {
    const room = roomTexture(gl)
    scene.environment = room
    scene.environmentIntensity = STUDIO.environment
    return () => {
      scene.environment = null
      room.dispose()
    }
  }, [gl, scene])
  useEffect(
    () => () => {
      book.dispose()
      contact.dispose()
    },
    [book, contact],
  )

  const { set, whiteFill, blackFill, whiteOutline, blackOutline } = theme
  const [failure, setFailure] = useState<Error | null>(null)
  // The pieces couldn't be downloaded. The flat board takes over.
  if (failure) throw failure
  useEffect(() => {
    let stopped = false
    createLook(set, themePaint(theme))
      .then((next) => {
        if (stopped) {
          next.dispose()
          return
        }
        current.current = next
        setLook((before) => {
          // Let the last picture finish before its materials go.
          if (before) setTimeout(() => before.dispose(), 100)
          return next
        })
      })
      .catch((error: Error) => {
        if (!stopped) setFailure(error)
      })
    return () => {
      stopped = true
    }
    // Only these parts of the theme change the pieces.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [set, whiteFill, blackFill, whiteOutline, blackOutline])
  useEffect(() => () => current.current?.dispose(), [])

  const applyLevel = useCallback(
    (next: number) => {
      const wanted = QUALITIES[next] as (typeof QUALITIES)[number]
      detail.current = wanted.detail
      gl.setPixelRatio(Math.min(devicePixelRatio, wanted.ratio))
      if (sun.current && sun.current.shadow.mapSize.x !== wanted.shadow) {
        sun.current.shadow.mapSize.set(wanted.shadow, wanted.shadow)
        sun.current.shadow.map?.dispose()
        sun.current.shadow.map = null
      }
      if (sun.current) sun.current.shadow.radius = wanted.blur
      gl.shadowMap.needsUpdate = true
      if (current.current) for (const { body } of Object.values(current.current.shapes)) if (body.userData['fine']) setDetail(body, wanted.detail)
    },
    [gl],
  )

  // Once everything is loaded, compile it, find the right quality, and only then show the board.
  const shown = useRef(false)
  useEffect(() => {
    if (!look || !painted || shown.current) return
    let stopped = false
    const prepare = async () => {
      await compile(gl, scene, camera)
      if (stopped) return
      const chosen = await chooseQuality(gl, scene, camera as PerspectiveCamera, applyLevel, () => stopped)
      if (stopped) return
      shown.current = true
      setLevel(chosen)
      setDpr(Math.min(devicePixelRatio, (QUALITIES[chosen] as (typeof QUALITIES)[number]).ratio))
      invalidate()
      requestAnimationFrame(() => requestAnimationFrame(onReady))
    }
    void prepare()
    return () => {
      stopped = true
    }
  }, [look, painted, gl, scene, camera, applyLevel, setDpr, invalidate, onReady])

  useLayoutEffect(() => {
    applyLevel(level)
    if (shown.current) setDpr(Math.min(devicePixelRatio, quality.ratio))
    invalidate()
  }, [level, quality.ratio, look, applyLevel, setDpr, invalidate])

  useFrame((state, seconds) => {
    const moving = rig.step(seconds, performance.now())
    if (moving) state.invalidate()
    if (shown.current && watch.add(seconds, moving)) setLevel((now) => Math.max(0, now - 1))
  })

  const highlight = theme.highlight
  const paper = (square: Square) => (isLight(square) ? theme.light : theme.dark)
  const marks: { square: Square; mark: Mark }[] = []
  for (const [square, { words }] of states) {
    // Beads and rings have their own part of the scene.
    for (const word of words.split(' ')) if (word && word !== 'target' && word !== 'capture') marks.push({ square, mark: word as Mark })
  }
  const reachMaterials = useReachMaterials(highlight)
  const patch = useCallback(
    (square: Square, takes: boolean) => book.get(takes ? 'capture' : 'target', highlight, isLight(square) ? theme.light : theme.dark),
    [book, highlight, theme.light, theme.dark],
  )
  if (focused) marks.push({ square: focused, mark: 'cursor' })
  const scale = theme.pieceSize / PIECE_SIZE.standard

  return (
    <>
      <group ref={lights}>
        <directionalLight
          ref={sun}
          color={STUDIO.warm.color}
          intensity={2}
          position={[-6.6, 11, 6.4]}
          castShadow
          shadow-camera-left={-7}
          shadow-camera-right={7}
          shadow-camera-top={6.4}
          shadow-camera-bottom={-6.4}
          shadow-camera-near={4}
          shadow-camera-far={26}
          shadow-bias={-0.0004}
          shadow-normalBias={0.022}
          shadow-intensity={set === 'glass' ? 0.65 : 1}
        />
        <directionalLight color={STUDIO.cool.color} intensity={0.7} position={[8.4, 4.6, -8.8]} />
      </group>
      <Table theme={theme} border={border} frame={frame} coordinates={coordinates} side={orientation} onPainted={setPainted} />
      {marks.map(({ square, mark }) => (
        <Sign key={`${square}${mark}`} square={square} mark={mark} map={book.get(mark, highlight, paper(square))} />
      ))}
      <Hover hover={hover} map={book.get('hover', highlight, highlight)} invalidate={invalidate} />
      <ReachWarmUp materials={reachMaterials} />
      {input.selected && !input.promotion && (
        <Reach3D
          key={input.selected}
          from={input.selected}
          type={input.board.get(input.selected)?.type}
          moves={input.reach}
          materials={reachMaterials}
          patch={patch}
        />
      )}
      {look &&
        input.pieces.map((piece) => (
          <Figure
            key={piece.id}
            piece={piece}
            shape={look.shapes[piece.type]}
            look={look.sides[piece.color]}
            rig={rig}
            scale={scale}
            detail={detail}
            contact={contact}
          />
        ))}
      {[...shapes, ...input.drawn].map((shape) => (
        <Arrow key={`${shape.from}${shape.to}${shape.tone}`} shape={shape} />
      ))}
      {badge && <Medal key={`${badge.square}${badge.kind}`} badge={badge} />}
    </>
  )
}

// ---- Board ----

const THICK = 0.26
/** Takes the lamps' extra brightness back out, so squares come out in the colors the player chose. */
const BOARD_TONE = '#f4f4f4'

const Table = ({
  theme,
  border,
  frame,
  coordinates,
  side,
  onPainted,
}: {
  theme: Theme
  border: number
  frame: Frame
  coordinates: Coordinates
  side: Color
  onPainted: (done: boolean) => void
}) => {
  const { gl, invalidate } = useThree()
  const { light, dark, texture } = theme
  const [squares, setSquares] = useState<Texture | null>(null)
  const sharp = Math.min(8, gl.capabilities.getMaxAnisotropy())
  useEffect(() => {
    let stopped = false
    void paintSquares({ light, dark, texture }, gl.capabilities.maxTextureSize >= 4096 ? 2048 : 1024, sharp).then((next) => {
      if (stopped) {
        next.dispose()
        return
      }
      setSquares((before) => {
        before?.dispose()
        return next
      })
      onPainted(true)
      invalidate()
    })
    return () => {
      stopped = true
    }
  }, [light, dark, texture, gl, sharp, invalidate, onPainted])

  const labels = useMemo(
    () => paintLabels({ light, dark }, coordinates, side, border, 2048, sharp),
    [light, dark, coordinates, side, border, sharp],
  )
  useEffect(() => () => labels?.dispose(), [labels])
  useEffect(invalidate, [labels, invalidate])

  const whole = 8 + border * 2
  const slab = useMemo(() => new RoundedBoxGeometry(whole, THICK, whole, 4, 0.07), [whole])
  useEffect(() => () => slab.dispose(), [slab])
  const wood = mix(dark, '#1a0f08', 0.45)
  const inlay = useMemo(() => {
    // A pale line around the squares of the wide frame.
    const outer = 4.1
    const line = new Path().moveTo(-outer, -outer).lineTo(outer, -outer).lineTo(outer, outer).lineTo(-outer, outer).closePath()
    const hole = new Path().moveTo(-4.03, -4.03).lineTo(-4.03, 4.03).lineTo(4.03, 4.03).lineTo(4.03, -4.03).closePath()
    line.holes.push(hole)
    return new ShapeGeometry(line).rotateX(-Math.PI / 2)
  }, [])
  const finish = boardFinish(texture)
  return (
    <>
      <mesh geometry={slab} position-y={-THICK / 2 - 0.002} castShadow receiveShadow>
        <meshPhysicalMaterial color={wood} roughness={0.42} clearcoat={0.5} clearcoatRoughness={0.28} />
      </mesh>
      {frame === 'wide' && (
        <mesh geometry={inlay} position-y={0.0005} receiveShadow>
          <meshStandardMaterial color={mix(light, wood, 0.3)} roughness={0.5} polygonOffset polygonOffsetFactor={-1} />
        </mesh>
      )}
      <mesh geometry={FLAT} scale={[8, 1, 8]} position-y={0.001} receiveShadow visible={Boolean(squares)}>
        <meshPhysicalMaterial
          key={squares ? 'painted' : 'plain'}
          map={squares}
          color={BOARD_TONE}
          {...finish}
          envMapIntensity={0.7}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>
      {labels && (
        <mesh geometry={FLAT} scale={[whole, 1, whole]} position-y={0.002} renderOrder={1} raycast={NOTHING}>
          <meshBasicMaterial map={labels} transparent depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
      )}
      <mesh geometry={FLAT} scale={[16, 1, 16]} position-y={-THICK - 0.004} receiveShadow>
        <shadowMaterial transparent opacity={0.3} />
      </mesh>
    </>
  )
}

const Sign = ({ square, mark, map }: { square: Square; mark: Mark; map: Texture }) => {
  const [x, z] = placeOf(square)
  // Dots and rings lie on top of the colored signs.
  const layer = mark === 'cursor' ? 4 : mark === 'target' || mark === 'capture' ? 3 : 2
  return (
    // The glow of a check reaches past the king's own base, or the king would hide it.
    <mesh geometry={FLAT} scale={mark === 'check' ? 1.5 : 1} position={[x, 0.002 + layer * 0.0006, z]} renderOrder={layer}>
      <meshBasicMaterial map={map} transparent depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-2 - layer} />
    </mesh>
  )
}

const Hover = ({
  hover,
  map,
  invalidate,
}: {
  hover: { current: (square: Square | null) => void }
  map: Texture
  invalidate: () => void
}) => {
  const mesh = useRef<Mesh>(null)
  useLayoutEffect(() => {
    hover.current = (square) => {
      if (!mesh.current) return
      mesh.current.visible = square !== null
      if (square) {
        const [x, z] = placeOf(square)
        mesh.current.position.set(x, 0.005, z)
      }
      invalidate()
    }
    return () => {
      hover.current = () => {}
    }
  }, [hover, invalidate])
  return (
    <mesh ref={mesh} geometry={FLAT} visible={false} renderOrder={5}>
      <meshBasicMaterial map={map} transparent depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-8} />
    </mesh>
  )
}

// ---- Pieces ----

/** Width of the dark patch where each piece meets the board. */
const CONTACT: Record<PieceType, number> = { p: 1.02, r: 1.12, n: 1.12, b: 1.08, q: 1.18, k: 1.22 }

/** Knights look across the board, turned a little so that their profile shows from both sides of the table. */
const FACING: Record<Color, number> = { w: -0.42, b: Math.PI - 0.42 }

const Figure = memo(function Figure({
  piece,
  shape,
  look,
  rig,
  scale,
  detail,
  contact,
}: {
  piece: TrackedPiece
  shape: { body: BufferGeometry; accent: BufferGeometry | null }
  look: SideLook
  rig: Rig
  scale: number
  detail: { current: Detail }
  contact: Material
}) {
  const group = useRef<Group>(null)
  const foot = useRef<Mesh>(null)
  const { id, type, color, square, leaving } = piece
  const start = useRef({ type, square, scale })
  useLayoutEffect(() => {
    if (!group.current || !foot.current) return
    rig.add(id, { group: group.current, foot: foot.current, leaving: false, ...start.current })
    return () => rig.remove(id)
  }, [rig, id])
  useLayoutEffect(() => rig.reshape(id, type, scale), [rig, id, type, scale])
  useLayoutEffect(() => rig.send(id, square, MOVE_MS), [rig, id, square])
  useLayoutEffect(() => {
    if (leaving) rig.leave(id)
  }, [rig, id, leaving])

  const shadows = useMemo(() => {
    if (!shape.body.userData['coarse']) return {}
    // Shadows don't need every triangle.
    return {
      onBeforeShadow: () => setDetail(shape.body, 'coarse'),
      onAfterShadow: () => setDetail(shape.body, detail.current),
    }
  }, [shape, detail])
  const body = leaving ? look.leaving : (look.bodies[id % look.bodies.length] as Material)
  const back = leaving ? look.leavingBack : look.back
  return (
    <group ref={group} scale={scale} rotation-y={type === 'n' ? FACING[color] : 0} dispose={null}>
      <mesh ref={foot} geometry={FLAT} material={contact} scale={CONTACT[type]} position-y={0.004} renderOrder={6} visible={!leaving} />
      {back && <mesh geometry={shape.body} material={back} />}
      <mesh geometry={shape.body} material={body} castShadow receiveShadow={!back} {...shadows} />
      {shape.accent && look.accent && !leaving && <mesh geometry={shape.accent} material={look.accent} />}
    </group>
  )
})

// ---- Arrows, circles and medals ----

const TONES: Record<Shape['tone'], string> = { main: '#e08a1e', alt: '#2f7fd1', good: '#2c8f56', bad: '#c63f30' }

const Arrow = ({ shape }: { shape: Shape }) => {
  const [x, z] = placeOf(shape.from)
  const [toX, toZ] = placeOf(shape.to)
  const length = Math.hypot(toX - x, toZ - z)
  const geometry = useMemo(() => {
    if (!length) return new RingGeometry(0.4, 0.475, 56).rotateX(-Math.PI / 2)
    const tip = length - 0.12
    const outline = new Path()
      .moveTo(0.3, -0.075)
      .lineTo(tip - 0.36, -0.075)
      .lineTo(tip - 0.36, -0.23)
      .lineTo(tip, 0)
      .lineTo(tip - 0.36, 0.23)
      .lineTo(tip - 0.36, 0.075)
      .lineTo(0.3, 0.075)
      .closePath()
    return new ShapeGeometry(outline).rotateX(-Math.PI / 2)
  }, [length])
  useEffect(() => () => geometry.dispose(), [geometry])
  // Drawn over the pieces, or tall ones would hide where an arrow points.
  return (
    <mesh geometry={geometry} position={[x, 0.012, z]} rotation-y={Math.atan2(-(toZ - z), toX - x)} renderOrder={20}>
      <meshBasicMaterial color={TONES[shape.tone]} transparent opacity={0.78} depthTest={false} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

const Medal = ({ badge }: { badge: Badge }) => {
  const [x, z] = placeOf(badge.square)
  const map = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const context = canvas.getContext('2d') as CanvasRenderingContext2D
    const { color, text, path } = MARKS[badge.kind]
    // Enamel in a brass rim, the same as on the flat board.
    const rim = context.createLinearGradient(20, 10, 108, 118)
    rim.addColorStop(0, '#fff0bd')
    rim.addColorStop(0.45, '#d9a548')
    rim.addColorStop(1, '#8a5c1b')
    context.beginPath()
    context.arc(64, 64, 60, 0, Math.PI * 2)
    context.fillStyle = rim
    context.fill()
    context.beginPath()
    context.arc(64, 64, 50, 0, Math.PI * 2)
    context.fillStyle = color
    context.fill()
    context.fillStyle = '#ffffff'
    if (path) {
      context.translate(64 - 12 * 2.7, 64 - 12 * 2.7)
      context.scale(2.7, 2.7)
      context.fill(new Path2D(path), 'evenodd')
      context.setTransform(1, 0, 0, 1, 0, 0)
    } else {
      context.font = '800 62px Besley, Georgia, serif'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(text ?? '', 64, 68)
    }
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    return texture
  }, [badge.kind])
  useEffect(() => () => map.dispose(), [map])
  return (
    <sprite position={[x, 1.1, z]} center={[-0.35, 0.1]} scale={0.52} renderOrder={30}>
      <spriteMaterial map={map} depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  )
}
