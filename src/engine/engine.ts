import { START_FEN } from '../core/index.ts'
import { LineCollector, parseBestMove, parseInfo } from './uci.ts'
import type { EngineLine } from './uci.ts'

/** The part of a Web Worker the engine needs. Tests pass in their own. */
export interface EnginePort {
  postMessage: (command: string) => void
  terminate: () => void
  onmessage: ((event: { data: unknown }) => void) | null
  onerror: ((event: unknown) => void) | null
}

/** Higher wins. A move for the opponent always goes before a hint, a hint before analysis, and all of them before games reviewed on the side. */
export const PRIORITY = { move: 3, hint: 2, analysis: 1, background: 0 } as const
export type SearchKind = keyof typeof PRIORITY

export interface SearchRequest {
  kind: SearchKind
  /** Every move of the game, so the engine can see repetitions. */
  moves: readonly string[]
  startFen?: string
  /** For example "go depth 8 movetime 300". */
  go: string
  multiPv?: number
  /** Null means full strength. */
  elo?: number | null
  onLine?: (line: EngineLine) => void
}

export interface SearchResult {
  best: string | null
  lines: EngineLine[]
}

interface Job {
  id: number
  request: SearchRequest
  resolve: (result: SearchResult | null) => void
  reject: (error: Error) => void
  lines: LineCollector
  canceled: boolean
}

export class EngineError extends Error {
  override name = 'EngineError'
}

const START_LIMIT = 30_000
/** If the engine ignores "stop" for this long, something is wrong and it gets restarted. */
const STOP_LIMIT = 4000

/**
 * Talks to Stockfish. It runs one search at a time. A new search replaces a less important one:
 * the engine is told to stop, and the next search starts only after its "bestmove" arrives.
 */
export class Engine {
  #create: () => EnginePort
  #port: EnginePort | null = null
  #starting: Promise<void> | null = null
  #running: Job | null = null
  #waiting: Job[] = []
  #nextId = 1
  #waiters: { until: string; done: () => void }[] = []
  #watchdog: ReturnType<typeof setTimeout> | undefined

  constructor(create: () => EnginePort) {
    this.#create = create
  }

