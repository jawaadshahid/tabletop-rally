const splash = document.querySelector<HTMLElement>('#game-loading')!

export function finishLoading() {
  splash.hidden = true
}

export function navigateTo(url: string | URL) {
  splash.hidden = false
  location.assign(url)
}

addEventListener('pageshow', event => {
  if (event.persisted) finishLoading()
})

document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  const link = (event.target as Element | null)?.closest('a[href]') as HTMLAnchorElement | null
  if (!link || link.target || link.download) return
  const url = new URL(link.href)
  if (url.origin === location.origin && url.pathname + url.search !== location.pathname + location.search) {
    splash.hidden = false
  }
})

export function startupError(canvas: HTMLCanvasElement, track: string) {
  // A missing model or failed import can also interrupt startup.
  if (!canvas.getContext('webgl2')) return track + ' needs a browser with WebGL 2 enabled.'
  return track + ' could not load. Check your connection and reload the page.'
}
