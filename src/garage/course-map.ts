import { groundPoint } from '../isometric.ts'

type Point = { x: number; y: number }

/** Project the course and cars in the same orientation as the camera. */
export function courseMap(points: readonly Point[], colours: readonly string[] = []) {
  const map = document.querySelector<HTMLElement>('.course-map')!
  const flat = points.map(({ x, y }) => groundPoint(x, y))
  const xs = flat.map(p => p.x), ys = flat.map(p => p.y)
  const left = Math.min(...xs), upper = Math.min(...ys), size = Math.max(Math.max(...xs) - left, Math.max(...ys) - upper)
  const right = Math.max(...xs), lower = Math.max(...ys)
  const place = (p: { x: number; y: number }) => [(p.x - left + (size - right + left) / 2) * 100 / size, (p.y - upper + (size - lower + upper) / 2) * 100 / size]
  map.hidden = true
  map.innerHTML = `<svg viewBox="0 0 100 100"><path d="M${flat.map(p => place(p).map(v => v.toFixed(1)).join(' ')).join('L')}Z"/></svg>`
  const svg = map.querySelector('svg')!
  const dots = Array.from({ length: colours.length || 1 }, (_, slot) => {
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    if (colours[slot]) dot.style.fill = colours[slot]
    svg.append(dot)
    return dot
  })
  // Capsules still to be opened: pink squares on their corner, under the cars' dots.
  const marks: SVGRectElement[] = []
  function capsuleMarks(capsules: readonly Point[]) {
    for (let i = marks.length; i < capsules.length; i++) {
      const mark = marks[i] = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
      mark.setAttribute('class', 'capsule')
      for (const [name, value] of [['x', -4.5], ['y', -4.5], ['width', 9], ['height', 9]] as const) mark.setAttribute(name, String(value))
      svg.insertBefore(mark, dots[0])
    }
    marks.forEach((mark, i) => {
      const capsule = capsules[i]
      mark.style.display = capsule ? '' : 'none'
      if (!capsule) return
      const [x, y] = place(groundPoint(capsule.x, capsule.y))
      const at = `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(45)`
      if (mark.getAttribute('transform') !== at) mark.setAttribute('transform', at)
    })
  }
  // Place the local car first. Fan out close opponents slightly
  // so all four colours remain visible even on the starting grid.
  const positions = dots.map(() => ({ x: 0, y: 0 }))
  let previousSlot: number | undefined
  return (cars: readonly (Point | undefined)[], localSlot: number, elimination = false, capsules: readonly Point[] = []) => {
    if (map.hidden !== elimination) map.hidden = elimination
    if (elimination) return
    if (capsules.length || marks.length) capsuleMarks(capsules)
    if (previousSlot !== localSlot) {
      dots.forEach((dot, slot) => {
        dot.setAttribute('r', slot === localSlot ? '7' : '5')
        dot.style.stroke = slot === localSlot && colours.length ? 'white' : ''
      })
      svg.append(dots[localSlot])
      previousSlot = localSlot
    }
    let count = 0
    for (let i = 0; i < dots.length; i++) {
      const slot = (localSlot + i) % dots.length
      const dot = dots[slot]
      const car = cars[slot]
      dot.style.display = car ? '' : 'none'
      if (!car) continue
      const [cx, cy] = place(groundPoint(car.x, car.y))
      let x = cx, y = cy
      // Anchor a cluster on its first marker, keeping the local car exact.
      const collision = () => positions.find((p, j) =>
        j < count && (p.x - x) ** 2 + (p.y - y) ** 2 < (j === 0 ? 12 : 10) ** 2)
      const anchor = collision()
      if (anchor) {
        const angle = Math.atan2(cy - anchor.y, cx - anchor.x)
        for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
          const direction = angle + turn * Math.PI / 4
          x = anchor.x + 13 * Math.cos(direction)
          y = anchor.y + 13 * Math.sin(direction)
          if (!collision()) break
        }
      }
      positions[count].x = x
      positions[count].y = y
      count++
      dot.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`)
    }
  }
}
