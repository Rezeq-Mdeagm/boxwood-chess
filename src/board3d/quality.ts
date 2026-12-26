import { ShaderChunk, setConsoleFunction } from 'three'
import type { Camera, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import type { Detail } from '../pieces/models/load.ts'

/** From the plainest to the finest picture. Slower devices start lower, so the frame rate never has to drop first. */
export interface Quality {
  /** Most pixels drawn per screen pixel, in each direction. */
  ratio: number
  /** Size of the shadow picture, and how far its edges are blurred. */
  shadow: number
  blur: number
  detail: Detail
}

export const QUALITIES: readonly Quality[] = [
  { ratio: 1, shadow: 512, blur: 2.4, detail: 'coarse' },
  { ratio: 1.25, shadow: 1024, blur: 4, detail: 'coarse' },
  { ratio: 1.5, shadow: 1024, blur: 4.5, detail: 'fine' },
  { ratio: 2, shadow: 2048, blur: 9, detail: 'fine' },
]

const SAMPLES = 12

/** Sets three up once, before anything is drawn. */
export const prepareThree = (): void => {
  // React Three Fiber still uses three's old clock, which works but logs a notice on every start.
  setConsoleFunction((type, message, ...rest) => {
    if (!String(message).includes('Clock: This module has been deprecated')) console[type as 'log'](message, ...rest)
  })
  softenShadows()
}

/** Builds every shader before the first picture, in the background where the browser can. */
export const compile = async (gl: WebGLRenderer, scene: Scene, camera: Camera): Promise<void> => {
  if (gl.extensions.has('KHR_parallel_shader_compile')) await gl.compileAsync(scene, camera)
  else gl.compile(scene, camera)
}

/** Blurs shadows with more samples than three uses by itself, which is what makes them look soft. */
const softenShadows = (): void => {
  const chunk = ShaderChunk.shadowmap_pars_fragment
  ShaderChunk.shadowmap_pars_fragment = chunk.replace(
    /shadow = \(\s*(?:texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( \d, 5, phi \) \* radius, shadowCoord\.z \) \) ?\+?\s*){5}\) \* 0\.2;/,
    `shadow = 0.0;
for (int tap = 0; tap < ${SAMPLES}; tap ++) {
  shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( tap, ${SAMPLES}, phi ) * radius, shadowCoord.z ) );
}
shadow /= ${SAMPLES}.0;`,
  )
}

/** Milliseconds a frame may take. Leaves room for everything else that happens at 60 frames per second. */
const BUDGET = 10

/** Resolves once the graphics card has finished everything it was given, without holding up the page. */
const finished = (context: WebGL2RenderingContext): Promise<void> =>
  new Promise((resolve) => {
    const fence = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0)
    context.flush()
    if (!fence) {
      resolve()
      return
    }
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      if (context.isContextLost() || context.clientWaitSync(fence, 0, 0) !== context.TIMEOUT_EXPIRED) {
        context.deleteSync(fence)
        port1.close()
        resolve()
      } else port2.postMessage(null)
    }
    port2.postMessage(null)
  })

/** How many milliseconds one full frame takes, shadows included. */
const timeFrame = async (gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): Promise<number> => {
  const context = gl.getContext() as WebGL2RenderingContext
  const draw = async () => {
    const start = performance.now()
    gl.shadowMap.needsUpdate = true
    gl.render(scene, camera)
    await finished(context)
    return performance.now() - start
  }
  // The first one also uploads everything, so it doesn't count.
  await draw()
  const once = await draw()
  return once > BUDGET * 3 ? once : Math.min(once, await draw())
}

/** Tries the finest picture first and steps down until a frame fits the budget. */
export const chooseQuality = async (
  gl: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  apply: (level: number) => void,
  stopped: () => boolean,
): Promise<number> => {
  for (let level = QUALITIES.length - 1; level > 0; level -= 1) {
    apply(level)
    const time = await timeFrame(gl, scene, camera)
    if (stopped() || time <= BUDGET) return level
    // Far too slow: don't waste time on the steps in between.
    if (time > BUDGET * 6) break
  }
  apply(0)
  return 0
}

/** Watches the frame rate while something moves, and says when to step down. */
export class FrameWatch {
  #frames = 0
  #total = 0

  /** Returns true when the last dozen frames were too slow. */
  add(seconds: number, moving: boolean): boolean {
    if (!moving || seconds > 0.25) {
      this.#frames = 0
      this.#total = 0
      return false
    }
    this.#frames += 1
    this.#total += seconds
    if (this.#frames < 12) return false
    const slow = this.#total / this.#frames > 1 / 48
    this.#frames = 0
    this.#total = 0
    return slow
  }
}
