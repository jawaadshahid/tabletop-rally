// After finishing a race, a driver watches those still racing: who the camera follows, and the bar that says so.
const savour = 2500        // ms to enjoy one's own finish first
const linger = 2000        // ...and to see the driver being watched come home

/** Decides whom to watch. Call every frame; undefined is one's own car. */
export function spectator() {
  let watched: number | undefined, homeAt: number | undefined, theirsAt: number | undefined
  /** `drivers` are those in the race, leader first, and `order` those who have finished. `step` moves on to the next (1) or the one before (-1). */
  return (me: number | undefined, drivers: readonly number[], order: readonly number[], step: number, now: number) => {
    if (me === undefined || !order.includes(me)) {
      watched = homeAt = theirsAt = undefined
      return
    }
    homeAt ??= now
    if (now - homeAt < savour) return
    const running = drivers.filter(slot => slot !== me && !order.includes(slot))
    if (watched !== undefined && order.includes(watched)) theirsAt ??= now
    if (watched === undefined || !drivers.includes(watched) || (theirsAt !== undefined && now - theirsAt >= linger && running.length)) {
      watched = running[0]
      theirsAt = undefined
    }
    if (step && running.length) {
      // Always in the same order, however they overtake each other, so that nobody is skipped.
      const seats = [...running].sort((a, b) => a - b), at = seats.indexOf(watched!)
      watched = at < 0 ? running[0] : seats[(at + step + seats.length) % seats.length]
      theirsAt = undefined
    }
    return watched
  }
}

/** The bar at the bottom, with an arrow either side when there is a choice of drivers. */
export function watchBar(turn: (step: number) => void) {
  const bar = document.querySelector<HTMLElement>('#watching')!, page = document.querySelector('main')!
  const name = bar.querySelector('bdi')!, detail = bar.querySelector('span')!, arrows = bar.querySelectorAll('button')
  arrows.forEach((arrow, i) => arrow.addEventListener('click', () => { arrow.blur(); turn(i ? 1 : -1) }))
  let shown = ''
  return (driver: { name: string; detail: string; colour: string; choice: boolean } | undefined) => {
    const key = JSON.stringify(driver) ?? ''
    if (key === shown) return
    shown = key
    bar.hidden = !driver
    if (!driver) return
    if (name.textContent !== driver.name) name.textContent = driver.name
    detail.textContent = driver.detail
    page.style.setProperty('--watched', driver.colour)
    for (const arrow of arrows) arrow.hidden = !driver.choice
  }
}
