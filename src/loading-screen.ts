import { onDownload } from './download.ts'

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
  if (what && label) label.textContent = what
  news()
  show(Math.max(done, value))
}

// How far the bar goes for downloads. Files give their size only as they start to arrive, so to begin with a track is taken to be about as
// big as the smallest one. Otherwise the first small file would fill the bar.
const from = 20, to = 80, least = 8e6
let downloading = false
onDownload((got, total) => {
  downloading = true
  if (splash.hidden) return
  news()
  show(Math.max(done, from + (to - from) * got / Math.max(least, total)))
})

// The menu's pictures are not downloaded by the game itself, so there each one that arrives covers part of what is left.
if (bar && 'PerformanceObserver' in window) {
  new PerformanceObserver(list => {
    const arrived = list.getEntries().filter(({ name }) => /\.(webp|png|woff2)(\?|$)/.test(name)).length
    if (!splash.hidden && !downloading && arrived) show(done + (96 - done) * (1 - .84 ** arrived))
  }).observe({ type: 'resource', buffered: true })
}

// A file that stops arriving is asked for again (download.ts), and the track fails after a few tries. This is for whatever else could
// stop, such as a piece of the game's code: after this many seconds with no news the driver is offered another try.
const patience = 45
const label = splash.querySelector('#loading-what'), retry = splash.querySelector<HTMLElement>('#loading-retry')
let silent = 0, failed = false, watch: ReturnType<typeof setInterval> | undefined, loading = ''
function news() {
  silent = 0
  // Once a track has failed, files still on their way change nothing.
  if (failed || retry?.hidden !== false) return
  retry.hidden = true
  if (label) label.textContent = 'Loading ' + loading
}
function offerRetry(what: string) {
  if (label) label.textContent = what
  if (retry) retry.hidden = false
}
splash.querySelector('#loading-again')?.addEventListener('click', () => navigateTo(location.href))

/** Starts on a track, whose loading is watched from here on. */
export function loadingTrack(name: string) {
  loading = name
  loadingStage(12, 'Loading ' + name)
  clearInterval(watch)
  silent = 0
  // Seconds are counted in ticks, so that time spent building the track, or put away, is not taken for waiting.
  watch = setInterval(() => { if (!document.hidden && ++silent === patience) offerRetry(name + ' is taking a while') }, 1000)
}

/** The track will not load. The loading screen stays, with a way to try again. */
export function loadingFailed() {
  failed = true
  clearInterval(watch)
  offerRetry(loading + ' didn’t load')
}

let whenDone: (() => void) | undefined
/** Calls back once, when the loading screen first goes. For load-times.ts. */
export function onLoadingDone(heard: () => void) {
  whenDone = heard
}

/** Everything is ready, but the browser stays silent until it is touched. The loading screen waits for that, anywhere on it. */
export function waitForStart() {
  const start = splash.querySelector<HTMLButtonElement>('#loading-start')
  if (!start || splash.hidden) return Promise.resolve()
  show(100)
  if (label) label.textContent = 'Ready'
  start.hidden = false
  start.focus({ preventScroll: true })
  return new Promise<void>(done => splash.addEventListener('click', () => {
    start.hidden = true
    done()
  }, { once: true }))
}

export function finishLoading() {
  clearInterval(watch)
  if (retry) retry.hidden = true
  show(100)
  if (splash.matches('[popover]') && splash.togglePopover) splash.togglePopover(false)
  splash.hidden = true
  whenDone?.()
  whenDone = undefined
}

function cover() {
  clearInterval(watch)
  if (retry) retry.hidden = true
  if (label) label.textContent = 'Loading'
  show(0)
  splash.hidden = false
  // Menus are modal dialogs, which only a popover can cover.
  if (splash.matches('[popover]') && splash.togglePopover) splash.togglePopover(true)
}

export function navigateTo(url: string | URL) {
  cover()
  if (String(url) === location.href) location.reload()
  else location.assign(url)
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
