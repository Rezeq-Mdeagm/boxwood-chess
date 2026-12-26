import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three'
import type { Group, Texture } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { farFrom } from '../board/MoveMarks.tsx'
import type { Reach } from '../board/MoveMarks.tsx'
import type { PieceType, Square } from '../core/index.ts'
import { reducedMotion } from '../board/use-board-input.ts'
import { placeOf } from './rig.ts'

const FLAT = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
const BEAD = new SphereGeometry(0.14, 24, 16)
const DANGER = '#ff4d24'
/** Four arcs of a ring that lies on the board. */
const TARGET = mergeGeometries(
  [0, 1, 2, 3].map((quarter) => new TorusGeometry(0.455, 0.034, 10, 18, (50 * Math.PI) / 180).rotateX(-Math.PI / 2).rotateY((quarter * Math.PI) / 2)),
)

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const easeOut = (t: number) => 1 - (1 - t) ** 3
/** Goes a little too far and comes back. */
const spring = (t: number) => 1 + 2.9 * (t - 1) ** 3 + 1.9 * (t - 1) ** 2

/** Everything the beads and targets are made of. It stays in the scene, so nothing has to be prepared mid-game. */
export const useReachMaterials = (highlight: string) => {
  const materials = useMemo(
    () => ({
      bead: new MeshStandardMaterial({ color: highlight, emissive: highlight, emissiveIntensity: 0.16, roughness: 0.12, metalness: 0.25, envMapIntensity: 1.5 }),
      target: new MeshStandardMaterial({ color: DANGER, emissive: DANGER, emissiveIntensity: 0.5, roughness: 0.3, metalness: 0.1 }),
    }),
    [highlight],
  )
  useLayoutEffect(() => () => Object.values(materials).forEach((material) => material.dispose()), [materials])
  return materials
}

type Materials = ReturnType<typeof useReachMaterials>

/** Kept out of sight, so the graphics card has both materials ready before the first piece is picked. */
export const ReachWarmUp = ({ materials }: { materials: Materials }) => (
  <group visible={false}>
    <mesh geometry={BEAD} material={materials.bead} />
    <mesh geometry={TARGET} material={materials.target} />
  </group>
)

/** Where the picked piece can go, in 3D: beads that shoot out of it, and a ring that closes in on each capture. */
export const Reach3D = ({
  from,
  type,
  moves,
  materials,
  patch,
}: {
  from: Square
  type: PieceType | undefined
  moves: readonly Reach[]
  materials: Materials
  /** The dark spot under a bead or a ring, in a tone that suits the square. */
  patch: (square: Square, takes: boolean) => Texture
}) => {
  const group = useRef<Group>(null)
  const born = useRef<number | null>(null)
  const still = useRef(reducedMotion())
  const patches = useMemo(
    () =>
      moves.map(
        ({ square, takes }) =>
          new MeshBasicMaterial({ map: patch(square, takes), transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -5 }),
      ),
    [moves, patch],
  )
  useLayoutEffect(() => () => patches.forEach((material) => material.dispose()), [patches])

  const place = (now: number): boolean => {
    let moving = false
    const [startX, startZ] = placeOf(from)
    moves.forEach(({ square, takes }, index) => {
      const mark = group.current?.children[index]
      if (!mark) return
      const [x, z] = placeOf(square)
      const far = farFrom(from, square)
      const age = still.current ? 9999 : now - (born.current ?? now)
      if (takes) {
        const t = clamp((age - 40 - far * 30) / 400)
        const size = t <= 0 ? 0.0001 : 1.75 - 0.75 * spring(t)
        mark.position.set(x, 0.05, z)
        mark.scale.set(size, 1, size)
        mark.rotation.y = -2.6 * (1 - easeOut(t))
        if (t < 1) moving = true
        return
      }
      const lasts = 130 + far * 26
      const t = clamp(age / lasts)
      const landed = clamp((age - lasts) / 190)
      const eased = easeOut(t)
      const hop = type === 'n' ? 1.05 : 0.12
      mark.position.set(startX + (x - startX) * eased, 0.11 + 0.18 * (1 - eased) + Math.sin(Math.PI * t) * hop, startZ + (z - startZ) * eased)
      const bounce = t < 1 ? 0.5 + 0.5 * t : 1 + 0.42 * Math.sin(Math.PI * landed) * (1 - landed * 0.4)
      mark.scale.setScalar(Math.max(0.0001, bounce))
      if (landed < 1) moving = true
    })
    return moving
  }

  // Put everything at its starting point before the first picture is drawn.
  useLayoutEffect(() => {
    born.current = null
    place(0)
  })
  const done = useRef(false)
  useFrame((state) => {
    if (done.current) return
    const now = performance.now()
    born.current ??= now
    if (place(now)) state.invalidate()
    else done.current = true
  })

  return (
    <group ref={group}>
      {moves.map(({ square, takes }, index) => (
        <group key={square}>
          {takes ? (
            <>
              <mesh geometry={FLAT} material={patches[index] as MeshBasicMaterial} scale={1.08} position-y={-0.044} renderOrder={3} />
              <mesh geometry={TARGET} material={materials.target} />
            </>
          ) : (
            <>
              <mesh geometry={FLAT} material={patches[index] as MeshBasicMaterial} scale={1.05} position-y={-0.104} renderOrder={3} />
              <mesh geometry={BEAD} material={materials.bead} />
            </>
          )}
        </group>
      ))}
    </group>
  )
}
