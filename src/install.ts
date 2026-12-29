interface InstallOffer extends Event {
  prompt(): Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// Register before profile restoration and game loading. Each browser offer is single-use.
export function setupInstall(win: Window, button: HTMLButtonElement, guide: HTMLDialogElement) {
  if (!win.isSecureContext || !['https:', 'http:'].includes(win.location.protocol)) return
  const standalone = win.matchMedia('(display-mode: standalone)')
  const ios = win.navigator as Navigator & { standalone?: boolean }
  let installed = false
  let pending = false
  let offer: InstallOffer | undefined

  function refresh() {
    button.hidden = installed || standalone.matches || !!ios.standalone
    if (button.hidden && guide.open) guide.close()
  }
  standalone.addEventListener('change', refresh)
  win.addEventListener('appinstalled', () => {
    installed = true
    offer = undefined
    refresh()
  })
  win.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    offer = event as InstallOffer
  })
  button.addEventListener('click', async () => {
    if (pending || button.hidden || guide.open) return
    const current = offer
    offer = undefined
    if (!current) {
      guide.showModal()
      return
    }
    pending = true
    try {
      await current.prompt()
      await current.userChoice
    } catch {
      if (!button.hidden && !guide.open) guide.showModal()
    } finally {
      pending = false
    }
  })
  refresh()
}
