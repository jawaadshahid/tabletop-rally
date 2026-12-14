import { checkmateLayout as layout, checkmateEvents } from '../src/checkmate-layout.ts'
import { checkmateBranch, checkmateScale as scale, checkmateStartSample } from '../src/checkmate-route.ts'
import { courses, project } from '../src/courses.ts'
import { fixedStep as dt, stepCar } from '../src/driving.ts'
import type { Controls } from '../src/driving.ts'
import type { LabCar } from '../src/desk-drop-lab-physics.ts'
import { carOverlap } from '../src/car-bounds.ts'
import type { DeskPropChange } from '../src/room-protocol.ts'
import { resolveCarContact } from './car-contact.ts'
import { advanceLap, crossesFinish, restartCar, safeSample } from './laps.ts'

const course = courses.games
const cm = scale / 100
const [left, right, top, bottom] = layout.raceGeometry.floorBoundsCm.map(n => n * cm)
const split = layout.raceGeometry.shortcut.splitSample
const merge = layout.raceGeometry.shortcut.mergeSample
type Site = ReturnType<typeof course.pose> & { nextGate: number }
type Instance = (typeof layout.instances)[number]
const initialSite = { ...course.start, nextGate: 0 }
const yaw = (instance: Instance) => 2 * Math.atan2(instance.rotation[1], instance.rotation[3])
const physical = layout.instances.filter(i => i.role === 'fixed' || i.role === 'dynamic' || i.role === 'actuator')
export const checkmateMoving = physical.filter(i => i.role === 'dynamic' || i.role === 'actuator')
export const checkmateLocation = (x: number, y: number, onBranch: boolean) => {
  if (!onBranch) return course.locate(x, y)
  const point = project(checkmateBranch, x, y, 0, checkmateBranch.length - 2)
  return { ...point, sample: split + (merge - split) * point.sample / (checkmateBranch.length - 1) }
}
const inFloor = (x: number, y: number) => x >= left && x <= right && y >= top && y <= bottom
const near = (x: number, y: number, anchor: readonly number[], radius: number) =>
  Math.hypot(x - anchor[0] * cm, y - anchor[2] * cm) < radius * cm
const anchors = layout.raceGeometry.anchors
const ribbons = layout.instances.flatMap(i => 'collider' in i && i.collider.shape === 'ribbon'
  ? [{ name: i.name, width: i.collider.widthCm * cm, path: i.collider.profileCm.map(([x,z,y]) => ({ x: x * cm, y: y * cm, z: z * cm })) }]
  : [])
export function checkmateSupport(x: number, y: number, maxHeight = Infinity) {
  if (!inFloor(x, y)) return
  let height = 0
  for (const ribbon of ribbons) {
    const p = project(ribbon.path, x, y, 0, ribbon.path.length - 2)
    const n = Math.floor(p.sample), a = ribbon.path[n], b = ribbon.path[n + 1] ?? a
    const z = a.z + (b.z - a.z) * (p.sample - n)
    if (p.distance <= ribbon.width / 2 && z <= maxHeight) height = Math.max(height, z)
  }
  return height
}

function body(instance: Instance) {
  const [x,z,y] = instance.position.map(v => v * scale)
  const collider = 'collider' in instance ? instance.collider : undefined
  const radius = collider && 'radiusCm' in collider ? collider.radiusCm * cm : 0
  const size = collider && 'sizeCm' in collider ? collider.sizeCm : []
  const group = 'group' in instance ? instance.group : undefined
  return { instance, group, x, y, z, heading: yaw(instance), pitch: 0, roll: 0, spin: 0,
    height: (size[1] ?? 0) * cm, tilt: 0, tiltRate: 0, tipX: 0, tipY: 0,
    width: (size[0] ?? 0) * cm / 2, depth: (size[2] ?? 0) * cm / 2, radius,
    vx: 0, vy: 0, vz: 0, removed: false, detached: false }
}

