import { randomBytes } from 'node:crypto'
import { createHistogram } from 'node:perf_hooks'
import { setTimeout as wait } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { WebSocket } from 'ws'
import { decodeSnapshot, roomPath } from '../src/room-protocol.ts'
import { centerline } from '../src/track.ts'

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:8080' },
    active: { type: 'string', default: '1' },
    idle: { type: 'string', default: '0' },
    seconds: { type: 'string', default: '60' },
  },
})
const active = Number(values.active)
const idle = Number(values.idle)
const seconds = Number(values.seconds)
if (![active, idle, seconds].every(Number.isSafeInteger) ||
    active < 0 || idle < 0 || active + idle < 1 || active + idle > 100 || seconds < 1) {
  throw new Error('Specify 1–100 total rooms and a positive whole number of seconds.')
}
const endpoint = new URL(roomPath, values.url)
if (endpoint.protocol === 'http:') endpoint.protocol = 'ws:'
if (endpoint.protocol === 'https:') endpoint.protocol = 'wss:'
if (endpoint.protocol !== 'ws:' && endpoint.protocol !== 'wss:') throw new Error('Use an HTTP or WebSocket server URL.')

const drivers = []
const makeStats = () => ({ snapshots: 0, idleSnapshots: 0, bytes: 0, movingSamples: 0, gaps: createHistogram() })
const stats = { active: makeStats(), idle: makeStats() }
let measuring = false
let closing = false
const failures = []
const stop = new AbortController()
process.once('SIGINT', () => stop.abort())
process.once('SIGTERM', () => stop.abort())

function join(url, kind, name) {
  const socket = new WebSocket(url, { handshakeTimeout: 5000 })
  const driver = { socket, kind, slot: undefined, snapshot: undefined, lastArrival: undefined }
  drivers.push(driver)

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`${name} did not receive a room snapshot`)), 6000)
    socket.on('error', error => {
      if (!closing) failures.push(`${name}: ${error.message}`)
      clearTimeout(timeout)
      reject(error)
    })
    socket.on('close', code => {
      clearTimeout(timeout)
      if (closing) return
      failures.push(`${name}: socket closed (${code})`)
      reject(new Error(failures.at(-1)))
    })
    socket.on('message', data => {
      try {
        const wire = JSON.parse(data.toString())
        if ('slot' in wire) {
          driver.slot = wire.slot
          socket.send(JSON.stringify({ name }))
          return
        }
        driver.snapshot = 's' in wire ? decodeSnapshot(wire) : wire
        if (driver.slot === undefined) return
        clearTimeout(timeout)
        resolve(driver)
        if (!measuring) return
        const group = stats[kind]
        const now = performance.now()
        if (driver.lastArrival !== undefined) group.gaps.record(Math.max(1, Math.round((now - driver.lastArrival) * 1000)))
        driver.lastArrival = now
        group.snapshots++
        group.bytes += data.length
        if (driver.snapshot.idle) group.idleSnapshots++
        const car = driver.snapshot.players.find(player => player.slot === driver.slot)?.car
        if (car && Math.hypot(car.vx, car.vy) > 10) group.movingSamples++
      } catch (error) {
        if (!closing) failures.push(`${name}: ${error.message}`)
        clearTimeout(timeout)
        reject(error)
      }
    })
  })
}

function drive(driver) {
  const { snapshot, slot, socket } = driver
  if (!snapshot || socket.readyState !== WebSocket.OPEN) return
  const car = snapshot.players.find(player => player.slot === slot)?.car
  if (!car) return

  let nearest = 0
  let best = Infinity
  for (const [index, point] of centerline.entries()) {
    const distance = (point.x - car.x) ** 2 + (point.y - car.y) ** 2
    if (distance < best) {
      nearest = index
      best = distance
    }
  }
  const target = centerline[(nearest + 5) % centerline.length]
  const offset = Math.atan2(target.y - car.y, target.x - car.x) - car.heading
  const turn = Math.atan2(Math.sin(offset), Math.cos(offset))
  const speed = Math.hypot(car.vx, car.vy)
  const brake = Math.abs(turn) > 0.35 && speed > 150
  socket.send(JSON.stringify({
    round: snapshot.round,
    controls: { gas: !brake, brake, left: turn < -0.045, right: turn > 0.045 },
  }))
}

function summary(group) {
  return {
    snapshots: group.snapshots,
    idleSnapshots: group.idleSnapshots,
    payloadBytes: group.bytes,
    movingSamples: group.movingSamples,
    arrivalP99Ms: group.gaps.count ? group.gaps.percentile(99) / 1000 : null,
  }
}

let inputTimer
try {
  for (let index = 0; index < active + idle; index++) {
    if (stop.signal.aborted) break
    const url = new URL(endpoint)
    url.searchParams.set('room', randomBytes(8).toString('hex'))
    const kind = index < active ? 'active' : 'idle'
    await Promise.all(['A', 'B'].map(letter => join(url, kind, `Load ${index + 1}${letter}`)))
    await wait(50, undefined, { signal: stop.signal })
  }
  if (!stop.signal.aborted) {
    const activeDrivers = drivers.filter(driver => driver.kind === 'active')
    inputTimer = setInterval(() => activeDrivers.forEach(drive), 80)
    await wait(3000, undefined, { signal: stop.signal })
    const startedAt = new Date().toISOString()
    console.log(JSON.stringify({ type: 'load-start', startedAt, endpoint: endpoint.origin, active, idle, seconds }))
    measuring = true
    await wait(seconds * 1000, undefined, { signal: stop.signal })
    console.log(JSON.stringify({
      type: 'load-result', startedAt, endedAt: new Date().toISOString(), active, idle,
      activeDrivers: summary(stats.active), idleDrivers: summary(stats.idle), failures,
    }))
    if (failures.length) process.exitCode = 1
  }
} catch (error) {
  if (!stop.signal.aborted) {
    console.error(error.message)
    process.exitCode = 1
  }
} finally {
  closing = true
  clearInterval(inputTimer)
  for (const { socket } of drivers) socket.terminate()
}
