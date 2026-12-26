import { heightOf, planTumble, restingLift, tumbleAt } from '../src/garage/tumble.ts'
import { encodeSnapshot, decodeSnapshot } from '../src/room-protocol.ts'
import { garageRace } from '../server/garage-race.ts'
import { stepElimination } from '../server/elimination.ts'
import { startRace, stepRoom } from '../server/rooms.ts'
import { courses } from '../src/courses.ts'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { drapeShadow, shadowCells, shadowTurn } from '../src/garage/car-shadow.ts'
import { boxOverlap, carBody, garageScene, wheels, garageSession, garageWorld, garageCar, stepGarageCar, stepBlade, stepGym, stepWasher } from '../src/garage/garage-physics.ts'
import { beltSpeed, between, gymCycle, kettlebellAt, robotAt, vacuumAt, vacuumCycle } from '../src/garage/gym.ts'
import { inBetween } from '../src/garage/in-between.ts'
import { garageDrivingSession } from '../src/garage/route-recovery.ts'
import { paintedTyres } from '../src/garage/paint-tracks.ts'
import { brightness, groundLight, groundMap, sunReaching } from '../src/garage/ground-light.ts'

const track = JSON.parse(await readFile(new URL('../src/assets/garage/garage-track.json', import.meta.url), 'utf8'))
const metres = track.unitsPerMetre
const idle = { left: false, right: false, gas: false, brake: false }

// Where a car is on the treadmill: how far along it the way cars drive, and how far off its middle.
const belts = track.gym.treadmill
const onBelt = ({ x, y }) => {
  const cos = Math.cos(belts.heading), sin = Math.sin(belts.heading)
  return [(x - belts.x) * cos + (y - belts.y) * sin, (y - belts.y) * cos - (x - belts.x) * sin]
}

// Autopilot: steer at a point a little way down the centreline. Flat out on the
// approach to the mower blade and against the treadmill, steadier everywhere else.
export function autopilot(session, lookAhead = 5) {
  const { car, sample } = session.state
  const target = session.course.pose(sample + lookAhead)
  const want = Math.atan2(target.y - car.y, target.x - car.x)
  const error = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading))
  const speed = Math.hypot(car.vx, car.vy)
  const blade = car.y > 1.1 * metres && car.x < .5 * metres && car.x > -1.5 * metres
  const [along, across] = onBelt(car)
  const belt = along > -.4 * metres && along < belts.length + 20 && Math.abs(across) < belts.half
  return { ...idle, gas: speed < (blade || belt ? 440 : 300), steering: Math.max(-1, Math.min(1, error * 3)) }
}

function drive(session, seconds, pilot = autopilot) {
  for (let step = 0; step < 120 * seconds; step++) {
    session.tick(pilot(session))
    session.frame()
  }
}

test('Blender export has the data the game needs', () => {
  assert.equal(track.id, 'garage')
  assert.ok(track.points.length > 600, 'a long course')
  assert.equal(track.points[0].length, 3, 'the centreline is three-dimensional')
  assert.ok(Math.max(...track.points.map(p => p[2])) > .6 * metres, 'the course climbs onto the workbench')
  assert.deepEqual(track.gates.map(g => g.label), ['the lawn mower', 'past the handlebars', 'the slalom', 'the bicycle', 'the scooter', 'the paint tins',
    'the toolbox drawer', 'the far end of the workbench', 'the shop vacuum', 'the jump', 'under the workbench', 'the garage door'])
  for (const kind of ['floor', 'bench', 'plank', 'scooter', 'blade', 'drawer', 'spill', 'oil', 'tyre', 'pit', 'treadmill', 'plates']) {
    assert.ok(track.surfaces.some(s => s.kind === kind), 'has a ' + kind + ' surface')
  }
  for (const prop of ['Screw', 'Nail', 'Screwdriver', 'Sponge']) {
    assert.ok(track.loose.some(p => p.name.startsWith(prop)), 'has a loose ' + prop)
  }
  assert.ok(track.shade.length && track.overhead.length)
  assert.equal(track.lightmap.encoding, 'log2')
  assert.equal(track.light.length, Math.ceil(track.points.length / track.lightEvery), 'baked light all along the course')
})

test('the run under the workbench sits below the bench top', () => {
  const world = garageWorld(track)
  const x = -2.95 * metres, y = -2.75 * metres
  assert.equal(world.support(x, y, 0).kind, 'floor')
  assert.equal(world.support(x, y, .62 * metres).kind, 'bench')
  assert.ok(world.inZone(track.shade, x, y, 0).level < .5, 'it is dark under the bench')
  assert.ok(world.inZone(track.overhead, x, y, 0), 'the bench top fades while you are under it')
})

test('there is no way round the toolbox drawer', () => {
  const world = garageWorld(track)
  const fits = (x, y) => {
    if (world.support(x, y, .621 * metres)?.kind !== 'bench') return false
    for (let turn = 0; turn < 36; turn++) {
      const angle = turn * Math.PI / 36
      const body = { x, y, z0: .62 * metres + 2, z1: .62 * metres + 12, halfX: 19, halfY: 10, cos: Math.cos(angle), sin: Math.sin(angle) }
      if (!world.solidsNear(x, y).some(o => boxOverlap(body, o))) return true
    }
    return false
  }
  assert.ok(fits(0, -2.4 * metres), 'there is room on the bench before it')
  for (let y = -3.2 * metres; y < -2.15 * metres; y += 1) assert.ok(!fits(-.575 * metres, y), 'a car fits past at y = ' + (-y / metres).toFixed(3))
})

test('the shadow follows the ground and never cuts through a tilted car', () => {
  const world = garageWorld(track)
  const sheet = new Float32Array((shadowCells + 1) ** 2 * 3)
  // Meeting the scooter ramp, on it, over its top edge, in the hole, onto the plank, and beside the bench edge.
  for (const [x, y, z, heading] of [[1.4, -.77, 0, -90], [1.45, -.75, 0, -60], [1.4, -.6, .05, -90], [1.4, -.52, .08, -90],
    [1.418, -.05, .19, -90], [1.4, .43, .21, -90], [-.06, 2.45, .61, 180], [.3, 2.24, .61, 180]]) {
    const car = garageCar(world, x * metres, -y * metres, heading * Math.PI / 180, z * metres)
    for (let i = 0; i < 30; i++) stepGarageCar(world, car, { left: false, right: false, gas: false, brake: false })
    drapeShadow(world.support, car, { x: car.x, y: car.y, height: car.z }, 40, sheet)
    const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
    let covered = 0
    for (let k = 0; k < sheet.length; k += 3) {
      const dx = sheet[k] - car.x, dy = sheet[k + 1] - car.y
      const u = dx * cos + dy * sin, v = dy * cos - dx * sin
      if (Math.abs(u) > 19 || Math.abs(v) > 10 || Number.isNaN(sheet[k + 2])) continue
      covered++
      const floor = car.z + car.lift + Math.tan(car.pitch) * u - Math.tan(car.roll) * v
      assert.ok(sheet[k + 2] <= floor + 2, `at ${x}, ${y} the shadow is ${(sheet[k + 2] - floor).toFixed(1)} over the car's floor`)
    }
    assert.ok(covered > 10)
  }
})

test('the mower ramp cannot be driven round on either side', () => {
  const world = garageWorld(track)
  let climbed = 0
  for (const y of [-3.1, -2.95, -2.8, -2.65, -2.5, -2.35, -2.2, -2.1]) {
    for (const angle of [-50, -25, 0, 25, 50]) {
      for (const steering of [-.25, 0, .25]) {
        const car = garageCar(world, -2 * metres, -y * metres, angle * Math.PI / 180)
        car.vx = Math.cos(car.heading) * 300
        car.vy = Math.sin(car.heading) * 300
        let onRamp = false
        for (let i = 0; i < 360 && !onRamp && car.phase !== 'crashed'; i++) {
          stepGarageCar(world, car, { left: false, right: false, gas: true, brake: false, steering })
          onRamp = car.x > -1.25 * metres && Math.abs(car.y - 2.35 * metres) < .15 * metres && car.z > 12
          assert.ok(onRamp || (car.x < -.9 * metres && car.y > 1.85 * metres),
            `from y ${y} at ${angle} degrees a car got past the ramp at ${(car.x / metres).toFixed(2)}, ${(-car.y / metres).toFixed(2)}`)
        }
        if (onRamp) climbed++
      }
    }
  }
  assert.ok(climbed > 10)
})

test('the lanes to and from the workbench cannot be swapped without going under it', () => {
  const world = garageWorld(track)
  for (let y = -.8; y < 2.1; y += .1) {
    for (const angle of [140, 180, 220]) {
      for (const speed of [100, 400]) {
        const car = garageCar(world, -2.6 * metres, -y * metres, -angle * Math.PI / 180)
        car.vx = Math.cos(car.heading) * speed
        car.vy = Math.sin(car.heading) * speed
        for (let i = 0; i < 300 && car.phase !== 'crashed' && -car.y < 2.3 * metres && -car.y > -1.9 * metres; i++) {
          stepGarageCar(world, car, { left: false, right: false, gas: true, brake: false })
          assert.ok(car.x > -3.2 * metres, `from y ${y.toFixed(1)} at ${angle} degrees a car crossed at ${(-car.y / metres).toFixed(2)}`)
        }
      }
    }
  }
})

test('the slalom has to be driven: no way through its rows or across to the lane back', () => {
  const world = garageWorld(track)
  // Each row, the side of it that is closed (x range), and where cars start from: just south and just north of it.
  for (const [y, from, to] of [[-.35, 3.0, 3.4], [.5, 2.36, 2.9], [1.35, 2.83, 3.52], [2.245, 2.32, 2.85]]) {
    for (let x = from; x <= to; x += .02) {
      for (const [side, heading] of [[-1, -Math.PI / 2], [1, Math.PI / 2]]) {
        const car = garageCar(world, x * metres, -(y + side * .38) * metres, heading)
        for (let i = 0; i < 200; i++) {
          stepGarageCar(world, car, { left: false, right: false, gas: true, brake: false })
          assert.ok((-car.y / metres - y) * side > 0, `drove through the row at y ${y}, x ${x.toFixed(2)}`)
        }
      }
    }
  }
  for (let y = -1.6; y < 2.05; y += .03) {
    const car = garageCar(world, 2.52 * metres, -y * metres, Math.PI)
    if (y > .3 && y < .7) continue                    // that row starts here
    for (let i = 0; i < 200; i++) {
      stepGarageCar(world, car, { left: false, right: false, gas: true, brake: false })
      assert.ok(car.x > 2.15 * metres, `crossed to the lane back at y ${y.toFixed(2)}`)
    }
  }
})

