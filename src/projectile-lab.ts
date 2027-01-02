import { stepCar, maxRoadSpeed as road, boostedMost, fixedStep as dt, type CarState } from './driving.ts'
import { stickSteering, savedSteering } from './drive-stick.ts'
import { solid, repel } from './arena-contact.ts'
import { launch, advance, distance, tuning, wrap, type Point, type Shot } from './projectiles.ts'
const $ = (id: string) => document.getElementById(id) as HTMLInputElement
const canvas = document.querySelector('canvas')!,
  g = canvas.getContext('2d')!,
  out = document.querySelector('output')!,
  json = document.querySelector('textarea')!
const presets: Record<string, number[]> = {
  Straight: [road, 0, 0, 0, 0, -820],
  Drift: [road, -20, -35, -90, 540, -480],
  Boost: [boostedMost, -20, -35, -90, 540, -480],
  Slow: [120, -20, -35, -90, 540, -480],
  Behind: [330, 0, 0, 35, 60, 600],
  Counter: [road, -20, -35, 90, 540, -480],
  Crossing: [390, 5, 0, 0, -420, -580, 360],
  Traffic: [0, 0, 0, 0, 0, -880, 0, 1],
  Nose: [0, 90, 0, 0, 900, 0, 0, 2],
  Height: [0, 0, 0, 0, 0, -820, 0, 3],
}
const fields = { ...tuning, targetSpeed: 0 }
for (const [k, v] of Object.entries(fields))
  $('params').innerHTML += '<label>' + k + '<input id="' + k + '" type=number step="any" value="' + v + '"></label>'
const read = () =>
  Object.fromEntries(
    Object.keys(fields).map((k) => [k, Math.max(k === 'targetSpeed' ? -640 : 0.001, Math.min(3000, +$(k).value))]),
  ) as typeof fields
let car: CarState,
  yaw = 0,
  target: CarState,
  traffic = 0,
  tick = 0,
  playing = false
const pose = () => ({ car: { ...car }, target: { ...target }, yaw, tick, traffic })
let saved: ReturnType<typeof pose>
const shots: Shot[] = []
let trail: Point[] = [],
  ghost: Point[] = [],
  record = {},
  min = Infinity
