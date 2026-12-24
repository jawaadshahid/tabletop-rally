import { savedCar, carMenu } from './garage/car-menu.ts'
import { fixedStep } from './driving.ts'
import { followGarageCar } from './garage/garage-camera.ts'
import { soloSession, soloSurface } from './desk-drop-solo-physics.ts'
import { labRenderer } from './desk-drop-lab-render.ts'
import { finishLoading } from './loading-screen.ts'
import playCanvasLicense from './assets/PLAYCANVAS-LICENSE.txt?url&no-inline'
import type { CourseId } from './courses.ts'
import type { Controls } from './driving.ts'

type View = { x: number; y: number; z: number }

const adapters = {
  async garage(canvas: HTMLCanvasElement) {
    const { garageSession } = await import('./garage/garage-physics.ts')
    const { track } = await import('./garage/garage-course.ts')
    const { garageRenderer, garageQuality } = await import('./garage/garage-render.ts')
    const { inBetween } = await import('./garage/in-between.ts')
    const session = garageSession(track), drawn = inBetween(session)
    const { car } = session.state
    const chosen = savedCar()
    const { draw, setCar } = await garageRenderer(canvas, track, [chosen], garageQuality(), session.world.support)
    return {
      setCar, driver: { car, recover: session.recover, get laps() { return session.state.laps }, get missed() { return session.state.missed } },
      ground: (x: number, y: number) => session.world.support(x, y, car.z), initialLead: 0,
      tick(controls: Controls) {
        drawn.note()
        session.tick(controls)
      },
      shown: drawn.car,
      get recovery() { return session.state.recoveries },
      render(view: View, delta: number, part: number) {
        const shown = drawn.car(part)
        const ground = session.world.support(shown.x, shown.y, shown.z, .5)
        draw(view, [{ ...shown, ground }], drawn.props(part), { ...session.frame(), ...drawn.hazards(part) }, delta)
      },
      timing() {
        const { time, best, last, lost } = session.state
        return { time, best, last, hint: lost ? 'Off the course. Use Recover to get back on.' : undefined }
      },
    }
  },
  async desk(canvas: HTMLCanvasElement) {
    const driver = soloSession()
    const draw = await labRenderer(canvas, 'circuit', [savedCar().tint])
    return {
      setCar: draw.setCar, driver, ground: soloSurface, initialLead: 55, tick: driver.tick,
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
    const draw = await checkmateRenderer(canvas, [savedCar().tint])
    let elapsed = 0, lapAt = 0, best: number | undefined
    return {
      setCar: draw.setCar!, driver, ground: checkmateSurface, initialLead: 0,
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
  const adapter = await adapters[track](canvas)
  const { driver, ground, tick, render, timing, initialLead, setCar } = adapter
  // The car as it is drawn, part of the way through the last step. Only the Garage Shed has this so far.
  const garage = 'shown' in adapter ? adapter : undefined
  const chosen = savedCar()
  if (track !== 'garage' && chosen.id !== 'coupe') await setCar(0, chosen)
  const menu = carMenu(chosen, model => setCar(0, model))
  document.querySelector<HTMLButtonElement>('#car-toggle')!.hidden = false
  const license = document.createElement('link')
  license.rel = 'license'
  license.href = playCanvasLicense
  document.head.append(license)

  let firstFrame = true
  let carry = 0
  let followedCar = driver.car
  let recovery = garage?.recovery
  const view = { x: followedCar.x, y: followedCar.y - initialLead, z: followedCar.z }
  function frame(input: Controls, delta: number) {
    if (menu.open) delta = 0
    carry += Math.min(50, delta) / 1000
    while (carry >= fixedStep) {
      tick(input)
      carry -= fixedStep
    }
    const car = driver.car
    const part = carry / fixedStep
    if (garage) {
      followGarageCar(view, garage.shown(part), delta, car !== followedCar || recovery !== garage.recovery)
      recovery = garage.recovery
    } else if (car !== followedCar || (car.phase !== 'fall' && car.phase !== 'crashed')) {
      const follow = car === followedCar ? 1 - Math.exp(-delta / 130) : 1
      const lookAhead = 35 + Math.min(50, Math.hypot(car.vx, car.vy) / 7)
      view.x += (car.x + Math.cos(car.heading) * lookAhead - view.x) * follow
      view.y += (car.y + Math.sin(car.heading) * lookAhead - view.y) * follow
      view.z += ((ground(car.x, car.y)?.height ?? view.z) - view.z) * follow
    }
    followedCar = car
    render(view, delta, part)
    if (firstFrame) {
      firstFrame = false
      finishLoading()
    }

    return { car, laps: driver.laps, missed: driver.missed, ...timing() }
  }
  return { reset: () => driver.recover(), frame }
}
