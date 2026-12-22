// The course map.
import { groundPoint } from '../isometric.ts'

/** The whole course from above, turned the way the camera looks, with the cars on it. */
export function courseMap(points: readonly (readonly number[])[]) {
  const map = document.querySelector<HTMLElement>('.course-map')!
  const flat = points.filter((_, i) => i % 4 === 0).map(([x, y]) => groundPoint(x, y))
  const xs = flat.map(p => p.x), ys = flat.map(p => p.y)
  const left = Math.min(...xs), upper = Math.min(...ys), size = Math.max(Math.max(...xs) - left, Math.max(...ys) - upper)
  const place = (p: { x: number; y: number }) => [(p.x - left + (size - Math.max(...xs) + left) / 2) * 100 / size, (p.y - upper + (size - Math.max(...ys) + upper) / 2) * 100 / size]
  map.innerHTML = `<svg viewBox="0 0 100 100"><path d="M${flat.map(p => place(p).map(v => v.toFixed(1)).join(' ')).join('L')}Z"/><g></g><circle class="you" r="7"/></svg>`
  const dot = map.querySelector('circle')!, group = map.querySelector('g')!
  const move = (node: Element, car: { x: number; y: number }) => {
    const [x, y] = place(groundPoint(car.x, car.y))
    node.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`)
  }
  /** `car` is one's own, if one has a car at the moment. `others` are the friends' cars, each a dot in its own colour. */
  return (car: { x: number; y: number } | undefined, others: { x: number; y: number; colour: string; big?: boolean }[] = []) => {
    dot.style.display = car ? '' : 'none'
    if (car) move(dot, car)
    while (group.childElementCount > others.length) group.lastElementChild!.remove()
    others.forEach((other, i) => {
      const node = group.children[i] ?? group.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'circle'))
      if (node.getAttribute('fill') !== other.colour) node.setAttribute('fill', other.colour)
      node.setAttribute('r', other.big ? '9' : '6')
      move(node, other)
    })
  }
}
