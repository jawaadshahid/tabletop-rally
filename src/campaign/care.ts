// What keeps the campaign's races going on a phone that is struggling: a picture that gets lighter when it is drawn too slowly, a pause, and
// a note of what was being played, for when the phone runs out of graphics memory and the page has to load again.

import type { DrivingHands } from './hands.ts'

/** Points drawn for each point of the screen, at most, from the start and then after each time the picture has been too slow. */
export const sharpness = [1.5, 1.2, 1]
/** The same for the film's own scenes, where nobody is steering by the picture, on whatever has kept up so far. */
export const filmSharpness = 2
/** Slower than this many ms a picture, on average over `over` of them, and it is made lighter. The first `settling` ms do not count. */
export const tooSlow = 23, over = 80, settling = 1200

/** Says when to go down a step. Give it how long each picture took. Holds and pauses (over 250 ms) are left out. */
export function pace(from = 0) {
  let level = from, waited = 0, count = 0, sum = 0
  return {
    get level() { return level },
    tick(ms: number) {
      if (ms > 250) return false
      if ((waited += ms) < settling) return false
      sum += ms
      if (++count < over) return false
      const slow = sum / count > tooSlow
      count = sum = 0
      if (!slow || level >= sharpness.length - 1) return false
      level++
      waited = 0
      return true
    },
  }
}

const lightKey = 'rally-campaign-light', playingKey = 'rally-campaign-playing'
const session = { get(key: string) { try { return sessionStorage.getItem(key) } catch { return null } }, set(key: string, value?: string) { try { if (value === undefined) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value) } catch { /* private browsing */ } } }

/** Keeps the canvas at the size this device can manage, where the track's own renderer sizes it for a full one. Call it just before every picture
 *  and never after: a canvas that changes its size is wiped, and whatever was drawn on it is shown black. */
export function pictureCare(canvas: HTMLCanvasElement, device: { resizeCanvas(width: number, height: number): void }) {
  const kept = pace(Math.min(sharpness.length - 1, Number(session.get(lightKey)) || 0))
  return (ms: number, film = false) => {
    if (kept.tick(ms)) session.set(lightKey, String(kept.level))
    const ratio = Math.min(devicePixelRatio || 1, film && !kept.level ? filmSharpness : sharpness[kept.level]), w = Math.ceil(canvas.clientWidth * ratio), h = Math.ceil(canvas.clientHeight * ratio)
    if (w && h && (canvas.width !== w || canvas.height !== h)) device.resizeCanvas(w, h)
  }
}

/** What is being played, kept for as long as it is. If the page starts and finds it, a race was cut off. */
export const nowPlaying = (what?: string) => session.set(playingKey, what)
export function cutOff() {
  const what = session.get(playingKey)
  nowPlaying()
  if (what) session.set(lightKey, String(sharpness.length - 1))
  return what
}

/** A pause. `leave` says what the way out is called. Going to another app pauses as well. */
export function pauseSheet(shell: HTMLElement, hands: Pick<DrivingHands, 'steering' | 'choose'>) {
  const sheet = document.createElement('div')
  sheet.id = 'campaign-pause'
  sheet.hidden = true
  sheet.innerHTML = '<div><h2>Paused</h2><button type="button" class="go" data-do="on">Carry on</button><button type="button" class="plain" data-do="again">Start again</button><button type="button" class="plain" data-do="leave"></button><p>Steering</p><div class="steer"><button type="button" class="plain" data-steer="stick">Stick</button><button type="button" class="plain" data-steer="bar">Bar</button></div></div>'
  shell.append(sheet)
  const button = (name: string) => sheet.querySelector<HTMLButtonElement>(`[data-do=${name}]`)!
  let ways: { leave: () => void; again?: () => void } | undefined
  const close = () => { sheet.hidden = true }
  const steers = [...sheet.querySelectorAll<HTMLButtonElement>('[data-steer]')]
  const chosen = () => { for (const each of steers) each.setAttribute('aria-pressed', String(each.dataset.steer === hands.steering)) }
  for (const each of steers) each.addEventListener('click', () => { hands.choose(each.dataset.steer as 'stick' | 'bar'); chosen() })
  chosen()
  button('on').addEventListener('click', close)
  button('again').addEventListener('click', () => { close(); ways?.again?.() })
  button('leave').addEventListener('click', () => { close(); ways?.leave() })
  const open = () => { if (ways) sheet.hidden = false }
  document.addEventListener('visibilitychange', () => { if (document.hidden) open() })
  addEventListener('keydown', event => { if ((event.code === 'Escape' || event.code === 'KeyP') && !event.repeat && ways) sheet.hidden = !sheet.hidden })
  return {
    get on() { return !sheet.hidden },
    open,
    /** While something is being played: what the buttons do. Nothing given: there is nothing to pause. */
    during(next?: typeof ways, leave = '') {
      ways = next
      close()
      button('leave').textContent = leave
      button('again').hidden = !next?.again
    },
  }
}