test('a gutter carries a car down whichever way it is thrown about in it', () => {
  const world = garageWorld(track)
  // Into the mouth of each gutter at an angle, hands off the wheel: the curved sides bring the car back.
  for (const [x, y, angle, top, out] of [[-1.60, 2.146, -35, .59, c => c.x > -.62 * metres], [-.68, .665, 215, .24, c => onBelt(c)[0] > 0]]) {
    for (let turn = -40; turn <= 40; turn += 5) {
      for (const speed of [150, 300, 450]) {
        const car = garageCar(world, x * metres, -y * metres, -(angle + turn) * Math.PI / 180, top * metres)
        car.vx = Math.cos(car.heading) * speed
        car.vy = Math.sin(car.heading) * speed
        // Held at a steep angle a car scrapes along the wall at a crawl, so allow it eight seconds.
        let i = 0
        for (; i < 960 && !out(car); i++) {
          stepGarageCar(world, car, { left: false, right: false, gas: true, brake: false })
          const along = (car.x / metres - x) * Math.cos(angle * Math.PI / 180) + (-car.y / metres - y) * Math.sin(angle * Math.PI / 180)
          const side = -(car.x / metres - x) * Math.sin(angle * Math.PI / 180) + (-car.y / metres - y) * Math.cos(angle * Math.PI / 180)
          if (along > .1) assert.ok(Math.abs(side) < .13 && car.phase !== 'crashed', `left the gutter ${along.toFixed(2)} m down, thrown in at ${turn} degrees`)
        }
        assert.ok(i < 960, `stuck in the gutter, thrown in at ${turn} degrees at ${speed}`)
      }
    }
  }
})

test('the washer pedal soaks the car behind, not the one that hit it', () => {
  const pass = (line, follow) => {
    const world = garageWorld(track)
    const start = x => Object.assign(garageCar(world, x * metres, -.6 * metres, Math.PI / 2), { vy: 360 })
    const lead = start(line), chaser = start(-3.4)
    const cars = follow === undefined ? [lead] : [lead, chaser]
    let pushed = 0, slewed = 0
    for (let i = 0; i < 600; i++) {
      stepGarageCar(world, lead, { left: false, right: false, gas: Math.hypot(lead.vx, lead.vy) < 360, brake: false })
      if (i > (follow ?? 1e9) * 120) stepGarageCar(world, chaser, { left: false, right: false, gas: Math.hypot(chaser.vx, chaser.vy) < 360, brake: false })
      stepWasher(world, cars)
      slewed = Math.max(slewed, lead.y < 1.2 * metres ? Math.abs(lead.heading - Math.PI / 2) : 0)
      pushed = Math.max(pushed, chaser.x / metres + 3.4)
    }
    return { fired: world.water.fired, pushed, slewed }
  }
  assert.equal(pass(-3.4).fired, 0, 'the plain line misses the pedal')
  const hit = pass(-3.62, 1)
  assert.equal(hit.fired, 1)
  assert.ok(hit.slewed < .02, 'the car that hits the pedal is clear of the water')
  assert.ok(hit.pushed > .08, 'the car a second behind is shoved across the lane: ' + hit.pushed.toFixed(3))
})

test('the way off the workbench is round its far end', () => {
  const world = garageWorld(track)
  const top = .62 * metres
  // Along both sides of the row of tools: from the drawer, and from the lane by the back wall.
  const starts = [2.3, 2.4, 2.5, 2.6, 2.7].map(y => [-1.15, y])
  for (let x = -1.5; x > -3.2; x -= .03) starts.push([x, 2.95])
  for (const [x, y] of starts) {
    for (const angle of [150, 180, 210, 240, 270]) {
      for (const speed of [100, 350]) {
        const car = garageCar(world, x * metres, -y * metres, -angle * Math.PI / 180, top)
        car.vx = Math.cos(car.heading) * speed
        car.vy = Math.sin(car.heading) * speed
        for (let i = 0; i < 300 && car.phase !== 'crashed' && car.z > top - 10 && car.x > -3.3 * metres; i++) {
          stepGarageCar(world, car, { left: false, right: false, gas: true, brake: false })
          assert.ok(car.x > -1.5 * metres || -car.y > 2.56 * metres || car.z < top - 10,
            `from ${x.toFixed(1)}, ${y.toFixed(1)} at ${angle} degrees a car got through at ${(car.x / metres).toFixed(2)}`)
        }
      }
    }
  }
})

test('walls, scenery and the sides of ramps are solid', () => {
  const world = garageWorld(track)
  // From, heading in degrees (game axes: y runs away from the bench), and the line the car must not cross.
  for (const [what, x, y, heading, stays] of [
    ['the garage door', -3.9, .3, 180, c => c.x > -4.2 * metres],
    ['the back wall', 2.15, 2.9, -90, c => -c.y < 3.2 * metres],
    ['the cardboard boxes', -.8, .2, 90, c => -c.y > -.2 * metres],
    ['the jerry can', -2.5, -.25, 180, c => c.x > -2.98 * metres],
    ['the side of the scooter ramp', 1.1, -.68, 0, c => c.x < 1.33 * metres],
    ['the side of the lower gutter', -1.25, -.1, -90, c => -c.y < .3 * metres],
  ]) {
    const car = garageCar(world, x * metres, -y * metres, heading * Math.PI / 180)
    for (let i = 0; i < 240; i++) {
      stepGarageCar(world, car, { left: false, right: false, gas: true, brake: false })
      assert.ok(stays(car), `drove through ${what} at ${(car.x / metres).toFixed(2)}, ${(-car.y / metres).toFixed(2)}`)
    }
  }
})

test('tyres and paint tins are hit where their rubber and tin are, from every side', () => {
  const world = garageWorld(track)
  const bench = .62 * metres
  for (const [what, x, y, z, radius] of [
    ['the tyres in the hairpin', 2.95, -1.75, 0, .27], ['the tyre in the slalom', 3.258, 1.35, 0, .27],
    ['a paint tin', .85, 2.49, bench, .075], ['a paint tin', .55, 2.75, bench, .08],
    ['a paint tin', .25, 2.49, bench, .075], ['a paint tin', 1.55, 3, bench, .07],
  ]) {
    const near = world.solids.filter(o => Math.hypot(o.x - x * metres, o.y + y * metres) < .06 * metres)
    for (let k = 0; k < 16; k++) {
      const cos = Math.cos(k * Math.PI / 8), sin = Math.sin(k * Math.PI / 8)
      const touching = d => near.some(o => boxOverlap({ x: x * metres + cos * d, y: -y * metres + sin * d,
        z0: z + 2, z1: z + 12, halfX: 19, halfY: 10, cos, sin }, o))
      let reach = 300
      while (reach > 0 && !touching(reach)) reach -= .5
      const gap = reach - 19 - radius * metres
      assert.ok(Math.abs(gap) < 4, `${what} at ${x}, ${y} is hit ${gap.toFixed(1)} units from its side at ${k * 22.5} degrees`)
    }
  }
})

test('the scooter hole dips the car, slows it and throws it off line', () => {
  const world = garageWorld(track)
  const cross = offset => {
    const car = garageCar(world, 1.4 * metres + offset, .13 * metres, -Math.PI / 2, .185 * metres)
    car.vy = -300
    let dip = 0, tilt = 0, hop = 0       // tilt: the lean furthest from level, right side down is positive
    for (let i = 0; i < 40; i++) {
      stepGarageCar(world, car, { left: false, right: false, gas: false, brake: false })
      const flat = (.09 + (-car.y / metres + .52) * .13 / .54) * metres
      if (-car.y < .02 * metres) dip = Math.max(dip, flat - car.z)
      if (car.phase === 'surface' && Math.abs(car.roll) > Math.abs(tilt)) tilt = car.roll
      hop = Math.max(hop, car.phase === 'jump' ? 1 : 0)
    }
    return { dip, tilt, hop, turned: car.heading + Math.PI / 2, speed: Math.hypot(car.vx, car.vy), phase: car.phase }
  }
  const middle = cross(0), side = cross(12), clear = cross(30)
  assert.ok(middle.dip > 5 && middle.dip < 9, `dip ${middle.dip}`)
  assert.equal(middle.hop, 1)
  // Passing to the right of the hole, the left wheels drop in: the car leans and turns left.
  assert.ok(side.tilt < -.15 && side.turned < -.04, `tilt ${side.tilt}, turned ${side.turned}`)
  assert.ok(clear.dip < 1 && Math.abs(clear.turned) < .001 && !clear.hop, 'there is a clean line past it')
  assert.ok(middle.speed < clear.speed - 8, `${middle.speed} against ${clear.speed}`)
  for (const run of [middle, side, clear]) assert.notEqual(run.phase, 'crashed')
})

test('driving off the front of the workbench is a crash', () => {
  const world = garageWorld(track)
  const car = garageCar(world, .6 * metres, -2.4 * metres, Math.PI / 2, .62 * metres)
  car.vy = 250
  for (let step = 0; step < 240 && car.phase !== 'crashed'; step++) stepGarageCar(world, car, idle)
  assert.equal(car.phase, 'crashed')
})

test('the upturned mower: up the ramp, across the blade, off its tip and over the handle', () => {
  const world = garageWorld(track)
  const car = garageCar(world, -1.6 * metres, 2.35 * metres, 0)
  car.vx = 300
  let top = 0, flew = false
  for (let step = 0; step < 480 && car.x < 1.5 * metres; step++) {
    stepGarageCar(world, car, { ...idle, gas: true })
    top = Math.max(top, car.z)
    if (car.phase === 'jump') flew = true
    assert.notEqual(car.phase, 'crashed', 'crashed at x = ' + (car.x / metres).toFixed(2) + ' m')
  }
  assert.ok(top > .39 * metres, 'climbed onto the blade, top ' + (top / metres).toFixed(3) + ' m')
  assert.ok(flew, 'took off from the bent tip of the blade')
  assert.ok(car.x > 1.5 * metres && car.z < 2, 'drove on along the floor past the handle')
})

// Where a car that leaves the blade tip at a given speed (units/s) first lands, in metres past the tip.
function jumpFromTip(world, speed) {
  const car = garageCar(world, .3 * metres, 2.35 * metres, 0, .401 * metres)
  car.vx = speed
  let step = 0
  while (step++ < 600 && car.phase !== 'landed' && car.phase !== 'crashed') stepGarageCar(world, car, idle)
  return { phase: car.phase, past: car.x / metres - .36 }
}

test('off the blade tip: a fast jump clears the folded handle, a slower one lands on it', () => {
  const world = garageWorld(track)
  const fast = jumpFromTip(world, 435)
  assert.equal(fast.phase, 'landed', 'full speed lands safely')
  assert.ok(fast.past > .66, 'full speed clears the handle (grip ends .65 m past the tip), landed ' + fast.past.toFixed(2) + ' m')
  const slow = jumpFromTip(world, 300)
  assert.equal(slow.phase, 'landed', 'a controlled jump lands safely')
  assert.ok(slow.past > .25 && slow.past < .6, 'a controlled jump lands on the handle, landed ' + slow.past.toFixed(2) + ' m')
})

test('landing on the folded handle sets the blade spinning; clearing the handle does not', () => {
  const spinFrom = speed => {
    const world = garageWorld(track)
    const car = garageCar(world, .3 * metres, 2.35 * metres, 0, .401 * metres)
    car.vx = speed
    let fastest = 0
    for (let step = 0; step < 600 && car.phase !== 'landed' && car.phase !== 'crashed'; step++) {
      stepGarageCar(world, car, idle)
      stepBlade(world, [car])
      fastest = Math.max(fastest, world.blade.speed)
    }
    for (let step = 0; step < 30; step++) { stepBlade(world, [car]); fastest = Math.max(fastest, world.blade.speed) }
    return { fastest, spun: world.blade.spun }
  }
  assert.equal(spinFrom(435).spun, 0, 'a full-throttle jump clears the handle and the blade stays still')
  const slow = spinFrom(300)
  assert.equal(slow.spun, 1, 'a slower jump lands on the handle and starts the blade')
  assert.ok(slow.fastest > 10, 'the blade spins up fast, ' + slow.fastest.toFixed(1) + ' rad/s')
})

