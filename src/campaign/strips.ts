// The comic, as placeholder sketches: enough to judge the story and its timing by, and to be replaced panel by panel with real drawings.
// Nobody speaks. What a car means is a picture in a bubble. `you` is the colour of the player's car, whose door is always blank.
type Panel = { alt: string; art: string }
export type StripId = 'nursery/open' | 'nursery/boss' | 'nursery/end'

const gold = '#e0a326', wobble = '#5fc3a4', ink = '#14181f'
/** A car from the side, its wheels on y. `way` -1 faces left. */
function car(x: number, y: number, colour: string, { size = 1, way = 1, number = '', eyes = 0, tilt = 0 } = {}) {
  return `<g transform="translate(${x} ${y}) rotate(${tilt}) scale(${size * way} ${size})">
    <path d="M-34 -8 Q-35 -19 -23 -20 L-13 -21 Q-7 -33 5 -33 Q17 -33 21 -21 L29 -18 Q35 -16 34 -8 Z" fill="${colour}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M-8 -21 Q-4 -29 5 -29 Q13 -29 16 -21 Z" fill="#cfe6f2" stroke="${ink}" stroke-width="1.5"/>
    ${[-19, 19].map(w => `<circle cx="${w}" cy="-7" r="8" fill="#23272f"/><circle cx="${w}" cy="-7" r="3.4" fill="#aeb6c2"/>`).join('')}
    <circle cx="0" cy="-13" r="6.2" fill="#fff" stroke="${ink}" stroke-width="1"/>${number && `<text x="0" y="-9.4" font-size="10" font-weight="900" text-anchor="middle" fill="${ink}" transform="scale(${way} 1)">${number}</text>`}
    ${eyes ? `<circle cx="29" cy="-13" r="3.6" fill="#fff6c8"/>` : ''}</g>`
}
const bubble = (x: number, y: number, inside: string, tail = 1) => `<g transform="translate(${x} ${y})"><path d="M${-8 * tail} 20 L${-24 * tail} 40 L${8 * tail} 24 Z" fill="#fff"/><ellipse rx="38" ry="27" fill="#fff"/>${inside}</g>`
const nine = (x: number, y: number, size: number, fill = '#c8202a') => `<text x="${x}" y="${y}" font-size="${size}" font-weight="900" text-anchor="middle" fill="${fill}">9</text>`
const trophy = (x: number, y: number) => `<g transform="translate(${x} ${y})" stroke="${ink}" stroke-width="2"><path d="M-16 -46 H16 Q16 -20 0 -18 Q-16 -20 -16 -46 Z" fill="#f4cf5a"/><path d="M-16 -42 Q-28 -40 -14 -26 M16 -42 Q28 -40 14 -26" fill="none"/><path d="M-4 -18 H4 V-8 H12 V0 H-12 V-8 H-4 Z" fill="#c9962a"/></g>${nine(x, y - 27, 17)}`
const shelf = (y: number) => `<rect y="${y}" width="320" height="10" fill="#8a5a34"/><rect y="${y + 10}" width="320" height="4" fill="#5c3a20"/>`
const mower = (x: number, y: number, size = 1) => `<g transform="translate(${x} ${y}) scale(${size})" stroke="${ink}" stroke-width="2"><path d="M-10 -20 L-44 -58" stroke-width="4"/><rect x="-34" y="-24" width="24" height="18" fill="#2f7a3b"/><rect x="-12" y="-18" width="46" height="13" fill="#c9302c"/><rect x="2" y="-29" width="18" height="11" fill="#333"/><circle cx="-6" cy="-4" r="6" fill="#222"/><circle cx="28" cy="-4" r="6" fill="#222"/></g>`
const grass = (y: number, height: number, colour: string) => `<path d="M0 200 ${Array.from({ length: 33 }, (_, i) => `L${i * 10} ${y - (i % 2 ? height * (.6 + .4 * Math.abs(Math.sin(i * 1.7))) : 0)}`).join(' ')} L320 200 Z" fill="${colour}"/>`

