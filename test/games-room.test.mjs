import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { courses } from '../src/courses.ts'
import { boxOverlap, garageCar } from '../src/garage/garage-physics.ts'
import { games, gamesSession } from '../src/games/games-course.ts'
import { gamesCycle } from '../src/games/hazards.ts'

const idle = { left: false, right: false, gas: false, brake: false }, metre = 545
const turned = angle => Math.atan2(Math.sin(angle), Math.cos(angle)), limit = v => Math.max(-1, Math.min(1, v))
/** Metres on the plan, as art/games/build-games.mjs has them. */
const plan = (x, y) => [(x - 3.8) * metre, (y - 2.95) * metre]
const { points } = games.track, n = points.length

/**
 * Drives laps along a line `off` units to one side of the middle (kept inside the road). `wild` drivers wander, boost at random
 * and back out when they are stopped.
 */
function drive({ laps = 1, seconds = 150, off = 0, top = 435, boost = false, wild = 0, seed = 1 } = {}) {
  let r = seed * 7919 + 13
  const random = () => (r = (r * 1664525 + 1013904223) % 4294967296) / 4294967296
  const session = gamesSession(seed), { state, course } = session, { car } = state, crashes = []
  // Every driver meets the hazards at another moment.
  session.hazards.clock.time = seed * 3.7 % gamesCycle
  let time = 0, aside = off, wish = off, eager = boost, back = 0, slow = 0, steer = 0, was = car.phase
  for (let k = 0; state.laps < laps && time < seconds; k++, time += 1 / 120) {
    if (wild && k % 60 === 0) { wish = (random() * 2 - 1) * wild; eager = random() < .6 }
    aside += (wish - aside) * .02
    const speed = Math.hypot(car.vx, car.vy), at = state.sample + (70 + speed * .16) / 21.8, p = course.pose(at)
    const most = wild ? wild : games.edges[Math.floor(at) % n] - 16, side = Math.max(-most, Math.min(most, aside))
    const turn = turned(Math.atan2(p.y + Math.cos(p.heading) * side - car.y, p.x - Math.sin(p.heading) * side - car.x) - car.heading)
    const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
    const [tight, bend, easy] = wild ? [270, 340, 400] : [230, 300, 380], limitSpeed = Math.min(top, sharp > 1.5 ? tight : sharp > 1 ? bend : sharp > .6 ? easy : top)
    slow = wild && speed < 25 && car.phase !== 'crashed' ? slow + 1 : 0
    if (slow > 100) { back = 70; slow = 0; steer = random() * 2 - 1 }
    session.tick(back-- > 0 ? { ...idle, brake: true, steering: steer }
      : { ...idle, steering: limit(turn * 2.6), gas: speed < limitSpeed, brake: speed > limitSpeed + 60, boost: eager && sharp < .3 && speed < 600 })
    if (car.phase === 'crashed' && was !== 'crashed') crashes.push([car.x, car.y, car.z])
    was = car.phase
  }
  return { session, state, time, crashes }
}

test('Games Room uses the games ID', () => {
  assert.equal(courses.games.name, 'Games Room')
  assert.equal(courses.games.id, 'games')
})

test('the Games Room track file is what its generator writes', () => {
  const file = new URL('../src/assets/games/games-track.json', import.meta.url), before = readFileSync(file, 'utf8')
  execFileSync(process.execPath, [fileURLToPath(new URL('../art/games/build-games.mjs', import.meta.url))])
  assert.equal(readFileSync(file, 'utf8'), before)
})

test('the lap is longer than Home Office and shorter than Garage Shed, on several levels', () => {
  const length = points.reduce((sum, p, i) => sum + Math.hypot(p[0] - points[(i + 1) % n][0], p[1] - points[(i + 1) % n][1]), 0) / metre
  assert.ok(length > 39 && length < 53, length + ' m')
  for (const level of [0, .1, .45, .78]) assert.ok(points.filter(p => Math.abs(p[2] - level * metre) < 3).length > 25, 'level ' + level)
})

test('laps count down the middle, along both edges, slowly and on boost, without a crash', () => {
  for (const how of [{ laps: 2, seconds: 200 }, { off: 55 }, { off: -55 }, { top: 300 }, { boost: true }]) {
    const { state, crashes, time } = drive(how)
    assert.equal(state.laps, how.laps ?? 1, `${JSON.stringify(how)}: ${state.missed ?? state.nextGate} after ${time.toFixed(0)} s`)
    assert.deepEqual(crashes, [], JSON.stringify(how))
    if (how.laps) assert.ok(state.last > 55 && state.last < 95, 'lap of ' + state.last)
  }
})