test('a car on the blade is thrown off when it spins, then the blade stops in line and rests', () => {
  const world = garageWorld(track)
  const handle = world.spinner.trigger
  const trigger = garageCar(world, handle.x, handle.y, 0)
  const rider = garageCar(world, track.spinner.x - 30, track.spinner.y, 0, .401 * metres)
  assert.equal(world.support(rider.x, rider.y, rider.z)?.kind, 'blade', 'the rider starts on the blade')
  let thrown = false
  for (let step = 0; step < 240; step++) {
    stepBlade(world, [trigger, rider])
    stepGarageCar(world, rider, idle)
    if (rider.phase === 'fall' || rider.phase === 'crashed') thrown = true
  }
  assert.ok(thrown, 'the rider was thrown off')
  assert.equal(rider.phase, 'crashed', 'and it crashed')
  for (let step = 0; step < 120 * 5; step++) stepBlade(world, [])
  assert.equal(world.blade.speed, 0, 'the blade stops')
  assert.equal(world.blade.angle, 0, 'in line with the ramp')
  assert.equal(world.blade.spun, 1, 'the handle was pulled once')
})

test('every spin of the blade is one whole turn, ending as a bridge across the deck', () => {
  const world = garageWorld(track), { blade, spinner } = world
  const parked = garageCar(world, spinner.trigger.x, spinner.trigger.y, 0)
  let turned = 0, was = 0, spins = 0
  for (let step = 0; step < 120 * 12; step++) {
    stepBlade(world, [parked])
    turned += (blade.angle - was + 2 * Math.PI) % (2 * Math.PI)
    if (was && !blade.angle) {
      assert.ok(Math.abs(turned - 2 * Math.PI) < 1e-9, 'turned ' + (turned * 180 / Math.PI).toFixed(3) + ' degrees')
      assert.equal(blade.speed, 0, 'and stopped')
      turned = 0
      spins++
    }
    was = blade.angle
  }
  assert.ok(spins >= 4, 'a car left on the handle keeps setting it off, ' + spins + ' times')
})

test('solo, the blade finishes its turn while the car is wrecked', () => {
  const session = garageSession(track), { world, state } = session
  Object.assign(state.car, garageCar(world, world.spinner.trigger.x, world.spinner.trigger.y, 0))
  session.tick(idle)
  assert.ok(world.blade.left > 0, 'the handle set it off')
  Object.assign(state.car, { phase: 'crashed', wreck: { kind: 'tip', towards: 0, halves: 0, spin: 0, seconds: 5, clock: 0, fade: 1, angle: 0,
    from: { pitch: 0, roll: 0, heading: 0 } } })
  for (let step = 0; step < 120 * 2; step++) session.tick(idle)
  assert.equal(state.car.phase, 'crashed', 'still a wreck')
  assert.equal(world.blade.left, 0, 'the turn is finished')
  assert.equal(world.blade.angle, 0, 'in line with the ramp')
})

test('off the side of the blade is in the deck: a crash', () => {
  const world = garageWorld(track)
  const side = garageCar(world, .1 * metres, 2.35 * metres, -Math.PI / 2, .401 * metres)
  side.vy = 150
  for (let step = 0; step < 240 && side.phase !== 'crashed'; step++) stepGarageCar(world, side, idle)
  assert.equal(side.phase, 'crashed')
})

test('a driver can lap the Garage Shed', () => {
  const session = garageDrivingSession(track)
  for (let step = 0; step < 120 * 240 && session.state.laps < 2; step++) {
    session.tick(autopilot(session))
    session.frame()
  }
  const { state } = session
  assert.equal(state.laps, 2, 'laps; stuck at ' + JSON.stringify({ x: state.car.x, y: state.car.y, z: state.car.z, gate: state.nextGate }))
  assert.equal(state.recoveries, 0)
  assert.ok(state.best > 30 && state.best < 120, 'lap time ' + state.best)
})

test('the tyre shortcut saves time but the gates still count', () => {
  const session = garageDrivingSession(track)
  const { car } = session.state
  // Put the car at the foot of the tyre ramp, pointing through the tyre.
  Object.assign(car, garageCar(session.world, 2.45 * metres, 2.3 * metres, -Math.PI / 2))
  session.state.sample = session.course.locate(car.x, 2.35 * metres, 0).sample
  car.vx = 0
  car.vy = -200
  const from = session.state.sample
  drive(session, 1.5, () => ({ ...idle, gas: true }))
  const gained = (session.state.sample - from + session.course.n) % session.course.n
  assert.ok(car.y > 1.0 * metres && car.y < 1.4 * metres, 'came out on the far leg, y = ' + (-car.y / metres).toFixed(2))
  assert.ok(gained > 40, 'skipped the hairpin (' + gained.toFixed(0) + ' samples)')
  assert.equal(session.skipped.count, 0, 'intentional shortcut does not trigger recovery')
})

test('cutting back over the line does not count a lap', () => {
  const session = garageSession(track)
  drive(session, 3, () => ({ ...idle, gas: true }))
  drive(session, 6, () => ({ ...idle, brake: true }))
  drive(session, 4, () => ({ ...idle, gas: true }))
  assert.equal(session.state.laps, 0)
})

test('boosting over the mower jumps further and still lands safely', () => {
  const world = garageWorld(track)
  const car = garageCar(world, -1.6 * metres, 2.35 * metres, 0)
  car.vx = 300
  let landed
  for (let step = 0; step < 480 && landed === undefined; step++) {
    stepGarageCar(world, car, { ...idle, boost: true })
    assert.notEqual(car.phase, 'crashed', 'crashed at x = ' + (car.x / metres).toFixed(2) + ' m')
    if (car.phase === 'landed' && car.x > .4 * metres) landed = car.x / metres - .36
  }
  assert.ok(landed > .73, 'lands past where full throttle does, ' + landed?.toFixed(2) + ' m')
  assert.ok(car.charge < 1, 'and uses boost')
})

// How far the worst tyre is from what is under it, with the car drawn as it stands.
function worstTyre(world, car) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  return Math.max(...wheels.map(([along, across]) => {
    const under = world.support(car.x + along * cos - across * sin, car.y + along * sin + across * cos, car.z, 14)
    return under ? Math.abs(car.z + car.lift + along * Math.sin(car.pitch) - across * Math.sin(car.roll) - under.height) : Infinity
  }))
}

test('a car is put back on all four tyres, wherever it was, and can drive off', () => {
  for (const crowded of [false, true]) {
    const field = garageScene(track), { course, world } = field
    let planks = 0
    for (let sample = 0; sample < course.n; sample += 3) {
      const p = course.pose(sample)
      // `crowded`: another car stands where this one would go, so the next place back has to do.
      const driver = garageSession(track, field, p, other => crowded && Math.hypot(other.x - p.x, other.y - p.y) < 44)
      const { state, tick: move, recover } = driver, { car } = state
      recover()
      const where = `at ${Math.round(state.sample)}${crowded ? ', crowded' : ''}`
      assert.equal(state.recoveries, 1, `put back ${where}`)
      assert.ok(worstTyre(world, car) < 1.5, `tyres on the ground ${where}`)
      assert.ok(Math.abs(car.roll) < .1, `not on its side ${where}`)
      if (world.support(car.x, car.y, car.z).kind === 'plank') planks++
      const { x, y } = car
      for (let step = 0; step < 90; step++) move({ ...idle, gas: true })
      assert.ok(Math.hypot(car.x - x, car.y - y) > 8 && car.phase !== 'crashed', `drives off ${where}`)
    }
    assert.ok(planks > 10, 'on the planks too')
  }
})

test('a car wedged between two things can reverse out again', () => {
  const world = garageWorld(track)
  // Beside the bucket and the cable reel, the flat box and the reel, the flat box and the jerry can.
  for (const [x, y] of [[-1638, -402], [-1508, -279], [-1693, 46]]) {
    let wedged = 0
    for (let heading = 0; heading < 2 * Math.PI; heading += .13) for (const steering of [-.4, 0, .4]) {
      const car = garageCar(world, x - Math.cos(heading) * 90, y - Math.sin(heading) * 90, heading)
      const body = carBody(car)
      const move = controls => stepGarageCar(world, car, controls)
      if (world.solidsNear(car.x, car.y).some(thing => boxOverlap(body, thing))) continue
      for (let step = 0; step < 150; step++) move({ ...idle, gas: true, steering })
      if (Math.hypot(car.x - x, car.y - y) > 40) continue
      wedged++
      const start = { ...car }
      let out = 0
      for (const [gas, turn] of [[false, 0], [false, 1], [false, -1], [true, 0], [true, 1], [true, -1]]) {
        Object.assign(car, start)
        for (let step = 0; step < 360; step++) move({ ...idle, gas, brake: !gas, steering: turn })
        out = Math.max(out, Math.hypot(car.x - start.x, car.y - start.y))
      }
      assert.ok(out > 45, `held at ${x}, ${y} from heading ${heading.toFixed(2)}`)
    }
    assert.ok(wedged > 10, 'cars do get in there')
  }
})

test('recovering keeps the boost charge and ends a slide', () => {
  const session = garageSession(track)
  drive(session, 2, () => ({ ...idle, boost: true }))
  const { car } = session.state
  const { charge } = car
  assert.ok(charge < .5, 'boost was used, ' + charge)
  Object.assign(car, { slide: 1, rearSlip: 1 })
  session.recover()
  assert.equal(session.state.recoveries, 1)
  assert.equal(car.charge, charge)
  assert.equal(car.slide, 0)
  assert.equal(car.rearSlip, 0)
})

test('tyres pick up spilt paint, print its colour and run dry', () => {
  const world = garageWorld(track)
  const spills = track.surfaces.filter(s => s.kind === 'spill')
  assert.equal(new Set(spills.map(s => s.paint.join())).size, 3, 'green, white and orange')
  const [x, y] = [.1 * metres, -2.62 * metres]
  const orange = world.support(x, y, .63 * metres).paint
  assert.ok(orange[0] > .5 && orange[0] > 2 * orange[1] && orange[1] > 2 * orange[2], 'the last puddle is orange')

  const roll = paintedTyres((px, py) => ({ height: 0, gx: 0, gy: 0, kind: 'floor', grip: 1, noRecover: false,
    paint: px > 0 && px < 60 ? orange : undefined }))
  const prints = []
  for (let px = -100; px < 3000; px += 4) {
    const made = roll({ x: px, y: 0, z: 0, heading: 0, phase: 'surface' })
    if (px < -15) assert.equal(made.length, 0, 'clean tyres print nothing')
    prints.push(...made)
  }
  assert.ok(prints.length > 100)
  assert.ok(prints.every(p => p.paint === orange))
  const reach = Math.max(...prints.map(p => p.to[0].x))
  assert.ok(reach > 800 && reach < 2500, 'wears off after a while, ' + reach.toFixed(0))
  assert.ok(prints.at(-1).after < .1)
})

