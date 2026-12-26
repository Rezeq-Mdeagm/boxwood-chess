/** Saves the app on the device, so it opens without internet. Runs once the first screen has settled. */
export const startOffline = (): void => {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  let swapping = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swapping) location.reload()
  })
  navigator.serviceWorker
    .register('/sw.js')
    .then((registration) => {
      // A new version waits until it can't get in the way: only on the home screen, before anything has been tapped.
      const waiting = registration.waiting
      if (waiting && location.pathname === '/' && !navigator.userActivation?.hasBeenActive) {
        swapping = true
        waiting.postMessage({ type: 'SKIP_WAITING' })
      }
    })
    .catch(() => {
      // Private windows and some browsers don't allow it. The app still works online.
    })
}
