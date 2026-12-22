type Pedal = 'brake' | 'gas' | 'boost'
const pedals = [
  ['brake', 55, 130, 32, '<path stroke-width="4" d="M-9 -7L0 2L9 -7"/>'],
  ['gas', 139, 123, 41, '<path stroke-width="4" d="M-10 6L0 -1L10 6M-10 -3L0 -10L10 -3"/>'],
  ['boost', 95, 45, 33, '<path fill="currentColor" stroke="none" d="M2 -11L-8 1H-1L-4 10L8 -3H1L5 -11Z"/>'],
] as const

export function pedalAt(bounds: DOMRect, x: number, y: number, previous?: Pedal): Pedal | undefined {
  x = (x - bounds.left) * 190 / bounds.width
  y = (y - bounds.top) * 175 / bounds.height
  // Compare distances to the rims. Bridge the gaps during a slide and
  // favour the held pedal slightly to filter jitter at the halfway point.
  let best = previous ? 17 : 3
  let hit: Pedal | undefined
  for (const [name, cx, cy, radius] of pedals) {
    const gap = Math.hypot(x - cx, y - cy) - radius - (previous === name ? 4 : 0)
    if (gap < best) {
      best = gap
      hit = name
    }
  }
  return hit
}

export function renderPedals(panel: HTMLElement) {
  const buttons = pedals.map(([name, x, y, radius, icon]) => {
    const meter = name === 'boost' ? `<g class="charge-arc" transform="translate(${x} ${y})">
      <path stroke="#173436" stroke-width="6" fill="none" d="M-27 -7A28 28 0 0 1 27 -7"/>
      <path class="energy" stroke="#72e7e1" stroke-width="5" fill="none" pathLength="100" d="M-27 -7A28 28 0 0 1 27 -7"/>
    </g>` : ''
    return `<g class="${name}">
      <circle cx="${x}" cy="${y}" r="${radius}" fill="#101c20" stroke="currentColor" stroke-width="2.5"/>
      <g transform="translate(${x} ${y-6})" stroke="currentColor" stroke-linecap="round"
        stroke-linejoin="round" stroke-width="2.5" fill="none">${icon}</g>
      <text x="${x}" y="${y+15}" fill="#fff9ec" text-anchor="middle">${name === 'brake' ? 'R' : name.toUpperCase()}</text>
    </g>${meter}`
  })
  panel.innerHTML = `<svg viewBox="0 0 190 175" aria-hidden="true">${buttons.join('')}</svg>`
}
