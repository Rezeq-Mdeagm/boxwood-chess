import { SOUNDS, renderSound } from './synth.ts'

// Runs in its own worker. It makes every sound once, hands them over and stops.
const page = self as unknown as { postMessage: (message: unknown, transfer: Transferable[]) => void; close: () => void }
for (const name of SOUNDS) {
  const samples = renderSound(name)
  page.postMessage({ name, samples }, [samples.buffer])
}
page.close()
