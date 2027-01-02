// The shells of the Beach's trail, as they are found on a beach: a scallop, a whelk, a cockle that lies open side up, and a mussel whose two
// halves still hold together. Each is worked out from how such a shell grows, with its ribs, whorls and bands, so nothing is downloaded for
// them. They lie in the light and shade of the beach, a little sunk in where there is sand. What there is to steer for is a soft ring in the
// light round each, which beats round the next one, and a glint that comes and goes.
import { ADDRESS_CLAMP_TO_EDGE, BLEND_ADDITIVEALPHA, BLEND_NORMAL, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, Mesh, MeshInstance, PIXELFORMAT_SRGBA8, Quat, StandardMaterial, Texture, Vec3, calculateNormals } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { Pickup } from './events.ts'
import { lies } from './sand-road.ts'

type Tone = readonly [r: number, g: number, b: number]
type Shape = { spots: number[]; colours: number[]; indices: number[] }
const mix = (a: Tone, b: Tone, t: number): Tone => [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * Math.max(0, Math.min(1, t))) as unknown as Tone
const hex = (colour: number): Tone => [colour >> 16 & 255, colour >> 8 & 255, colour & 255].map(v => v / 255) as unknown as Tone
/** A colour as the light works with it. */
const light = (tone: Tone) => tone.map(v => Math.round(255 * Math.max(0, Math.min(1, v)) ** 2.2))
/** A little unevenness, the same every time. */
const uneven = (x: number) => { const v = Math.sin(x * 127.1 + 3.7) * 43758.5; return v - Math.floor(v) }
const ragged = (x: number) => { const i = Math.floor(x), t = x - i; return uneven(i) + (uneven(i + 1) - uneven(i)) * t * t * (3 - 2 * t) }

/** A sheet of so many spots by so many, each with a place and a colour. */
function sheet(into: Shape, rows: number, across: number, at: (row: number, col: number) => { spot: readonly number[]; tone: Tone }, turned = false) {
  const first = into.spots.length / 3
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= across; j++) {
    const { spot, tone } = at(i / rows, j / across)
    into.spots.push(...spot)
    into.colours.push(...light(tone), 255)
    if (i && j) { const d = first + i * (across + 1) + j, c = d - 1, b = d - across - 1, a = b - 1; into.indices.push(...turned ? [a, b, c, b, d, c] : [a, c, b, b, c, d]) }
  }
}

/** Half of a two-part shell, from its hinge at z = 0 to its rim at z = 1, x across and y up. `open` lays it on its back. */
type Valve = { ribs: number; spread: number; reach: (t: number) => number; high: number; relief: number; rows: number; fine: number; open?: boolean; tone: (r: number, t: number, rib: number) => Tone }
function valve(into: Shape, { ribs, spread, reach, high, relief, rows, fine, open, tone }: Valve, place = ([x, y, z]: number[]) => [x, y, z - .48]) {
  sheet(into, rows, ribs * fine, (r, c) => {
    const t = 2 * c - 1, a = t * spread, rib = .5 - .5 * Math.cos(2 * Math.PI * c * ribs), out = reach(t) * r * (1 + .035 * rib * r)
    // Fullest near the hinge, and thinning out to the rim; each ring of growth leaves a step.
    const full = Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, r * .97 + .015), .72)), .8) * Math.sqrt(Math.max(0, 1 - t * t * .96)), ring = .012 * Math.abs(Math.sin(r * 17)) * r
    const y = open ? high * (1 - full) * (.35 + .65 * Math.sqrt(1 - .6 * t * t)) + relief * .4 * (1 - rib) * r : high * full + relief * rib * r * (.4 + .6 * full) - ring
    return { spot: place([Math.sin(a) * out, y, Math.cos(a) * out]), tone: tone(r, t, rib) }
  }, true)
}
const blank = (): Shape => ({ spots: [], colours: [], indices: [] })

