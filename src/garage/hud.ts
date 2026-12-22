// The speed dial and the course map.
import { groundPoint } from '../isometric.ts'

/** Track units a second to the km/h on the dial: what a full-sized car would be doing, not a toy. */
export const kmh = .5
export const dialTop = 320
const sweep = 240                     // how many degrees the dial covers
const ring = (radius: number, from: number, to: number) => {
  const at = (degrees: number) => (100 + radius * Math.sin(degrees * Math.PI / 180)).toFixed(2) + ' ' + (100 - radius * Math.cos(degrees * Math.PI / 180)).toFixed(2)
  return `M${at(from)}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to)}`
}

export function speedDial() {
  const dial = document.querySelector<HTMLElement>('.dial')!
  const angle = (speed: number) => sweep * (speed / dialTop - .5)
  let ticks = '', numbers = ''
  for (let speed = 0; speed <= dialTop; speed += 10) {
    const turn = angle(speed) * Math.PI / 180, big = speed % 40 === 0
    const at = (radius: number) => [100 + radius * Math.sin(turn), 100 - radius * Math.cos(turn)].map(v => v.toFixed(1))
    ticks += `M${at(87).join(' ')}L${at(big ? 78 : 82).join(' ')}`
    if (big) numbers += `<text x="${at(66)[0]}" y="${(+at(66)[1] + 3.5).toFixed(1)}">${speed}</text>`
  }
  const half = sweep / 2
  dial.innerHTML = `<svg viewBox="0 0 200 180"><circle class="face" cx="100" cy="100" r="98"/>
    <path class="rim" d="${ring(92, -half, half)}"/><path class="needle" pathLength="100" d="${ring(92, -half, half)}"/><path class="ticks" d="${ticks}"/>${numbers}
    <text class="speed" x="98" y="112">0</text><text class="unit" x="100" y="128">km/h</text>
    <path class="tank" d="M66 146H134"/><path class="boost" pathLength="100" d="M66 146H134"/><text class="boost-label" x="100" y="163">BOOST</text></svg>`
  const needle = dial.querySelector<SVGElement>('.needle')!, number = dial.querySelector('.speed')!, boost = dial.querySelector<SVGElement>('.boost')!
  let shown = -1, charged = -1
  return (car: { vx: number; vy: number; charge?: number }) => {
    const speed = Math.round(Math.hypot(car.vx, car.vy) * kmh), charge = Math.round(100 * (car.charge ?? 1))
    if (speed !== shown) {
      shown = speed
      number.textContent = String(speed)
      needle.style.strokeDasharray = Math.min(100, 100 * speed / dialTop) + ' 100'
    }
    if (charge !== charged) {
      charged = charge
      boost.style.strokeDasharray = charge + ' 200'
      boost.style.visibility = charge ? '' : 'hidden'
      boost.classList.toggle('low', charge < 25)
    }
  }
}

/** The whole course from above, turned the way the camera looks, with the car on it. */
export function courseMap(points: readonly (readonly number[])[]) {
  const map = document.querySelector<HTMLElement>('.course-map')!
  const flat = points.filter((_, i) => i % 4 === 0).map(([x, y]) => groundPoint(x, y))
  const xs = flat.map(p => p.x), ys = flat.map(p => p.y)
  const left = Math.min(...xs), upper = Math.min(...ys), size = Math.max(Math.max(...xs) - left, Math.max(...ys) - upper)
  const place = (p: { x: number; y: number }) => [(p.x - left + (size - Math.max(...xs) + left) / 2) * 100 / size, (p.y - upper + (size - Math.max(...ys) + upper) / 2) * 100 / size]
  map.innerHTML = `<svg viewBox="0 0 100 100"><path d="M${flat.map(p => place(p).map(v => v.toFixed(1)).join(' ')).join('L')}Z"/><circle r="7"/></svg>`
  const dot = map.querySelector('circle')!
  return (car: { x: number; y: number }) => {
    const [x, y] = place(groundPoint(car.x, car.y))
    dot.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`)
  }
}
