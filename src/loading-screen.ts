const splash = document.querySelector<HTMLElement>('#game-loading')!
// The preview pages have a plain splash with no bar.
const bar = splash.querySelector<HTMLElement>('.splash-progress')
const percent = splash.querySelector<HTMLElement>('#loading-percent')
let done = 0

function show(value: number) {
  done = value
  bar?.style.setProperty('--done', value + '%')
  if (percent) percent.textContent = Math.round(value) + '%'
}

/** Moves the bar on to a stage of loading. It never goes backwards. */
export function loadingStage(value: number, what?: string) {
  if (what) {
    const label = splash.querySelector('#loading-what')
    if (label) label.textContent = what
  }
  show(Math.max(done, value))
}

// The total download is not known in advance, so each model or picture that arrives covers part of what is left.
if (bar && 'PerformanceObserver' in window) {
  new PerformanceObserver(list => {
    const arrived = list.getEntries().filter(({ name }) => /\.(glb|webp|png|woff2)(\?|$)/.test(name)).length
    if (!splash.hidden && arrived) show(done + (96 - done) * (1 - .84 ** arrived))
  }).observe({ type: 'resource', buffered: true })
}

export function finishLoading() {
  show(100)
  if (splash.matches('[popover]') && splash.togglePopover) splash.togglePopover(false)
  splash.hidden = true
}

function cover() {
  show(0)
  splash.hidden = false
  // Menus are modal dialogs, which only a popover can cover.
  if (splash.matches('[popover]') && splash.togglePopover) splash.togglePopover(true)
}

export function navigateTo(url: string | URL) {
  cover()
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
  if (url.origin === location.origin && url.pathname + url.search !== location.pathname + location.search) cover()
})

export function startupError(canvas: HTMLCanvasElement, track: string) {
  // A missing model or failed import can also interrupt startup.
  if (!canvas.getContext('webgl2')) return track + ' needs a browser with WebGL 2 enabled.'
  return track + ' could not load. Check your connection and reload the page.'
}
