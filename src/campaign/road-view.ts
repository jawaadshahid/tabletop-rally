// Draws an event's own road (paving.ts) in one piece: a bed with the grain of a road and a worn line down its middle, a painted line
// down an edge, kerbs in red and white with a sloped face, arrowheads painted on it and a chequered line where the car starts.
import { rowMesh, rowThings } from './row-things.ts'
import type { RowThing } from './row-things.ts'
import { ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, BLEND_NORMAL, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, Mesh, MeshInstance, PIXELFORMAT_SRGBA8, StandardMaterial, Texture } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { Paving, Strip } from './paving.ts'

/** A number from 0 to 1 that is always the same for the same `i`. */
const chance = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

function picture(app: AppBase, name: string, wide: number, high: number, repeat: boolean, paint: (pen: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = wide
  canvas.height = high
  paint(canvas.getContext('2d')!)
  const texture = new Texture(app.graphicsDevice, { name, width: wide, height: high, format: PIXELFORMAT_SRGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: repeat ? ADDRESS_REPEAT : ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, anisotropy: 4 })
  texture.setSource(canvas)
  return texture
}
/** The bed of a road, seen from above: along it is across the picture. */
const beds = {
  bed: { base: '#353a43', grain: ['#2a2e36', '#444a55', '#3b4049'], edge: 'rgba(12,14,18,.5)', worn: 'rgba(255,255,255,.07)', dash: 'rgba(240,238,228,.5)' },
  bedPale: { base: '#d6cebd', grain: ['#c6bda9', '#e3dccd', '#cfc6b3'], edge: 'rgba(90,76,52,.35)', worn: 'rgba(255,255,255,.14)', dash: 'rgba(120,104,80,.45)' },
  bedSand: { base: '#a88a5d', grain: ['#96784e', '#b99a6c', '#a08256'], edge: 'rgba(70,50,24,.4)', worn: 'rgba(60,42,20,.16)', dash: '' },
}
function bedPicture(app: AppBase, kind: keyof typeof beds) {
  const { base, grain, edge, worn, dash } = beds[kind], wide = 256, high = 128
  return picture(app, 'Road ' + kind, wide, high, true, pen => {
    pen.fillStyle = base
    pen.fillRect(0, 0, wide, high)
    for (let i = 0; i < 1500; i++) { pen.fillStyle = grain[i % 3]; pen.globalAlpha = .25 + .5 * chance(i); const r = .6 + 1.6 * chance(i + .3); pen.fillRect(chance(i + .1) * wide, chance(i + .2) * high, r, r) }
    pen.globalAlpha = 1
    // Darker at its edges, where nothing drives, and two paler bands where the wheels go.
    for (const top of [true, false]) { const shade = pen.createLinearGradient(0, top ? 0 : high, 0, top ? 16 : high - 16); shade.addColorStop(0, edge); shade.addColorStop(1, 'rgba(0,0,0,0)'); pen.fillStyle = shade; pen.fillRect(0, top ? 0 : high - 16, wide, 16) }
    pen.fillStyle = worn
    for (const y of [.3, .7]) pen.fillRect(0, high * y - 9, wide, 18)
    // Sand has ruts in it; a floor's road has a broken line down the middle.
    if (dash) { pen.fillStyle = dash; pen.fillRect(wide * .2, high / 2 - 2, wide * .6, 4) }
    else { pen.fillStyle = 'rgba(60,42,20,.22)'; for (const y of [.3, .7]) for (let x = 0; x < wide; x += 8) pen.fillRect(x, high * y - 5 + 2 * chance(x + y), 4, 10) }
  })
}

/** What the posts and boards under and beside a room's own decks are painted, where that is not plain wood (thing-view.ts too). */
export const timbers: Partial<Record<string, string>> = { bathroom: '#3f97a3', garden: '#cfc0ae', supermarket: '#b9bfc4' }

export function roadView(app: AppBase, metres: number) {
  const root = new Entity('Campaign road', app)
  app.root.addChild(root)
  let shown: Paving | undefined
  const made = new Map<Paving, Entity>(), skins = new Map<string, StandardMaterial>()
  function skin(name: string, set: (material: StandardMaterial) => void) {
    if (!skins.has(name)) { const material = new StandardMaterial(); material.useSkybox = false; set(material); material.update(); skins.set(name, material) }
    return skins.get(name)!
  }
  const bedSkin = (kind: keyof typeof beds) => skin(kind, material => { material.diffuseMap = bedPicture(app, kind); material.gloss = .22; material.emissiveMap = material.diffuseMap; material.diffuse = new Color(.5, .5, .5); material.emissive = new Color(.85, .85, .85) })
  const lineSkin = () => skin('line', material => Object.assign(material, { useLighting: false, diffuse: new Color(0, 0, 0), emissive: new Color(1, .82, .24) }))
  const kerbSkin = () => skin('kerb', material => {
    // Red and white by turns along it, with a darker foot.
    material.diffuseMap = picture(app, 'Kerb', 64, 16, true, pen => { pen.fillStyle = '#d8372d'; pen.fillRect(0, 0, 32, 16); pen.fillStyle = '#f5f0e6'; pen.fillRect(32, 0, 32, 16); pen.fillStyle = 'rgba(0,0,0,.22)'; pen.fillRect(0, 13, 64, 3) })
    material.gloss = .5
    material.emissiveMap = material.diffuseMap
    material.emissive = new Color(.3, .3, .3)
  })
  const paintSkin = (name: string, paint: (pen: CanvasRenderingContext2D) => void, tint = '#ffffff', wide = 128, high = 128) => skin(name + tint, material => {
    const texture = picture(app, name, wide, high, false, paint)
    Object.assign(material, { useLighting: false, diffuse: new Color(0, 0, 0), emissive: new Color().fromString(tint), emissiveMap: texture, opacityMap: texture, opacityMapChannel: 'a', blendType: BLEND_NORMAL, depthWrite: false })
  })
  const washSkin = () => skin('wash', material => {
    const texture = picture(app, 'Road wash', 256, 64, true, pen => {
      pen.fillStyle = 'rgba(24,28,36,.42)'
      pen.fillRect(0, 0, 256, 64)
      pen.fillStyle = 'rgba(8,10,14,.3)'
      pen.fillRect(0, 0, 256, 5)
      pen.fillRect(0, 59, 256, 5)
      pen.fillStyle = 'rgba(244,240,228,.5)'
      pen.fillRect(51, 31, 154, 2)
    })
    Object.assign(material, { useLighting: false, diffuse: new Color(0, 0, 0), emissive: new Color(1, 1, 1), emissiveMap: texture, opacityMap: texture, opacityMapChannel: 'a', blendType: BLEND_NORMAL, depthWrite: false })
  })
  const arrowSkin = () => paintSkin('arrow', pen => {
    // Two arrowheads, one after the other: the front of the picture is its right.
    pen.strokeStyle = 'rgba(255,255,255,.94)'
    pen.lineWidth = 15
    pen.lineJoin = pen.lineCap = 'round'
    for (const x of [44, 92]) { pen.beginPath(); pen.moveTo(x - 26, 22); pen.lineTo(x + 18, 64); pen.lineTo(x - 26, 106); pen.stroke() }
  })
  const startSkin = () => paintSkin('start', pen => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { pen.fillStyle = (x + y) % 2 ? '#14171c' : '#f7f4ec'; pen.fillRect(x * 8, 32 + y * 32, 8, 32) } })

  // ---------------------------------------------------------------- a room whose race is marked out in tape and toys, as the Nursery's is
  /** A length of masking tape, torn at both ends. */
  const tapeSkin = (tint: string) => paintSkin('tape', pen => {
    pen.fillStyle = '#ffffff'
    pen.beginPath()
    pen.moveTo(3, 0)
    for (let y = 0; y <= 16; y += 2) pen.lineTo(61 + 3 * chance(y + .7), y)
    for (let y = 16; y >= 0; y -= 2) pen.lineTo(3 * chance(y + .2), y)
    pen.fill()
    // The crêpe of it.
    pen.fillStyle = 'rgba(0,0,0,.07)'
    for (let x = 2; x < 62; x += 3) pen.fillRect(x, 0, 1, 16)
  }, tint, 64, 16)
  /** An arrow of three strips of tape: a shaft and two barbs. The front of the picture is its right. */
  const tapeArrowSkin = (tint: string) => paintSkin('tape arrow', pen => {
    pen.strokeStyle = '#ffffff'
    pen.lineWidth = 17
    pen.lineCap = 'butt'
    for (const [x0, y0, x1, y1] of [[14, 64, 112, 64], [66, 16, 116, 62], [66, 112, 116, 66]]) { pen.beginPath(); pen.moveTo(x0, y0); pen.lineTo(x1, y1); pen.stroke() }
  }, tint)
  /** One pull of a brush or of a stick: soft at its sides, and no torn ends. */
  const strokeSkin = (tint: string) => paintSkin('stroke', pen => {
    const fade = pen.createLinearGradient(0, 0, 0, 16)
    for (const [at, a] of [[0, 0], [.2, .9], [.5, 1], [.8, .9], [1, 0]]) fade.addColorStop(at, `rgba(255,255,255,${a})`)
    pen.fillStyle = fade
    pen.fillRect(0, 0, 64, 16)
  }, tint, 64, 16)
  type Look = { /** The line on the floor and on what stands on it, and its width in units. */ tape: [string, string]; wide: number; arrow: [string, string]; /** Painted or scratched, not stuck down. */ drawn?: boolean; row: RowThing[]; toys: string[] }
  const looks: Record<string, Look> = {
    // art/nursery/tape.py: raspberry on the boards and cream on the furniture, arrows in teal and in yellow. Toys in a row.
    nursery: { tape: ['#d4587a', '#fbf3e2'], wide: 6.5, arrow: ['#1f8f8a', '#f4c23c'], row: ['cube', 'ball', 'rings', 'book', 'drum', 'duck', 'top', 'crayon', 'brick'], toys: ['#e58f86', '#8fb6dc', '#f0cf78', '#97c9a5', '#f4efe4', '#e3a9c9', '#7fc2bd'] },
    // art/bathroom: aqua tape and coral arrows, and toiletries in a row.
    bathroom: { tape: ['#1aa0d2', '#1aa0d2'], wide: 7.5, arrow: ['#ff6a4c', '#ff6a4c'], row: ['bottle', 'pot', 'soap', 'bottle', 'bomb'], toys: ['#3f9fab', '#ee7a62', '#f6c445', '#f3f1ea', '#3b5f8a', '#7fb87a', '#b39ad8', '#f4b3bd', '#62bfe0'] },
    // art/kitchen: teal on stone and tiles, cream on wood, tomato arrows; tins, packets and fruit.
    kitchen: { tape: ['#1f6f78', '#f1e6cb'], wide: 6.5, arrow: ['#d5402a', '#d5402a'], row: ['tin', 'packet', 'fruit', 'jar', 'carton'], toys: ['#d5402a', '#e8b23a', '#7fa650', '#f1e6cb', '#e87d28', '#b8c4cc', '#8a4b2a'] },
    // art/supermarket/marks.py: yellow gangway tape, white higher up, blue arrows and red ones; tins and cartons off the shelves.
    supermarket: { tape: ['#f7d417', '#f6f1e4'], wide: 6.5, arrow: ['#1f5fae', '#d5402a'], row: ['tin', 'carton', 'packet', 'jar'], toys: ['#d5402a', '#1f5fae', '#f7d417', '#3f9a5a', '#f6f1e4', '#e87d28', '#7a4fa0'] },
    // The Garage Shed's road is masking tape; paint tins, offcuts and jars along it.
    garage: { tape: ['#e6d6a6', '#e6d6a6'], wide: 7, arrow: ['#e6d6a6', '#e6d6a6'], row: ['paint', 'offcut', 'jar', 'pipe'], toys: ['#c9a36b', '#8e949b', '#d9722e', '#3d6a9c', '#c9c2b2', '#b33a2e', '#a37c4c'] },
    // art/garden: pitch paint on the grass and chalk on the patio, white; stones, flower pots and bits of wood.
    garden: { tape: ['#fbfaf2', '#fbfaf2'], wide: 8.5, arrow: ['#fbfaf2', '#fbfaf2'], drawn: true, row: ['stone', 'flowerpot', 'stone', 'log'], toys: ['#cfc4b0', '#b3a48c', '#8d7a66', '#c0714a', '#6b4a33', '#a9a39a'] },
    // art/beach: a line drawn in the sand with a stick, and chalk on the boards; pebbles and driftwood.
    beach: { tape: ['#7b6240', '#f4efe2'], wide: 8, arrow: ['#7b6240', '#f4efe2'], drawn: true, row: ['pebble', 'pebble', 'driftwood', 'pebble'], toys: ['#b9b3a8', '#8f8a84', '#d9d2c2', '#6f6a66', '#c9b08a', '#e8ded0'] },
  }
  const rowSkin = () => skin('row', material => { Object.assign(material, { diffuse: new Color(1, 1, 1), diffuseVertexColor: true, emissive: new Color(.3, .3, .3), emissiveVertexColor: true, gloss: .4 }) })
  function buildTaped(paving: Paving, look: (typeof looks)[string]) {
    const node = new Entity('Road', app)
    const add = (made: Mesh, material: StandardMaterial) => { const part = new Entity('Road part', app); part.addComponent('render', { meshInstances: [new MeshInstance(made, material)], castShadows: false, receiveShadows: false }); node.addChild(part) }
    boards(paving, node)
    // The edges: short strips, none quite in line, lapped round a bend. Each is a straight piece from one point of the edge to another.
    const quads: Record<string, { spots: number[]; uvs: number[] }> = {}
    let count = 0
    for (const { a, b } of paving.lines) {
      const mid = a.map((left, i) => [(left[0] + b[i][0]) / 2, (left[1] + b[i][1]) / 2, (left[2] + b[i][2]) / 2]).filter((at, i, all) => !i || Math.hypot(at[0] - all[i - 1][0], at[1] - all[i - 1][1]) > .01)
      for (let i = 0; i < mid.length - 1;) {
        const way = (k: number) => Math.atan2(mid[k + 1][1] - mid[k][1], mid[k + 1][0] - mid[k][0])
        let j = i + 1
        while (j < mid.length - 1 && j - i < 4 && Math.abs(Math.sin(way(j) - way(i))) < .1) j++
        const from = mid[i], to = mid[j], long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, ux = (to[0] - from[0]) / long, uy = (to[1] - from[1]) / long, jog = look.drawn ? 0 : (chance(count) - .5) * 2.2, lap = look.drawn ? 4 : 2.5, half = look.wide / 2, up = .12 + (count % 2) * .1
        const raised = (from[2] + to[2]) / 2 > 6, key = look.tape[Number(raised)] + (count % 3 || look.drawn ? '' : 'e6'), into = quads[key] ??= { spots: [], uvs: [] }
        for (const [along, side, u, v] of [[-lap, 1, 0, 0], [long + lap, 1, 1, 0], [long + lap, -1, 1, 1], [-lap, -1, 0, 1]]) {
          put(into.spots, [from[0] + ux * along - uy * (side * half + jog), from[1] + uy * along + ux * (side * half + jog), from[2] + (to[2] - from[2]) * along / long + up])
          into.uvs.push(u, v)
        }
        count++
        i = j
      }
    }
    for (const [key, { spots, uvs }] of Object.entries(quads)) {
      const corners = spots.length / 3, indices: number[] = []
      for (let k = 0; k < corners; k += 4) indices.push(k, k + 1, k + 2, k, k + 2, k + 3, k, k + 2, k + 1, k, k + 3, k + 2)
      // Every third strip is from a roll a little paler (`e6` on the end of its colour).
      const paler = (hex: string) => '#' + [1, 3, 5].map(at => Math.round(parseInt(hex.slice(at, at + 2), 16) * .86 + 255 * .14).toString(16).padStart(2, '0')).join('')
      add(mesh(spots, Array.from({ length: corners }, () => [0, 1, 0]).flat(), uvs, indices), look.drawn ? strokeSkin(key) : tapeSkin(key.length > 7 ? paler(key.slice(0, 7)) : key))
    }
    for (const { x, y, z, heading, climb, wide } of paving.arrows) add(decal(x, y, z + .3, heading, climb, wide * 1.05, wide * .95), tapeArrowSkin(look.arrow[Number(z > 6)]))
    for (const { x, y, z, heading, wide } of paving.starts) add(decal(x, y, z + .3, heading + Math.PI / 2, 0, wide, 9), (look.drawn ? strokeSkin : tapeSkin)(look.arrow[0]))
    // Where a car cannot cross: that room's things in a row, as along the race's road, no two neighbours alike (row-things.ts).
    const row: Parameters<typeof rowMesh>[2] = []
    for (const { a, b, along } of paving.kerbs) {
      let next = along[0] + 10, was: number[] | undefined
      for (let i = 1; i < a.length; i++) {
        while (next <= along[i]) {
          const toy = row.length, k = (next - along[i - 1]) / Math.max(1e-6, along[i] - along[i - 1]), at = [0, 1, 2].map(axis => ((a[i - 1][axis] + b[i - 1][axis]) * (1 - k) + (a[i][axis] + b[i][axis]) * k) / 2)
          // On the inside of a tight bend the edge stands still while the road goes round it: one thing on the corner is enough.
          if (was && Math.hypot(at[0] - was[0], at[1] - was[1]) < 14) { next += 6; continue }
          was = at
          const kind = look.row[(toy + Math.floor(chance(toy) * 2)) % look.row.length], first = (toy * 3 + Math.floor(chance(toy + .9) * 3)) % look.toys.length
          row.push({ kind, at: [at[0] * metres, at[2] * metres, at[1] * metres], turn: Math.atan2(a[i][1] - a[i - 1][1], a[i][0] - a[i - 1][0]) + (chance(toy + .4) - .5) * (rowThings[kind][0].size[0] > rowThings[kind][0].size[2] * 1.3 ? .5 : 3), colours: look.toys.map((_, n) => look.toys[(first + n * 2) % look.toys.length]) })
          next += 27 + 7 * chance(toy + 1.6)
        }
      }
    }
    if (row.length) { const part = new Entity('Row', app); part.addComponent('render', { meshInstances: [new MeshInstance(rowMesh(app.graphicsDevice, metres, row), rowSkin())], castShadows: true, receiveShadows: false }); node.addChild(part) }
    root.addChild(node)
    return node
  }

  // ---------------------------------------------------------------- boards over something, and their rails
  /** Painted slats laid across the way, a dark gap between each and the next, with a paler edge where the light catches it. */
  function slats(paint: string, pale: string) {
    return (pen: CanvasRenderingContext2D, wide: number, high: number) => {
      pen.fillStyle = paint
      pen.fillRect(0, 0, wide, high)
      pen.fillStyle = pale
      pen.fillRect(3, 0, 5, high)
      for (let i = 0; i < 24; i++) { pen.fillStyle = i % 2 ? 'rgba(0,30,40,.06)' : 'rgba(255,255,255,.1)'; pen.fillRect(chance(i) * wide, chance(i + .5) * high, 1, 14 + 40 * chance(i + .2)) }
      pen.fillStyle = 'rgba(16,40,48,.65)'
      pen.fillRect(0, 0, 2, high)
      pen.fillStyle = 'rgba(16,40,48,.2)'
      pen.fillRect(wide - 2, 0, 2, high)
    }
  }
  /** A picture of a deck, 32 across and 192 along each board, is of as much of it as `every` units. */
  const deckLooks: Record<string, { every: number; paint: (pen: CanvasRenderingContext2D, wide: number, high: number) => void; side: string; rail: [string, string] }> = {
    // Planks laid across the way, one every `every` units, and rails like pencils.
    plain: { every: 24, side: '#7a5632', rail: ['#b08352', '#9a7044'], paint: (pen, wide, high) => {
      pen.fillStyle = '#bd8e58'
      pen.fillRect(0, 0, wide, high)
      for (let i = 0; i < 70; i++) { pen.fillStyle = i % 3 ? 'rgba(96,60,24,.2)' : 'rgba(255,232,190,.2)'; pen.fillRect(chance(i) * wide, chance(i + .5) * high, 1, 14 + 40 * chance(i + .2)) }
      pen.fillStyle = 'rgba(52,30,10,.7)'
      pen.fillRect(0, 0, 2, high)
      pen.fillStyle = 'rgba(52,30,10,.3)'
      pen.fillRect(2, 0, 2, high)
      pen.fillRect(wide - 2, 0, 2, high)
    } },
    // The Nursery's race goes over bricks with studs on, between blue and cream rails: so do its boards.
    nursery: { every: 21, side: '#c96f66', rail: ['#6f9fd4', '#f6efe0'], paint: (pen, wide, high) => {
      pen.fillStyle = '#ee8f84'
      pen.fillRect(0, 0, wide, high)
      for (let k = 0; k < 6; k++) {
        const y = (k + .5) * high / 6
        pen.fillStyle = 'rgba(150,60,52,.35)'
        pen.beginPath(); pen.arc(wide / 2 + 1.5, y + 1.5, wide * .3, 0, 7); pen.fill()
        pen.fillStyle = '#f6a399'
        pen.beginPath(); pen.arc(wide / 2, y, wide * .3, 0, 7); pen.fill()
      }
    } },
    // The rest are in the colours of what their races' roads go over (art/<room>), laid as that room would have it.
    // Painted slats like a bath rack's, between white and the race's deep aqua.
    bathroom: { every: 24, side: timbers.bathroom!, rail: ['#3f97a3', '#eceeea'], paint: slats('#a9d6df', '#c4e6ec') },
    // Plastic chopping boards, scored by knives, in the green of the cupboards and cream.
    kitchen: { every: 72, side: '#6b8a80', rail: ['#6b8a80', '#f3ead8'], paint: (pen, wide, high) => {
      pen.fillStyle = '#bcd6c2'
      pen.fillRect(0, 0, wide, high)
      pen.strokeStyle = 'rgba(127,174,138,.45)'
      for (let i = 0; i < 18; i++) { const x = 3 + chance(i) * (wide - 12), y = 14 + chance(i + .5) * (high - 40); pen.beginPath(); pen.moveTo(x, y); pen.lineTo(x + 5 * chance(i + .2), y + 8 + 22 * chance(i + .7)); pen.stroke() }
      // The groove round each for the juice, and the gap to the next.
      pen.strokeStyle = '#7fae8a'
      pen.lineWidth = 1.5
      pen.strokeRect(3, 8, wide - 7, high - 16)
      pen.fillStyle = 'rgba(40,66,56,.7)'
      pen.fillRect(0, 0, 1, high)
    } },
    // Steel tread plate, between rails in the orange and off-white of the traffic cones.
    garage: { every: 32, side: '#565c63', rail: ['#d9722e', '#c9c2b2'], paint: (pen, wide, high) => {
      pen.fillStyle = '#7f868d'
      pen.fillRect(0, 0, wide, high)
      // Its tread: short raised bars, leaning one way and then the other.
      pen.lineCap = 'round'
      for (const [colour, by] of [['rgba(38,43,48,.55)', 1], ['#aab0b6', 0]] as const) {
        pen.strokeStyle = colour
        pen.lineWidth = 2.6
        for (let row = 0; row < 12; row++) for (const half of [0, 1]) { const x = 8 + half * 16 + by, y = (row + .5) * high / 12 + by, lean = (row + half) % 2 ? 4 : -4; pen.beginPath(); pen.moveTo(x - 4, y - lean); pen.lineTo(x + 4, y + lean); pen.stroke() }
      }
    } },
    // Terracotta tiles, a little darker than its flower pots for the sun out there, in a frame of the race's pale timber.
    garden: { every: 40, side: timbers.garden!, rail: ['#cfc0ae', '#b9a78e'], paint: (pen, wide, high) => {
      pen.fillStyle = '#c2ad9c'
      pen.fillRect(0, 0, wide, high)
      for (let k = 0; k < 4; k++) { pen.fillStyle = ['#9c5a3c', '#945437', '#a56243', '#98583e'][k]; pen.fillRect(1, k * high / 4 + 1.5, wide - 2, high / 4 - 3) }
      for (let i = 0; i < 60; i++) { pen.fillStyle = i % 2 ? 'rgba(90,40,20,.16)' : 'rgba(255,220,190,.14)'; pen.fillRect(chance(i) * wide, chance(i + .5) * high, 1.5, 3) }
    } },
    // Shelves in the shop's own teal, a slot between each and the next, with yellow and white price rails.
    supermarket: { every: 30, side: '#0f7a6c', rail: ['#f2c230', '#f6f1e4'], paint: slats('#23877a', '#2d9284') },
    // Boards painted as a beach hut's are, one blue and one white.
    beach: { every: 48, side: '#5d8fb5', rail: ['#7fb0d6', '#f7f3ea'], paint: (pen, wide, high) => {
      for (const [k, colour] of ['#6fa6cf', '#e9e4d8'].entries()) { pen.fillStyle = colour; pen.fillRect(k * wide / 2, 0, wide / 2, high); pen.fillStyle = 'rgba(40,50,60,.6)'; pen.fillRect(k * wide / 2, 0, 1, high) }
      // Worn back to the grey timber here and there.
      for (let i = 0; i < 50; i++) { pen.fillStyle = 'rgba(165,175,184,.45)'; pen.fillRect(chance(i) * wide, chance(i + .5) * high, 1, 5 + 16 * chance(i + .2)) }
    } },
  }
  const deckSkin = (room: string) => skin('deck' + room, material => {
    const { paint } = deckLooks[room], canvas = [32, 192], texture = picture(app, 'Deck ' + room, canvas[0], canvas[1], true, pen => paint(pen, canvas[0], canvas[1]))
    Object.assign(material, { diffuseMap: texture, emissiveMap: texture, emissive: new Color(.35, .35, .35), gloss: .3 })
  })
  const plainSkin = (tint: string) => skin('plain' + tint, material => { const c = new Color().fromString(tint); Object.assign(material, { diffuse: c, emissive: new Color(c.r * .3, c.g * .3, c.b * .3), gloss: .4 }) })
  const railSkin = (room: string) => skin('rail' + room, material => {
    const [one, other] = deckLooks[room].rail
    material.diffuseMap = picture(app, 'Rail ' + room, 64, 16, true, pen => { pen.fillStyle = one; pen.fillRect(0, 0, 32, 16); pen.fillStyle = other; pen.fillRect(32, 0, 32, 16); pen.fillStyle = 'rgba(0,0,0,.18)'; pen.fillRect(0, 13, 64, 3) })
    material.gloss = .5
    material.emissiveMap = material.diffuseMap
    material.emissive = new Color(.3, .3, .3)
  })
  /** The side of a deck: down from one of its edges. */
  function skirt(line: number[][], along: number[], deep: number) {
    const spots: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = []
    line.forEach((top, i) => {
      put(spots, top); put(spots, [top[0], top[1], top[2] - deep])
      normals.push(0, 1, 0, 0, 1, 0)
      uvs.push(along[i] / 40, 0, along[i] / 40, 1)
      if (i) { const k = i * 2; indices.push(k - 2, k, k - 1, k - 1, k, k + 1, k - 2, k - 1, k, k - 1, k + 1, k) }
    })
    return mesh(spots, normals, uvs, indices)
  }
  /** The boards and rails of a road, in a room's own make if it has one. */
  function boards(paving: Paving, node: Entity) {
    const room = paving.room && deckLooks[paving.room] ? paving.room : 'plain', look = deckLooks[room]
    const add = (made: Mesh, material: StandardMaterial, cast: boolean) => { const part = new Entity('Road part', app); part.addComponent('render', { meshInstances: [new MeshInstance(made, material)], castShadows: cast, receiveShadows: true }); node.addChild(part) }
    for (const deck of paving.decks) {
      add(flat(deck, look.every), deckSkin(room), true)
      for (const line of [deck.a, deck.b]) add(skirt(line, deck.along, 5), plainSkin(look.side), false)
    }
    for (const rail of paving.rails) add(kerb(rail), railSkin(room), true)
  }

  /** Unit positions to the scene's: along, up and across. */
  const put = (spots: number[], [x, y, z]: number[]) => spots.push(x * metres, z * metres, y * metres)
  function mesh(spots: number[], normals: number[], uvs: number[], indices: number[]) {
    const made = new Mesh(app.graphicsDevice)
    made.setPositions(spots)
    made.setNormals(normals)
    made.setUvs(0, uvs)
    made.setIndices(indices)
    made.update()
    return made
  }
  /** A flat strip between its two edges; the picture goes once along every `every` units. */
  function flat({ a, b, along }: Strip, every: number, up = 0) {
    const spots: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = []
    a.forEach((left, i) => {
      put(spots, [left[0], left[1], left[2] + up]); put(spots, [b[i][0], b[i][1], b[i][2] + up])
      normals.push(0, 1, 0, 0, 1, 0)
      uvs.push(along[i] / every, 0, along[i] / every, 1)
      if (i) { const k = i * 2; indices.push(k - 2, k, k - 1, k - 1, k, k + 1, k - 2, k - 1, k, k - 1, k + 1, k) }
    })
    return mesh(spots, normals, uvs, indices)
  }
  /** A kerb: a sloped face to the road, a flat top and an upright back. */
  function kerb({ a, b, along, high }: Paving['kerbs'][number]) {
    const spots: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = []
    a.forEach((foot, i) => {
      const back = b[i], dx = back[0] - foot[0], dy = back[1] - foot[1], l = Math.hypot(dx, dy) || 1, nx = dx / l, ny = dy / l, lip = [foot[0] + dx * .42, foot[1] + dy * .42, foot[2] + high]
      // Six points across it, two to a face, so that each face has a normal of its own.
      const across: [number[], number[], number][] = [[foot, [-nx * .7, -ny * .7, .7], .95], [lip, [-nx * .7, -ny * .7, .7], .5], [lip, [0, 0, 1], .5], [[back[0], back[1], back[2] + high], [0, 0, 1], .1], [[back[0], back[1], back[2] + high], [nx, ny, 0], .1], [back, [nx, ny, 0], .95]]
      for (const [at, normal, v] of across) { put(spots, at); normals.push(normal[0], normal[2], normal[1]); uvs.push(along[i] / 87.2, v) }
      if (i) for (const face of [0, 2, 4]) { const k = i * 6 + face, was = k - 6; indices.push(was, k, was + 1, was + 1, k, k + 1, was, was + 1, k, was + 1, k + 1, k) }
    })
    return mesh(spots, normals, uvs, indices)
  }
  /** A picture lying on the road, `long` by `wide`, its right-hand side the way `heading` goes. */
  function decal(x: number, y: number, z: number, heading: number, climb: number, long: number, wide: number) {
    const cos = Math.cos(heading), sin = Math.sin(heading), rise = Math.tan(climb), spots: number[] = []
    for (const [u, v] of [[-.5, .5], [.5, .5], [.5, -.5], [-.5, -.5]]) put(spots, [x + cos * u * long - sin * v * wide, y + sin * u * long + cos * v * wide, z + u * long * rise])
    return mesh(spots, [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2])
  }
  function build(paving: Paving) {
    if (paving.room && looks[paving.room]) return buildTaped(paving, looks[paving.room])
    const node = new Entity('Road', app)
    const add = (made: Mesh, material: StandardMaterial, shadows: boolean, cast = false) => {
      const part = new Entity('Road part', app)
      part.addComponent('render', { meshInstances: [new MeshInstance(made, material)], castShadows: cast, receiveShadows: shadows })
      node.addChild(part)
    }
    boards(paving, node)
    for (const bed of paving.beds) add(flat(bed, 260), bedSkin(bed.kind), true)
    for (const wash of paving.washes) add(flat(wash, 260), washSkin(), false)
    for (const line of paving.lines) add(flat(line, 100, .12), lineSkin(), false)
    for (const each of paving.kerbs) add(kerb(each), kerbSkin(), true, true)
    for (const { x, y, z, heading, climb, wide } of paving.arrows) add(decal(x, y, z + .25, heading, climb, wide * 1.15, wide), arrowSkin(), false)
    for (const { x, y, z, heading, wide } of paving.starts) add(decal(x, y, z + .2, heading + Math.PI / 2, 0, wide, 44), startSkin(), false)
    root.addChild(node)
    return node
  }
  /** Show this road, or none. */
  return (paving?: Paving) => {
    if (paving === shown) return
    if (shown) made.get(shown)!.enabled = false
    shown = paving
    if (paving) (made.get(paving) ?? made.set(paving, build(paving)).get(paving)!).enabled = true
  }
}
