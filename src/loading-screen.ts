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