test('careless drivers who wander over the edges, crash and back out still get round', () => {
  let crashes = 0
  for (let seed = 1; seed <= 16; seed++) {
    const run = drive({ wild: 150, seed })
    crashes += run.crashes.length
    assert.equal(run.state.laps, 1, `driver ${seed}: ${run.state.missed ?? run.state.nextGate}`)
  }
  assert.ok(crashes > 3, 'they are careless enough to crash')
})

test('every pocket and maze hole swallows a car, which comes back no further on than it was', () => {
  assert.equal(games.holes.length, 16)
  // The ball return puts a car at the start of the pool table, whichever pocket it went down.
  const { back } = games.hazards.pool, tableStart = gamesSession().course.locate(back.x, back.y, back.z).sample
  for (const hole of games.holes) {
    const session = gamesSession(), { state, course } = session, { car } = state
    const from = course.locate(hole.x, hole.y, hole.z).sample
    assert.ok(session.recoverNear(from))
    const placed = state.sample
    Object.assign(car, { x: hole.x, y: hole.y, z: hole.z, vx: 0, vy: 0, phase: 'surface' })
    let crashed = false
    for (let i = 0; i < 600 && !(crashed && car.phase === 'surface'); i++) {
      session.tick(idle)
      crashed ||= car.phase === 'crashed'
    }
    const where = `hole at ${hole.x}, ${hole.y}`
    assert.ok(crashed && car.phase === 'surface', where)
    assert.ok(Math.abs(car.z - hole.z) < 30, where + ' comes back at height ' + car.z)
    assert.ok(turned((state.sample - Math.max(placed, hole.z > 300 ? tableStart : 0)) * 2 * Math.PI / n) <= .001, where + ' gains nothing')
  }
})

test('a car that drives off any table or bridge crashes and comes back up there, no further on', () => {
  const session = gamesSession(), { state, course, world } = session, { car } = state
  let falls = 0
  for (let i = 0; i < n; i += 9) {
    if (points[i][2] < 120) continue
    for (const side of [-1, 1]) {
      const p = course.pose(i)
      session.startAt(((i - course.finishSample + n) % n) / n)
      const heading = p.heading + side * 1.2
      Object.assign(car, { heading, vx: 300 * Math.cos(heading), vy: 300 * Math.sin(heading) })
      let crashed = false
      for (let k = 0; k < 120 * 6 && !(crashed && car.phase === 'surface'); k++) {
        session.tick({ ...idle, gas: !crashed && k < 150 })
        crashed ||= car.phase === 'crashed'
      }
      if (!crashed) continue
      falls++
      const where = `off point ${i}, side ${side}`
      assert.ok(car.phase === 'surface' && car.z > 60, `${where}: ${car.phase} at height ${car.z}`)
      assert.ok(turned((state.sample - i) * 2 * Math.PI / n) < .2, `${where}: put on from ${i} to ${state.sample}`)
      assert.ok(Math.abs((world.support(car.x, car.y, car.z)?.height ?? -99) - car.z) < 2, where)
    }
  }
  assert.ok(falls > 15, falls + ' falls')
})

test('Recover finds a safe spot close behind from anywhere on the lap', () => {
  const session = gamesSession(), { state, course, world } = session
  for (let i = 0; i < n; i += 5) {
    const before = state.recoveries
    assert.ok(session.recoverNear(i), 'nowhere from ' + i)
    assert.equal(state.recoveries, before + 1)
    const back = ((i - state.sample) % n + n) % n
    assert.ok(back < 42, `from ${i} back ${back}`)
    const { car } = state, body = { x: car.x, y: car.y, z0: car.z + 2, z1: car.z + 12, halfX: 19, halfY: 10, cos: Math.cos(car.heading), sin: Math.sin(car.heading) }
    assert.ok(!world.solidsNear(car.x, car.y).some(s => boxOverlap(body, s)), 'inside something at ' + course.pose(i).x)
  }
})

test('no gap beside the road on the floor lets a car out: no short cuts, and nowhere to get lost', () => {
  const { world } = gamesSession(), step = 7, seen = new Set(), low = points.map((p, i) => [...p, games.edges[i]]).filter(p => p[2] < 20)
  const next = low.filter(p => p[2] < 2).map(p => [Math.round(p[0] / step), Math.round(p[1] / step)]), outside = new Set()
  while (next.length) {
    const [i, j] = next.pop(), key = i + ',' + j, x = i * step, y = j * step
    if (seen.has(key)) continue
    seen.add(key)
    // Something a car wide, whichever way it points.
    if (Math.abs((world.support(x, y, 3)?.height ?? -99)) > 7 || (world.support(x, y, 0, 14)?.height ?? 0) > 6) continue
    if (world.solidsNear(x, y).some(s => boxOverlap({ x, y, z0: 2, z1: 12, halfX: 10.5, halfY: 10.5, cos: 1, sin: 0 }, s))) continue
    // The foot of the marble run lies on the floor too.
    if (low.every(p => Math.hypot(p[0] - x, p[1] - y) > p[3] + 75) && games.chute.path.every(p => Math.hypot(p[0] - x, p[1] - y) > 90)) outside.add(key)
    next.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
  }
  assert.ok(seen.size > 5000, 'the search went round the road')
  assert.equal(outside.size, 0, [...outside].slice(0, 5).join(' '))
})

