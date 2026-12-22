// Elimination in the Garage Shed. The rules are the main game's (server/elimination.ts); the garage has its own because its
// course runs over and under itself, and because a crash is played out before it costs the life.
import { insideDeskView } from '../src/desk-drop-camera.ts'
import { fixedStep } from '../src/driving.ts'
import type { GarageCar } from '../src/garage/garage-physics.ts'
import { eliminationGrace } from '../src/room-protocol.ts'
import type { Recovery, SharedCamera } from '../src/room-protocol.ts'

export interface GarageRunner {
  slot: number
  car: GarageCar
  /** How far they have come, in points of the course. */
  progress: number
  /** They have left out a gate, so their progress is not worth anything yet. */
  cut: boolean
  /** They are down off the course, or on the way there. */
  fallen: boolean
  forgive(): void
}

const graceTicks = Math.round(eliminationGrace / fixedStep)
const follow = 1 - Math.exp(-fixedStep / .15)

/** One step of the shared camera. Says who loses a life in it, if anyone, and who was in the lead. */
export function stepGarageElimination(camera: SharedCamera & { outsideTicks: number[] }, runners: GarageRunner[],
  support: (x: number, y: number, z: number) => { height: number } | undefined) {
  if (runners.length < 2) return
  const ranked = [...runners].sort((a, b) => b.progress - a.progress || a.slot - b.slot)
  const upright = ranked.filter(({ car }) => car.phase !== 'crashed'), able = upright.filter(runner => !runner.fallen)
  const field = able.length ? able : upright.length ? upright : ranked
  // Whoever left out a gate cannot take the camera with them. Once the others have caught up, they have gained nothing.
  const leader = field.find(runner => !runner.cut) ?? field.at(-1)!
  for (const runner of ranked) if (runner.cut && runner.progress <= leader.progress) runner.forgive()

  const { car } = leader
  if (car.phase !== 'crashed') {
    camera.x += (car.x - camera.x) * follow
    camera.y += (car.y - camera.y) * follow
    const height = camera.z ?? car.z
    camera.z = height + ((support(car.x, car.y, car.z)?.height ?? height) - height) * follow
  }
  camera.outsideTicks[leader.slot] = 0

  const recoveries: Recovery[] = [], losers: number[] = []
  // When two go at once, the one further behind goes first.
  for (const { slot, car } of ranked.filter(runner => runner !== leader).reverse()) {
    const inside = insideDeskView({ ...camera, z: camera.z ?? 0 }, car)
    const ticks = camera.outsideTicks[slot] = inside ? 0 : (camera.outsideTicks[slot] ?? 0) + 1
    const wrecked = car.phase === 'crashed' && (!car.wreck || car.wreck.fade <= 0)
    if (wrecked || ticks >= graceTicks) losers.push(slot)
    else if (ticks) recoveries.push([slot, (graceTicks - ticks) * fixedStep])
  }
  camera.recoveries = recoveries
  if (losers.length) return { winner: leader.slot, losers }
}