const boxes = () => [
  { x: traffic === 2 ? 46 : 710, y: 0, w: 18, h: 260, angle: 0, top: 90 },
  { x: -490, y: 330, w: 190, h: 40, angle: 0.65, top: 120 },
]
const floor = (x: number, y: number) => Math.max(0, 80 - Math.max(Math.abs(x - 470), Math.abs(y - 380)) * 0.5)
function restore() {
  ;({ car, target, yaw, tick, traffic } = structuredClone(saved))
  shots.length = 0
  playing = false
  debt = 0
}
function fire() {
  ghost = trail
  trail = []
  min = Infinity
  const p = read(),
    kind = $('kind').value
  record = { launch: pose(), kind, p, chosen: 1 }
  shots.push(launch(car, yaw, 0, kind, 1, p))
  if (shots.length > 24) shots.shift()
  playing = true
}
function preset(name: string) {
  const [speed, h, d, r, x, y, v = 0, i = 0] = presets[name],
    rad = Math.PI / 180,
    heading = (h - 90) * rad
  car = { x: 0, y: 0, heading, vx: speed * Math.cos(heading + d * rad), vy: speed * Math.sin(heading + d * rad) }
  target = { x, y, z: i === 3 ? 90 : 0, heading: 0, vx: v, vy: 0 }
  traffic = i
  tick = 0
  yaw = r * rad
  $('targetSpeed').value = String(v)
  saved = pose()
  restore()
  fire()
}
for (const name in presets) {
  const b = document.createElement('button')
  b.textContent = name
  b.onclick = () => preset(name)
  $('cases').append(b)
}
$('fire').onclick = fire
$('repeat').onclick = () => {
  restore()
  fire()
}
$('save').onclick = () => (saved = pose())
$('reset').onclick = restore
$('export').onclick = () => (json.value = JSON.stringify({ version: 1, ...record }))
$('import').onclick = () => {
  try {
    const a = JSON.parse(json.value)
    if (
      !['normal', 'homing', 'bounce'].includes(a.kind) ||
      a.version !== 1 ||
      ![
        a.launch.tick,
        a.launch.yaw,
        ...[a.launch.car, a.launch.target].flatMap((c) => [c.x, c.y, c.vx, c.vy, c.heading]),
        ...Object.keys(fields).map((k) => a.p[k]),
      ].every(Number.isFinite)
    )
      throw Error()
    saved = a.launch
    for (const k in fields) $(k).value = a.p[k]
    $('kind').value = a.kind
    restore()
    fire()
  } catch {
    out.value = 'Invalid v1 recording'
  }
}
const keys = new Set<string>()
onkeydown = (e) => {
  if (e.target instanceof HTMLInputElement || e.target === json) return
  keys.add(e.code)
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault()
    fire()
  }
}
onkeyup = (e) => keys.delete(e.code)
let steer: number | undefined
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId)
  playing = true
  aim(e)
}
function aim(e: PointerEvent) {
  const x = (e.offsetX / canvas.clientWidth) * 3200 - 1600 - car.x,
    y = (e.offsetY / canvas.clientHeight) * 3200 - 1600 - car.y
  steer = savedSteering() === 'stick' ? stickSteering(Math.atan2(y, x), car) : Math.max(-1, Math.min(1, x / 300))
}
canvas.onpointermove = (e) => {
  if (canvas.hasPointerCapture(e.pointerId)) aim(e)
}
canvas.onlostpointercapture = () => (steer = undefined)
function step() {
  const from = { ...car },
    old = { ...target }
  stepCar(car, {
    left: keys.has('ArrowLeft'),
    right: keys.has('ArrowRight'),
    gas: keys.has('ArrowUp') || steer !== undefined,
    brake: keys.has('ArrowDown'),
    boost: keys.has('ShiftLeft'),
    steering: steer,
  })
  car.z = floor(car.x, car.y)
  for (const b of boxes()) solid(car, b)
  const l = Math.hypot(car.x, car.y)
  if (l > 1480) repel(car, -car.x / l, -car.y / l, l - 1480)
  yaw = wrap(car.heading - from.heading) / dt
  target.vx = read().targetSpeed
  target.x += target.vx * dt
  if (Math.abs(target.x) > 1400) $('targetSpeed').value = String(-target.vx)
  const bodies: import('./projectiles.ts').Body[] = [
    { ...car, slot: 0, from },
    { ...target, slot: 1, from: old },
  ]
  const x = -350 + tick * dt * 350
  if (traffic === 1) bodies.push({ slot: 2, x: x + 350 * dt, y: -390, from: { x, y: -390 } })
  tick++
  for (const m of [...shots]) {
    if (!shots.includes(m)) continue
    let cause = advance(m, bodies, boxes(), 1500, floor)
    if ($('clash').checked)
      for (const other of shots)
        if (other !== m && distance(m, other) < 11) {
          cause = 'intercept'
          shots.splice(shots.indexOf(other), 1)
          break
        }
    if (m === shots.at(-1)) {
      trail.push({ ...m })
      min = Math.min(min, distance(target, m))
      Object.assign(record, { min, cause, time: m.age })
      out.value =
        (cause === undefined ? 'Flying' : typeof cause === 'number' ? 'Driver ' + cause : cause) +
        ' · ' +
        m.age.toFixed(3) +
        ' s · closest ' +
        min.toFixed(1)
    }
    if (cause !== undefined && shots.includes(m)) shots.splice(shots.indexOf(m), 1)
  }
}
$('step').onclick = () => {
  playing = false
  step()
}
$('pause').onclick = () => (playing = !playing)
function dot(p: Point, r: number, color: string) {
  g.fillStyle = color
  g.beginPath()
  g.arc(p.x, p.y, r, 0, 7)
  g.fill()
}
function line(arr: Point[], color: string) {
  g.strokeStyle = color
  g.lineWidth = 6
  g.beginPath()
  for (const p of arr) g.lineTo(p.x, p.y)
  g.stroke()
}
let last = performance.now(),
  debt = 0
function draw(now: number) {
  if (playing) debt += Math.min(0.1, (now - last) / 1000) * Number($('rate').value)
  last = now
  while (debt >= dt) {
    step()
    debt -= dt
  }
  g.setTransform(1100 / 3200, 0, 0, 1100 / 3200, 550, 550)
  g.fillStyle = '#101d28'
  g.fillRect(-1600, -1600, 3200, 3200)
  dot({ x: 0, y: 0 }, 1500, '#193444')
  g.fillStyle = '#38615d'
  g.fillRect(310, 220, 320, 320)
  for (const b of boxes()) {
    g.save()
    g.translate(b.x, b.y)
    g.rotate(b.angle)
    g.fillStyle = '#ffbf75'
    g.fillRect(-b.w, -b.h, 2 * b.w, 2 * b.h)
    g.restore()
  }
  line(ghost, '#ed89cd')
  line(trail, '#ffd66e')
  dot(target, 32, '#ff8066')
  if (traffic === 1) dot({ x: -350 + tick * dt * 350, y: -390 }, 25, 'orange')
  dot(car, 28, '#6ae6bd')
  line([car, { x: car.x + car.vx * 0.45, y: car.y + car.vy * 0.45 }], '#51afff')
  line([car, { x: car.x + 105 * Math.cos(car.heading), y: car.y + 105 * Math.sin(car.heading) }], 'white')
  shots.forEach((m) => dot(m, 13, 'yellow'))
  requestAnimationFrame(draw)
}
preset('Crossing')
requestAnimationFrame(draw)