  /** Loads the engine. Safe to call more than once. */
  start(): Promise<void> {
    this.#starting ??= this.#boot().catch((error: unknown) => {
      this.#shutDown()
      throw error instanceof EngineError ? error : new EngineError('The chess engine could not start.')
    })
    return this.#starting
  }

  /**
   * Runs a search. Resolves with null if it was canceled or replaced, so callers can never
   * mistake an old answer for a new one.
   */
  search(request: SearchRequest): Promise<SearchResult | null> {
    return new Promise((resolve, reject) => {
      const job: Job = { id: this.#nextId++, request, resolve, reject, lines: new LineCollector(), canceled: false }
      // Only the newest request of each kind matters.
      this.#drop((other) => other.request.kind === request.kind)
      this.#waiting.push(job)
      this.#waiting.sort((a, b) => PRIORITY[b.request.kind] - PRIORITY[a.request.kind] || a.id - b.id)
      const running = this.#running
      if (running && !running.canceled && PRIORITY[request.kind] >= PRIORITY[running.request.kind]) this.#stop()
      this.start().then(
        () => this.#next(),
        (error: Error) => {
          this.#waiting = this.#waiting.filter((other) => other !== job)
          reject(error)
        },
      )
    })
  }

  /** Cancels searches of one kind, or all of them. */
  cancel(kind?: SearchKind): void {
    const matches = (job: Job) => !kind || job.request.kind === kind
    this.#drop(matches)
    if (this.#running && !this.#running.canceled && matches(this.#running)) this.#stop()
  }

  /** Clears what the engine remembers from the last game. */
  async newGame(): Promise<void> {
    this.cancel()
    await this.start()
    this.#send('ucinewgame')
  }

  close(): void {
    this.cancel()
    this.#shutDown()
  }

  get busy(): boolean {
    return Boolean(this.#running)
  }

  #drop(matches: (job: Job) => boolean): void {
    const dropped = this.#waiting.filter(matches)
    this.#waiting = this.#waiting.filter((job) => !matches(job))
    for (const job of dropped) job.resolve(null)
  }

  async #boot(): Promise<void> {
    const port = this.#create()
    this.#port = port
    let failed: ((error: Error) => void) | null = null
    const failure = new Promise<never>((_resolve, reject) => {
      failed = reject
    })
    port.onmessage = (event) => {
      for (const line of String(event.data).split('\n')) this.#receive(line)
    }
    port.onerror = () => {
      failed?.(new EngineError('The chess engine could not start.'))
      this.#crash()
    }
    const timer = setTimeout(() => failed?.(new EngineError('The chess engine took too long to start.')), START_LIMIT)
    try {
      const ready = (async () => {
        await this.#ask('uci', 'uciok')
        await this.#ask('isready', 'readyok')
      })()
      await Promise.race([ready, failure])
    } finally {
      clearTimeout(timer)
      failure.catch(() => {})
    }
  }

  #ask(command: string, until: string): Promise<void> {
    return new Promise((resolve) => {
      this.#waiters.push({ until, done: resolve })
      this.#send(command)
    })
  }

  #send(command: string): void {
    this.#port?.postMessage(command)
  }

  #next(): void {
    if (this.#running || !this.#port) return
    const job = this.#waiting.shift()
    if (!job) return
    this.#running = job
    const { request } = job
    const elo = request.elo ?? null
    // These settings carry over from the last search, so set all of them every time.
    this.#send(`setoption name MultiPV value ${request.multiPv ?? 1}`)
    this.#send(`setoption name UCI_LimitStrength value ${elo !== null}`)
    if (elo !== null) this.#send(`setoption name UCI_Elo value ${elo}`)
    const start = request.startFen && request.startFen !== START_FEN ? `fen ${request.startFen}` : 'startpos'
    this.#send(`position ${start}${request.moves.length ? ` moves ${request.moves.join(' ')}` : ''}`)
    this.#send(request.go)
  }

  #stop(): void {
    const job = this.#running
    if (!job || job.canceled) return
    job.canceled = true
    job.resolve(null)
    this.#send('stop')
    clearTimeout(this.#watchdog)
    this.#watchdog = setTimeout(() => this.#crash(), STOP_LIMIT)
  }

  #receive(line: string): void {
    const waiter = this.#waiters.findIndex((entry) => line.trim() === entry.until)
    if (waiter >= 0) {
      this.#waiters.splice(waiter, 1)[0]?.done()
      return
    }
    const job = this.#running
    if (!job) return
    const best = parseBestMove(line)
    if (best !== undefined) {
      clearTimeout(this.#watchdog)
      this.#running = null
      if (!job.canceled) job.resolve({ best, lines: job.lines.result() })
      this.#next()
      return
    }
    if (job.canceled) return
    const info = parseInfo(line)
    if (!info) return
    job.lines.add(info)
    job.request.onLine?.(info)
  }

  /** The worker died or froze. Fail the current search and start again on the next one. */
  #crash(): void {
    const job = this.#running
    this.#shutDown()
    if (job && !job.canceled) job.reject(new EngineError('The chess engine stopped working.'))
    if (this.#waiting.length) {
      this.start().then(
        () => this.#next(),
        (error: Error) => {
          const waiting = this.#waiting
          this.#waiting = []
          for (const other of waiting) other.reject(error)
        },
      )
    }
  }

  #shutDown(): void {
    clearTimeout(this.#watchdog)
    this.#running = null
    this.#starting = null
    this.#waiters = []
    if (this.#port) {
      this.#port.onmessage = null
      this.#port.onerror = null
      this.#port.terminate()
      this.#port = null
    }
  }
}

let shared: Engine | null = null

/** The one engine the whole app uses, in its own Web Worker. */
export const engine = (): Engine => {
  shared ??= new Engine(() => new Worker('/engine/stockfish-19-lite-single.js') as unknown as EnginePort)
  return shared
}

let warmed = false
/** Loads the engine quietly in the background, so the first reply is as quick as the rest. */
export const warmUpEngine = (): void => {
  if (warmed) return
  warmed = true
  const run = () => {
    engine()
      .search({ kind: 'analysis', moves: [], go: 'go depth 4' })
      .catch(() => {})
  }
  const idle = window.requestIdleCallback as typeof window.requestIdleCallback | undefined
  if (idle) idle(run, { timeout: 1500 })
  else setTimeout(run, 300)
}