test('tyres leave no paint in the air, and a recovered car has clean ones', () => {
  const wet = { height: 0, gx: 0, gy: 0, kind: 'spill', grip: .3, noRecover: false, paint: [1, 0, 0] }
  const roll = paintedTyres(px => px < 60 ? wet : { ...wet, paint: undefined })
  const at = (x, phase = 'surface') => roll({ x, y: 0, z: phase === 'jump' ? 30 : 0, heading: 0, phase })
  for (let x = 0; x < 150; x += 5) at(x)
  for (let x = 150; x < 300; x += 5) assert.equal(at(x, 'jump').length, 0)
  let after = 0
  for (let x = 300; x < 400; x += 5) after += at(x).length
  assert.ok(after > 0, 'still painted after landing')
  at(400, 'crashed')
  for (let x = 500; x < 600; x += 5) assert.equal(at(x).length, 0)
})

test('the baked shadow turns with the car', () => {
  // One is baked every 10 degrees; what is shown runs smoothly from each to the next, all the way round.
  const nearest = heading => { const { first, second, mix } = shadowTurn(heading); return mix < .5 ? first : second }
  assert.equal(nearest(0), 0)
  assert.equal(nearest(Math.PI / 2), 9)
  assert.equal(nearest(Math.PI), 18)
  assert.equal(nearest(-Math.PI / 2), 27)
  assert.equal(nearest(-.01), 0)
  assert.equal(nearest(2 * Math.PI - .01), 0)
  assert.equal(nearest(4 * Math.PI + Math.PI / 18), 1)
  const { first, second, mix } = shadowTurn(-Math.PI / 36)
  assert.deepEqual([first, second], [35, 0])
  assert.ok(Math.abs(mix - .5) < 1e-9)
})

test('a car knows how bright the ground under it is', () => {
  // Four columns by two rows of floor, and as many again for the bench. One corner of the floor is lit, and all of the bench.
  const width = 4, height = 4, pixels = new Uint8Array(width * height * 4)
  pixels.set([128, 128, 128, 255], 0)
  for (let i = width * 2; i < width * 4; i++) pixels.set([200, 200, 200, 255], i * 4)
  const light = groundLight(pixels, width, height, metres)
  const at = (x, y, z = 0) => brightness(light(x * metres, y * metres, z * metres))
  const [left, back] = [-groundMap.width / 2, -groundMap.depth / 2]
  assert.ok(at(left, back) > .3, 'the lit corner is the one by the back wall and the door')
  assert.ok(at(-left, back) < .01 && at(left, -back) < .01, 'the others are dark')
  assert.ok(at(-left, -back, .62) > at(left, back), 'on the bench it reads the upper map')
  assert.ok(at(left * .5, back) < at(left, back) && at(left * .5, back) > 0, 'it runs smoothly from one to the next')
  // The sun: full where the floor is as bright as usual, next to nothing in deep shade.
  assert.equal(sunReaching(1, 1), 1)
  assert.ok(sunReaching(.3, 1) <= .1 && sunReaching(.7, 1) > .3 && sunReaching(.7, 1) < .7)
})

test('every car has a picture to stand in the garage', async () => {
  const list = await readFile(new URL('../src/garage/cars.ts', import.meta.url), 'utf8')
  const ids = [...list.matchAll(/\{ id: '(\w+)', name: '[^']+', kind: '[^']+'/g)].map(match => match[1])
  assert.equal(ids.length, (await import('../src/car-bounds.ts')).carCount)
  const order = [...list.match(/const order = \[(.*)\]/)[1].matchAll(/'(\w+)'/g)].map(match => match[1])
  assert.deepEqual([...order].sort(), [...ids].sort(), 'drivers are shown every car once')
  for (const id of ['table', ...ids]) {
    const file = await readFile(new URL(`../src/assets/showroom/${id}.webp`, import.meta.url))
    assert.equal(file.toString('latin1', 8, 12), 'WEBP', id)
    assert.ok(file.length < 250_000, id + ' is small enough for a phone')
  }
})

test('every car on offer fits the footprint the game drives and collides with', async () => {
  const { carCount } = await import('../src/car-bounds.ts')
  const list = await readFile(new URL('../src/garage/cars.ts', import.meta.url), 'utf8')
  const models = [...list.matchAll(/garage\/([\w-]+\.glb)/g)].map(match => match[1])
  assert.equal(models.length, carCount, 'rooms and profiles accept every car in the list, and no more')
  for (const model of models) {
    const file = await readFile(new URL('../src/assets/garage/' + model, import.meta.url))
    const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString())
    assert.ok(gltf.materials.some(material => material.name === 'Paint'), model + ' can be painted')
    assert.ok(gltf.nodes.every(node => !node.translation && !node.rotation && !node.scale), model + ' is exported in place')
    // Every piece is drawn on its own, so a car has one for each material.
    const pieces = gltf.meshes.reduce((sum, mesh) => sum + mesh.primitives.length, 0)
    assert.ok(pieces <= 18, `${model} is drawn in ${pieces} pieces`)
    const boxes = gltf.meshes.flatMap(mesh => mesh.primitives.map(part => gltf.accessors[part.attributes.POSITION]))
    // 1 m = 10 units: a 38 x 20 unit car, tyres on the floor.
    const least = [0, 1, 2].map(k => Math.min(...boxes.map(box => box.min[k])) * 10)
    const most = [0, 1, 2].map(k => Math.max(...boxes.map(box => box.max[k])) * 10)
    assert.ok(least[0] >= -19.1 && most[0] <= 19.1, model + ' is no longer than 38 units')
    assert.ok(least[2] >= -10.1 && most[2] <= 10.1, model + ' is no wider than 20 units')
    assert.ok(Math.abs(least[1]) < .1, model + ' stands on its tyres')
  }
})

test('the lines our shaders replace are still in the engine', async () => {
  const { engineLines } = await import('../src/garage/car-colour.ts')
  const { lightLevels, lightTop, roomLines } = await import('../src/garage/room-light.ts')
  const { floorLines } = await import('../src/garage/floor-look.ts')
  const { sunLines } = await import('../src/garage/ground-light.ts')
  const chunks = new URL('../node_modules/playcanvas/build/playcanvas/src/scene/shader-lib/glsl/chunks/', import.meta.url)
  const files = { composePS: 'render-pass/frag/compose/compose.js', lightmapPS: 'standard/frag/lightmap.js', reflectionEnvPS: 'lit/frag/reflectionEnv.js',
    diffusePS: 'standard/frag/diffuse.js', normalMapPS: 'standard/frag/normalMap.js', glossPS: 'standard/frag/gloss.js',
    lightDiffuseLambertPS: 'lit/frag/lightDiffuseLambert.js', lightSpecularGGXPS: 'lit/frag/lightSpecularGGX.js' }
  assert.deepEqual([lightLevels, lightTop], [track.lightmap.levels, track.lightmap.top], 'the shader reads the light the way it was written')
  for (const { chunk, from } of [...engineLines, ...roomLines, ...floorLines, ...sunLines]) {
    const text = await readFile(new URL(files[chunk], chunks), 'utf8')
    assert.equal(text.split(from).length, 2, chunk + ' still has: ' + from)
  }
})

test('the game reports what the car runs into, and how hard', () => {
  const world = garageWorld(track)
  const car = garageCar(world, 1.55 * metres, -2.7 * metres, -Math.PI / 2, .62 * metres)
  for (let i = 0; i < 240 && !world.hits.length; i++) stepGarageCar(world, car, { ...idle, gas: true })
  assert.ok(world.hits[0]?.name.startsWith('Collide.PaintTins.tin.3'), world.hits[0]?.name)
  assert.ok(world.hits[0].speed > 40)
})

test('a car that falls too far bounces, goes over and fades before it is put back', () => {
  const session = garageSession(track)
  const { car } = session.state
  Object.assign(car, garageCar(session.world, .6 * metres, -2.4 * metres, Math.PI / 2, .62 * metres), { vy: 260 })
  let bounced = 0, faded = 1, seconds = 0, wreck, flat
  for (let i = 0; i < 120 * 6 && !session.state.recoveries; i++) {
    session.tick({ ...idle, gas: true })
    if (car.phase !== 'crashed' || !car.wreck) continue
    seconds += 1 / 120
    wreck = car.wreck
    bounced = Math.max(bounced, car.z)
    faded = wreck.fade
    if (faded === 1) flat = Math.abs(Math.sin(wreck.angle)) + Math.abs(car.pitch) + Math.abs(car.roll)
  }
  assert.equal(session.state.recoveries, 1)
  assert.ok(bounced > 8 && bounced < 60, 'bounced ' + bounced)
  assert.equal(wreck.kind, 'nose', 'driven straight off, it goes end over end')
  assert.ok(flat < .02, 'came to rest flat, on its roof or its wheels')
  assert.ok(faded < .05, 'faded away')
  assert.ok(seconds > 1.5 && seconds < 2.9, seconds)
  assert.equal(car.phase, 'surface')
  assert.equal(car.wreck, undefined)
  assert.equal(car.roll, 0)
})

test('how a car goes over follows its speed, its turn and how hard it came down', () => {
  const at = (speed, turn, impact, more) => planTumble({ x: 3, y: 4, heading: .7, vx: speed * Math.cos(.7), vy: speed * Math.sin(.7), turn, ...more }, impact)
  const way = tumble => Math.atan2(Math.sin(tumble.towards - .7), Math.cos(tumble.towards - .7))
  assert.equal(at(260, 0, 900).kind, 'nose')
  assert.ok(Math.abs(way(at(260, 0, 900))) < .2, 'straight on')
  assert.ok(Math.abs(way(at(-260, 0, 900))) > 2.9, 'and tail first in reverse')
  assert.equal(at(220, .8, 700).kind, 'shoulder')
  assert.equal(at(380, .8, 900).kind, 'corkscrew')
  assert.equal(at(100, 2.2, 900).kind, 'barrel')
  assert.equal(at(110, 0, 480).kind, 'tip')
  assert.equal(at(110, 0, 480).halves, 0, 'a small fall leaves it on its wheels')
  for (const turn of [-2.2, -.8, .8, 2.2]) for (const speed of [80, 200, 380]) {
    assert.equal(Math.sign(way(at(speed, turn, 900))), Math.sign(turn), 'over towards the turn')
    assert.ok(Math.sign(at(speed, turn, 900).spin) !== -Math.sign(turn), 'and spinning the same way')
  }
  const slidOff = planTumble({ x: 3, y: 4, heading: 0, vx: 30, vy: -200, turn: 0 }, 900)
  assert.equal(slidOff.kind, 'barrel')
  assert.ok(Math.sin(slidOff.towards) < -.99, 'over the side it slid off')
  const counts = [60, 160, 260, 360, 460].map(speed => at(speed, 0, 900).halves)
  assert.deepEqual(counts, [...counts].sort((a, b) => a - b), 'faster is more')
  assert.ok(counts.at(-1) - counts[0] >= 2, counts.join())
  assert.ok(at(260, 0, 1100).halves > at(260, 0, 500).halves, 'and so is harder')
  const ends = new Set(Array.from({ length: 40 }, (_, x) => at(260, 0, 900, { x }).halves % 2))
  assert.equal(ends.size, 2, 'sometimes on its roof, sometimes on its wheels')
})