test('the marble run counts, saves a bold driver about two seconds, and drops a careless one', () => {
  const { path } = games.chute
  /** From the second chessboard to where the chute has joined the road again: seconds, and crashes. */
  const run = (cut, top = 360, aside = 0) => {
    const session = gamesSession(), { state, course } = session, { car } = state
    const from = course.locate(...plan(3, 2.7), .41 * metre).sample, to = course.locate(...plan(.62, 4.2), 0).sample
    session.startAt((from - course.finishSample + n) % n / n)
    Object.assign(car, { vx: Math.cos(car.heading) * 200, vy: Math.sin(car.heading) * 200 })
    state.nextGate = course.gates.findIndex(gate => gate.label === 'the arcade controller')
    const line = [plan(2.97, 2.95), ...path.map(([x, y], i) => [x, y + (i > 4 ? aside : 0)]), plan(.62, 4.3)]
    let time = 0, k = 0, crashed = false
    for (; time < 15 && !crashed && !(state.sample >= to && state.sample < to + 60 && car.z < 30); time += 1 / 120) {
      const speed = Math.hypot(car.vx, car.vy)
      let aim = course.pose(state.sample + (70 + speed * .16) / 21.8), most = top
      if (cut) {
        while (k < line.length - 1 && Math.hypot(line[k][0] - car.x, line[k][1] - car.y) < 26) k++
        aim = { x: line[k][0], y: line[k][1] }
      } else {
        const sharp = Math.abs(turned(course.pose(state.sample + (120 + speed * .45) / 21.8).heading - car.heading))
        most = sharp > 1.5 ? 230 : sharp > 1 ? 300 : sharp > .6 ? 380 : 435
      }
      session.tick({ ...idle, steering: limit(turned(Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading) * 3), gas: speed < most, brake: speed > most + 50 })
      crashed = car.phase === 'crashed'
    }
    return { time, crashed, missed: session.skipped.count }
  }
  const road = run(false), bold = run(true), steady = run(true, 300)
  assert.ok(!road.crashed && !bold.crashed && !steady.crashed)
  assert.equal(bold.missed + steady.missed, 0, 'the game does not take it for a cut')
  assert.ok(road.time - bold.time > 1.6 && road.time - bold.time < 2.6, `saves ${(road.time - bold.time).toFixed(2)} s`)
  assert.ok(road.time - steady.time > .8, `saves ${(road.time - steady.time).toFixed(2)} s at an easy speed`)
  assert.ok(run(true, 360, 60).crashed, 'the open side is a real drop')
})

test('there is one long straight, wide enough to pass on, and four cars fit on the grid', () => {
  const heading = i => Math.atan2(points[(i + 1) % n][1] - points[i % n][1], points[(i + 1) % n][0] - points[i % n][0])
  const runs = []
  for (let i = 0, from = 0; i < n; i++) if (Math.abs(turned(heading(i + 1) - heading(i))) > .05) { runs.push([i - from, from]); from = i + 1 }
  const [longest] = runs.toSorted((a, b) => b[0] - a[0])
  assert.ok(longest[0] * 21.8 > 1900, 'the longest straight is ' + (longest[0] * 21.8 / metre).toFixed(1) + ' m')
  assert.ok(Array.from({ length: longest[0] }, (_, i) => games.edges[longest[1] + i]).filter(edge => edge > 110).length * 21.8 > 1500)
  const { world } = gamesSession(), { start } = games.track
  for (const back of [0, 60]) for (const side of [-45, 45]) {
    const car = garageCar(world, start.x - back, start.y + side, 0, start.z)
    assert.ok(Math.abs(car.z - start.z) < 1)
    assert.ok(!world.solidsNear(car.x, car.y).some(s => boxOverlap({ x: car.x, y: car.y, z0: car.z + 2, z1: car.z + 12, halfX: 19, halfY: 10, cos: 1, sin: 0 }, s)))
  }
})

test('the artwork was built from this layout, and its light covers the lap', () => {
  const { layout, every, light } = JSON.parse(readFileSync(new URL('../src/assets/games/games-light.json', import.meta.url), 'utf8'))
  const data = JSON.parse(readFileSync(new URL('../src/assets/games/games-track.json', import.meta.url), 'utf8'))
  const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value
  const mark = createHash('sha256').update(JSON.stringify(sorted(['shapes', 'kinds', 'edges'].map(key => data[key])))).digest('hex').slice(0, 16)
  assert.equal(layout, mark, 'run art/games/build_games_art.py')
  assert.equal(light.length, Math.ceil(n / every))
  assert.ok(light.flat().every(v => v > .02 && v < 6))
})

