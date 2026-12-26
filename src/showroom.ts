// The cars in the garage. They stand side by side on a table, and a swipe, the wheel, the arrows or the row of
// small pictures slide along them. Places here count along `carsInOrder`; the rest of the game knows a car by its place in
// `garageCars`.
import { carsInOrder, garageCars } from './garage/cars.ts'

const pictures = import.meta.glob<string>('./assets/showroom/*.webp', { query: '?url&no-inline', import: 'default', eager: true })
const picture = (name: string) => pictures[`./assets/showroom/${name}.webp`]
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const last = carsInOrder.length - 1

/** Fills an open garage screen. `pick` runs each time the driver turns to another car. */
export function showroom(menu: HTMLElement, pick: (index: number) => void) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => menu.querySelector<T>(selector)!
  const stage = find('.stage'), info = find('.car-info'), strip = find('.car-strip')
  const back = find<HTMLButtonElement>('#car-back'), next = find<HTMLButtonElement>('#car-next')
  const still = matchMedia('(prefers-reduced-motion: reduce)')

  const table = new Image()
  table.className = 'stage-table'
  table.src = picture('table')
  const cars = carsInOrder.map(() => {
    const image = new Image()
    image.className = 'stage-car'
    image.hidden = true
    return image
  })
  for (const image of [table, ...cars]) { image.alt = ''; image.draggable = false }
  stage.prepend(table, ...cars)
  const thumbs = carsInOrder.map((car, i) => {
    const thumb = document.createElement('button')
    thumb.type = 'button'
    thumb.setAttribute('aria-label', car.name)
    thumb.style.backgroundImage = `url("${car.picture}")`
    thumb.addEventListener('click', () => slide(i))
    return thumb
  })
  strip.append(...thumbs)

  // `at` is where the row stands now, counted in cars, and `goal` the car it is sliding to.
  let at = 0, goal = 0, chosen = 0, shown = -1, frame = 0, before = 0, held = false
  let drag: { id: number; x: number; from: number; time: number } | undefined

  // A picture is large, so only the cars beside the one in view are fetched ahead.
  const load = (index: number) => {
    const car = carsInOrder[index]
    if (car && !cars[index].src) cars[index].src = picture(car.id)
  }

  function draw() {
    const width = stage.clientWidth
    cars.forEach((image, i) => {
      const away = i - at, far = Math.abs(away)
      image.hidden = far >= 1.1
      if (image.hidden) return
      load(i)
      image.style.transform = `translate3d(${away * width * .92}px, 0, 0) scale(${1.1 - .08 * Math.min(1, far)})`
      image.style.opacity = String(clamp(1.5 - far * 1.5, 0, 1))
    })
    table.style.transform = `translate3d(${(last / 2 - at) * width * .006}px, 0, 0) scale(1.14)`
    const index = clamp(Math.round(at), 0, last)
    if (index !== shown) name(index)
    info.style.opacity = String(clamp(1 - Math.abs(at - index) * 2.6, 0, 1))
  }

  function name(index: number) {
    shown = index
    const { name, kind, engine } = carsInOrder[index]
    find('.car-name').textContent = name
    find('.car-kind').textContent = kind
    find('.car-engine').textContent = `${engine.cylinders}-cylinder${engine.whistle ? ' turbo' : ''}`
    find('.car-revs').textContent = engine.top.toLocaleString('en-GB') + ' rpm'
    find('.car-place').textContent = `${index + 1} of ${carsInOrder.length}`
    thumbs.forEach((thumb, i) => thumb.setAttribute('aria-current', String(i === index)))
    centre(index)
    ends()
    load(index - 1)
    load(index + 1)
  }

  /** Keeps the car in view in the middle of the strip, so that the ones either side show there is more to see. */
  function centre(index: number, behavior: ScrollBehavior = still.matches ? 'instant' : 'smooth') {
    const thumb = thumbs[index]
    strip.scrollTo({ left: thumb.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2, behavior })
  }

  function ends() {
    back.disabled = held || shown === 0
    next.disabled = held || shown === last
  }

  function step(now: number) {
    frame = 0
    if (drag) return
    at += (goal - at) * (1 - Math.exp(-Math.max(0, now - before) / 110))
    before = now
    if (still.matches || Math.abs(goal - at) < .001) at = goal
    draw()
    if (at !== goal) frame = requestAnimationFrame(step)
  }

  function slide(index: number) {
    if (held) return
    goal = clamp(index, 0, last)
    // Told as soon as it is asked for, so that Confirm never takes the car before it.
    if (goal !== chosen) pick(garageCars.indexOf(carsInOrder[goal]))
    chosen = goal
    if (frame) return
    before = performance.now()
    frame = requestAnimationFrame(step)
  }

  stage.addEventListener('pointerdown', event => {
    if (drag || held || event.button) return
    drag = { id: event.pointerId, x: event.clientX, from: at, time: event.timeStamp }
    stage.setPointerCapture(event.pointerId)
  })
  stage.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return
    at = clamp(drag.from - (event.clientX - drag.x) / (stage.clientWidth * .75), -.25, last + .25)
    draw()
  })
  const drop = (event: PointerEvent) => {
    if (event.pointerId !== drag?.id) return
    const moved = event.clientX - drag.x, from = Math.round(drag.from)
    const flick = event.type === 'pointerup' && event.timeStamp - drag.time < 350 && Math.abs(moved) > 30
    drag = undefined
    slide(flick ? from - Math.sign(moved) : Math.round(at))
  }
  stage.addEventListener('pointerup', drop)
  stage.addEventListener('pointercancel', drop)

  let wheeled = 0
  menu.addEventListener('wheel', event => {
    if (strip.contains(event.target as Node) && strip.scrollWidth > strip.clientWidth) return
    const turn = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
    // One turn of a wheel or one swipe on a trackpad arrives as many events.
    if (event.timeStamp - wheeled < 320 || Math.abs(turn) < 12) return
    wheeled = event.timeStamp
    slide(goal + Math.sign(turn))
  }, { passive: true })
  back.addEventListener('click', () => slide(goal - 1))
  next.addEventListener('click', () => slide(goal + 1))
  menu.addEventListener('keydown', event => {
    const way = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (way) slide(goal + way)
  })
  new ResizeObserver(() => { draw(); centre(shown, 'instant') }).observe(stage)

  return {
    /** Puts a car in view at once, as the garage opens. */
    show(index: number) {
      at = goal = chosen = carsInOrder.indexOf(garageCars[index])
      drag = undefined
      draw()
      centre(chosen, 'instant')
    },
    /** Stops the row while the chosen car downloads. */
    hold(on: boolean) {
      held = on
      ends()
      for (const thumb of thumbs) thumb.disabled = on
    },
  }
}
