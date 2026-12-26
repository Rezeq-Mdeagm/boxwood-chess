import { chromium } from 'playwright'
import { createServer } from 'vite'

/** Opens tools/studio.html in a browser that can draw 3D without a graphics card. */
export const openStudio = async () => {
  const server = await createServer({ server: { port: 0 }, logLevel: 'error' })
  await server.listen()
  const { port } = server.httpServer.address()
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  })
  const page = await browser.newPage()
  page.on('pageerror', (error) => console.error(error.message))
  await page.goto(`http://localhost:${port}/tools/studio.html`)
  await page.waitForFunction(() => Boolean(window.studio))
  return {
    page,
    close: async () => {
      await browser.close()
      await server.close()
    },
  }
}
