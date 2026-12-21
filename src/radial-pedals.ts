type Pedal = 'brake' | 'gas' | 'boost'
const sectors = [
  ['brake', 165, 201, '<circle r="7"/><path d="M-9 -7Q-14 0 -9 7M9 -7Q14 0 9 7M-4 0H4"/>'],
  ['gas', 204, 246, '<path stroke-width="4" d="M-10 6L0 -1L10 6M-10 -3L0 -10L10 -3"/>'],
  ['boost', 249, 282, '<path fill="currentColor" stroke="none" d="M2 -11L-8 1H-1L-4 10L8 -3H1L5 -11Z"/>'],
] as const
const cx = 148, cy = 131, inner = 54, outer = 127
const point = (r: number, a: number) => [cx + r * Math.cos(a * Math.PI / 180), cy + r * Math.sin(a * Math.PI / 180)]
const arc = (r: number, a: number, b: number) => `M${point(r,a)}A${r} ${r} 0 0 1 ${point(r,b)}`

export function pedalAt(bounds: DOMRect, x: number, y: number, previous?: Pedal): Pedal | undefined {
  x = (x - bounds.left) * 190 / bounds.width - cx
  y = (y - bounds.top) * 175 / bounds.height - cy
  const r = Math.hypot(x, y)
  const angle = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360
  // Bridge the seams and tolerate slight radial movement while sliding.
  const margin = previous ? 12 : 3
  if (r < inner - margin || r > outer + margin) return
  for (const [name, start, end] of sectors) {
    if (name === previous && angle >= start - 4 && angle <= end + 4) return name
  }
  return sectors.find(([, start, end]) => angle >= start - 1.5 && angle <= end + 1.5)?.[0]
}

export function renderPedals(panel: HTMLElement) {
  const buttons = sectors.map(([name, a, b, icon]) => {
    const [x,y] = point(92,(a+b)/2)
    return `<g class="${name}">
      <path d="${arc(outer,a,b)}L${point(inner,b)}A${inner} ${inner} 0 0 0 ${point(inner,a)}Z"
        fill="#101c20" stroke="currentColor" stroke-width="2.5"/>
      <g transform="translate(${x} ${y-6})" stroke="currentColor" stroke-linecap="round"
        stroke-linejoin="round" stroke-width="2.5" fill="none">${icon}</g>
      <text x="${x}" y="${y+15}" fill="#fff9ec" text-anchor="middle">${name.toUpperCase()}</text>
    </g>`
  })
  panel.innerHTML = `<svg viewBox="0 0 190 175" aria-hidden="true">${buttons.join('')}
    <path stroke="#173436" stroke-width="6" fill="none" d="${arc(120,251,280)}"/>
    <path class="energy" stroke="#72e7e1" stroke-width="5" fill="none" pathLength="100" d="${arc(120,251,280)}"/>
  </svg>`
}