export function strip(id: StripId, you: string): Panel[] {
  if (id === 'nursery/open') return [
    { alt: 'Morning light on a shelf of toy cars. One space is empty, a clean car shape in the dust.', art: `<rect width="320" height="200" fill="#6d6187"/><path d="M190 0 L320 0 L320 120 L60 200 L0 200 Z" fill="#ffd99a" opacity=".55"/>${shelf(150)}
      ${car(45, 150, '#5486c9')}${car(118, 150, wobble)}<path d="M166 150 Q165 129 178 129 L189 128 Q195 117 206 117 Q218 117 222 128 Q236 131 235 150 Z" fill="#8a7ba6" stroke="#fff" stroke-width="2" stroke-dasharray="4 4"/>${car(280, 150, '#d8d4cc')}` },
    { alt: 'You, with a blank door, look at the empty space. Beside it a gold car, number 1, polishes a trophy marked 9.', art: `<rect width="320" height="200" fill="#58507a"/>${shelf(160)}${car(70, 160, you, { size: 1.5, eyes: 1 })}
      <path d="M142 160 Q142 138 156 138 L166 126 H182 L192 138 Q202 142 202 160 Z" fill="#7a6d9a" stroke="#fff" stroke-width="2" stroke-dasharray="4 4"/>${trophy(228, 160)}${car(280, 160, gold, { size: 1.25, way: -1, number: '1' })}` },
    { alt: 'A wall calendar: Saturday, a drawing of a mower, four o’clock. Through the window the grass is long.', art: `<rect width="320" height="200" fill="#d9c3a0"/><rect x="24" y="28" width="122" height="146" rx="4" fill="#fff" stroke="${ink}" stroke-width="2"/><rect x="24" y="28" width="122" height="28" fill="#c9302c"/><text x="85" y="49" font-size="19" font-weight="900" text-anchor="middle" fill="#fff">SAT</text>${mower(88, 124, 1)}
      <circle cx="85" cy="150" r="17" fill="none" stroke="${ink}" stroke-width="2.500"/><path d="M85 150 V138 M85 150 L93 155" stroke="#c9302c" stroke-width="3"/>
      <svg x="176" y="28" width="122" height="146" viewBox="0 0 320 200" preserveAspectRatio="xMidYMax slice"><rect width="320" height="200" fill="#9fd3ee"/>${grass(120, 70, '#3f8f3a')}${grass(160, 80, '#2c6e2b')}</svg><rect x="176" y="28" width="122" height="146" fill="none" stroke="#fff" stroke-width="7"/><path d="M237 28 V174 M176 100 H298" stroke="#fff" stroke-width="4"/>` },
    { alt: 'You roll off the shelf. The gold car’s bubble shows a 9, crossed out.', art: `<rect width="320" height="200" fill="#463f66"/><rect y="86" width="176" height="10" fill="#8a5a34"/>${car(64, 86, gold, { number: '1' })}${bubble(150, 38, `${nine(0, 11, 32)}<path d="M-17 13 L17 -13" stroke="${ink}" stroke-width="5"/>`)}
      ${car(232, 146, you, { size: 1.3, tilt: 32, eyes: 1 })}<path d="M190 74 q14 6 18 22 M204 64 q18 8 24 26" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>` },
  ]
  if (id === 'nursery/boss') return [
    { alt: 'The gold car parks by the baby monitor and sounds an air horn.', art: `<rect width="320" height="200" fill="#5a4a63"/><rect y="164" width="320" height="36" fill="#b98a5c"/><rect x="60" y="78" width="54" height="86" rx="12" fill="#f3f0ea" stroke="${ink}" stroke-width="2"/><circle cx="87" cy="108" r="15" fill="#444"/><circle cx="87" cy="142" r="5" fill="#ff5a4a"/>
      ${car(186, 164, gold, { size: 1.5, way: -1, number: '1' })}<g stroke="#ffd34d" stroke-width="6" fill="none" stroke-linecap="round"><path d="M150 84 l-18 -14 M160 70 l-10 -24 M176 66 l2 -28"/></g>` },
    { alt: 'Behind the bars of the crib, two eyes open.', art: `<rect width="320" height="200" fill="#1d1a2b"/><ellipse cx="160" cy="118" rx="82" ry="70" fill="#5b4152"/><circle cx="130" cy="108" r="17" fill="#fff"/><circle cx="190" cy="108" r="17" fill="#fff"/><circle cx="133" cy="112" r="9" fill="${ink}"/><circle cx="187" cy="112" r="9" fill="${ink}"/>
      ${Array.from({ length: 8 }, (_, i) => `<rect x="${12 + i * 42}" width="9" height="200" fill="#d8c3a4"/>`).join('')}<rect y="8" width="320" height="16" fill="#e7d5b8"/>${car(60, 196, you, { size: .8 })}` },
  ]
  return [
    { alt: 'Gold tyre tracks run along the landing and under a shut door with a Keep out sign. A thin light shows beneath it.', art: `<rect width="320" height="200" fill="#33304a"/><path d="M0 200 L110 118 H320 V200 Z" fill="#7b5a43"/><rect x="176" y="14" width="86" height="122" fill="#5a78a8" stroke="${ink}" stroke-width="3"/><circle cx="188" cy="80" r="4" fill="#f0d27a"/><rect x="180" y="133" width="78" height="4" fill="#ffe9a3"/>
      <g transform="rotate(-5 219 52)"><rect x="190" y="34" width="60" height="32" fill="#ffe66b" stroke="${ink}" stroke-width="1.500"/><text x="220" y="48" font-size="12" font-weight="900" text-anchor="middle" fill="${ink}">KEEP</text><text x="220" y="61" font-size="12" font-weight="900" text-anchor="middle" fill="${ink}">OUT</text></g>
      <path d="M22 200 Q130 172 206 137 M52 200 Q150 176 226 137" stroke="${gold}" stroke-width="6" stroke-dasharray="9 5" fill="none"/>${car(66, 170, you, { size: .95, eyes: 1 })}${car(16, 188, wobble, { size: .8 })}` },
  ]
}
