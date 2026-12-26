import { createRequire } from 'node:module'
import { Engine } from '../../src/engine/engine.ts'
import type { EnginePort } from '../../src/engine/engine.ts'

interface NodeStockfish {
  processCommand: (command: string) => void
  terminate?: () => void
  listener?: (line: string) => void
}

const require = createRequire(import.meta.url)

/** Runs the same engine build the browser uses, inside the test process. Records every command it is sent. */
export const nodeEngine = (): { engine: Engine; sent: string[] } => {
  const sent: string[] = []
  const load = require('stockfish') as (kind: string, listener: (line: string) => void) => Promise<NodeStockfish> | NodeStockfish
  const engine = new Engine(() => {
    const port: EnginePort = { postMessage: () => {}, terminate: () => {}, onmessage: null, onerror: null }
    const queue: string[] = []
    let ready: NodeStockfish | null = null
    void Promise.resolve(load('lite-single', (line) => port.onmessage?.({ data: line }))).then((instance) => {
      ready = instance
      for (const command of queue) instance.processCommand(command)
    })
    port.postMessage = (command) => {
      sent.push(command)
      // Post on the next turn, the way a worker would.
      setTimeout(() => (ready ? ready.processCommand(command) : queue.push(command)), 0)
    }
    port.terminate = () => ready?.terminate?.()
    return port
  })
  return { engine, sent }
}