test('there is a model for everything that moves, and the files stay within the Games Room\'s download budget', () => {
  const folder = new URL('../src/assets/games/', import.meta.url), file = readFileSync(new URL('games-things.glb', folder))
  const names = new Set(JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12))).nodes.map(node => node.name))
  const { hazards, track } = JSON.parse(readFileSync(new URL('games-track.json', folder), 'utf8'))
  const wanted = ['thrown_die.0', 'thrown_die.1', 'dice_cup', 'top', 'cue_grip', 'cue_bridge', 'dice_arm.0', 'grip_arm.11', 'bridge_arm.11', 'press_hand', 'player_arm.0.0', 'player_arm.1.11', 'puck', 'trigger', 'block.loose', ...hazards.bridge.loose.flat().flatMap(row => [0, 1].map(half => `block.${row}.${half}`)),
    ...hazards.buttons.flatMap(b => ['dark', 'lit'].map(how => `button.${b.set}.${how}`)), ...hazards.dominoes.row.map((_, i) => `domino.${i % 5}.${i % 2 ? 'pale' : 'dark'}`),
    'pawn.pale', 'pawn.dark', 'small_domino.pale', 'small_domino.dark', 'checker.red', 'checker.black', 'die.red', 'die.pale', 'house', 'hotel', 'chalk']
  assert.deepEqual(wanted.filter(name => !names.has(name)), [], 'run art/games/build_games_things.py')
  assert.deepEqual([...new Set(track.loose.map(item => item.name.split('.')[0]))].sort(), ['Book', 'Chalk', 'Checker', 'Die', 'Domino', 'Hotel', 'House', 'Pawn'])
  const weigh = url => readdirSync(url).reduce((sum, name) => sum + statSync(new URL(name, url)).size, 0)
  // What Home Office weighed when this was set. A fixed figure, so that slimming another map does not fail this one.
  assert.ok(weigh(folder) <= 9.1e6, `${(weigh(folder) / 1e6).toFixed(2)} MB is over the Games Room's 9.1 MB`)
})

test('the balls stand in formation where cars come in, beside the road, and are broken from the far end', () => {
  const { pool } = games.hazards, [cue, ...rack] = pool.balls.map(({ path }) => path[0]), [entry] = plan(4.6, 0), [exit] = plan(6.95, 0)
  assert.equal(rack.length, 15)
  for (const [x, y] of rack) {
    assert.ok(x - entry < (exit - entry) * .4, 'at the end cars come in')
    const gap = Math.min(...points.filter(p => Math.abs(p[2] - pool.z) < 20).map(p => Math.hypot(p[0] - x, p[1] - y)))
    assert.ok(gap > games.track.halfWidth + pool.radius, 'clear of the road: ' + gap)
  }
  const [, middle] = plan(0, .735)
  assert.ok(Math.abs(cue[1] - middle) < 1 && Math.abs(rack[0][1] - middle) < 1, 'on the middle line of the table')
  assert.ok(exit - cue[0] < (exit - entry) * .1 && Math.cos(pool.aim) < -.9, 'the player is at the other end')
})

test('the houses on the property game are small, loose, and always leave a way past', () => {
  const homes = games.track.loose.filter(item => /^Ho(use|tel)/.test(item.name)), car = 20
  assert.ok(homes.length >= 10)
  assert.ok(!games.track.colliders.some(c => /^Ho(use|tel)/.test(c.name)))
  let inTheWay = 0
  points.forEach(([x, y, z], i) => {
    if (Math.abs(z - homes[0].z) > 3) return
    const [ax, ay] = points[(i + 1) % n], l = Math.hypot(ax - x, ay - y), [dx, dy] = [(ax - x) / l, (ay - y) / l]
    // What stands across the road here, from one side to the other.
    const taken = games.track.loose.filter(h => Math.abs(h.z - z) < 3 && Math.abs((h.x - x) * dx + (h.y - y) * dy) < h.halfX + 40)
      .map(h => [(h.y - y) * dx - (h.x - x) * dy, Math.max(h.halfX, h.halfY)]).filter(([at, half]) => Math.abs(at) < 93 + half).sort((a, b) => a[0] - b[0])
    if (taken.length) inTheWay++
    let from = -93, widest = 0
    for (const [at, half] of taken) { widest = Math.max(widest, at - half - from); from = Math.max(from, at + half) }
    assert.ok(Math.max(widest, 93 - from) > 2 * car, `${Math.max(widest, 93 - from)} units free at ${x}, ${y}`)
  })
  assert.ok(inTheWay > 20, 'they come in the way')
})