type Body = ReturnType<typeof body>
const topples = (p:Body) => p.group === 'domino-row' || p.group === 'card-support'
function contact(x: number, y: number, p: Body, buffer: number) {
  if (p.tilt > .12 && topples(p)) {
    const reach=Math.sin(p.tilt)*p.height*.5
    const proxy={...p,tilt:0,x:p.x+p.tipX*reach,y:p.y+p.tipY*reach,
      heading:Math.atan2(p.tipX,p.tipY),depth:reach+p.depth}
    return contact(x,y,proxy,buffer)
  }
  const dx = x - p.x, dy = y - p.y
  if (Math.hypot(dx, dy) > Math.max(p.radius, Math.hypot(p.width, p.depth)) + buffer) return
  if (p.radius) {
    const length = Math.hypot(dx, dy)
    if (length < p.radius + buffer) return { nx: length ? dx / length : 1, ny: length ? dy / length : 0, depth: p.radius + buffer - length }
    return
  }
  const c = Math.cos(p.heading), s = Math.sin(p.heading)
  const px = c * dx - s * dy, py = s * dx + c * dy
  const rx = px - Math.max(-p.width, Math.min(p.width, px))
  const ry = py - Math.max(-p.depth, Math.min(p.depth, py))
  const d = Math.hypot(rx, ry)
  if (d >= buffer) return
  if (d) return { nx: (c * rx + s * ry) / d, ny: (-s * rx + c * ry) / d, depth: buffer - d }
  const width = p.width - Math.abs(px), depth = p.depth - Math.abs(py)
  return width < depth
    ? { nx: Math.sign(px || 1) * c, ny: -Math.sign(px || 1) * s, depth: buffer + width }
    : { nx: Math.sign(py || 1) * s, ny: Math.sign(py || 1) * c, depth: buffer + depth }
}