test('no tumble sinks the car into the ground, and each ends flat', () => {
  const kinds = new Set()
  for (const impact of [300, 600, 1000]) for (const speed of [0, 200, 450]) for (const turn of [-2, -.7, 0, .7, 2]) {
    const start = { x: speed, y: turn, heading: 1, vx: speed * Math.cos(1), vy: speed * Math.sin(1), turn }
    const plan = planTumble(start, impact)
    kinds.add(plan.kind)
    for (let clock = 0; clock <= plan.seconds + .01; clock += 1 / 120) {
      const { angle, spun, left } = tumbleAt(plan, clock), pose = { heading: 1 + spun, pitch: -1 * left, roll: .5 * left }
      const lift = restingLift(pose, plan.towards, angle)
      const heights = [-19, 19].flatMap(along => [-10, 10].flatMap(across => [0, 11].map(up => lift + heightOf(pose, plan.towards, angle, along, across, up))))
      assert.ok(Math.min(...heights) > -.01 && Math.min(...heights) < .01, 'rests on its lowest corner')
      if (clock >= plan.seconds) assert.ok(Math.abs(Math.sin(angle)) < .001 && lift < 11.1)
    }
  }
  assert.deepEqual([...kinds].sort(), ['barrel', 'corkscrew', 'nose', 'shoulder', 'tip'])
})

test('paint only slows a car a little; an oil slick takes its grip and speed', () => {
  const world = garageWorld(track)
  // Half a second over each at 300, on the gas and steering hard: speed kept, and how far the car managed to turn its path.
  const over = kind => {
    const real = world.support
    const car = garageCar(world, track.start.x, track.start.y, track.start.heading)
    const { grip } = kind ? track.surfaces.find(s => s.kind === kind) : { grip: 1 }
    world.support = (...at) => { const s = real(...at); return s && kind ? { ...s, kind, grip } : s }
    car.vx = Math.cos(car.heading) * 300
    car.vy = Math.sin(car.heading) * 300
    const from = Math.atan2(car.vy, car.vx)
    for (let i = 0; i < 30; i++) stepGarageCar(world, car, { ...idle, gas: true, steering: .6 })
    world.support = real
    return { speed: Math.hypot(car.vx, car.vy), turned: Math.abs(Math.atan2(car.vy, car.vx) - from) }
  }
  const dry = over(), paint = over('spill'), oil = over('oil')
  assert.ok(paint.speed < dry.speed && paint.speed > .85 * dry.speed, `paint ${paint.speed} of ${dry.speed}`)
  assert.ok(oil.speed < paint.speed - 10, `oil ${oil.speed}, paint ${paint.speed}`)
  assert.ok(paint.turned > .7 * dry.turned && oil.turned < .35 * dry.turned, `${dry.turned} ${paint.turned} ${oil.turned}`)
})

test('the oil slicks lie in the slalom, with room to steer round them', () => {
  const session = garageSession(track)
  const slicks = track.surfaces.filter(s => s.kind === 'oil').flatMap(s => s.tris)
  assert.ok(slicks.length)
  for (let sample = 200; sample < 275; sample++) {
    const p = session.course.pose(sample), cos = Math.cos(p.heading), sin = Math.sin(p.heading)
    let clear = 0
    for (let side = -80; side <= 80; side++) {
      const x = p.x - sin * side, y = p.y + cos * side
      const blocked = session.world.solids.some(o => boxOverlap({ x, y, z0: 2, z1: 12, halfX: .5, halfY: .5, cos: 1, sin: 0 }, o))
      clear = blocked || session.world.support(x, y, 0).kind === 'oil' ? 0 : clear + 1
      if (clear > 30) break
    }
    assert.ok(clear > 30, 'no way past at sample ' + sample)
  }
})

test('bumps knock and flat ground is silent', () => {
  const session = garageSession(track)
  const bumps = []
  let quiet = 0
  for (let i = 0; i < 120 * 70 && session.state.laps < 1; i++) {
    session.tick(autopilot(session))
    const hard = session.world.hits.filter(h => h.name === 'Bump' && h.speed > 30)
    if (hard.length) bumps.push(i / 120)
    else quiet++
    session.world.hits.length = 0
  }
  const apart = bumps.filter((t, i) => !i || t - bumps[i - 1] > .3)
  assert.ok(apart.length >= 5 && apart.length < 60, apart.length + ' bumps in a lap')
  assert.ok(quiet > 20 * bumps.length, 'a knock now and then, not a rattle')
})

test('room driver completes the Garage Shed course with the shared simulation', () => {
  const race = garageRace()
  const driver = race.join(0)
  const { course } = garageSession(track)
  let sample = 0
  for (let i = 0; i < 120 * 120; i++) {
    const { car } = driver
    sample = course.locate(car.x, car.y, car.z, sample).sample
    const controls = autopilot({ state: { car, sample }, course })
    const finish = race.step([{ slot: 0, controls }])[0]
    if (finish) {
      assert.equal(driver.laps, 1)
      assert.ok(finish.fraction >= 0 && finish.fraction <= 1)
      return
    }
  }
  assert.fail('Room car did not finish at sample ' + sample)
})

// Carry a car along the centreline by hand, forwards or back, and let the course judge it.
function carried() {
  const { world, course } = garageScene(track)
  const race = garageRace(), { car } = race.join(0), driver = race.driver(0)
  const to = (from, end, by, wide = 0) => {
    for (let ahead = from; by > 0 ? ahead <= end : ahead >= end; ahead += by) {
      const { x: onX, y: onY, z, heading } = course.pose((course.finishSample + ahead + course.n) % course.n)
      const x = onX - Math.sin(heading) * wide, y = onY + Math.cos(heading) * wide
      Object.assign(car, garageCar(world, x, y, heading, z), { wreck: undefined })
      if (Math.abs(car.z - z) > 5) Object.assign(car, { z, phase: 'jump' })   // held up where the course jumps
      race.step([{ slot: 0, controls: idle }])
    }
  }
  return { driver, to, course, n: course.n }
}

test('reversing over the finish line and crossing it again is harmless', () => {
  const { driver, to, n } = carried()
  to(-4, n + 4, 1)
  assert.equal(driver.laps, 1)
  to(4, -4, -1)
  to(-4, 4, 1)
  assert.equal(driver.laps, 1, 'no second lap for it')
  assert.equal(driver.missed, undefined)
  to(5, n + 4, 1)
  assert.equal(driver.laps, 2, 'the next clean lap counts')
})

test('a checkpoint missed on the first lap is pointed out, but not to a car leaving the grid', () => {
  const { driver, to, course, n } = carried()
  to(-4, 4, 1)
  assert.equal(driver.missed, undefined)
  const skipped = course.ahead(course.gates[2].sample)
  to(5, skipped - 2, 1)
  to(skipped + 3, skipped + 3, 1, -150)   // wide of the road, and past the checkpoint in one go, as when cutting across
  to(skipped + 4, n + 4, 1)
  assert.equal(driver.laps, 0)
  assert.equal(driver.missed, course.gates[2].label)
})

test('a room transmits the flipping car through fade-out and clears the flip on recovery', () => {
  const race = garageRace()
  const driver = race.join(0)
  const other = race.join(1)
  const { world } = garageScene(track)
  Object.assign(driver.car, garageCar(world, .6 * metres, -2.4 * metres, Math.PI / 2, .62 * metres), { vy: 260 })
  const inputs = [0, 1].map(slot => ({ slot, controls: idle }))
  let turned = false, fading = false
  for (let i = 0; i < 720 && !driver.recovery; i++) {
    race.step(inputs)
    if (!driver.car.wreck) continue
    const snapshot = { time: i, round: 1, players: [], garage: race.garageState(), deskProps: [],
      race: { mode: 'laps', phase: 'racing', setup: { mode: 'laps', track: 'garage', revision: 0, ready: [] },
        order: [], countdown: 0, interrupted: false } }
    const { garage } = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(snapshot))))
    const { towards, angle, fade } = driver.car.wreck
    assert.deepEqual(garage.flips[0], [towards, angle])
    assert.equal(garage.flips[1], undefined)
    assert.equal(garage.fade[0], fade)
    assert.equal(garage.lift[0], driver.car.lift)
    turned ||= Math.cos(angle) < -.95
    fading ||= fade < .1
  }
  assert.ok(turned && fading)
  assert.equal(driver.recovery, 1)
  assert.equal(other.recovery, 0)
  assert.equal(race.garageState().flips, undefined)
  assert.equal(race.garageState().fade[0], 1)
})

test('automatic recovery returns a fallen driver to a supported plank checkpoint', () => {
  const scene = garageScene(track)
  const { course, world } = scene
  let returnedToPlank = 0
  for (let sample = 0; sample < course.n; sample++) {
    const p = course.pose(sample)
    if (world.support(p.x, p.y, p.z, 3)?.kind !== 'plank') continue
    const { state, tick } = garageSession(track, scene, p)
    const { car } = state
    // Keep the plank checkpoint and drive the car off the workbench.
    Object.assign(car, garageCar(world, .6 * metres, -2.4 * metres, Math.PI / 2, .62 * metres), { vy: 260 })
    for (let i = 0; i < 720 && !state.recoveries; i++) tick({ ...idle, gas: true })
    assert.equal(state.recoveries, 1)
    assert.ok(worstTyre(world, car) < 1.5)
    assert.ok(Math.abs(car.roll) < .1)
    if (world.support(car.x, car.y, car.z)?.kind === 'plank') returnedToPlank++
    const { x, y } = car
    for (let i = 0; i < 90; i++) tick({ ...idle, gas: true })
    assert.ok(Math.hypot(car.x - x, car.y - y) > 8 && car.phase !== 'crashed')
  }
  assert.ok(returnedToPlank > 10)
})

// --------------------------------------------------------- the home gym

const steerTo = (car, heading) => Math.max(-1, Math.min(1, 3 * Math.atan2(Math.sin(heading - car.heading), Math.cos(heading - car.heading))))
const beltCar = (world, along, across, turn = 0, speed = 0) => {
  const { x, y, z, heading, length } = belts, cos = Math.cos(heading), sin = Math.sin(heading)
  const car = garageCar(world, x + along * cos - across * sin, y + along * sin + across * cos, heading + turn, z * (1 - along / length) + 3)
  return Object.assign(car, { vx: speed * Math.cos(car.heading), vy: speed * Math.sin(car.heading) })
}

test('the treadmill: flat out gets through, boost is quicker, half speed is carried back', () => {
  const cross = (hold, boost = false) => {
    const world = garageWorld(track), car = beltCar(world, 30, 0, 0, hold)
    for (let i = 0; i < 120 * 12; i++) {
      stepGarageCar(world, car, { ...idle, gas: Math.hypot(car.vx, car.vy) < hold, boost, steering: steerTo(car, belts.heading) })
      if (onBelt(car)[0] > belts.length) return i / 120
    }
    return Infinity
  }
  const gas = cross(1e3), boost = cross(1e3, true)
  assert.ok(gas > 3 && gas < 7, 'flat out takes ' + gas)
  assert.ok(boost < gas - 1, 'boost takes ' + boost)
  assert.equal(cross(beltSpeed * .7), Infinity, 'a slow car never reaches the end')
})