function scallop(pale: Tone, deep: Tone) {
  const made = blank(), reach = (t: number) => 1 - .13 * t * t
  // Bands where it grew slowly, and paler between its ribs.
  const tone = (r: number, t: number, rib: number) => { const band = .5 + .5 * Math.sin(r * 15 + 1.2 * ragged(t * 3 + 9)), worn = Math.exp(-r * 7); return mix(mix(mix(deep, pale, .25 + .5 * band), pale, .55 * (1 - rib)), hex(0xfff4e4), worn) }
  valve(made, { ribs: 13, spread: 1.08, reach, high: .33, relief: .05, rows: 11, fine: 4, tone })
  // The two ears either side of its hinge.
  for (const side of [-1, 1]) sheet(made, 2, 4, (r, c) => ({ spot: [side * (.03 + c * .33), .06 + .03 * Math.sin(c * 9) * r, -.51 + r * (.30 - .10 * c)], tone: mix(deep, pale, .55 + .4 * Math.sin(c * 11)) }), side > 0)
  return made
}
function cockle(rim: Tone) {
  const made = blank(), reach = (t: number) => .93 - .05 * t * t
  // Open side up: chalk white inside with a blush, and its rim notched and stained.
  valve(made, { ribs: 15, spread: 1.42, reach, high: .36, relief: .05, rows: 9, fine: 3, open: true, tone: (r, t, rib) => mix(mix(hex(0xf0c9b4), hex(0xfff6ea), r * 1.5 + .2 * ragged(t * 4)), rim, (r - .84) * 5 * (.5 + .5 * rib)) })
  return made
}
function mussel(skin: Tone) {
  const made = blank(), reach = (t: number) => .62 + .38 * Math.exp(-t * t * 7)
  const halves = (open: boolean, side: number) => valve(made, { ribs: 1, spread: 1.15, reach, high: open ? .15 : .24, relief: 0, rows: 10, fine: 14, open, tone: open
    ? (r, t) => mix(mix(hex(0xdfe4ee), hex(0xaab4cf), ragged(t * 3 + r * 4)), hex(0x3a4568), (r - .80) * 6)
    : (r, t) => mix(mix(skin, hex(0x56617c), .5 * Math.pow(.5 + .5 * Math.sin(r * 30 + t), 3)), hex(0xcfc9dc), Math.exp(-r * 6) * .9) },
  ([x, y, z]) => { const a = side * .42, wide = x * .78; return [side * .09 + wide * Math.cos(a) + z * Math.sin(a), y, z * Math.cos(a) - wide * Math.sin(a) - .5] })
  halves(false, -1)
  halves(true, 1)
  return made
}
/** A tube wound round an axis, each turn so much bigger than the last. It lies on its side with its point to -z. */
function whelk(pale: Tone, band: Tone) {
  const made = blank(), turns = 5, grow = Math.log(1.62) / (2 * Math.PI), end = turns * 2 * Math.PI, big = .33
  const winds = (theta: number, a: number) => {
    const r = big * Math.exp(grow * (theta - end)), last = Math.max(0, (theta - end + 4.2) / 4.2), knob = 1 + .07 * Math.pow(.5 + .5 * Math.cos(theta * 9 / 2), 2) * Math.exp(-((a - .9) ** 2) * 2)
    // The last turn is drawn out to the spout it breathes through.
    const long = Math.sin(a) < 0 ? 1 + 1.25 * last * last : 1, out = r * (.62 + .68 * Math.cos(a) * knob), along = -r * 2.35 - r * .92 * Math.sin(a) * long
    return [Math.cos(theta) * Math.max(0, out), Math.sin(theta) * Math.max(0, out), along + .62]
  }
  sheet(made, turns * 15, 11, (r, c) => {
    const theta = r * end, a = -2.3 + c * 4.1, [x, y, z] = winds(theta, a), stripe = Math.pow(.5 + .5 * Math.sin(a * 5.5), 2) * (.45 + .55 * ragged(theta * 2.1)), line = .12 * ragged(theta * 7)
    return { spot: [x, y + .33, z], tone: mix(mix(mix(pale, band, stripe * .8), hex(0xf8ead6), line), band, .35 * (1 - r)) }
  })
  // Its mouth: pink, darker further in.
  const from = made.spots.length / 3, ring = Array.from({ length: 12 }, (_, j) => winds(end, -2.3 + j / 11 * 4.1)), middle = [0, 1, 2].map(k => ring.reduce((sum, at) => sum + at[k], 0) / 12)
  made.spots.push(middle[0], middle[1] + .33 - .09, middle[2], ...ring.flatMap(([x, y, z]) => [x, y + .33, z]))
  for (const tone of [hex(0x8d4a3a), ...ring.map(() => hex(0xf3bda3))]) made.colours.push(...light(tone), 255)
  for (let j = 1; j <= 12; j++) made.indices.push(from, from + j, from + j % 12 + 1)
  return made
}
/** What there is to find, one after another: how wide each is in units, and how far it sinks in where there is sand. */
const kinds: { shape: () => Shape; wide: number; sinks: number; tip: number }[] = [
  { shape: () => scallop(hex(0xf7dcc2), hex(0xc8705a)), wide: 47, sinks: 3.5, tip: 7 },
  { shape: () => whelk(hex(0xf3dfc0), hex(0xa86a3e)), wide: 56, sinks: 7, tip: 5 },
  { shape: () => cockle(hex(0xb5805a)), wide: 42, sinks: 2, tip: 8 },
  { shape: () => scallop(hex(0xf6ead8), hex(0xb08a86)), wide: 42, sinks: 3, tip: -9 },
  { shape: () => mussel(hex(0x1e2433)), wide: 52, sinks: 1.5, tip: 3 },
  { shape: () => whelk(hex(0xe9e0d4), hex(0x8b7d78)), wide: 52, sinks: 6.5, tip: 8 },
]
/** As for the tests and the notes: how many triangles each is drawn in. */
export const shellTriangles = () => kinds.map(({ shape }) => shape().indices.length / 3)

