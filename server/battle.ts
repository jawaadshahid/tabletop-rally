import { solid, repel } from '../src/arena-contact.ts'
import { stepCar, fixedStep as dt, type Controls, type CarState } from '../src/driving.ts'
import { advance, launch, distance, wrap, local, type Shot, type Point } from '../src/projectiles.ts'
import {
  radius,
  ring,
  blocks,
  pockets,
  tower,
  floor,
  safe,
  pads,
  switches,
  train,
  barrage,
  names,
  type Item,
  type BattleView,
} from '../src/arena.ts'
import { superFor } from '../src/power-ups.ts'
const stock: (Item | 'shield' | 'battery')[] = [
  'normal',
  'bounce',
  'homing',
  'triple',
  'mine',
  'pulse',
  'shield',
  'oil',
  'horn',
  'jets',
  'battery',
]
const premium: Item[] = ['triple', 'homing', 'pulse']
const still: Controls = { gas: false, brake: false, left: false, right: false }
function entrant(slot: number, spawn: ReturnType<typeof ring>[number]) {
  const car: CarState = { ...spawn, vx: 0, vy: 0, z: 0 }
  return {
    slot,
    car,
    from: { ...car },
    yaw: 0,
    ammo: 0,
    item: null as Item | null,
    shield: false,
    stun: 0,
    immune: 0,
    flight: 0,
    spin: 0,
    ack: 0,
    pending: null as null | number,
    ready: 0,
    out: 0,
    last: -1,
    until: 0,
    boost: false,
  }
}
type Driver = ReturnType<typeof entrant>
type Drop = Point & { kind: 'mine' | 'pulse' | 'oil'; owner: number; start: number }
function push(c: CarState, x: number, y: number, force: number) {
  const a = Math.atan2(y, x)
  c.vx += force * Math.cos(a)
  c.vy += force * Math.sin(a)
}
export class Battle {
  tick = 0
  drivers: Driver[]
  lives: number[]
  shots: Shot[] = []
  drops: Drop[] = []
  events: BattleView['events'] = []
  pads = Array(7).fill(0) as number[]
  draws = [0, 1, 2, 3, 4, 5, 0]
  serial = 0
  hazards = [15, 10, 20, 15].map((seconds) => ({
    seconds,
    ready: 0,
    start: -9999,
    id: 0,
    owner: -1,
    x: 0,
    y: 0,
    inside: new Set<number>(),
    hit: new Set<number>(),
  }))
  constructor(slots: number[], lives: number[]) {
    this.lives = lives
    const starts = ring(slots.length, 1250, 0.32)
    this.drivers = slots.map((s, i) => entrant(s, starts[i]))
  }
  alive() {
    return this.drivers.filter((d) => this.lives[d.slot] > 0)
  }
  boxes() {
    const age = this.tick - this.hazards[3].start
    return age >= 120 && age < 720 ? [...blocks, tower] : blocks
  }
  action(slot: number, seq: unknown, target: unknown) {
    const d = this.alive().find((d) => d.slot === slot)
    if (!d || seq !== d.ack + 1 || d.pending !== null) return
    d.ack++
    if (d.stun > this.tick || d.ready > this.tick || !d.item || !d.ammo) return
    if (d.item === 'homing' && (!this.alive().some((t) => t.slot === target) || target === slot)) return
    d.pending = d.item === 'homing' ? Number(target) : -1
  }
  damage(d: Driver, owner: number, kind: string) {
    if (!this.lives[d.slot] || d.immune > this.tick) return
    if (d.shield && safe(this.tick * dt) > 0) {
      d.shield = false
      d.immune = this.tick + 1
      return
    }
    this.lives[d.slot]--
    d.stun = this.tick + 72
    d.immune = this.tick + 360
    this.events.push([this.tick, d.slot, owner < 0 && d.until > this.tick ? d.last : owner, kind])
    if (this.events.length > 8) this.events.shift()
  }
  credit(d: Driver, owner: number) {
    d.last = owner
    d.until = this.tick + 360
  }
  use(d: Driver, live: Driver[]) {
    const { car: c, item: k, slot, pending } = d
    if (pending === null || !k) return
    d.pending = null
    if (!this.lives[d.slot] || d.stun > this.tick || (k === 'homing' && !live.some((o) => o.slot === pending))) return
    if (k === 'jets') d.flight = this.tick + 180
    else if (k === 'horn') {
      this.shots = this.shots.filter((m) => distance(m, c) > 245)
      for (const o of live)
        if (o !== d && distance(o.car, c) < 245) {
          push(o.car, o.car.x - c.x, o.car.y - c.y, 540)
          this.credit(o, slot)
        }
    } else if (k === 'mine' || k === 'oil' || k === 'pulse') {
      if (this.drops.filter((a) => a.owner === slot && a.kind === k).length >= 3) return
      const r = k === 'pulse' ? 0 : 48,
        x = c.x - r * Math.cos(c.heading),
        y = c.y - r * Math.sin(c.heading)
      if (
        Math.hypot(x, y) > radius ||
        this.boxes().some((b) => {
          const [u, v] = local(b, x - b.x, y - b.y)
          return Math.abs(u) < b.w && Math.abs(v) < b.h
        })
      )
        return
      this.drops.push({ x, y, z: floor(x, y), kind: k, start: this.tick, owner: slot })
    } else {
      if (this.shots.length >= 24) return
      this.shots.push(launch(c, d.yaw, slot, k === 'triple' ? 'normal' : k, pending))
    }
    if (k !== 'jets') d.immune = 0
    d.ready = this.tick + 24
    if (!--d.ammo) d.item = null
  }
  pickup(d: Driver, r: number) {
    pads(r).forEach((p, i) => {
      if (d.stun > this.tick || this.tick < this.pads[i] || distance(d.car, p) > 53 || d.flight > this.tick || !r)
        return
      const pool = i === 6 ? premium : stock
      const k = pool[this.draws[i] % pool.length]
      if (k === 'battery') {
        if (d.car.supercharge) return
        d.car.supercharge = superFor
        d.car.charge = 1
      } else if (k === 'shield') {
        if (d.shield) return
        d.shield = true
      } else {
        if (d.item) return
        d.item = k
        d.ammo = k === 'triple' ? 3 : 1
      }
      this.draws[i]++
      this.pads[i] = this.tick + 1200
    })
  }
  mechanisms(live: Driver[]) {
    this.hazards.forEach((h, i) => {
      for (const d of live) {
        if (distance(d.car, switches[i]) > 55) {
          h.inside.delete(d.slot)
          continue
        }
        if (h.inside.has(d.slot)) continue
        h.inside.add(d.slot)
        if (h.ready > this.tick || d.flight > this.tick) continue
        h.start = this.tick
        h.id = ++this.serial
        h.owner = d.slot
        h.ready = this.tick + h.seconds * 120
        h.hit.clear()
        h.x = d.car.x
        h.y = d.car.y
      }
      const age = (this.tick - h.start - 120) * dt
      if (age < 0 || age >= 2 || i === 3) return
      for (const d of live) {
        if (h.hit.has(d.slot) || d.flight > this.tick) continue
        if (i === 1) {
          const ball = barrage(age).find((b) => distance(d.car, b) < 90)
          if (!ball) continue
          push(d.car, d.car.x - ball.x, d.car.y - ball.y, 490)
          d.stun = Math.max(d.stun, this.tick + 45)
          this.credit(d, h.owner)
        } else if (i === 0 ? distance(d.car, train(age)) < 110 : age < 0.25 && distance(d.car, h) < 200)
          this.damage(d, h.owner, names[i])
        else continue
        h.hit.add(d.slot)
      }
    })
  }
  step(input: (slot: number) => Controls) {
    this.tick++
    const live = this.alive(),
      r = safe(this.tick * dt),
      boxes = this.boxes()
    for (const d of live) {
      const c = d.car
      if ((c.z ?? 0) < -30) {
        this.damage(d, -1, 'fall')
        Object.assign(c, { x: 0, y: 0, z: 54, vx: 0, vy: 0 })
        d.pending = null
      }
      const u = d.stun > this.tick || d.spin > this.tick ? still : input(d.slot)
      d.from = { ...c }
      d.boost = !!u.boost && (c.charge ?? 1) > 0
      stepCar(c, u)
      if (d.spin > this.tick) c.heading += dt * 9
      d.yaw = wrap(c.heading - d.from.heading) / dt
      if (d.flight > this.tick) c.z = floor(c.x, c.y) + 180 * Math.sin((Math.PI * (d.flight - this.tick)) / 180)
      else {
        const z = floor(c.x, c.y)
        if (d.flight !== this.tick && z > (d.from.z ?? 0) + 18) {
          c.x = d.from.x
          c.y = d.from.y
          c.vx *= -0.5
          c.vy *= -0.5
        }
        c.z = floor(c.x, c.y)
        if (pockets.some((p) => distance(c, p) < 105)) {
          c.vx *= 0.987
          c.vy *= 0.987
          c.vx += 5 * Math.sin(this.tick * 0.23)
        }
      }
    }
    for (const a of live)
      for (const b of live)
        if (a.slot < b.slot) {
          const c = a.car,
            o = b.car,
            l = distance(c, o)
          if (l >= 42 || Math.abs(c.z! - o.z!) > 30) continue
          const x = l ? (c.x - o.x) / l : 1,
            y = l ? (c.y - o.y) / l : 0
          const k = Math.max(0, (o.vx - c.vx) * x + (o.vy - c.vy) * y) * 0.85
          for (const [d, e, s] of [
            [a, b, 1],
            [b, a, -1],
          ] as const) {
            const m = d.car
            m.x += (s * x * (42 - l)) / 2
            m.y += (s * y * (42 - l)) / 2
            m.vx += s * x * k * (e.boost ? 1.4 : 1)
            m.vy += s * y * k * (e.boost ? 1.4 : 1)
            if (k > 100) this.credit(d, e.slot)
          }
        }
    for (const d of live) {
      const c = d.car
      for (const b of boxes) solid(c, b)
      const l = Math.hypot(c.x, c.y)
      if (l > radius - 20) repel(c, -c.x / l, -c.y / l, l - radius + 20)

      this.use(d, live)
      this.pickup(d, r)
    }
    this.mechanisms(live)
    const bodies = live.map((d) => ({ ...d.car, slot: d.slot, from: d.from }))
    this.shots = this.shots.filter((m) => {
      const id = advance(m, bodies, boxes, radius, floor)
      if (typeof id === 'number') this.damage(live.find((d) => d.slot === id)!, m.owner, m.kind)
      return id === undefined
    })
    this.drops = this.drops.filter((a) => {
      const age = this.tick - a.start,
        pulse = a.kind === 'pulse'
      if (age < (pulse ? 60 : 72)) return true
      for (const d of live) {
        if ((pulse && d.slot === a.owner) || distance(d.car, a) > (pulse ? 260 : 49) || Math.abs(d.car.z! - a.z!) > 36)
          continue
        if (
          pulse &&
          boxes.some((b) => {
            for (let j = 0; j <= 32; j++) {
              const [x, y] = local(b, a.x + ((d.car.x - a.x) * j) / 32 - b.x, a.y + ((d.car.y - a.y) * j) / 32 - b.y)
              if (Math.abs(x) < b.w && Math.abs(y) < b.h) return true
            }
            return false
          })
        )
          continue
        if (a.kind === 'oil') {
          d.spin = this.tick + 90
          this.credit(d, a.owner)
        } else this.damage(d, a.owner, a.kind)
        if (!pulse) return false
      }
      return !pulse && age < 2400
    })
    for (const d of live) {
      if (!r) d.shield = false
      d.out = Math.hypot(d.car.x, d.car.y) >= r ? d.out + 1 : 0
      if (d.out >= 120) {
        this.damage(d, -1, 'pit')
        d.out = 0
      }
    }
  }
  view(): BattleView {
    const v: BattleView = {
      tick: this.tick,
      ack: [],
      items: [],
      pads: this.pads,
      events: this.events.filter((e) => this.tick - e[0] < 180),
      hazards: this.hazards.map((h) => [h.start, h.id, h.owner, Math.round(h.x), Math.round(h.y)]),
      shots: this.shots.map((m) => [Math.round(m.x), Math.round(m.y), Math.round(m.z), m.kind, m.owner, m.target]),
      drops: this.drops.map((a) => [Math.round(a.x), Math.round(a.y), a.kind, a.start, a.owner]),
    }
    for (const d of this.drivers) {
      v.ack[d.slot] = d.ack
      v.items[d.slot] = [d.item, d.ammo, +d.shield, d.immune, d.stun, d.out, Math.ceil(d.car.supercharge ?? 0)]
    }
    return v
  }
}