test('the treadmill never traps a car, wherever on it and whichever way round it starts', () => {
  for (let along = 26; along < belts.length - 5; along += 60) for (let across = -70; across <= 70; across += 35) for (let turn = 0; turn < 6.28; turn += .8) {
    const world = garageWorld(track), car = beltCar(world, along, across, turn)
    let i = 0
    for (; i < 120 * 22 && onBelt(car)[0] < belts.length; i++) {
      const back = Math.max(-.4, Math.min(.4, onBelt(car)[1] / 120))
      stepGarageCar(world, car, { ...idle, gas: true, steering: steerTo(car, belts.heading - back) })
      assert.ok(car.phase !== 'crashed' && Math.abs(onBelt(car)[1]) < 113, `came off the side from ${along}, ${across}, ${turn.toFixed(1)}`)
    }
    assert.ok(i < 120 * 22, `stuck on the belt from ${along}, ${across}, ${turn.toFixed(1)}`)
  }
})

test('the kettlebell knocks a car sideways, but leaves room to pass', () => {
  const { kettlebell } = track.gym
  assert.ok(kettlebellAt(kettlebell, 0).height > 0, 'it clears the floor')
  let hits = 0, clear = 0
  for (let k = 0; k < 16; k++) {
    const world = garageWorld(track), y = kettlebell.y
    const car = Object.assign(garageCar(world, .16 * metres, y + 170, -Math.PI / 2), { vy: -300 })
    world.gymClock = vacuumCycle * k / 16
    let wide = 0
    for (let i = 0; i < 150; i++) {
      stepGarageCar(world, car, { ...idle, gas: Math.hypot(car.vx, car.vy) < 300 })
      stepGym(world, [car])
      if (world.hits.some(h => h.name === 'Kettlebell')) wide = Math.max(wide, Math.abs(car.x - .16 * metres))
    }
    if (wide) hits++
    else clear++
    assert.notEqual(car.phase, 'crashed')
  }
  assert.ok(hits > 7 && clear > 2, `${hits} of 16 arrivals are hit`)
})

test('the jet shoves a car the harder the nearer its nozzle it is, and through the lane at full speed', () => {
  const { jet } = track.washer, nozzle = jet.x - jet.halfX
  const shoved = far => {
    const world = garageWorld(track), car = Object.assign(garageCar(world, nozzle + far * metres, jet.y - 70, Math.PI / 2), { vy: 435 })
    world.water.clock = .6
    for (let i = 0; i < 40; i++) {
      stepGarageCar(world, car, { ...idle, gas: true })
      stepWasher(world, [car])
    }
    return (car.x - nozzle) / metres - far
  }
  const near = shoved(.1), middle = shoved(.31), edge = shoved(.5)
  assert.ok(near > middle * 1.3 && middle > edge * 1.3, [near, middle, edge].map(v => v.toFixed(2)).join(', '))
  assert.ok(middle > .15, 'in the middle of the lane it moves ' + middle.toFixed(2) + ' m')
})

test('the kettlebell does not pin or trap a parked car', () => {
  const { kettlebell } = track.gym
  // From one end of its swing to the weight plates at the other.
  for (let off = -140; off <= 60; off += 20) {
    const world = garageWorld(track), car = garageCar(world, kettlebell.x + off, kettlebell.y, 0)
    for (let i = 0; i < 120 * 10; i++) {
      stepGarageCar(world, car, idle)
      stepGym(world, [car])
    }
    const from = { x: car.x, y: car.y }
    let far = 0
    for (let i = 0; i < 120 * 4; i++) {
      stepGarageCar(world, car, { ...idle, gas: i < 240, brake: i >= 240, steering: .5 })
      stepGym(world, [car])
      far = Math.max(far, Math.hypot(car.x - from.x, car.y - from.y))
    }
    assert.ok(far > 40, 'stuck at ' + off)
  }
})

test('the vacuum warns, then pulls a car wide, and lets it drive away', () => {
  const { vacuum } = track.gym, [mx, my] = vacuum.mouth
  const starts = Array.from({ length: 640 }, (_, i) => vacuumAt(i / 100)).findIndex(v => v.pull > 0)
  assert.ok(vacuumAt(starts / 100 - .5).warning && !vacuumAt(starts / 100 - .5).pull, 'the lamp flashes first')
  const pass = clock => {
    const world = garageWorld(track), car = Object.assign(garageCar(world, mx - 170, my + 110, 0), { vx: 260 })
    world.gymClock = clock
    for (let i = 0; i < 100; i++) {
      stepGarageCar(world, car, { ...idle, gas: Math.hypot(car.vx, car.vy) < 260 })
      stepGym(world, [car])
    }
    return my + 110 - car.y
  }
  assert.ok(Math.abs(pass(.5)) < 1, 'nothing while it is off')
  assert.ok(pass(4.2) > 20, 'pulled ' + pass(4.2))
  for (const heading of [0, 1.57, 3.14]) {
    const world = garageWorld(track), car = garageCar(world, mx, my + 45, heading)
    world.gymClock = 4.2
    for (let i = 0; i < 360; i++) {
      stepGarageCar(world, car, { ...idle, gas: true })
      stepGym(world, [car])
    }
    assert.ok(Math.hypot(car.x - mx, car.y - my) > 120, 'held at heading ' + heading)
  }
})

test('the weight jump: fast clears the plates, slow bumps over them and carries on', () => {
  const foot = [.782 * metres, -.889 * metres], top = [.822 * metres, -.551 * metres]
  const heading = Math.atan2(top[1] - foot[1], top[0] - foot[0])
  const jump = speed => {
    const world = garageWorld(track)
    const car = garageCar(world, foot[0] - 30 * Math.cos(heading), foot[1] - 30 * Math.sin(heading), heading)
    Object.assign(car, { vx: speed * Math.cos(heading), vy: speed * Math.sin(heading) })
    let slowest = Infinity
    for (let i = 0; i < 480; i++) {
      stepGarageCar(world, car, { ...idle, gas: true, steering: steerTo(car, heading) })
      if (car.phase === 'landed') slowest = Math.min(slowest, Math.hypot(car.vx, car.vy))
      if ((car.x - top[0]) * Math.cos(heading) + (car.y - top[1]) * Math.sin(heading) > 210) return { seconds: i / 120, slowest }
    }
    assert.fail('stuck in the plates at ' + speed)
  }
  assert.ok(jump(435).slowest > 350, 'flat out loses nothing')
  assert.ok(jump(250).slowest < 250, 'a slow car loses speed among the plates')
  assert.ok(jump(100).seconds < 3, 'but only a moment')
})

test('the robot vacuum goes round for ever, and always leaves a car room beside it', () => {
  const { robot } = track.gym, world = garageWorld(track)
  const step = gymCycle / 512
  for (let k = 0, last = robotAt(robot, gymCycle - step); k < 512; k++) {
    const at = robotAt(robot, k * step)
    assert.ok(Math.hypot(at.x - last.x, at.y - last.y) < 230 * step, 'it never jumps, not even when the clock starts again')
    assert.ok(world.withinTrack(at.x, at.y))
    last = at
    // Nothing solid within a car's length, corner to corner, of its rim: so it cannot pin a car against anything.
    for (let w = 0; w < 6.28; w += .1) for (const out of [robot.radius + 15, robot.radius + 30, robot.radius + 45]) {
      const x = at.x + Math.cos(w) * out, y = at.y + Math.sin(w) * out
      const solid = world.solidsNear(x, y).find(s => s.z0 < 20 && boxOverlap({ ...carBody(garageCar(world, x, y, 0, 0)), halfX: .5, halfY: .5 }, s))
      assert.ok(!solid, `${solid?.name} is too close to its round at ${(x / metres).toFixed(2)}, ${(-y / metres).toFixed(2)}`)
    }
  }
})

test('the robot vacuum pushes a parked car aside, and a car that hits it can drive on', () => {
  const { robot } = track.gym
  for (let clock = 0; clock < gymCycle; clock += 1.6) for (const across of [-50, 0, 50]) {
    const world = garageWorld(track), ahead = robotAt(robot, (clock + 1.2) % gymCycle)
    const car = garageCar(world, ahead.x - Math.sin(ahead.heading) * across, ahead.y + Math.cos(ahead.heading) * across, clock)
    world.gymClock = clock
    let bumped = false
    for (let i = 0; i < 120 * 4; i++) {
      stepGarageCar(world, car, idle)
      stepGym(world, [car])
      bumped ||= world.hits.some(h => h.name === 'Robot')
      const now = robotAt(robot, world.gymClock)
      if (i > 60) assert.ok(Math.hypot(now.x - car.x, now.y - car.y) > robot.radius, 'a car is inside it')
      assert.ok(!world.solidsNear(car.x, car.y).some(s => boxOverlap(carBody(car), s)?.depth > 1), 'pushed into something')
    }
    assert.ok(bumped, 'missed the car at ' + clock)
    assert.equal(car.phase, 'surface')
  }
  // An autopilot that never looks out for it.
  let slowed = 0
  for (let k = 0; k < 16; k++) {
    const session = garageSession(track), p = session.course.pose(985), { car } = session.state
    Object.assign(car, garageCar(session.world, p.x, p.y, p.heading), { vx: 300 * Math.cos(p.heading), vy: 300 * Math.sin(p.heading) })
    session.state.sample = 985
    session.world.gymClock = gymCycle * k / 16
    let i = 0
    for (; i < 120 * 12 && session.state.sample < 1090; i++) session.tick(autopilot(session))
    assert.ok(i < 120 * 12, 'held up for good at ' + k)
    assert.equal(session.state.recoveries, 0)
    if (session.world.hits.some(h => h.name === 'Robot')) slowed++
  }
  assert.ok(slowed > 7 && slowed < 16, `${slowed} of 16 arrivals run into it`)
})

test('nobody is put back on the course, or restarted, where the robot vacuum goes', () => {
  const { robot } = track.gym, world = garageWorld(track)
  for (let clock = 0; clock < gymCycle; clock += .4) {
    const at = robotAt(robot, clock)
    for (let w = 0; w < 6.28; w += .5) {
      assert.ok(world.inZone(track.noRecover, at.x + Math.cos(w) * robot.radius, at.y + Math.sin(w) * robot.radius, 0))
    }
  }
})

test('no tape decides where the track is: driving wide on the floor is never off the course', () => {
  assert.equal(track.area, undefined)
  const session = garageSession(track), { car } = session.state, p = session.course.pose(0)
  for (let wide = -260; wide <= 260; wide += 20) {
    Object.assign(car, garageCar(session.world, p.x - Math.sin(p.heading) * wide, p.y + Math.cos(p.heading) * wide, p.heading))
    session.state.sample = 0
    session.tick(idle)
    if (car.z < 5) assert.ok(!session.state.lost, 'told off on open floor, ' + wide)
  }
})

test('solid objects close the ways across the gym that would skip part of the lap', () => {
  const world = garageWorld(track)
  // Each way: points to steer through, in metres as in Blender. Before the objects stood there, cars got through at these speeds.
  for (const [name, turned, way] of [
    ['between the mower and its grass bag', 90, [[.46, -1.14], [.43, -1.5], [.40, -1.83], [.41, -1.97], [.52, -2.14], [.8, -2.2], [1.56, -2.35]]],
    ['from the slalom into the gym', 180, [[1.98, 1.35], [1.4, 1.3], [.79, .99]]],
    ['past the block beside the jump', 180, [[1.35, .92], [1.06, .93], [.86, .95]]],
  ]) {
    for (const speed of [120, 180, 260, 435]) {
      const to = way.map(([x, y]) => [x * metres, -y * metres])
      const car = garageCar(world, ...to[0], turned * Math.PI / 180)
      let next = 1
      for (let i = 0; i < 120 * 15 && next < to.length && car.phase !== 'crashed'; i++) {
        const dx = to[next][0] - car.x, dy = to[next][1] - car.y
        if (Math.hypot(dx, dy) < 22) { next++; continue }
        const off = Math.atan2(dy, dx) - car.heading, turn = Math.atan2(Math.sin(off), Math.cos(off))
        const limit = speed * (Math.abs(turn) > .5 ? .45 : 1)
        stepGarageCar(world, car, { ...idle, gas: Math.hypot(car.vx, car.vy) < limit, left: turn < -.05, right: turn > .05 })
      }
      assert.ok(next < to.length, `${name}, at ${speed}`)
    }
  }
})