const goneIn = .3
export function seashells(app: AppBase, metres: number) {
  const device = app.graphicsDevice, root = new Entity('Pickups', app)
  app.root.addChild(root)
  const picture = (name: string, draw: (pen: CanvasRenderingContext2D) => void) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    draw(canvas.getContext('2d')!)
    const texture = new Texture(device, { name, width: 128, height: 128, format: PIXELFORMAT_SRGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
    texture.setSource(canvas)
    return texture
  }
  const fades = (pen: CanvasRenderingContext2D, stops: [number, number][], colour: string) => {
    const fade = pen.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [at, alpha] of stops) fade.addColorStop(at, `rgba(${colour},${alpha})`)
    pen.fillStyle = fade
    pen.fillRect(0, 0, 128, 128)
  }
  const flat = (name: string, colour: Color, blendType: number, draw: (pen: CanvasRenderingContext2D) => void) => {
    const material = new StandardMaterial(), texture = picture(name, draw)
    Object.assign(material, { name, useLighting: false, useFog: false, useSkybox: false, diffuse: new Color(0, 0, 0), emissive: colour, emissiveIntensity: 1.7, opacityMap: texture, opacityMapChannel: 'a', blendType, depthWrite: false, cull: CULLFACE_NONE })
    material.update()
    return material
  }
  const shade = flat('Shell contact', new Color(.10, .07, .05), BLEND_NORMAL, pen => fades(pen, [[0, .6], [.4, .5], [1, 0]], '255,255,255'))
  const lightRing = flat('Shell ring', new Color(1, .93, .80), BLEND_NORMAL, pen => fades(pen, [[0, 0], [.62, 0], [.80, .9], [.86, .9], [1, 0]], '255,255,255'))
  const glintSkin = flat('Shell glint', new Color(1, .99, .92), BLEND_ADDITIVEALPHA, pen => {
    fades(pen, [[0, .9], [.12, .35], [.35, 0]], '255,255,255')
    for (const [w, h] of [[62, 3], [3, 62]]) { pen.beginPath(); pen.moveTo(64 - w, 64); pen.quadraticCurveTo(64, 64, 64, 64 - h); pen.quadraticCurveTo(64, 64, 64 + w, 64); pen.quadraticCurveTo(64, 64, 64, 64 + h); pen.quadraticCurveTo(64, 64, 64 - w, 64); pen.fillStyle = '#fff'; pen.fill() }
  })
  const plane = new Mesh(device)
  plane.setPositions([-.5, 0, .5, .5, 0, .5, .5, 0, -.5, -.5, 0, -.5]); plane.setNormals([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]); plane.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1]); plane.setIndices([0, 1, 2, 0, 2, 3])
  plane.update()
  // Satin, as a shell that the sea has rolled about.
  const satin = new StandardMaterial()
  Object.assign(satin, { name: 'Seashell', diffuseVertexColor: true, useSkybox: false, specular: new Color(.16, .15, .15), gloss: .52, useMetalness: false, cull: CULLFACE_NONE, twoSidedLighting: true })
  satin.update()
  const made = kinds.map(({ shape }) => {
    const { spots, colours, indices } = shape(), mesh = new Mesh(device)
    mesh.setPositions(spots); mesh.setNormals(calculateNormals(spots, indices)); mesh.setColors32(colours); mesh.setIndices(indices)
    mesh.update()
    return mesh
  })
  const show = (parent: Entity, name: string, mesh: Mesh, material: StandardMaterial, lit = false) => {
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: lit, receiveShadows: lit })
    parent.addChild(node)
    return node
  }
  const nodes: { root: Entity; body: Entity; contact: Entity; ring: Entity; glint: Entity; gone: number; at: string; sunk: number }[] = [], up = new Vec3(), axis = new Vec3(), tilt = new Quat()
  return (pickups: readonly Pickup[], seconds: number) => {
    while (nodes.length < pickups.length) {
      const own = new Entity('Pickup', app), i = nodes.length, kind = kinds[i % kinds.length]
      root.addChild(own)
      const contact = show(own, 'Shell contact', plane, shade), ring = show(own, 'Shell ring', plane, lightRing), body = show(own, 'Shell', made[i % kinds.length], satin, true), glint = show(own, 'Shell glint', plane, glintSkin)
      body.setLocalEulerAngles(kind.tip, i * 137 % 360, kind.tip * .6)
      nodes.push({ root: own, body, contact, ring, glint, gone: -1, at: '', sunk: 0 })
    }
    const first = pickups.findIndex(pickup => pickup.shown && !pickup.taken)
    nodes.forEach((node, i) => {
      const pickup = pickups[i], kind = kinds[i % kinds.length]
      if (!pickup?.taken) node.gone = -1
      else if (node.gone < 0) node.gone = seconds
      const burst = node.gone < 0 ? 0 : (seconds - node.gone) / goneIn
      node.root.enabled = !!pickup && (pickup.taken ? burst < 1 : pickup.shown)
      if (!node.root.enabled) return
      // It lies as the ground does there.
      const at = `${pickup.x},${pickup.y},${pickup.z}`
      if (node.at !== at) {
        const { normal, sand, lift } = lies(pickup.x, pickup.y, pickup.z), steep = Math.hypot(normal[0], normal[1])
        node.at = at
        node.sunk = sand ? kind.sinks : -2.5
        node.root.setLocalPosition(pickup.x * metres, (pickup.z + lift) * metres, pickup.y * metres)
        up.set(normal[0], normal[2], normal[1])
        node.root.setLocalRotation(steep > .02 ? tilt.setFromAxisAngle(axis.cross(Vec3.UP, up).normalize(), Math.atan2(steep, normal[2]) * 180 / Math.PI) : Quat.IDENTITY)
      }
      // Picked up, it jumps out of the sand and is gone in a glint.
      const big = kind.wide * metres * (1 + .5 * burst) * (1 - burst * burst), next = i === first && !burst, beat = .5 + .5 * Math.sin(seconds * 5)
      node.body.setLocalScale(big, big, big)
      node.body.setLocalPosition(0, (-node.sunk + 60 * burst) * metres, 0)
      node.contact.enabled = node.ring.enabled = !burst
      const dark = kind.wide * 2 * metres
      node.contact.setLocalScale(dark, 1, dark)
      node.contact.setLocalPosition(0, 1 * metres, 0)
      const wide = kind.wide * (next ? 3.1 + .45 * beat : 2.6) * metres
      node.ring.setLocalScale(wide, 1, wide)
      node.ring.setLocalPosition(0, 1.6 * metres, 0)
      const instance = (node.ring.render!.meshInstances)[0]
      instance.setParameter('material_opacity', next ? .62 + .3 * beat : .28)
      // The sun catches it now and then, the next one more often.
      const turn = (seconds / (next ? 1.3 : 2.6) + i * .37) % 1, flash = burst ? 1.3 * (1 - burst) : Math.max(0, Math.sin(Math.PI * Math.min(1, turn / .38))) * (next ? 1 : .7), star = flash * 46 * metres
      node.glint.enabled = flash > .02
      node.glint.setLocalScale(star, 1, star)
      node.glint.setLocalPosition(-.18 * kind.wide * metres, (kind.wide * .55 + 60 * burst) * metres, -.18 * kind.wide * metres)
      node.glint.setLocalEulerAngles(0, 45 + 20 * turn, 0)
    })
  }
}
