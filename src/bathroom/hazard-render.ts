// The hazards and the water, and what they tell a driver before they act. Their models come from Blender (`moving` and `floats`
// in art/bathroom/build_bathroom_art.py).
import { Color } from 'playcanvas'
import type { AppBase, Entity, Texture } from 'playcanvas'
import { bathroom } from './bathroom-course.ts'
import { brushAt, flushAt, shaverAt, showerAtTime, tapAt, waveAt } from './hazards.ts'
import type { bathroomHazards } from './hazards.ts'
import { puddle } from './puddle.ts'
import { toothpaste } from './toothpaste.ts'
import { curtain, droplets, pool } from './water.ts'

type Place = (entity: Entity, x: number, y: number, z: number, heading?: number, tilt?: number, lean?: number) => void

const { hazards: spec, pools, track } = bathroom, { unitsPerMetre: metre } = track
const blue = new Color(.36, .72, .86), clear = new Color(.34, .7, .87), wet = new Color(.10, .33, .46), bowl = new Color(.30, .62, .74)
const hash = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s) }
const oval = (x: number, y: number, rx: number, ry: number, square = 1): [number, number][] => Array.from({ length: 32 }, (_, i) => {
  const c = Math.cos(i * Math.PI / 16), s = Math.sin(i * Math.PI / 16)
  return [x + rx * Math.sign(c) * Math.abs(c) ** square, y + ry * Math.sign(s) * Math.abs(s) ** square]
})