// Compare positions along the route, deliberately giving the rear car more gates.
function cameraFollows(ahead, behind = { ...courses.garage.pose(900), z: courses.garage.heightAt(900) }) {
  const camera = { ...behind, outsideTicks: [] }
  stepElimination(camera, [{ slot: 0, car: { phase: 'surface', z: 0, ...ahead }, nextGate: 0, laps: 0 },
    { slot: 1, car: { phase: 'surface', z: 0, ...behind }, nextGate: 7, laps: 1 }], courses.garage)
  return camera.leaderSlot === 0 ? 'ahead' : 'behind'
}

test('a Garage Elimination leader keeps the camera regardless of the tape or lap checkpoints', () => {
  const world = garageWorld(track)
  const beyond = ({ x, y, z = 0 }) => {
    const { sample, distance } = courses.garage.locate(x, y, z)
    return distance > courses.garage.widthAt(sample) + 76
  }
  // Find a real open floor point, instead of pinning a test to space that a later prop may cover.
  let wide
  for (let sample = 940; sample < 1050 && !wide; sample += 5) {
    const p = courses.garage.pose(sample)
    for (let off = -260; off <= 260; off += 10) {
      const x = p.x - Math.sin(p.heading) * off, y = p.y + Math.cos(p.heading) * off
      const car = garageCar(world, x, y, p.heading, 0)
      const projected = courses.garage.locate(x, y, 0).sample
      if (projected <= 900 || projected >= 1100 || !world.withinTrack(x, y) ||
          world.support(x, y, 0)?.kind !== 'floor' || !beyond(car) ||
          world.solidsNear(x, y).some(s => boxOverlap(carBody(car), s))) continue
      wide = { x, y }
      break
    }
  }
  assert.ok(wide, 'an open floor spot beyond the old road tolerance')
  assert.equal(cameraFollows(wide), 'ahead')
  assert.equal(cameraFollows({ ...wide, z: 30, phase: 'jump' }), 'ahead', 'jumping over that floor')
  assert.equal(cameraFollows(courses.garage.pose(975)), 'ahead', 'on the road')
  assert.equal(cameraFollows({ ...wide, z: 30, phase: 'fall' }), 'ahead', 'airborne on a drop')

  // Over the gym's jump, from one side of the ramp to the other.
  for (let off = 20; off <= 100; off += 20) {
    const { x, y, heading } = courses.garage.pose(932)
    const car = garageCar(world, x - Math.sin(heading) * off, y + Math.cos(heading) * off, heading)
    Object.assign(car, { vx: 435 * Math.cos(heading), vy: 435 * Math.sin(heading) })
    let high = 0
    for (let i = 0; i < 240; i++) {
      stepGarageCar(world, car, { ...idle, gas: true })
      if (car.phase !== 'jump') continue
      high = Math.max(high, car.z)
      assert.equal(cameraFollows(car), 'ahead', `jumping ${off} off the middle`)
    }
    assert.ok(high > 15, 'it jumped')
  }

  const outside = { x: -2235, y: -1744 }
  assert.ok(beyond(outside))
  assert.equal(cameraFollows(outside), 'ahead', 'on the floor far from the road')
  // Height distinguishes the bench from the floor below it; the markings do not restrict leadership.
  const bench = { x: -2044, y: -1199, z: 338 }
  assert.ok(world.withinTrack(bench.x, bench.y) && beyond(bench))
  assert.equal(cameraFollows(bench, { ...courses.garage.pose(620), z: courses.garage.heightAt(620) }), 'ahead', 'wide on the workbench')
})

test('a checkpoint counts right across the open floor, and not from another lane', () => {
  const { world, course } = garageScene(track)
  const floor = course.gates.filter(gate => course.pose(gate.sample).z < 14)
  assert.ok(floor.length >= 5)
  let wider = 0
  for (const gate of floor) {
    const { heading } = course.pose(gate.sample)
    for (let wide = -260; wide <= 260; wide += 10) {
      const session = garageSession(track, { world, course, props: [] }), { car } = session.state
      const p = course.pose(gate.sample + .4)
      const spot = garageCar(world, p.x - Math.sin(heading) * wide, p.y + Math.cos(heading) * wide, heading)
      if (spot.z > 2) continue
      session.state.sample = gate.sample - .4
      session.state.nextGate = course.gates.indexOf(gate)
      Object.assign(car, spot)
      session.tick(idle)
      // Inside something solid it was pushed aside, so go by where it is now.
      if (Math.hypot(car.x - spot.x, car.y - spot.y) > 1) continue
      // The nearest road, wherever on the course: another lane passes close to some checkpoints.
      const here = Math.abs(course.locate(car.x, car.y, car.z).sample - gate.sample) < 3
      if (session.state.sample < gate.sample) continue
      const counted = session.state.nextGate > course.gates.indexOf(gate)
      if (Math.abs(wide) <= gate.halfWidth) assert.ok(counted, `${gate.label}, ${wide} off the middle`)
      else if (Math.abs(wide) > gate.halfWidth + 25) {
        assert.equal(counted, here, `${gate.label}, ${wide} off the middle, nearest road ${here}`)
        if (counted) wider++
      }
    }
  }
  assert.ok(wider > 20, 'spots wide of the road that count: ' + wider)
})

test('cutting across the floor to the road past a checkpoint does not collect it', () => {
  // Each of these drives reached the road beyond after a fraction of the way round to it.
  for (const [label, back, wide, turned, steering] of [['the slalom', 110, 0, 300, -.25], ['the bicycle', 120, -240, 180, 0], ['under the workbench', 110, -240, 120, 0]]) {
    const session = garageSession(track), { course, world, state } = session
    const gate = course.gates.findIndex(g => g.label === label)
    const from = course.gates[gate].sample - back, { x, y, heading } = course.pose(from)
    const angle = turned * Math.PI / 180
    Object.assign(state, { sample: from, nextGate: gate })
    Object.assign(state.car, garageCar(world, x - Math.sin(heading) * wide, y + Math.cos(heading) * wide, angle),
      { vx: 300 * Math.cos(angle), vy: 300 * Math.sin(angle) })
    let past = false
    for (let i = 0; i < 960 && state.car.phase !== 'crashed'; i++) {
      session.tick({ ...idle, gas: true, steering })
      past ||= state.sample > course.gates[gate].sample
    }
    assert.ok(past, label + ': it cut across')
    assert.equal(state.nextGate, gate, label)
  }
})

// Hold a car at places given in metres on the Blender plan, one tick at each, as a driver passing through them.
function placed(label, sample) {
  const session = garageSession(track), { course, state } = session
  const gate = course.gates.findIndex(g => g.label === label)
  Object.assign(state, { sample, nextGate: gate })
  const at = (x, y, z = 0, phase = 'surface') => {
    Object.assign(state.car, { x: x * metres, y: -y * metres, z, vx: 0, vy: 0, vz: 0, phase, wreck: undefined })
    session.tick(idle)
  }
  return { state, course, gate, at }
}

test('jumping off the mower over the next checkpoint collects it', () => {
  const { state, gate, at } = placed('past the handlebars', 76)
  for (let x = .5; x < 1.7; x += .02) at(x, -2.3, 200, 'jump')
  assert.equal(state.nextGate, gate + 1)
})

test('running wide beside a lane further on does not lose the slalom', () => {
  const { state, course, gate, at } = placed('the slalom', 190)
  const wide = { x: 2.3, y: -1.2 }, back = course.pose(196)
  let beside = false
  for (let i = 0; i < 12; i++) {
    at(wide.x, wide.y)
    beside ||= state.sample > course.gates[gate].sample
  }
  assert.ok(beside, 'it was taken to be on the lane further on')
  for (let i = 0; i <= 40; i++)
    at(wide.x + (back.x / metres - wide.x) * i / 40, wide.y + (-back.y / metres - wide.y) * i / 40)
  for (let sample = 196; sample < 245; sample += .5) {
    const { x, y } = course.pose(sample)
    at(x / metres, -y / metres)
  }
  assert.equal(state.nextGate, gate + 1)
})

test('a short fall off the side of the scooter is not off the course', () => {
  const { state, at } = placed('the scooter', 446)
  for (let i = 0; i < 12; i++) {
    at(1.51, -.02)
    assert.equal(state.lost, false)
  }
})

test('the car further round the road leads, all the way round and wherever it is on the open floor', () => {
  const { world, course } = garageScene(track), { n } = course
  const room = { players: new Map([0, 1].map(slot => [slot, { slot }])), round: 0, phase: 'practice',
    setup: { mode: 'elimination', track: 'garage', revision: 0, ready: [] } }
  startRace(room, 0, 'elimination')
  let tick = room.startTick, spots = 0
  const put = (slot, ahead, wide) => {
    const { x, y, z, heading } = course.pose((course.finishSample + ahead + n) % n)
    const spot = { x: x - Math.sin(heading) * wide, y: y + Math.cos(heading) * wide }
    const open = !wide || z < 2 && !world.solidsNear(spot.x, spot.y).some(s => boxOverlap(carBody(garageCar(world, spot.x, spot.y, heading, z)), s)) && Math.abs(course.locate(spot.x, spot.y, 0).sample - (course.finishSample + ahead) % n) < 4
    if (wide && open) spots++
    const { car } = room.desk.driver(slot)
    Object.assign(car, garageCar(world, open ? spot.x : x, open ? spot.y : y, heading, z), { wreck: undefined })
    if (Math.abs(car.z - z) > 5) Object.assign(car, { z, phase: 'jump' })
    return car
  }
  for (let ahead = -9; ahead < n - 3; ahead++) {
    // The front car is about 11 cm up the road, now and then out to one side.
    const front = put(0, ahead + 5, [0, 0, 130, 0, 0, -130, 0, 0, 180, 0, 0, -180][Math.floor(ahead / 4 + 12) % 12]), back = put(1, ahead, 0)
    const camera = Object.assign(room.elimination, { x: (front.x + back.x) / 2, y: (front.y + back.y) / 2, z: front.z, outsideTicks: [] })
    const { x, y } = camera
    stepRoom(room, tick++)
    assert.equal(room.phase, 'racing')
    assert.ok((camera.x - x) * (front.x - back.x) + (camera.y - y) * (front.y - back.y) > 0, `the camera follows the car behind, ${ahead} past the line`)
  }
  assert.equal(room.players.get(0).laps, 1, 'the front car started its next lap in the lead')
  assert.ok(spots > 40, 'spots wide of the road: ' + spots)
})