const threshold = (seconds: number) => Math.round(seconds / dt)
const carAt = (site: Site, index: number): LabCar => ({
  ...restartCar(site, index), z: 0, vz: 0, pitch: 0, roll: 0, phase: 'surface',
  airborneFor: 0, pitchAtTakeoff: 0, tumble: 1,
})
type Driver = { car: LabCar; laps: number; gate: number; recovery: number; safe: number; downFor: number; missedUntil: number; started: boolean; branch: boolean; branchProgress: number; recover: () => void; missed?: string }
export function checkmateRace() {
  const drivers = new Map<number, Driver>()
  const props = checkmateMoving.map(body)
  const fixtures = physical.filter(i => i.role === 'fixed').map(body)
  const dominoes = props.filter(p => p.group === 'domino-row')
  const cardSupports = props.filter(p => p.group === 'card-support')
  const roof = props.find(p => p.group === 'card-canopy')!
  const marbles = props.filter(p => p.group === 'marble-release')
  const paddle = props.find(p => p.instance.role === 'actuator')!
  const [,bridgeEvent,marbleEvent,paddleEvent] = checkmateEvents.events
  let elapsed = 0, marbleAt = -Infinity, paddleAt = -Infinity
  let wobble: { body: Body; until: number; nx: number; ny: number } | undefined
  let bridgeReady = 0, wave = 0

  function join(slot: number, site = initialSite, index = slot) {
    const car = carAt(site, index)
    car.z = checkmateSupport(car.x, car.y) ?? 0
    const safe = course.locate(car.x,car.y).sample
    const driver: Driver = { car, gate: site.nextGate, laps: 0, recovery: 0, safe,
      downFor: 0, missedUntil: 0, started: site.nextGate !== 0 || safe < course.points.length - 25,
      branch: false, branchProgress: 0, recover: () => recover(driver) }
    drivers.set(slot, driver)
    return driver
  }

  function recover(run: Driver) {
    const home = course.pose(run.safe)
    const dx=Math.cos(home.heading), dy=Math.sin(home.heading)
    const options=[home,...[25,48,72].flatMap(offset=>[
      {...home,x:home.x-dy*offset,y:home.y+dx*offset},
      {...home,x:home.x+dy*offset,y:home.y-dx*offset},
      {...home,x:home.x-dx*offset,y:home.y-dy*offset},
    ])]
    const site = options.find(p=>checkmateSupport(p.x,p.y)===0 &&
      !fixtures.some(prop=>contact(p.x,p.y,prop,23)) &&
      !props.some(prop=>!prop.removed && prop.z<16 && prop.instance.role!=='actuator' && contact(p.x,p.y,prop,23)) &&
      ![...drivers.values()].some(other=>other!==run && other.car.phase!=='crashed' && other.car.z<16 && carOverlap(p,other.car)))
    if (!site) return
    Object.assign(run.car, site, { vx: 0, vy: 0, z: 0, vz: 0, phase: 'surface', pitch: 0, roll: 0 })
    run.downFor = 0
    run.recovery++
    run.branch = false
    run.branchProgress = 0
  }

  function tip(p:Body,dx:number,dy:number,speed:number) {
    if (p.detached || p.tiltRate) return
    const length=Math.hypot(dx,dy)
    if (!length) return
    p.tipX=dx/length; p.tipY=dy/length
    p.tiltRate=Math.min(6,Math.max(1.9,speed/27))
  }

  function toppleProps() {
    const hits: { body:Body; x:number; y:number; speed:number }[]=[]
    for(const p of [...dominoes,...cardSupports]){
      if(p.removed || !p.tiltRate)continue
      p.tiltRate+=22*Math.sin(p.tilt)*dt
      p.tilt=Math.min(Math.PI/2,p.tilt+p.tiltRate*dt)
      const s=Math.sin(p.heading),c=Math.cos(p.heading)
      p.pitch=p.tilt*(p.tipX*s+p.tipY*c)
      p.roll=-p.tilt*(p.tipX*c-p.tipY*s)
      if(p.group==='domino-row'){
        const reach=Math.sin(p.tilt)*p.height
        for(const target of dominoes) {
          if(target===p || target.removed || target.detached || target.tiltRate)continue
          const dx=target.x-p.x,dy=target.y-p.y
          const along=dx*p.tipX+dy*p.tipY
          const across=Math.abs(dx*p.tipY-dy*p.tipX)
          // Transfer torque only where the falling tile actually reaches a standing neighbour.
          if(along>0 && along<reach+target.depth && across<p.width+target.width*.35)
            hits.push({body:target,x:p.tipX,y:p.tipY,speed:p.tiltRate*p.height*.48})
        }
      }
      if(p.tilt===Math.PI/2){p.detached=true;p.tiltRate=0}
    }
    for(const hit of hits)tip(hit.body,hit.x,hit.y,hit.speed)
    if(!roof.detached && cardSupports.some(p=>p.tilt>.32)){
      const support=cardSupports.find(p=>p.tilt>.32)!
      roof.detached=true
      roof.vx=support.tipX*24
      roof.vy=support.tipY*24
      roof.spin=.45
      roof.vz=-4
    }
  }

  function tickProps(cars: LabCar[]) {
    toppleProps()
    if (wobble) {
      const { body, until, nx, ny } = wobble
      body.pitch = .13 * Math.sin((until - elapsed) * 1.9)
      if (elapsed >= until) {
        body.detached = true
        body.vx = -nx * 125
        body.vy = -ny * 125
        body.spin = 2
        wobble = undefined
        bridgeReady = elapsed + threshold(bridgeEvent.cooldownSeconds)
      }
    }
    const marbleAge = elapsed - marbleAt
    if (marbleAge > threshold(marbleEvent.cooldownSeconds) && cars.some(c => near(c.x,c.y,anchors.diceScoop,18))) {
      marbleAt = elapsed
      wave++
    }
    const warn = threshold(marbleEvent.warningSeconds)
    const marbleTime = elapsed - marbleAt
    if (marbleTime >= 0 && marbleTime < warn) {
      for (const [i,p] of marbles.entries()) p.pitch = Math.sin(elapsed * .22 + i) * .13
    }
    if (marbleTime === warn) {
      for (const [i,p] of marbles.entries()) {
        if (p.removed) continue
        const spread = ((wave * 17 + i * 29) % 13) - 6
        p.vx += spread * 7
        p.vy += 65 + (i % 3) * 15
      }
    }
    const paddleWarning = threshold(paddleEvent.warningSeconds)
    if (elapsed > paddleAt + threshold(paddleEvent.cooldownSeconds) && cars.some(c => near(c.x,c.y,anchors.paddleBypass,18))) paddleAt = elapsed
    const age = elapsed - paddleAt
    paddle.pitch = age < paddleWarning ? -.21 * age / paddleWarning : 0
    if (age >= paddleWarning && age < paddleWarning + 24) paddle.pitch = .50 * (1 - (age - paddleWarning) / 24)
    if (age === paddleWarning) for (const car of cars) {
      if (!near(car.x,car.y,anchors.paddlePivot,10) || Math.hypot(car.vx,car.vy) < 18) continue
      const boost = 435 * paddleEvent.maximumForwardGainRelativeToTopSpeed
      car.vx += Math.cos(car.heading) * boost
      car.vy += Math.sin(car.heading) * boost
      car.vz = 76
      car.phase = 'jump'
    }

    for (const p of props) {
      if (p.removed || p.instance.role === 'actuator' || !(p.vx || p.vy || p.vz || p.spin)) continue
      p.x += p.vx * dt; p.y += p.vy * dt; p.heading += p.spin * dt
      if (p.radius > 0 && p.group !== 'domino-row') p.pitch = (p.pitch + Math.hypot(p.vx,p.vy) * dt / p.radius) % (2 * Math.PI)
      const support = checkmateSupport(p.x, p.y, p.z + 2)
      if (support === undefined || p.z > support + 1 || p.vz) {
        p.vz -= 1100 * dt
        p.z += p.vz * dt
        if (p.group==='card-canopy' && p.detached) p.pitch = Math.min(.58, Math.abs(p.vz)*.006)
        if (support !== undefined && p.z <= support) {
          p.z = support; p.vz = 0
        } else if (p.z < -100) p.removed = true
      }
      if (p.group === 'marble-release' && !p.removed) {
        const min = -34 * cm, max = 37 * cm, low = 64 * cm, high = 106 * cm
        if (p.x < min || p.x > max) { p.x = Math.max(min, Math.min(max,p.x)); p.vx *= -.68 }
        if (p.y < low || p.y > high) { p.y = Math.max(low, Math.min(high,p.y)); p.vy *= -.68 }
      } else for (const fixture of fixtures) {
        const hit = contact(p.x, p.y, fixture, p.radius || Math.min(p.width,p.depth))
        if (!hit) continue
        p.x += hit.nx * hit.depth; p.y += hit.ny * hit.depth
        const v = Math.min(0,p.vx * hit.nx + p.vy * hit.ny)
        p.vx -= 1.35 * v * hit.nx; p.vy -= 1.35 * v * hit.ny
      }
      const friction = p.group === 'marble-release' ? .986 : .965
      p.vx *= friction; p.vy *= friction; p.spin *= .954
      if (Math.hypot(p.vx,p.vy) < 2) p.vx = p.vy = 0
      if (Math.abs(p.spin) < .02) p.spin = 0
    }
    const rolling = props.filter(p=>!p.removed && p.radius>0 &&
      (p.group === 'marble-release' || p.instance.asset === 'D20' || p.instance.asset === 'Fallen-pawn'))
    for(let i=0;i<rolling.length;i++) for(let j=i+1;j<rolling.length;j++){
      const a=rolling[i],b=rolling[j]
      if (!(a.vx || a.vy || b.vx || b.vy) || Math.abs(a.z-b.z)>12) continue
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)
      const overlap=a.radius+b.radius-d
      if(overlap<=0 || !d)continue
      const nx=dx/d,ny=dy/d,closing=Math.max(0,(a.vx-b.vx)*nx+(a.vy-b.vy)*ny)
      a.x-=nx*overlap*.5; a.y-=ny*overlap*.5
      b.x+=nx*overlap*.5; b.y+=ny*overlap*.5
      a.vx-=nx*closing*.65; a.vy-=ny*closing*.65
      b.vx+=nx*closing*.65; b.vy+=ny*closing*.65
    }
  }

  function collide(car: LabCar) {
    for (const p of [...fixtures, ...props]) {
      if (p.removed || p.instance.role === 'actuator' || Math.abs(p.z - car.z) > 22) continue
      if (p.group === 'card-canopy' && !p.detached) continue
      const hit = contact(car.x,car.y,p,13)
      if (!hit) continue
      const { nx, ny, depth } = hit
      const closing = Math.max(0,(p.vx-car.vx)*nx + (p.vy-car.vy)*ny)
      if (topples(p) && closing > 33) tip(p,-nx,-ny,closing)
      if (p.group === 'jenga-shoulder' && !p.detached && !wobble && elapsed >= bridgeReady && closing > 180 * bridgeEvent.impulseRelativeToCarMassTimesReferenceSpeed) {
        wobble = { body:p, until:elapsed+threshold(bridgeEvent.warningSeconds), nx, ny }
      }
      const movable = p.instance.role === 'dynamic' &&
        (p.group !== 'jenga-shoulder' || p.detached) && (!topples(p) || p.detached)
      const transfer = movable ? ('class' in p.instance && p.instance.class === 'Heavy' ? .42 : .76) : 0
      const impulse = closing * transfer
      if (movable) {
        p.vx -= nx * impulse; p.vy -= ny * impulse
        p.spin += Math.max(-4,Math.min(4,((car.x-p.x)*ny-(car.y-p.y)*nx) * impulse / 950))
        p.x -= nx * depth * .44; p.y -= ny * depth * .44
      }
      car.x += nx * depth * (movable ? .56 : 1)
      car.y += ny * depth * (movable ? .56 : 1)
      car.vx += nx * closing * (movable ? 1 - transfer * .77 : 1.14)
      car.vy += ny * closing * (movable ? 1 - transfer * .77 : 1.14)
    }
  }

  function move(run: Driver, controls: Controls, recoverFalls: boolean) {
    const car = run.car
    if (car.phase === 'crashed') {
      run.downFor += dt
      if (recoverFalls && run.downFor > .55) recover(run)
      return
    }
    if (run.missedUntil && elapsed >= run.missedUntil) { run.missed = undefined; run.missedUntil = 0 }
    const previous = { x:car.x, y:car.y }
    const grounded = car.phase === 'surface' || car.phase === 'landed'
    if (grounded) {
      const drift = car.x >= 90*cm && car.x <= 168*cm && car.y >= -50*cm && car.y <= 18*cm
      stepCar(car, controls, course, drift || run.branch && car.z > 10 ? .75 : 1)
      collide(car)
    } else { car.x += car.vx * dt; car.y += car.vy * dt }
    const surface = checkmateSupport(car.x,car.y,car.z + (grounded ? 13 : 2))
    if (grounded && surface !== undefined && Math.abs(surface - car.z) <= 13) {
      car.pitch += (Math.max(-.27,Math.min(.27,(surface-car.z)*.16)) - car.pitch) * .24
      car.roll *= .85
      car.z = surface; car.phase = 'surface'
    } else {
      if (grounded) { car.vz = 0; car.phase = 'fall' }
      const next = car.z + car.vz * dt
      car.vz -= 1100 * dt
      car.pitch -= car.phase === 'fall' ? dt * .8 : 0
      car.roll += car.phase === 'fall' ? dt * 1.2 : 0
      if (surface !== undefined && car.vz < 0 && next <= surface && car.z >= surface - 2) {
        car.z = surface; car.vz = 0; car.phase = 'landed'
      } else car.z = next
      if (car.z < -105) { car.phase = 'crashed'; car.vx = car.vy = 0 }
      return
    }
    const main = course.locate(car.x,car.y)
    const branch = project(checkmateBranch,car.x,car.y,0,checkmateBranch.length-2)
    const expected = course.gateSamples[run.gate] ?? course.finishSample
    if (!run.branch && expected > split && expected <= merge + 10 &&
        branch.distance < 9 * cm && branch.sample < 12 && car.z > 2) {
      run.branch = true
      run.branchProgress = 0
    }
    if (run.branch && branch.distance < 11 * cm && branch.sample >= run.branchProgress - 4 &&
        branch.sample <= run.branchProgress + 5) run.branchProgress = Math.max(run.branchProgress, branch.sample)
    const branchExit = run.branch && run.branchProgress >= checkmateBranch.length - 8 && main.distance < 55 &&
      main.sample >= merge - 3
    if (branchExit) run.branch = false
    else if (run.branch && car.z < 4 && branch.distance > 13 * cm) {
      // Once back on the floor, the car can continue on the main route.
      run.branch = false
      run.branchProgress = 0
    }
    const state = { laps: run.laps, nextGate: run.gate }
    const fraction = advanceLap(state, previous, car, course, (_index,x,y,lateral) => {
      if (run.branch || Math.abs(lateral) > course.widthAt(expected)) return false
      const delta = Math.abs(course.locate(x,y).sample - expected)
      return Math.min(delta,course.points.length-delta) < 8
    })
    if (fraction !== undefined) {
      run.missed = undefined
      run.missedUntil = 0
    } else if (!run.branch && crossesFinish(previous,car,course,(_gate,_x,_y,lateral)=>Math.abs(lateral)<=course.widthAt(0))) {
      if (run.started) {
        const checkpoint=layout.raceGeometry.checkpoints.filter(gate=>gate.routeSample<=expected).at(-1)
        run.missed = checkpoint?.name ?? 'a checkpoint'
        run.missedUntil = elapsed + threshold(4)
      }
      run.started = true
      state.nextGate = 0
    }
    if (state.nextGate !== 0) run.started = true
    run.laps = state.laps; run.gate = state.nextGate
    // A grounded return to the route updates recovery without awarding skipped gates.
    if (!run.branch && main.distance < 30 && car.z < 3 && elapsed % threshold(.15) === 0) run.safe = main.sample
    return fraction
  }

  return {
    join,
    leave: (slot: number) => drivers.delete(slot),
    driver: (slot: number) => drivers.get(slot)!,
    restartNear(progress: number, size: number) {
      const candidates = course.points.flatMap((_,sample) => {
        const site = course.pose(sample)
        const nextGate = [...course.gateSamples,0].findIndex((_, gate) => safeSample(course,gate,sample))
        if (nextGate < 0) return []
        const fit = Array.from({length:size},(_,i)=>carAt({...site,nextGate},i)).every(car =>
          checkmateSupport(car.x,car.y) === 0 && course.locate(car.x,car.y).distance < 45 &&
          safeSample(course,nextGate,course.locate(car.x,car.y).sample) &&
          !fixtures.some(p => contact(car.x,car.y,p,23)) &&
          !props.some(p => !p.removed && contact(car.x,car.y,p,23)))
        const delta = Math.abs(sample-progress)
        return fit ? [{...site,nextGate,delta:Math.min(delta,course.points.length-delta)}] : []
      })
      return candidates.reduce<Site & {delta:number}>((best, site)=>site.delta<best.delta?site:best,
        {...course.pose(checkmateStartSample),nextGate:0,delta:Infinity})
    },
    step(inputs: Array<{ slot: number; controls: Controls }>, recoverFalls = true) {
      elapsed++
      const present = inputs.map(({slot}) => drivers.get(slot)!.car).filter(car=>car.phase !== 'crashed')
      tickProps(present)
      const finishers = inputs.flatMap(({slot,controls})=>{
        const fraction = move(drivers.get(slot)!,controls,recoverFalls)
        return fraction !== undefined ? [{slot,fraction}] : []
      })
      const cars = present.filter(car=>car.phase !== 'crashed')
      for (let i=0;i<cars.length;i++) for (let j=i+1;j<cars.length;j++) {
        if (carOverlap(cars[i],cars[j])) resolveCarContact(cars[i],cars[j],course)
      }
      return finishers
    },
    get moving() {
      return !!wobble || props.some(p=>p.tiltRate) ||
        elapsed <= marbleAt + threshold(marbleEvent.warningSeconds) || elapsed <= paddleAt+threshold(paddleEvent.warningSeconds)+24 ||
        props.some(p=>!p.removed && (p.vx || p.vy || p.vz || p.spin))
    },
    propChanges(): DeskPropChange[] {
      return props.flatMap((p,index): DeskPropChange[]=>{
        if (p.removed) return [[index]]
        const [x,z,y] = p.instance.position.map(v=>v*scale)
        return p.x !== x || p.y !== y || p.z !== z || p.pitch || p.roll || p.heading !== yaw(p.instance)
          ? [[index,p.x,p.y,p.z,p.heading,p.pitch || 0,p.roll || 0]] : []
      })
    },
  }
}



