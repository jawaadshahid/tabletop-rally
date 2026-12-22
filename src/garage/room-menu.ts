// The friends button and its panel: open a garage to share, or pass on the link to the one you are in.
import { maxDrivers } from '../room-protocol.ts'
import { popup } from './popup.ts'

const pageUrl = () => new URL(location.pathname, location.href)

export function roomMenu(code: string | null, leave: () => void) {
  const toggle = document.querySelector<HTMLButtonElement>('#room-toggle')!
  const menu = document.querySelector<HTMLElement>('#room-menu')!
  const about = menu.querySelector<HTMLElement>('.room-about')!
  const link = menu.querySelector<HTMLInputElement>('#room-link')!
  const main = menu.querySelector<HTMLButtonElement>('#room-main')!
  const away = menu.querySelector<HTMLButtonElement>('#room-leave')!
  const open = popup(toggle, menu, () => main.focus({ preventScroll: true }))

  if (code === null) {
    about.textContent = `Open a garage that up to ${maxDrivers} drivers can share, then send them the link.`
    main.textContent = 'Open a shared garage'
    main.addEventListener('click', () => {
      const url = pageUrl()
      url.searchParams.set('room', Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join(''))
      location.assign(url)
    })
    return { drivers() {}, open: () => open(true) }
  }

  const invite = pageUrl()
  invite.searchParams.set('room', code)
  link.value = invite.href
  link.hidden = away.hidden = false
  link.addEventListener('focus', () => link.select())
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  const canShare = 'share' in navigator
  const share = canShare ? 'Send the link' : 'Copy the link'
  main.textContent = share
  main.addEventListener('click', async () => {
    if (canShare) {
      // Closing the share sheet without choosing is not a failure.
      await navigator.share({ title: 'Garage Shed', text: 'Drive with me in the Garage Shed', url: link.value }).catch(() => {})
      return
    }
    // Copying the modern way needs https, which a game on the home network does not have.
    link.focus()
    link.select()
    const copied = await (navigator.clipboard?.writeText(link.value).then(() => true, () => false) ?? false) || document.execCommand('copy')
    main.textContent = copied ? 'Link copied' : 'Select the link and copy it'
    setTimeout(() => { main.textContent = share }, 2500)
  })
  away.addEventListener('click', () => {
    leave()
    location.assign(pageUrl())
  })
  return {
    open: () => open(true),
    drivers(count: number) {
      about.textContent = (count === 1 ? 'You are the only one here.' : count + ' drivers are here.') +
        (count < maxDrivers ? ' Send this link to a friend.' : ' The garage is full.') +
        (local ? ' It only works on this computer: for another device, open the game at your Wi-Fi address first.' : '')
    },
  }
}
