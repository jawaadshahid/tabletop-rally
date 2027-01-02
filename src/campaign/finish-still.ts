// The last picture of the finale's first part, kept on this device for the moment that the next page takes to load: that waits behind it, and
// starts with the same picture (finish-place.ts). Nothing is sent anywhere.
const key = 'rally-finale-still'

/** Right after the canvas has been drawn, and before the browser clears it. */
export function keepStill(canvas: HTMLCanvasElement) {
  try {
    const small = document.createElement('canvas')
    small.width = canvas.clientWidth
    small.height = canvas.clientHeight
    small.getContext('2d')!.drawImage(canvas, 0, 0, small.width, small.height)
    sessionStorage.setItem(key, small.toDataURL('image/jpeg', .82))
  } catch { /* Private browsing: the next page loads on a plain ground, as others do. */ }
}
/** That picture, once. */
export function takeStill() {
  try {
    const still = sessionStorage.getItem(key)
    sessionStorage.removeItem(key)
    return still?.startsWith('data:image/jpeg') ? still : undefined
  } catch { /* Private browsing. */ }
}
