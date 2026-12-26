export type Pedal = 'brake' | 'gas' | 'boost'

// The panel is drawn 164 by 124. Boost is the top of the gas pedal, and its
// touch area reaches a little above the drawing so a thumb finds it unseen.
const width = 164, height = 124
const pedals = [
  ['brake', 0, 40, 64, 124],
  ['gas', 72, 32, 164, 124],
  ['boost', 72, -14, 164, 32],
] as const

export function pedalAt(bounds: DOMRect, x: number, y: number, previous?: Pedal): Pedal | undefined {
  x = (x - bounds.left) * width / bounds.width
  y = (y - bounds.top) * height / bounds.height
  // Compare distances to the edges. Bridge the gap during a slide and
  // favour the held pedal slightly to filter jitter at the halfway point.
  let best = previous ? 17 : 3
  let hit: Pedal | undefined
  for (const [name, left, top, right, bottom] of pedals) {
    const dx = Math.max(left - x, x - right), dy = Math.max(top - y, y - bottom)
    const gap = (dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy)) - (previous === name ? 4 : 0)
    if (gap < best) {
      best = gap
      hit = name
    }
  }
  return hit
}

export function renderPedals(panel: HTMLElement) {
  // The bolt is drawn twice over, like the bar, so it changes colour where the charge ends.
  panel.innerHTML = `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">
    <defs>
      <clipPath id="gas-lower"><rect x="72" y="32" width="92" height="92"/></clipPath>
      <clipPath id="boost-bar"><rect x="79" y="7" width="78" height="18" rx="5"/></clipPath>
      <clipPath id="boost-bolt"><path transform="translate(118 16.3) scale(.7)" d="M2 -11L-8 1H-1L-4 10L8 -3H1L5 -11Z"/></clipPath>
    </defs>
    <g class="brake">
      <rect class="plate" x="0" y="40" width="64" height="84"/>
      <path class="sign" d="M25.5 70L32 76.5L38.5 70"/>
      <text x="32" y="101" font-size="15">REV</text>
    </g>
    <g class="gas">
      <rect class="glow" x="66" y="-6" width="104" height="136"/>
      <rect class="plate" x="72" y="0" width="92" height="124"/>
      <rect class="fill" clip-path="url(#gas-lower)" x="72" y="0" width="92" height="124"/>
      <g clip-path="url(#boost-bar)"><path class="charge" d="M79 16H157"/><path class="charge energy" pathLength="100" d="M79 16H157"/></g>
      <g class="bolt" clip-path="url(#boost-bolt)"><path class="charge" d="M79 16H157"/><path class="charge energy" pathLength="100" d="M79 16H157"/></g>
      <path class="sign" d="M110.5 58.5L118 51L125.5 58.5"/>
      <g class="gas-words"><text x="118" y="90" font-size="20">GAS</text><text class="hint" x="118" y="108">2× TAP BOOST</text></g>
      <g class="boost-words"><text x="118" y="89" font-size="15">BOOST</text><text class="hint" x="118" y="108">HOLD</text></g>
    </g>
  </svg>`
}

export function renderSteering(slider: HTMLElement) {
  // Phones held upright have less room, so the bar has two shapes. CSS shows one.
  const bar = (name: string, w: number, h: number) => {
    const y = h / 2, a = h * .075, end = h * .27
    return `<svg class="steering-bar ${name}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
      <rect class="plate" width="${w}" height="${h}"/>
      <path class="sign" d="M${end + a} ${y - a * 1.5}L${end - a * .6} ${y}L${end + a} ${y + a * 1.5}"/>
      <path class="sign" d="M${w - end - a} ${y - a * 1.5}L${w - end + a * .6} ${y}L${w - end - a} ${y + a * 1.5}"/>
    </svg>`
  }
  slider.innerHTML = `${bar('upright', 184, 84)}${bar('sideways', 248, 98.3)}
    <span class="drive-slider-cap" aria-hidden="true"><svg viewBox="0 0 80 80">
      <rect class="plate" x="1" y="1" width="78" height="78"/>
      <g transform="translate(40 40)"><g class="pointer"><path d="M0 0V-15"/><path d="M0 0V15"/></g></g>
    </svg></span>`
}
