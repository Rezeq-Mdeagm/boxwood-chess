import { MathUtils, Matrix4, Plane, Ray, Raycaster, Vector2, Vector3 } from 'three'
import type { Group, Mesh, PerspectiveCamera } from 'three'
import type { Color, PieceType, Square } from '../core/index.ts'

const FILES = 'abcdefgh'

/** The middle of a square. White sits at the near end, where z is positive. */
export const placeOf = (square: Square): [x: number, z: number] => [FILES.indexOf(square[0] as string) - 3.5, 4.5 - Number(square[1])]

export const squareAt = (x: number, z: number): Square | null => {
  const file = Math.floor(x + 4)
  const rank = Math.floor(4 - z) + 1
  return file >= 0 && file < 8 && rank >= 1 && rank <= 8 ? (`${FILES[file]}${rank}` as Square) : null
}

/** Height of each piece and the radius of its base and its body, for telling what a finger landed on. */
const BODY: Record<PieceType, { tall: number; base: number; body: number }> = {
  p: { tall: 0.95, base: 0.31, body: 0.17 },
  r: { tall: 1.04, base: 0.34, body: 0.25 },
  n: { tall: 1.18, base: 0.34, body: 0.25 },
  b: { tall: 1.38, base: 0.33, body: 0.17 },
  q: { tall: 1.6, base: 0.36, body: 0.22 },
  k: { tall: 1.85, base: 0.37, body: 0.2 },
}

export type Viewpoint = 'side' | 'top'

/** Angles in radians. `low` is how far the camera has come down from straight above. */
interface View {
  seat: number
  around: number
  low: number
  zoom: number
}

/** The camera never drops to the level of the pieces, and never wanders behind the opponent. */
export const LIMITS = { around: 1.25, low: [0, 1.22], zoom: [0.55, 1] } as const
/** Low enough to feel like sitting at the table, high enough that the back row doesn't hide the pawns. */
const SIDE_LOW = 0.62

interface Standing {
  group: Group
  /** The dark patch under the piece. It stays on the board when the piece is lifted. */
  foot: Mesh
  type: PieceType
  square: Square
  leaving: boolean
  scale: number
}

interface Glide {
  id: number
  from: Vector3
  to: Vector3
  hop: number
  /** Set on the first frame, so a slow start never makes a piece jump. */
  start: number | null
  lasts: number
  /** Straight up or down, for a piece that is picked or put back. */
  lift: boolean
}

const easeOut = (t: number) => 1 - (1 - t) ** 3
/** Goes a little too far and comes back. */
const spring = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2

/** How high a picked piece floats, and how high one is carried under a finger. */
const LIFT = 0.2
const CARRY = 0.34
const LIFT_MS = 190

/** A falling king, in thousandths of a second and degrees. It rocks back once, goes over and bounces, in time with its sound. */
const FALL: readonly [number, number][] = [[0, 0], [190, 0], [280, -7], [460, 97], [500, 84], [548, 97], [580, 92], [612, 97], [780, 97]]
const fallAt = (time: number): number => {
  const next = FALL.findIndex(([at]) => at > time)
  if (next <= 0) return next ? 97 : 0
  const [start, from] = FALL[next - 1] as [number, number]
  const [end, to] = FALL[next] as [number, number]
  const t = (time - start) / (end - start)
  return from + (to - from) * (to > from ? t * t : 1 - (1 - t) ** 2)
}

/**
 * Moves the camera and the pieces, and works out what a finger is pointing at.
 * It lives outside React, so dragging and turning never wait for a render.
 */
export class Rig {
  camera: PerspectiveCamera | null = null
  /** Asks for one more frame. Nothing is drawn unless something asks. */
  invalidate: () => void = () => {}
  /** Called when a piece has moved, so its shadow is drawn again. */
  onShadows: () => void = () => {}
  /** Called when the camera comes to rest. */
  onRest: () => void = () => {}
  /** Called while the camera swings to the other side of the table. */
  onSeat: (angle: number) => void = () => {}
  onFade: (solid: number) => void = () => {}

  #view: View = { seat: 0, around: 0, low: SIDE_LOW, zoom: 1 }
  #goal: View = { ...this.#view }
  #resting = false
  #pieces = new Map<number, Standing>()
  #glides = new Map<number, Glide>()
  #held: number | null = null
  #lifted: number | null = null
  #fall: { id: number; away: number; start: number | null } | null = null
  #fade: { start: number | null } | null = null
  #border = 0.3
  #caster = new Raycaster()
  #ground = new Plane(new Vector3(0, 1, 0), 0)
  #still = false

