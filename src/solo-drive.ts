import { fixedStep } from './driving.ts'
import { soloSession, soloSurface } from './desk-drop-solo-physics.ts'
import { labRenderer } from './desk-drop-lab-render.ts'
import { finishLoading } from './loading-screen.ts'
import playCanvasLicense from './assets/PLAYCANVAS-LICENSE.txt?url&no-inline'
import type { CourseId } from './courses.ts'
import type { Controls } from './driving.ts'

type View = { x: number; y: number; z: number }

const adapters = {
  async desk(canvas: HTMLCanvasElement) {
    const driver = soloSession()
    const draw = await labRenderer(canvas, 'circuit')
    return {
      driver, ground: soloSurface, initialLead: 55, tick: driver.tick,
      render: (view: View) => draw(view, [driver.car], undefined, driver.props),
      timing: () => ({ time: driver.time, best: driver.best, last: driver.last, hint: undefined }),
    }
  },
  async games(canvas: HTMLCanvasElement) {
    const { checkmateRace } = await import('./checkmate-race.ts')
    const { checkmateRenderer } = await import('./checkmate-render.ts')
    const { checkmateSurface } = await import('./checkmate-course.ts')
    const match = checkmateRace()
    const driver = match.join(0)
    const draw = await checkmateRenderer(canvas, [0xefa74a])
    let elapsed = 0, lapAt = 0, best: number | undefined
    return {
      driver, ground: checkmateSurface, initialLead: 0,
      tick(controls: Controls) {
        elapsed += fixedStep
        const finish = match.step([{ slot: 0, controls }])[0]
        if (finish) {
          const at = elapsed - fixedStep * (1 - finish.fraction)
          best = Math.min(best ?? Infinity, at - lapAt)
          lapAt = at
        }
      },
      render: (view: View) => draw(view, [driver.car], match.propChanges()),
      timing: () => ({ time: elapsed - lapAt, best, last: undefined, hint: driver.hint }),
    }
  },
}

export async function soloDrive(canvas: HTMLCanvasElement, track: CourseId) {
  const { driver, ground, tick, render, timing, initialLead } = await adapters[track](canvas)
  const license = document.createElement('link')
  license.rel = 'license'
  license.href = playCanvasLicense
  document.head.append(license)

  let firstFrame = true
  let carry = 0
  let followedCar = driver.car
  const view = { x: followedCar.x, y: followedCar.y - initialLead, z: followedCar.z }
  function frame(input: Controls, delta: number) {
    carry += Math.min(50, delta) / 1000
    while (carry >= fixedStep) {
      tick(input)
      carry -= fixedStep
    }
    const car = driver.car
    if (car !== followedCar || (car.phase !== 'fall' && car.phase !== 'crashed')) {
      const follow = car === followedCar ? 1 - Math.exp(-delta / 130) : 1
      const lookAhead = 35 + Math.min(50, Math.hypot(car.vx, car.vy) / 7)
      view.x += (car.x + Math.cos(car.heading) * lookAhead - view.x) * follow
      view.y += (car.y + Math.sin(car.heading) * lookAhead - view.y) * follow
      view.z += ((ground(car.x, car.y)?.height ?? view.z) - view.z) * follow
    }
    followedCar = car
    render(view)
    if (firstFrame) {
      firstFrame = false
      finishLoading()
    }

    return { car, laps: driver.laps, missed: driver.missed, ...timing() }
  }
  return { reset: () => driver.recover(), frame }
}
