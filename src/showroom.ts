// The cars on the main menu. They stand side by side on a table, and a swipe, the wheel, the arrows or the dots slide along them.
import { garageCars } from './garage/cars.ts'
import type { GarageCarModel } from './garage/cars.ts'

const pictures = import.meta.glob<string>('./assets/showroom/*.webp', { query: '?url&no-inline', import: 'default', eager: true })
const picture = (name: string) => pictures[`./assets/showroom/${name}.webp`]
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const last = garageCars.length - 1

/** `pick` runs each time the choice settles on another car. */
export function showroom(menu: HTMLElement, first: number, pick: (car: GarageCarModel) => void) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => menu.querySelector<T>(selector)!
  const stage = find('.stage'), info = find('.car-info'), dotRow = find('.dots')
  const back = find<HTMLButtonElement>('#car-back'), next = find<HTMLButtonElement>('#car-next')
  const still = matchMedia('(prefers-reduced-motion: reduce)')

  const table = new Image()
  table.className = 'stage-table'
  table.src = picture('table')
  const cars = garageCars.map(() => {
    const image = new Image()
    image.className = 'stage-car'
    image.hidden = true
    return image
  })
  for (const image of [table, ...cars]) { image.alt = ''; image.draggable = false }
  stage.prepend(table, ...cars)
  const dots = garageCars.map((car, i) => {
    const dot = document.createElement('button')
    dot.type = 'button'
    dot.setAttribute('aria-label', car.name)
    dot.addEventListener('click', () => slide(i))
    return dot
  })
  dotRow.append(...dots)

  // `at` is where the row stands now, counted in cars, and `goal` the car it is sliding to.
  let at = first, goal = first, chosen = first, shown = -1, frame = 0, before = 0
  let drag: { id: number; x: number; from: number; time: number } | undefined

  // A picture is large, so only the cars beside the one in view are fetched ahead.
  const load = (index: number) => {
    const car = garageCars[index]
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
    const { name, kind, isNew, engine } = garageCars[index]
    find('.car-name').textContent = name
    find('.car-kind').textContent = kind
    find('.car-new').hidden = !isNew
    find('.car-engine').textContent = `${engine.cylinders}-cylinder${engine.whistle ? ' turbo' : ''}`
    find('.car-revs').textContent = engine.top.toLocaleString('en-GB') + ' rpm'
    find('.car-place').textContent = `${index + 1} of ${garageCars.length}`
    dots.forEach((dot, i) => dot.setAttribute('aria-current', String(i === index)))
    back.disabled = index === 0
    next.disabled = index === last
    load(index - 1)
    load(index + 1)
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

  function slide(index: number, choose = true) {
    goal = clamp(index, 0, last)
    // Saved as soon as it is asked for, so that Drive never leaves with the car before it.
    if (choose && goal !== chosen) pick(garageCars[goal])
    chosen = goal
    if (frame) return
    before = performance.now()
    frame = requestAnimationFrame(step)
  }

  stage.addEventListener('pointerdown', event => {
    if (drag || event.button) return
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
    const turn = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
    // One turn of a wheel or one swipe on a trackpad arrives as many events.
    if (event.timeStamp - wheeled < 320 || Math.abs(turn) < 12) return
    wheeled = event.timeStamp
    slide(goal + Math.sign(turn))
  }, { passive: true })
  back.addEventListener('click', () => slide(goal - 1))
  next.addEventListener('click', () => slide(goal + 1))
  addEventListener('keydown', event => {
    const way = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (way && !document.querySelector('dialog[open]')) slide(goal + way)
  })
  new ResizeObserver(draw).observe(stage)
  draw()

  return {
    /** Turns to a car that was chosen elsewhere. */
    show: (index: number) => slide(index, false),
    ready: () => Promise.allSettled([table.decode(), cars[first].decode()]),
  }
}