export function hazardRenderer(app: AppBase, place: Place, state: ReturnType<typeof bathroomHazards>, models: ReadonlyMap<string, Entity>, reflections?: Texture) {
  const scale = 1 / metre, { flush, sink, brush, shaver, scales, shower, paste } = spec
  const model = (name: string) => models.get(name)!

  // ---- water that is always there
  const dry = [...bathroom.shapes.flatMap(s => s.k === 'box' && ['Bath deck', 'Bath end'].includes(s.n) ? [s] : []), ...spec.pads]
  // The bowl's water is clear, with a little blue from the block in the cistern.
  const still = pools.map(p => p.n === 'bath' ? pool(app, 'Water ' + p.n, p.p.map(([x, y]) => [x, y] as const), p.p[0][2], scale, blue, .82, { dry })
    : pool(app, 'Water ' + p.n, p.p.map(([x, y]) => [x, y] as const), p.p[0][2], scale, bowl, .30, { film: true, froth: .75 }))
  // The puddles lie a hair over the tiles.
  const puddles = bathroom.shapes.flatMap(s => s.k === 'sheet' && s.n === 'Puddle' ? [s] : []).map((s, i) => {
    const [x, y] = [0, 1].map(k => s.p.reduce((sum, p) => sum + p[k], 0) / s.p.length)
    const beside = bathroom.shapes.flatMap(b => b.k === 'box' && b.z0 < 10 && b.z1 > 40 && !b.heading && b.halfX < 200 && Math.abs(b.x - x) < b.halfX + 160 && Math.abs(b.y - y) < b.halfY + 160 ? [b] : [])
    return puddle(app, i, s.p.map(([x, y]) => [x, y] as const), 1.6, scale, track.toSun, beside)
  })
  // ---- water that comes and goes
  // A flush: water comes out under the rim all the way round and runs down the china. All of it stays in the bowl.
  const [[holeX, holeY], [poolX, poolY]] = [bathroom.loo.hole, bathroom.loo.pool].map(v => v.map(n => n * metre)), low = pools.find(p => p.n === 'toilet')!.p[0][2]
  const rimWater = curtain(app, 'Flush', flush.x, flush.y, [[holeX + 3.5, holeY + 3.5, flush.z - 21], [holeX + 3.5, holeY + 3.5, flush.z - 26], [poolX + 9.5, poolY + 13.5, low + 10], [poolX + 1, poolY + 1.5, low + 2], [poolX * .84, poolY * .82, low - 12]], scale, bowl)
  const tray = pool(app, 'Wet tray', oval(shower.x, (shower.y - shower.halfY + shower.dry) / 2, shower.halfX - 8, (shower.dry - shower.y + shower.halfY) / 2 - 8, .35), shower.z + 1.4, scale, wet, .07, { film: true, square: 2 / .35 })
  // What stands in the bottom of the basin while the tap runs.
  const basin = pool(app, 'Basin water', oval(sink.x, sink.y, sink.rx * .34, sink.ry * .34), sink.z + 9, scale, wet, .06, { film: true, blob: .16, bead: .18 })
  const drops = droplets(app, scale)

  const handle = model('Flush handle')
  const toothbrush = model('Toothbrush'), stream = model('Tap water')
  const body = model('Shaver'), first = model('Shaver head')
  const heads = [0, 1, 2].map(k => {
    const node = k ? first.clone() as Entity : first
    if (k) app.root.addChild(node)
    return { k, node }
  })

  // ---- what floats
  const floats = spec.pads.map((f, i) => ({ f, node: model('Bath toy ' + i), rock: 0, roll: 0 }))
  const duck = models.get('Duck'), duckAt = { x: (1.25 - 3.2) * metre, y: (.80 - 2.6) * metre, z: pools[0].p[0][2] + 2 }

  const plate = model('Scales'), needle = model('Needle'), tube = model('Toothpaste tube'), cap = model('Toothpaste cap'), squeezed = toothpaste(app, paste, scale, reflections)

  // ---- the shower: its head hangs behind the lane, where it hides nothing, and leans the way cars drive
  const roseAt = { x: (1.37 - 3.2) * metre, y: (3.70 - 2.6) * metre, z: .435 * metre }

  const onVanity = [toothbrush, body, ...heads.map(h => h.node), tube, cap, squeezed]
  place(tube, paste.tube.x, paste.tube.y, paste.tube.z, paste.tube.heading)
  place(cap, paste.cap.x, paste.cap.y, paste.cap.z)
  let before = 0

  /** `under`: they are being driven under, so the vanity and the shelf have faded, and whatever is on them goes too. */
  return (now: number, cars: { x: number; y: number; z: number; vx?: number; vy?: number }[], under = false) => {
    const { clock, splashes } = state, { time } = clock
    const f = flushAt(time), tap = tapAt(time), wave = waveAt(time), b = brushAt(time), s = shaverAt(shaver, time), rain = showerAtTime(time)
    // The water in the bowl rises, whirls and is drawn down. The china narrows below it and widens above.
    still.forEach((p, i) => {
      if (pools[i]?.n !== 'toilet') return p.set(now, { splashes })
      p.set(now, { splashes, swirl: f.pull })
      const wide = 1 + f.level * (f.level > 0 ? .13 : .12)
      p.node.setLocalScale(wide, 1, wide)
      p.node.setPosition(flush.x * scale, (low + f.level * (f.level > 0 ? 7 : 11)) * scale, flush.y * scale)
    })
    for (const p of puddles) p.set(now, cars)
    rimWater.set(now, f.pull)
    tray.set(now, { strength: rain.wet, rain: rain.spray, splashes })

    place(handle, (2.33 - 3.2) * metre, (.372 - 2.6) * metre, .526 * metre, 0, -.55 * f.handle)
    // Bubbles gurgle up in the bowl while the handle is down.
    if (f.warning) for (let i = 0; i < 16; i++) {
      const age = (time * 2.2 + hash(i, 1)) % 1, a = hash(i, 2) * 6.28, r = Math.sqrt(hash(i, 3)) * .8
      drops.put(flush.x + Math.cos(a) * r * poolX, flush.y + Math.sin(a) * r * poolY, low + 1 + 6 * age, 2 + 5 * age, 230 * (1 - age))
    }
    // Where the water from the rim meets the pool it spits a little, well below the seat.
    if (f.pull > 0) for (let i = 0; i < 30; i++) {
      const age = (time * 2.6 + hash(i, 51)) % 1, a = hash(i, 52) * 6.283 + age * .5, r = 1 - .35 * age * hash(i, 53)
      drops.put(flush.x + Math.cos(a) * r * poolX, flush.y + Math.sin(a) * r * poolY, low + 5 + 26 * age * (1 - age), 1.4 + 1.8 * hash(i, 54), 210 * f.pull * (1 - age))
    }

    // Drips, then a stream that splashes up and out where it lands.
    const spout = { x: sink.x, y: (.7735 - 2.6) * metre, z: .888 * metre }, basinLow = sink.z + 8, fall = spout.z - basinLow
    basin.set(now, { strength: under ? 0 : tap.wet, splashes, jump: { x: sink.x, y: (.7735 - 2.6) * metre, radius: sink.stream * .42, strength: tap.run } })
    if (tap.drip > 0 && !under) drops.put(spout.x, spout.y, spout.z - fall * tap.drip ** 2, 6, 235)
    stream.enabled = false
    if (tap.run > 0 && !under) {
      // The stream: clear, so mostly the light it catches. It narrows as it falls and never hangs quite still.
      // Each piece fades out at both ends, so they overlap by half.
      for (let k = -1; k < 8; k++) {
        const a = Math.max(0, k / 8), b = Math.min(1, (k + 2) / 8), sway = (part: number) => 1.6 * part * Math.sin(time * 23 + part * 9)
        drops.line(spout.x + sway(a), spout.y, spout.z - fall * a, spout.x + sway(b), spout.y, spout.z - fall * b, 8 * tap.run * (1 - .25 * a), 150, 120, 164, 190)
        drops.line(spout.x + sway(a) - 1.2, spout.y, spout.z - fall * a, spout.x + sway(b) - 1.2, spout.y, spout.z - fall * b, 3.4 * tap.run, 235, 255, 255, 255)
      }
      for (let i = 0; i < 44; i++) {
        const age = (time * 2.4 + hash(i, 40)) % 1, a = hash(i, 41) * 6.28, r = sink.stream * (.12 + .85 * age * (.6 + .4 * hash(i, 42)))
        drops.put(spout.x + Math.cos(a) * r, spout.y + Math.sin(a) * r, basinLow + 90 * age * (1 - age) * hash(i, 43) + r * r * .004, 2.5 + 3 * hash(i, 44), 235 * tap.run * (1 - age), 2.5 + 3 * hash(i, 44), 240, 248, 255)
      }
    }

    const shake = b.shake * b.buzz * 5
    // It lies on a slope, across it: turned with the brush, that tips it both ways.
    const by = brush.y + brush.creep * b.out, turned = brush.heading + shake * .012, cos = Math.cos(brush.heading), sin = Math.sin(brush.heading)
    place(toothbrush, brush.x, by + shake * .35, brush.z, turned, Math.atan(brush.slope * cos), Math.atan(brush.slope * sin))
    if (!under) {
      // Its light blinks before it starts, and little marks fly off both ends while it buzzes.
      const lit = b.buzz > 0 || b.warning && time * 5 % 1 < .6
      if (lit) for (const wide of [9, 5]) drops.put(brush.x + cos * brush.half * .1, by + sin * brush.half * .1, brush.z + 24, wide, wide > 5 ? 130 : 255, wide, 255, b.buzz ? 70 : 178, 40)
      if (b.buzz) for (let i = 0; i < 12; i++) {
        const age = (time * 4.5 + i % 3 / 3) % 1, end = i < 6 ? 1 : -1, a = brush.heading + (end < 0 ? Math.PI : 0) + (Math.floor(i / 3) % 2 ? .7 : -.7), r = 12 + 26 * age, x = end * cos * brush.half + Math.cos(a) * r
        drops.put(brush.x + x, by + end * sin * brush.half + Math.sin(a) * r, brush.z + 14 + brush.slope * x, 4, 230 * b.buzz * (1 - age), 4, 40, 120, 200)
      }
    }

    // Left switched on, it buzzes itself along: it shivers as it goes. Its cutters sit in a triangle (the models' y runs the other way).
    const jx = s.x + .7 * Math.sin(now * 71), jy = s.y + .7 * Math.sin(now * 83 + 1), yaw = .05 * Math.sin(now * 47)
    place(body, jx, jy, shaver.z, yaw)
    for (const { k, node } of heads) {
      const a = -Math.PI / 2 - k * 2 * Math.PI / 3 + yaw, r = shaver.radius * .44
      place(node, jx + Math.cos(a) * r, jy + Math.sin(a) * r, shaver.z, now * (k === 1 ? -14 : 14))
    }

    const ease = 1 - Math.exp(-Math.min(.1, now - before) / .09)
    before = now
    for (const [i, raft] of floats.entries()) {
      const { f, node } = raft, down = state.sunk(i), bob = Math.sin(now * 1.7 + i * 1.9) * .8
      // Each tips towards the car on it, and rocks when that has gone.
      const on = cars.filter(car => Math.hypot(car.x - f.x, car.y - f.y) < f.radius && Math.abs(car.z - f.z) < 9), many = Math.max(1, on.length)
      raft.rock += (on.reduce((sum, car) => sum + car.x - f.x, 0) / many / f.radius * .09 - raft.rock) * ease
      raft.roll += (on.reduce((sum, car) => sum + car.y - f.y, 0) / many / f.radius * .09 - raft.roll) * ease
      place(node, f.x, f.y, f.z - down * 8 + Math.min(0, bob), 0, -raft.rock + .012 * Math.sin(now * 1.3 + i), raft.roll + .012 * Math.sin(now * 1.1 + i * 2.3))
      // Water spurts from under it.
      for (const pose of on) for (let k = 0, speed = Math.hypot(pose.vx ?? 0, pose.vy ?? 0); speed > 40 && k < 10; k++) {
        const age = (now * 3.1 + hash(k, 30)) % 1, side = k % 2 ? 1 : -1, back = 6 + 34 * age, cos = (pose.vx ?? 0) / speed, sin = (pose.vy ?? 0) / speed, out = side * (10 + 26 * age * (.5 + hash(k, 31)))
        drops.put(pose.x - cos * back - sin * out, pose.y - sin * back + cos * out, f.z + 3 + 34 * age * (1 - age) * 2, 2 + 3.4 * (1 - age), 230 * (1 - age))
      }
    }

    // The whale blows: a puff every few seconds, and a taller one while a car is on its back. The blowhole is to one side of the way across.
    const { f: whale, roll } = floats[floats.length - 1], ridden = cars.some(car => Math.hypot(car.x - whale.x, car.y - whale.y) < whale.radius && Math.abs(car.z - whale.z) < 9)
    const puff = Math.max(ridden ? 1 : 0, Math.sin(Math.min(1, now % 3.4 / 1.9) * Math.PI)), blow = .108 * metre, top = whale.z + 2 - blow * roll - state.sunk(floats.length - 1) * 8
    if (puff > .05) for (let i = 0; i < 90; i++) {
      const age = (now * 1.7 + hash(i, 61)) % 1, a = hash(i, 62) * 6.283, out = 3 + (14 + 34 * hash(i, 63)) * age * age, high = (ridden ? 100 : 74) * puff
      drops.put(whale.x + Math.cos(a) * out, whale.y + blow + Math.sin(a) * out, top + high * 4 * age * (1 - age) * (.72 + .28 * hash(i, 64)), 3.6 + 3.4 * age, 250 * puff * Math.min(1, 2.4 * (1 - age)))
    }

    duck?.setLocalScale(1.35, 1.35, 1.35)
    if (duck) place(duck, duckAt.x + 3 * Math.sin(now * .5), duckAt.y, duckAt.z + 1.5 * Math.sin(now * 1.9), 2.5 + .35 * Math.sin(now * .37), .05 * Math.sin(now * 1.7), .08 * Math.sin(now * 1.3))

    place(plate, scales.x, scales.y, scales.z - 2 * clock.pressed)
    place(needle, scales.x - scales.halfX * .35, scales.y, scales.z - 2 * clock.pressed, -2.4 + 4 * Math.max(clock.pressed, Math.exp(-clock.sprung * 4)) + .2 * Math.sin(now * 22) * Math.exp(-clock.sprung * 2))

    for (const node of onVanity) if (under) node.enabled = false
    if (!under) for (const node of [toothbrush, body, ...heads.map(h => h.node), tube, cap, squeezed]) node.enabled = true
    if (rain.warning) for (let i = 0; i < 12; i++) {
      const fall = (time * 1.6 + hash(i, 5)) % 1
      drops.put(roseAt.x + (hash(i, 6) - .5) * 60, roseAt.y + 60 * fall, roseAt.z * (1 - fall ** 2), 5, 235, 8)
    }
    // Jets leave the head at a slant, along the tray, and gravity bends them down: fine bright threads, with beads running down them.
    if (rain.spray > 0) for (let jet = 0; jet < 46; jet++) {
      const x = (hash(jet, 8) - .5) * 2, y = (hash(jet, 9) - .5) * 2, lean = Math.sin(time * 5.5 + jet) * 6
      const floorX = shower.x + x * shower.halfX * .92 - 12, floorY = (shower.y - shower.halfY + shower.dry) / 2 + y * (shower.dry - shower.y + shower.halfY) * .46 + lean
      const along = (fall: number) => [roseAt.x + x * 24 * (1 - fall) + (floorX - roseAt.x) * fall, roseAt.y + y * 20 * (1 - fall) + (floorY - roseAt.y) * fall, 3 + roseAt.z * (1 - fall * (.5 + .5 * fall))] as const
      for (let k = -1; k < 5; k++) drops.line(...along(Math.max(0, k / 5)), ...along(Math.min(1, (k + 2) / 5)), 3.6, (150 + 80 * hash(jet, 3)) * rain.spray, 128, 170, 198)
      for (let k = 0; k < 4; k++) {
        const fall = (k / 4 + time * 2.6 + hash(jet, 7)) % 1
        drops.line(...along(fall), ...along(Math.min(1, fall + .07)), 3.6, 240 * rain.spray, 255, 255, 255)
      }
      // Where one lands it jumps up again in a little crown.
      const age = (time * 3 + hash(jet, 6)) % 1
      for (let k = 0; k < 3; k++) drops.put(floorX - 12 * age + (k - 1) * 16 * age, floorY + (k % 2 ? -10 : 7) * age, 3 + 44 * age * (1 - age) * (.5 + .5 * hash(jet, 60 + k)), 2.4 + 2 * age, 235 * rain.spray * (1 - age), 2.4 + 2 * age, 205, 226, 240)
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
    const bath = { x: (1.485 - 3.2) * metre, y: (.42 - 2.6) * metre, z: spec.pads[0].z }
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