test('stopping does not stop the hazards in a race, and a car beside one is hit in a room as it is solo', () => {
  const { kettlebell, vacuum, robot } = track.gym
  const spots = { kettlebell: [kettlebell.x, kettlebell.y], vacuum: [vacuum.mouth[0] - 150, vacuum.mouth[1] + 60], robot: robot.path[4] }
  for (const [name, [x, y]] of Object.entries(spots)) {
    const solo = garageSession(track)
    Object.assign(solo.state.car, garageCar(solo.world, x, y, 0))
    for (const racing of [true, false]) {
      const race = garageRace(), { car } = race.join(0), other = race.join(1).car
      Object.assign(car, garageCar(garageWorld(track), x, y, 0))
      const parked = { ...other }
      assert.ok(race.moving, name + ' keeps an idle room awake')
      for (let i = 0; i < 960; i++) {
        race.step([0, 1].map(slot => ({ slot, controls: idle })), true, racing)
        if (racing) solo.tick(idle)
      }
      const moved = Math.hypot(car.x - x, car.y - y)
      assert.ok(moved > 20, `${name} moved a parked car ${moved.toFixed(0)}, racing ${racing}`)
      assert.ok(Math.hypot(other.x - parked.x, other.y - parked.y) < 1)
      if (!racing) continue
      assert.ok(Math.abs(race.garageState().gym - 8) < .01, 'the clock ran throughout')
      assert.ok(Math.hypot(car.x - solo.state.car.x, car.y - solo.state.car.y) < .01, name + ' as in solo')
    }
  }
  // Everyone stopped on the grid, far from the gym.
  for (const racing of [true, false]) {
    const race = garageRace()
    race.join(0)
    for (let i = 0; i < 480; i++) race.step([{ slot: 0, controls: idle }], true, racing)
    assert.ok(Math.abs(race.garageState().gym - (racing ? 4 : 0)) < .01)
    assert.ok(!race.moving)
  }
})

test('between two snapshots the gym clock starts again with its cycle, so the vacuum stays off', () => {
  assert.ok(Math.abs(between(3, 3.2, .5) - 3.1) < 1e-9)
  assert.equal(between(5, 5, .7), 5, 'a clock that waits')
  for (let progress = 0; progress <= 1; progress += .05) {
    const clock = between(gymCycle - .02, .03, progress)
    assert.ok(clock >= 0 && clock < gymCycle, String(clock))
    const { pull, warning } = vacuumAt(clock)
    assert.ok(pull >= 0 && pull <= 1 && !warning)
    if (progress > .41) assert.equal(pull, 0, 'lamp and dust off after the cycle starts again')
  }
})

test('a room moves the gym for everyone, sends its clock, and goes quiet when all are parked', () => {
  const race = garageRace(), { car } = race.join(0)
  assert.equal(race.garageState().gym, 0)
  for (let i = 0; i < 240; i++) race.step([{ slot: 0, controls: { ...idle, gas: i < 120 } }])
  assert.ok(race.garageState().gym > .9, 'runs while someone drives')
  const settled = () => Math.hypot(car.vx, car.vy) < 1
  for (let i = 0; i < 1200 && !settled(); i++) race.step([{ slot: 0, controls: idle }])
  const { gym } = race.garageState()
  for (let i = 0; i < 60; i++) race.step([{ slot: 0, controls: idle }])
  assert.equal(race.garageState().gym, gym)
  assert.ok(!race.moving, 'an idle room rests')
  Object.assign(car, beltCar(garageWorld(track), 400, 0))
  race.step([{ slot: 0, controls: idle }])
  assert.ok(race.moving, 'but not while the belt carries a parked car')
})

test('a car is drawn moving evenly however many steps a picture covers', () => {
  const session = garageSession(track), drawn = inBetween(session), { car } = session.state
  const hops = { drawn: 0, steps: 0 }
  let carry = 0, last, lastStep
  for (let picture = 0; picture < 110; picture++) {
    // A phone's clock: whole milliseconds, and pictures that come a little early or late.
    const delta = [17, 16, 17, 20, 13, 17, 17, 14, 19][picture % 9] / 1000
    for (carry += delta; carry >= 1 / 120; carry -= 1 / 120) {
      drawn.note()
      session.tick({ ...idle, gas: true })
    }
    const shown = drawn.car(carry * 120), speed = Math.hypot(car.vx, car.vy)
    if (last && picture > 60) {
      hops.drawn = Math.max(hops.drawn, Math.abs(Math.hypot(shown.x - last.x, shown.y - last.y) - speed * delta))
      hops.steps = Math.max(hops.steps, Math.abs(Math.hypot(car.x - lastStep.x, car.y - lastStep.y) - speed * delta))
    }
    last = shown
    lastStep = { x: car.x, y: car.y }
  }
  assert.ok(car.phase === 'surface' && hops.steps > 2, `the steps alone hop: ${hops.steps}`)
  assert.ok(hops.drawn < .2, String(hops.drawn))
})

test('a car put back on the course is not drawn on its way there', () => {
  const session = garageSession(track), drawn = inBetween(session), { car } = session.state
  for (let i = 0; i < 240; i++) {
    drawn.note()
    session.tick({ ...idle, gas: true })
  }
  drawn.note()
  car.x += 300
  session.recover()
  const { x, y } = drawn.car(.5)
  assert.deepEqual([x, y], [car.x, car.y])
})
test('every car has an engine note of its own, that rises through the gears', async () => {
  const { engineLoop, gearFor, revsFor } = await import('../src/garage/engine-sound.ts')
  const source = await readFile(new URL('../src/garage/cars.ts', import.meta.url), 'utf8')
  const engines = [...source.matchAll(/engine: (\{.*?\}), model/g)].map(([, text]) => new Function('return ' + text)())
  assert.equal(engines.length, [...source.matchAll(/\{ id: '/g)].length)
  assert.equal(new Set(engines.map(e => JSON.stringify([e.cylinders, e.pipes]))).size, engines.length)
  for (const engine of engines) {
    const loop = engineLoop(engine, 44100)
    const power = Math.sqrt(loop.reduce((sum, v) => sum + v * v, 0) / loop.length)
    assert.ok(Math.abs(power - .2) < .01, 'all as loud as each other')
    // No click where the loop comes round.
    let step = 0
    for (let i = 1; i < loop.length; i++) step = Math.max(step, Math.abs(loop[i] - loop[i - 1]))
    assert.ok(Math.abs(loop[0] - loop.at(-1)) <= step)
    let gear = 0, changes = 0
    for (let speed = 0; speed < 540; speed += 5) {
      const next = gearFor(speed, gear)
      if (next !== gear) changes++
      gear = next
      const revs = revsFor(engine, speed, gear, true, false)
      assert.ok(revs >= engine.idle && revs <= engine.top)
    }
    assert.equal(changes, 3)
  }
})

test('tyres squeal in a slide and under hard braking, not when rolling or in the air', async () => {
  const { squeal } = await import('../src/garage/engine-sound.ts')
  const car = { vx: 350, vy: 0, heading: 0, phase: 'surface' }
  assert.equal(squeal(car, false), 0)
  assert.ok(squeal(car, true) > .3)
  assert.ok(squeal({ ...car, vy: 140 }, false) > .5)
  assert.equal(squeal({ ...car, vy: 140, phase: 'jump' }, true), 0)
})

test('everything a car can hit sounds like what it is made of', async () => {
  const { hitLevel, impact, materialOf, materials } = await import('../src/garage/impacts.ts')
  for (const [name, material] of [
    ['Collide.Tyre.left.0', 'rubber'], ['Collide.TyreStack.1', 'rubber'], ['Collide.Spare tyre.11.0', 'rubber'], ['Collide.Cone.2.foot', 'rubber'],
    ['Collide.PaintTins.tin.0', 'tin'], ['Collide.PaintTins.tipped', 'tin'], ['Collide.Gutter.tin', 'tin'], ['Collide.OilDrum', 'drum'],
    ['Collide.Ladder.0', 'steel'], ['Collide.ToolChest.case', 'steel'], ['Collide.Vice.base', 'steel'], ['MowerBlade', 'steel'],
    ['Collide.Timber.4', 'wood'], ['Collide.Floor crate.14.0', 'wood'], ['Collide.Flat box.3.0', 'card'],
    ['Collide.Bucket.body', 'plastic'], ['Collide.Torch.ramp.grip.above', 'plastic'], ['Collide.Torch.ramp.block', 'wood'], ['Collide.Wall.left', 'wall'], ['Screw.0', 'ping'], ['Nail.2', 'ping'], ['Sponge.floor', 'soft'],
  ]) assert.equal(materialOf(name), material, name)
  for (const name of Object.keys(materials)) {
    const wave = impact(name, 44100)
    assert.ok(wave.every(v => Math.abs(v) <= 1), name)
    assert.ok(hitLevel(name, 300) > hitLevel(name, 60))
    assert.equal(hitLevel(name, 4), 0)
  }
})
test('the playlist plays every song in turn, or the one picked, and no bar is empty', async () => {
  const { barSteps, jukebox, partAt, songs, stepSeconds } = await import('../src/garage/music.ts')
  assert.equal(songs.length, 7)
  assert.equal(new Set(songs.map(song => song.name)).size, 7)
  for (const song of songs) {
    for (let bar = 0; bar < song.bars; bar++) assert.ok(partAt(song, bar).lead || partAt(song, bar).bass || partAt(song, bar).wobble, song.name + ' bar ' + bar)
    // A riff is two bars long, in order.
    for (const { bass = [], lead = [], answer = [], wobble = [] } of song.parts) for (const riff of [bass, lead, answer, ...wobble]) {
      riff.forEach(([on], i) => assert.ok(on < 2 * barSteps && (!i || on > riff[i - 1][0]), song.name))
    }
  }
  // A stand-in for the browser's synthesiser: every node takes any setting and any connection.
  const quiet = () => {}
  const node = () => new Proxy({}, { get: (o, key) => o[key] ??= key === 'connect' ? to => to
    : key === 'getChannelData' ? () => new Float32Array(8) : Object.assign(() => node(), { setValueAtTime: quiet,
      linearRampToValueAtTime: quiet, exponentialRampToValueAtTime: quiet, setTargetAtTime: quiet }) })
  const ctx = new Proxy({ sampleRate: 100 }, { get: (o, key) => o[key] ?? node })
  const heard = []
  const box = jukebox(ctx, node(), 0, song => heard.push(song))
  for (const song of songs) {
    let seconds = 0
    for (let i = 0; i < song.bars * barSteps; i++) {
      assert.equal(songs[box.current], song)
      seconds += box.play(seconds)
    }
    assert.ok(Math.abs(seconds - song.bars * barSteps * stepSeconds(song)) < 1e-6)
  }
  box.choose(3)
  assert.deepEqual(heard, [1, 2, 3, 4, 5, 6, 0, 3], 'round to the first again, then the one picked')
})

test('a room reports a tin impact once, even across multiple ticks between snapshots', () => {
  const race = garageRace()
  const driver = race.join(0)
  Object.assign(driver.car, garageCar(garageWorld(track), 1.55 * metres, -2.7 * metres, -Math.PI / 2, .62 * metres))
  let hits
  for (let i = 0; i < 240 && !hits; i++) {
    race.step([{ slot: 0, controls: { ...idle, gas: true } }])
    if (i % 6 === 5) hits = race.garageState().hits
  }
  assert.equal(hits?.length, 1)
  assert.deepEqual(hits[0].slice(0, 2), [0, 'tin'])
  assert.ok(hits[0][2] > 40)
  assert.equal(race.garageState().hits, undefined)
})
