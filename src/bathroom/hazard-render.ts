// The hazards in plain shapes, and what they tell a driver before they act.
import { Color } from 'playcanvas'
import type { AppBase, Entity } from 'playcanvas'
import { bathroom } from './bathroom-course.ts'
import { brushAt, bubbleAt, flushAt, gelAt, shaverAt, showerAtTime, waveAt } from './hazards.ts'
import type { bathroomHazards } from './hazards.ts'
import { droplets, pool } from './water.ts'

type Sketch = { box(b: { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number; heading: number }): void; can(x: number, y: number, z0: number, z1: number, r: number, sides?: number): void }
type Thing = (name: string, g: string | undefined, ...parts: [string, (sketch: Sketch) => void][]) => Entity
type Place = (entity: Entity, x: number, y: number, z: number, heading?: number, tilt?: number, lean?: number) => void

const { hazards: spec, pools, track } = bathroom, { unitsPerMetre: metre } = track
const chrome = '#b9c4ca', white = '#f4f5f1', amber = '#ffb224', red = '#f0432b', blue = new Color(.36, .72, .86), clear = new Color(.34, .7, .87)
const hash = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s) }
const oval = (x: number, y: number, rx: number, ry: number, square = 1): [number, number][] => Array.from({ length: 32 }, (_, i) => {
  const c = Math.cos(i * Math.PI / 16), s = Math.sin(i * Math.PI / 16)
  return [x + rx * Math.sign(c) * Math.abs(c) ** square, y + ry * Math.sign(s) * Math.abs(s) ** square]
})