  // ---- Camera ----

  setMotion(reduced: boolean): void {
    this.#still = reduced
  }

  setBorder(border: number): void {
    this.#border = border
    this.#wake()
  }

  /** Puts the camera on a player's side of the table. The first call jumps there, later ones swing. */
  sit(color: Color, jump: boolean): void {
    const angle = color === 'w' ? 0 : Math.PI
    this.#goal.seat = angle
    if (jump || this.#still) {
      this.#view.seat = angle
      this.onSeat(angle)
    }
    this.#wake()
  }

  look(from: Viewpoint, jump = false): void {
    Object.assign(this.#goal, { around: 0, low: from === 'top' ? 0 : SIDE_LOW, zoom: 1 })
    if (jump || this.#still) Object.assign(this.#view, { ...this.#goal, seat: this.#view.seat })
    this.#wake()
  }

  orbit(dx: number, dy: number): void {
    this.#goal.around = MathUtils.clamp(this.#goal.around - dx, -LIMITS.around, LIMITS.around)
    this.#goal.low = MathUtils.clamp(this.#goal.low - dy, ...LIMITS.low)
    // Follow the finger exactly. Only the way back is smoothed.
    this.#view.around = this.#goal.around
    this.#view.low = this.#goal.low
    this.#wake()
  }

  /** Close to one of the two set views, the camera settles into it. Returns that view, if any. */
  settle(): Viewpoint | null {
    const { around, low } = this.#goal
    if (low < 0.2) {
      this.look('top')
      return 'top'
    }
    if (Math.abs(around) < 0.14 && Math.abs(low - SIDE_LOW) < 0.12) {
      this.look('side')
      return 'side'
    }
    return null
  }

  zoomBy(factor: number): void {
    this.#goal.zoom = MathUtils.clamp(this.#goal.zoom * factor, ...LIMITS.zoom)
    this.#view.zoom = this.#goal.zoom
    this.#wake()
  }

  #wake(): void {
    this.#resting = false
    this.invalidate()
  }

  /** Places the camera so that the whole board and the tallest piece always fit, from every angle. */
  aim(): void {
    const { camera } = this
    if (!camera) return
    const { seat, around, low, zoom } = this.#view
    const turn = seat + around
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
    const back = new Vector3(sin * Math.sin(low), Math.cos(low), cos * Math.sin(low))
    const right = new Vector3(cos, 0, -sin)
    const up = new Vector3(-sin * Math.cos(low), Math.sin(low), -cos * Math.cos(low))
    const edge = 4 + this.#border
    const tall = 1.9
    const points: Vector3[] = []
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        points.push(new Vector3(x * edge, 0, z * edge), new Vector3(x * edge, -0.26, z * edge), new Vector3(x * 3.7, tall, z * 3.7))
      }
    }
    const tanY = Math.tan(MathUtils.degToRad(camera.fov / 2)) * 0.985
    const tanX = tanY * camera.aspect
    const fit = (axis: Vector3, tan: number) => {
      let high = -Infinity
      let bottom = Infinity
      for (const point of points) {
        const across = point.dot(axis)
        const toward = point.dot(back)
        high = Math.max(high, across + toward * tan)
        bottom = Math.min(bottom, across - toward * tan)
      }
      return { distance: (high - bottom) / (2 * tan), shift: (high + bottom) / 2 }
    }
    const [wide, tallFit] = [fit(right, tanX), fit(up, tanY)]
    const distance = Math.max(wide.distance, tallFit.distance) * zoom
    camera.position
      .copy(back)
      .multiplyScalar(distance)
      .addScaledVector(right, wide.shift)
      .addScaledVector(up, tallFit.shift)
    camera.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(right, up, back))
    camera.updateMatrixWorld(true)
  }

  #moveCamera(seconds: number): boolean {
    const { seat, around, low, zoom } = this.#goal
    const view = this.#view
    const off = Math.max(Math.abs(seat - view.seat), Math.abs(around - view.around), Math.abs(low - view.low), Math.abs(zoom - view.zoom))
    if (off < 0.0006) {
      Object.assign(view, this.#goal)
      if (!this.#resting) {
        this.#resting = true
        this.onSeat(view.seat)
        this.aim()
        this.onRest()
      }
      return false
    }
    const pull = 1 - Math.exp(-seconds * 9)
    const turned = view.seat !== seat
    for (const key of ['seat', 'around', 'low', 'zoom'] as const) view[key] += (this.#goal[key] - view[key]) * pull
    if (turned) this.onSeat(view.seat)
    this.aim()
    return true
  }

  // ---- Pieces ----

  /** A piece has appeared on the board. */
  add(id: number, standing: Standing): void {
    this.#pieces.set(id, standing)
    const [x, z] = placeOf(standing.square)
    moveTo(standing, x, 0, z)
    this.#changed()
  }

  remove(id: number): void {
    this.#pieces.delete(id)
    this.#glides.delete(id)
    if (this.#held === id) this.#held = null
    if (this.#lifted === id) this.#lifted = null
    if (this.#fall?.id === id) this.#fall = null
    this.#changed()
  }

  /** Raises the picked piece a little. Null puts it down again. */
  lift(id: number | null): void {
    const before = this.#lifted
    if (before === id) return
    this.#lifted = id
    for (const each of [before, id]) {
      const piece = each === null ? undefined : this.#pieces.get(each)
      if (!piece || each === null || this.#held === each) continue
      // A piece that is already on its way to another square only changes the height it arrives at.
      const glide = this.#glides.get(each)
      if (glide && !glide.lift) glide.to.y = each === id ? LIFT : 0
      else this.send(each, piece.square, LIFT_MS)
    }
  }

  /** Knocks a checkmated king over, away from the piece that got it. Null stands every king up again. */
  topple(id: number | null, away = 1): void {
    if (this.#fall?.id === id && this.#fall?.away === away) return
    const before = this.#fall && this.#pieces.get(this.#fall.id)
    if (before) {
      before.group.rotation.z = 0
      before.foot.visible = !before.leaving
      const [x, z] = placeOf(before.square)
      moveTo(before, x, 0, z)
    }
    this.#fall = id === null ? null : { id, away, start: this.#still ? -Infinity : null }
    this.#changed()
  }

  /** A pawn became something else, or the piece size changed. */
  reshape(id: number, type: PieceType, scale: number): void {
    const piece = this.#pieces.get(id)
    if (!piece) return
    Object.assign(piece, { type, scale })
    this.#changed()
  }

  /** Sends a piece to its square, from wherever it is now. */
  send(id: number, square: Square, lasts: number): void {
    const piece = this.#pieces.get(id)
    if (!piece) return
    piece.square = square
    if (this.#held === id) return
    const [x, z] = placeOf(square)
    const to = new Vector3(x, this.#lifted === id ? LIFT : 0, z)
    const from = piece.group.position.clone()
    const far = Math.hypot(to.x - from.x, to.z - from.z)
    if (this.#still || (far < 0.001 && Math.abs(from.y - to.y) < 0.001)) {
      moveTo(piece, x, to.y, z)
      this.#glides.delete(id)
    } else {
      const lift = far < 0.001
      // Knights jump. Everything else barely leaves the board. A piece let go by a finger just comes down.
      const hop = lift || from.y > (LIFT + CARRY) / 2 ? 0 : piece.type === 'n' ? 0.55 : Math.min(0.16, far * 0.05)
      this.#glides.set(id, { id, from, to, hop, start: null, lasts, lift })
    }
    this.#changed()
  }

  leave(id: number): void {
    const piece = this.#pieces.get(id)
    if (!piece) return
    piece.leaving = true
    this.#fade = { start: null }
    this.onFade(1)
    this.#changed()
  }

  hold(id: number): void {
    this.#held = id
    this.#glides.delete(id)
  }

  /** The held piece stands where the finger points, a little above the board. */
  carry(x: number, y: number): Square | null {
    const piece = this.#held === null ? null : this.#pieces.get(this.#held)
    const point = this.pointAt(x, y)
    if (!piece || !point) return null
    moveTo(piece, MathUtils.clamp(point.x, -4.4, 4.4), CARRY, MathUtils.clamp(point.z, -4.4, 4.4))
    this.#changed()
    return squareAt(point.x, point.z)
  }

  /** Lets go. The piece returns to its own square unless a move sends it elsewhere. */
  drop(lasts: number): void {
    const id = this.#held
    this.#held = null
    const piece = id === null ? null : this.#pieces.get(id)
    if (piece && id !== null) this.send(id, piece.square, lasts)
  }

  #changed(): void {
    this.onShadows()
    this.invalidate()
  }

  #movePieces(now: number): boolean {
    for (const glide of this.#glides.values()) {
      const piece = this.#pieces.get(glide.id)
      glide.start ??= now
      const t = Math.min(1, (now - glide.start) / glide.lasts)
      if (piece) {
        const eased = glide.lift && glide.to.y > glide.from.y ? spring(t) : easeOut(t)
        const at = new Vector3().lerpVectors(glide.from, glide.to, eased)
        moveTo(piece, at.x, at.y + Math.sin(Math.PI * eased) * glide.hop, at.z)
      }
      if (t >= 1) this.#glides.delete(glide.id)
      this.onShadows()
    }
    if (this.#fade) {
      this.#fade.start ??= now
      const solid = 1 - Math.min(1, (now - this.#fade.start) / 180)
      this.onFade(solid)
      this.onShadows()
      if (solid <= 0) this.#fade = null
    }
    return this.#fallOn(now) || this.#glides.size > 0 || this.#fade !== null
  }

  #fallOn(now: number): boolean {
    const fall = this.#fall
    const king = fall && this.#pieces.get(fall.id)
    if (!fall || !king) return false
    fall.start ??= now
    const time = now - fall.start
    const last = FALL.at(-1)?.[0] ?? 0
    const angle = MathUtils.degToRad(fallAt(Math.min(time, last)))
    // It turns over the edge of its base, not over its middle.
    const edge = BODY.k.base * king.group.scale.y
    const [x, z] = placeOf(king.square)
    king.group.rotation.z = -fall.away * angle
    king.group.position.set(x + fall.away * edge * (1 - Math.cos(angle)), edge * Math.max(0, Math.sin(angle)), z)
    king.foot.visible = angle === 0
    if (time > last + 40) return false
    this.onShadows()
    return true
  }

  /** Moves everything one frame on. Returns whether another frame is needed. */
  step(seconds: number, now: number): boolean {
    const camera = this.#moveCamera(Math.min(seconds, 1 / 24))
    const pieces = this.#movePieces(now)
    return camera || pieces
  }

  get busy(): boolean {
    return !this.#resting || this.#glides.size > 0 || this.#fade !== null || this.#held !== null
  }

  // ---- Pointing ----

  #ray(x: number, y: number): Ray | null {
    if (!this.camera) return null
    this.#caster.setFromCamera(new Vector2(x, y), this.camera)
    return this.#caster.ray
  }

  /** Where a point on the screen meets the board. Screen points run from -1 to 1. */
  pointAt(x: number, y: number): Vector3 | null {
    return this.#ray(x, y)?.intersectPlane(this.#ground, new Vector3()) ?? null
  }

  /** The square of the nearest piece under the pointer, or the bare square behind it. */
  pick(x: number, y: number): Square | null {
    const ray = this.#ray(x, y)
    if (!ray) return null
    let nearest = Infinity
    let found: Square | null = null
    for (const { group, type, square, leaving, scale } of this.#pieces.values()) {
      if (leaving) continue
      const { tall, base, body } = BODY[type]
      const at = Math.min(
        hitPost(ray, group.position, base * scale, 0.24 * scale),
        hitPost(ray, group.position, body * scale, tall * scale),
      )
      if (at < nearest) [nearest, found] = [at, square]
    }
    if (found) return found
    const point = ray.intersectPlane(this.#ground, new Vector3())
    return point ? squareAt(point.x, point.z) : null
  }

  /** Where a point in the scene lands on the screen, from 0 to 1. */
  project(x: number, y: number, z: number): [number, number] {
    if (!this.camera) return [0, 0]
    const point = new Vector3(x, y, z).project(this.camera)
    return [(point.x + 1) / 2, (1 - point.y) / 2]
  }
}

const moveTo = ({ group, foot }: Standing, x: number, y: number, z: number) => {
  group.position.set(x, y, z)
  foot.position.y = 0.004 - y / (group.scale.y || 1)
}

/** Distance along a ray to an upright post, or infinity. */
const hitPost = (ray: Ray, foot: Vector3, radius: number, tall: number): number => {
  const { origin, direction } = ray
  const [ox, oz] = [origin.x - foot.x, origin.z - foot.z]
  const a = direction.x ** 2 + direction.z ** 2
  const b = ox * direction.x + oz * direction.z
  const c = ox ** 2 + oz ** 2 - radius ** 2
  let nearest = Infinity
  const inside = b * b - a * c
  if (a > 1e-9 && inside >= 0) {
    const t = (-b - Math.sqrt(inside)) / a
    const y = origin.y + direction.y * t - foot.y
    if (t > 0 && y >= 0 && y <= tall) nearest = t
  }
  // The top, seen from above.
  if (direction.y < -1e-6) {
    const t = (foot.y + tall - origin.y) / direction.y
    if (t > 0 && (ox + direction.x * t) ** 2 + (oz + direction.z * t) ** 2 <= radius ** 2) nearest = Math.min(nearest, t)
  }
  return nearest
}