export function hazardRenderer(app: AppBase, thing: Thing, place: Place, state: ReturnType<typeof bathroomHazards>, models: ReadonlyMap<string, Entity>) {
  const scale = 1 / metre, { flush, sink, brush, shaver, scales, shower, paste } = spec, box = { heading: 0, x: 0, y: 0 }
  const part = (name: string, c: string, g: string | undefined, make: (s: Sketch) => void) => thing(name, g, [c, make])

  // ---- water that is always there
  const dry = [...bathroom.shapes.flatMap(s => s.k === 'box' && ['Bath deck', 'Bath tray', 'Bath end'].includes(s.n) ? [s] : []), ...spec.floats]
  const still = pools.map(p => pool(app, 'Water ' + p.n, p.p.map(([x, y]) => [x, y] as const), p.p[0][2], scale, blue, .82, { dry: p.n === 'bath' ? dry : [] }))
  // ---- water that comes and goes
  const flushed = pool(app, 'Flush', oval(flush.x, flush.y, flush.reachX * .82, flush.reachY * .82), flush.z + 1.4, scale, clear, .62)
  const tray = pool(app, 'Wet tray', oval(shower.x, (shower.y - shower.halfY + shower.dry) / 2, shower.halfX, (shower.dry - shower.y + shower.halfY) / 2, .35), shower.z + 1.4, scale, clear, .6)
  const drops = droplets(app, scale)
  place(part('Plughole', '#39474f', undefined, s => s.can(0, 0, 0, 1, sink.plug)), sink.x, sink.y, sink.z + .6)

  // ---- the toilet's handle, on the front of the cistern
  const handle = thing('Flush handle', undefined, [chrome, s => s.box({ ...box, z0: -5, z1: 5, x: 24, halfX: 30, halfY: 8 })], [red, s => s.box({ ...box, z0: -6, z1: 6, x: 60, halfX: 10, halfY: 11 })])
  const lamp = (name: string, g?: string) => ({ on: part(name + ' on', amber, g, s => s.can(0, 0, 0, 5, 8)), hot: part(name + ' hot', red, g, s => s.can(0, 0, 0, 5, 8)), off: part(name + ' off', '#5b6468', g, s => s.can(0, 0, 0, 5, 8)) })
  type Lamp = ReturnType<typeof lamp>
  /** Amber blinks before it starts; red while it runs. */
  const light = (l: Lamp, x: number, y: number, z: number, warning: boolean, running: boolean, time: number) => {
    const lit = warning && time * 5 % 1 < .6
    l.on.enabled = lit
    l.hot.enabled = running
    l.off.enabled = !lit && !running
    for (const node of [l.on, l.hot, l.off]) place(node, x, y, z)
  }

  // ---- the tap over the basin
  const tap = thing('Tap', undefined, [chrome, s => { s.can(0, -sink.ry - 16, 0, 95, 11); s.box({ ...box, y: -sink.ry / 2 - 12, z0: 82, z1: 95, halfX: 9, halfY: sink.ry / 2 + 6 }) }])
  place(tap, sink.x, sink.y, sink.z + .07 * metre)

  // ---- the electric toothbrush: its body stands against the wall behind the lane
  const brushHead = thing('Brush head', undefined, ['#ffffff', s => s.can(0, 0, 0, 13, 15)], ['#3aa7d8', s => s.can(0, 0, 13, 21, 13)])
  const brushLight = lamp('Brush light')

  // ---- the shaver
  const body = thing('Shaver', undefined, ['#2d3a45', s => s.box({ ...box, y: -4, z0: 0, z1: 40, halfX: shaver.radius * .9, halfY: shaver.radius * .8 })], [chrome, s => s.box({ ...box, y: shaver.radius * .55, z0: 4, z1: 30, halfX: shaver.radius * .8, halfY: 8 })])
  const heads = [-1, 0, 1].map(k => ({ k, node: thing('Shaver head ' + k, undefined, [amber, s => { s.box({ ...box, z0: 40, z1: 45, halfX: 10, halfY: 3 }); s.box({ ...box, z0: 40, z1: 45, halfX: 3, halfY: 10 }) }]) }))

  // ---- what floats
  const floats = spec.floats.map((f, i) => ({ f, node: models.get('Float ' + i) ?? thing('Float ' + i, undefined, [f.c, s => s.box({ ...box, z0: f.quick ? -16 : -9, z1: 0, halfX: f.halfX, halfY: f.halfY })], ...f.quick ? [] : [[white, (s: Sketch) => { for (const k of [-.6, 0, .6]) s.box({ ...box, x: k * f.halfX, z0: 0, z1: .5, halfX: 5, halfY: f.halfY * .86 }) }] as [string, (s: Sketch) => void]]) }))

  const duck = models.get('Duck'), duckAt = { x: (1.585 - 3.2) * metre, y: (.952 - 2.6) * metre, z: pools[0].p[0][2] + 2 }

  // ---- the scales, their needle, and the tube of toothpaste
  const plate = thing('Scales', undefined, ['#d9e2e4', s => s.box({ ...box, z0: -4, z1: 0, halfX: scales.halfX, halfY: scales.halfY })], ['#2f7f8c', s => { for (const k of [-1, 1]) s.box({ ...box, y: k * scales.halfY * .55, z0: 0, z1: .6, halfX: scales.halfX * .85, halfY: 5 }) }])
  const dial = thing('Dial', undefined, [white, s => s.can(0, 0, 0, .8, 24)]), needle = part('Needle', red, undefined, s => s.box({ ...box, x: 9, z0: .8, z1: 1.8, halfX: 11, halfY: 2 }))
  const tube = thing('Toothpaste tube', undefined, ['#e5484d', s => s.box({ ...box, z0: 0, z1: 1, halfX: paste.pad.halfX, halfY: paste.pad.halfY })], [white, s => { s.box({ ...box, x: paste.pad.halfX * .1, z0: 1, z1: 1.4, halfX: paste.pad.halfX * .3, halfY: paste.pad.halfY * .9 }) }])
  const cap = part('Toothpaste cap', white, undefined, s => s.box({ ...box, z0: 0, z1: 3, halfX: 8, halfY: 20 }))
  const stripes = [-1, 0, 1].map(k => ({ k, node: thing('Paste ' + k, undefined, [['#3fc1b0', '#ffffff', '#e5484d'][k + 1], s => s.box({ ...box, x: 1, z0: 0, z1: 2, halfX: 1, halfY: paste.gel.halfY * .3 })]) }))

  // ---- the shower: its head hangs behind the lane, where it hides nothing
  const rose = thing('Shower head', undefined, [chrome, s => { s.can(0, 0, 0, 12, 34); s.box({ ...box, y: -40, z0: 12, z1: 20, halfX: 6, halfY: 44 }) }])
  const roseAt = { x: shower.x, y: shower.y - shower.halfY - 6, z: 250 }

  return (now: number, pose: { x: number; y: number; z: number }) => {
    const { clock, splashes } = state, { time } = clock
    const f = flushAt(time), soap = bubbleAt(time), wave = waveAt(time), b = brushAt(time), s = shaverAt(shaver, time), rain = showerAtTime(time), gel = gelAt(clock.squeezed)
    still.forEach(p => p.set(now, { splashes }))
    flushed.set(now, { swirl: Math.max(.01, f.pull), strength: f.pull, splashes })
    tray.set(now, { strength: rain.wet * .9 })

    place(handle, flush.x - 118, flush.y - .165 * metre, flush.z + .2 * metre, 0, -.7 * f.handle)
    // Bubbles gurgle up in the bowl while the handle is down.
    if (f.warning) for (let i = 0; i < 16; i++) {
      const age = (time * 2.2 + hash(i, 1)) % 1, a = hash(i, 2) * 6.28, r = hash(i, 3) * 60
      drops.put(flush.x + Math.cos(a) * r, flush.y + Math.sin(a) * r * 1.25, flush.z + 2 + 10 * age, 4 + 9 * age, 240 * (1 - age))
    }

    // Drips, and the soap bubble that swells over the plughole. Once it has a car it goes with it, and pops.
    const spoutZ = sink.z + .07 * metre + 80, riding = clock.caught < 1, size = riding ? 1 : clock.caught < 2.8 ? 0 : soap.size
    if (soap.drip > 0) drops.put(sink.x, sink.y - 8, spoutZ - 78 * soap.drip ** 2, 6, 235)
    if (size > 0) {
      const at = riding ? pose : { x: sink.x, y: sink.y, z: sink.z + 6 }, wide = sink.bubble * size * (1 + .03 * Math.sin(now * 7)), z = at.z + (riding ? 30 : 40 * size)
      drops.put(at.x, at.y, z, wide * 1.5, 105, wide * 1.5, 70, 165, 235)
      // Its rim, in soapy colours, and the light on it.
      for (let i = 0; i < 60; i++) {
        const a = i / 60 * 2 * Math.PI, tint = Math.sin(a * 2 + now * 2)
        drops.put(at.x + Math.cos(a) * wide, at.y + Math.sin(a) * wide, z, 10, 215, 10, 150 + 90 * tint, 120 - 40 * tint + 30 * Math.cos(a * 3), 235)
      }
      drops.put(at.x - wide * .45, at.y - wide * .3, z + 4, 17, 255, 17, 255, 255, 255)
    }
    // The pop, and the suds it leaves in the basin.
    const popped = clock.caught - 1
    if (popped > 0 && popped < .35) for (let i = 0; i < 26; i++) {
      const a = i / 26 * 2 * Math.PI, out = sink.bubble * (1 + popped * 3)
      drops.put(pose.x + Math.cos(a) * out, pose.y + Math.sin(a) * out, pose.z + 20, 6, 240 * (1 - popped / .35))
    }

    const shake = b.shake * b.buzz * 5
    place(brushHead, brush.x + shake, brush.y, brush.z - 6)
    light(brushLight, brush.x, brush.y - 34, brush.z + 34, b.warning, b.buzz > 0, time)
    // Rings of trembling air show how far it reaches.
    if (b.buzz) for (let i = 0; i < 20; i++) {
      const a = i / 20 * Math.PI, r = brush.reach * (.35 + .55 * (time * 3 % 1))
      drops.put(brush.x + Math.cos(a) * r, brush.y + Math.sin(a) * r, vanityTop + 6, 9, 235 * b.buzz * (1 - .7 * (time * 3 % 1)), 9, 40, 120, 200)
    }

    place(body, s.x, s.y, shaver.z)
    for (const { k, node } of heads) place(node, s.x + k * shaver.radius * .55, s.y, shaver.z, now * 14 * (k ? k : 1))

    floats.forEach(({ f: raft, node }, i) => {
      const down = state.sunk(i), bob = Math.sin(now * 1.7 + i * 1.9) * .6
      place(node, raft.x, raft.y, raft.z - down * 8 + Math.min(0, bob), 0, raft.quick ? Math.atan2(9.8, raft.halfX * 2) : 0)
    })

    if (duck) place(duck, duckAt.x + 3 * Math.sin(now * .5), duckAt.y, duckAt.z + 1.5 * Math.sin(now * 1.9), 2.5 + .35 * Math.sin(now * .37), .05 * Math.sin(now * 1.7), .08 * Math.sin(now * 1.3))

    place(plate, scales.x, scales.y, scales.z - 2 * clock.pressed)
    place(dial, scales.x - scales.halfX * .35, scales.y, scales.z + .2 - 2 * clock.pressed)
    place(needle, scales.x - scales.halfX * .35, scales.y, scales.z - 2 * clock.pressed, -2.4 + 4 * Math.max(clock.pressed, Math.exp(-clock.sprung * 4)) + .2 * Math.sin(now * 22) * Math.exp(-clock.sprung * 2))

    place(tube, paste.pad.x, paste.pad.y, paste.pad.z + (clock.squeezed < .4 ? .2 : 1.2))
    place(cap, paste.pad.x + paste.pad.halfX + 5, paste.pad.y, paste.pad.z)
    for (const { k, node } of stripes) {
      node.enabled = gel.slip > 0
      node.setLocalScale(Math.max(.01, gel.out * paste.gel.halfX), Math.max(.05, gel.slip), 1)
      place(node, paste.gel.x - paste.gel.halfX, paste.gel.y + k * paste.gel.halfY * .62, paste.gel.z + .4)
    }

    place(rose, roseAt.x, roseAt.y, roseAt.z)
    if (rain.warning) for (let i = 0; i < 12; i++) {
      const fall = (time * 1.6 + hash(i, 5)) % 1
      drops.put(roseAt.x + (hash(i, 6) - .5) * 60, roseAt.y + 60 * fall, roseAt.z * (1 - fall ** 2), 5, 235, 8)
    }
    for (let i = 0; i < 150 && rain.spray > 0; i++) {
      const fall = (time * 2.6 + hash(i, 7)) % 1, x = (hash(i, 8) - .5) * 2, y = hash(i, 9), lean = Math.sin(time * 5.5) * 20
      const down = 1 - fall, floorY = shower.y - shower.halfY + y * (shower.dry - shower.y + shower.halfY)
      drops.put(roseAt.x + x * (30 + (shower.halfX - 30) * fall), roseAt.y + (floorY + lean * fall - roseAt.y) * fall, 3 + roseAt.z * down, 3, 235 * rain.spray, 11)
      // Where it lands it jumps up again.
      if (i % 3 === 0) drops.put(roseAt.x + x * shower.halfX * .95, floorY, 3, 4 + 13 * fall, 200 * rain.spray * down)
    }

    for (const splash of splashes) for (let i = 0; i < 22; i++) {
      const a = i / 22 * 6.28, v = 60 + 90 * hash(i, 10), t = splash.age
      const up = 260 * (.6 + .4 * hash(i, 11)) * t - 420 * t * t
      if (up > 0) drops.put(splash.x + Math.cos(a) * v * t, splash.y + Math.sin(a) * v * t, splash.z + 50 + up, 11, 250 * (1 - t))
    }
    // Waves of foam along the tray, the way cars drive.
    if (wave.strength) for (let i = 0; i < 40; i++) {
      const y = shower.y - shower.halfY + (shower.dry - shower.y + shower.halfY) * ((i % 20 + .5) / 20), row = i < 20 ? 0 : 1
      const x = shower.x + shower.halfX * (1 - 2 * wave.along) + 10 * Math.sin(y * .06 + now * 5) + row * 22
      if (Math.abs(x - shower.x) < shower.halfX) drops.put(x, y, 5 - row, 17 - 4 * row, (row ? 150 : 245) * wave.strength, 13)
    }
    // Steam stands over the far corner of the bath, behind the crossing.
    const bath = spec.floats[0]
    for (let i = 0; i < 9; i++) {
      const age = (now * .12 + i / 9) % 1
      drops.put(bath.x - 330 + 480 * hash(i, 12) + 20 * Math.sin(now * .4 + i), bath.y - 175 - 30 * age, bath.z + 20 + 120 * age, 26 + 34 * age, 46 * Math.sin(age * Math.PI))
    }
    // A few soap bubbles drift up out of the foam at the back.
    for (let i = 0; i < 6; i++) {
      const age = (now * .09 + hash(i, 20)) % 1, wide = 5 + 5 * hash(i, 21), n = Math.floor(now * .09 + hash(i, 20))
      const x = bath.x - 330 + 420 * hash(i + n * 7, 22) + 14 * Math.sin(now * .8 + i), y = bath.y - 165 + 10 * Math.sin(now * .6 + i * 2), z = bath.z + 10 + 150 * age, seen = Math.min(1, age * 8, (1 - age) * 14)
      for (let k = 0; k < 12; k++) drops.put(x + Math.cos(k * .524) * wide, y + Math.sin(k * .524) * wide, z, 2.4, 150 * seen, 2.4, 190 + 50 * Math.sin(k * 1.05), 205, 250)
      drops.put(x - wide * .4, y - wide * .4, z + 1, 2.6, 235 * seen)
    }
    drops.show()
  }
}
const vanityTop = spec.paste.pad.z
