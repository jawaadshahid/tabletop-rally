import { savedCar } from './garage/car-menu.ts'
import type { GarageCarModel } from './garage/cars.ts'
import { fixedStep } from './driving.ts'
import { downloadAhead } from './download.ts'
import { heldWords, skippedWords } from './room-protocol.ts'
import { stuckHint } from './stuck-hint.ts'
import { followGarageCar } from './garage/garage-camera.ts'
import { finishLoading, loadingStage } from './loading-screen.ts'
import playCanvasLicense from './assets/PLAYCANVAS-LICENSE.txt?url&no-inline'
import type { CourseId } from './courses.ts'
import type { Controls } from './driving.ts'

type View = { x: number; y: number; z: number }

const adapters = {
  async garage(canvas: HTMLCanvasElement) {
    const { garageDrivingSession } = await import('./garage/route-recovery.ts')
    const { track } = await import('./garage/garage-course.ts')
    const { garageRenderer } = await import('./garage/garage-render.ts')
    const { garageQuality } = await import('./garage/quality.ts')
    const { inBetween } = await import('./garage/in-between.ts')
    const session = garageDrivingSession(track), drawn = inBetween(session)
    const { car } = session.state
    const chosen = savedCar()
    const { draw, setCar } = await garageRenderer(canvas, track, [chosen], garageQuality(), session.world.support)
    return {
      session, widthAt: () => track.halfWidth, shortcut: undefined, world: session.world, setCar, driver: { car, recover: session.recover, get laps() { return session.state.laps }, get missed() { return session.state.missed } },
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
        const { time, best, last, lost } = session.state, skipped = session.skipped.missed
        return { time, best, last, lost, hint: skipped ? skippedWords(skipped) : undefined }
      },
    }
  },
  async desk(canvas: HTMLCanvasElement) {
    const { office, officeSession } = await import('./office/office-course.ts')
    const { officeRenderer } = await import('./office/office-render.ts')
    const { officeFollower } = await import('./office/office-camera.ts')
    const { officeBetween, packOffice } = await import('./office/office-motion.ts')
    const { inBetween } = await import('./garage/in-between.ts')
    const session = officeSession(), drawn = inBetween(session), { car } = session.state
    const now = () => packOffice({ clock: session.hazards.clock, cat: session.cat })
    let was = now()
    const { draw, setCar } = await officeRenderer(canvas, [savedCar()], session.world.support)
    return {
      session, widthAt: (sample: number) => office.edges[sample], shortcut: office.shortcut.path, world: session.world, setCar, driver: { car, recover: session.recover, get laps() { return session.state.laps }, get missed() { return session.state.missed } },
      tick(controls: Controls) {
        drawn.note()
        was = now()
        session.tick(controls)
      },
      shown: drawn.car, follow: officeFollower(),
      get recovery() { return session.state.recoveries },
      render(view: View, _delta: number, part: number) {
        const { laps, time, best, last, missed } = session.frame()
        draw(view, [drawn.car(part)], drawn.props(part), { ...officeBetween(was, now(), part), mine: 0, line: { laps, time, best, last, missed } })
      },
      timing() {
        const { time, best, last, lost } = session.state, skipped = session.skipped.missed
        return { time, best, last, lost, hint: skipped ? skippedWords(skipped) : undefined }
      },
    }
  },
  async games(canvas: HTMLCanvasElement) {
    const { games, gamesSession } = await import('./games/games-course.ts')
    const { gamesRenderer } = await import('./games/games-render.ts')
    const { gamesBetween, packGames } = await import('./games/games-motion.ts')
    const { officeFollower } = await import('./office/office-camera.ts')
    const { inBetween } = await import('./garage/in-between.ts')
    // Other blocks of the bridge are loose every time.
    const session = gamesSession(Math.floor(Math.random() * 1e9)), drawn = inBetween(session), { car } = session.state
    // The hazards as they are drawn, part of the way through the last step.
    const hazards = { ...session.hazards, clock: { ...session.hazards.clock } }
    const now = () => packGames(session.hazards.clock)
    let was = now()
    const { draw, setCar } = await gamesRenderer(canvas, [savedCar()], { world: session.world, hazards })
    return {
      session, widthAt: (sample: number) => games.edges[sample], shortcut: games.chute.path, world: session.world, setCar, driver: { car, recover: session.recover, get laps() { return session.state.laps }, get missed() { return session.state.missed } },
      tick(controls: Controls) {
        drawn.note()
        was = now()
        session.tick(controls)
      },
      shown: drawn.car, follow: officeFollower(),
      get recovery() { return session.state.recoveries },
      render(view: View, _delta: number, part: number) {
        Object.assign(hazards.clock, gamesBetween(was, now(), part))
        draw(view, [drawn.car(part)], drawn.props(part))
      },
      timing() {
        const { time, best, last, lost } = session.frame(), skipped = session.skipped.missed
        return { time, best, last, lost, hint: skipped ? skippedWords(skipped) : undefined }
      },
    }
  },
  async bathroom(canvas: HTMLCanvasElement) {
    const { bathroom, bathroomSession } = await import('./bathroom/bathroom-course.ts')
    const { bathroomRenderer } = await import('./bathroom/bathroom-render.ts')
    const { bathroomHazards } = await import('./bathroom/hazards.ts')
    const { bathroomBetween, packBathroom } = await import('./bathroom/bathroom-motion.ts')
    const { officeFollower } = await import('./office/office-camera.ts')
    const { inBetween } = await import('./garage/in-between.ts')
    const session = bathroomSession(), drawn = inBetween(session), { car } = session.state
    // The hazards as they are drawn, part of the way through the last step.
    const hazards = bathroomHazards(bathroom.hazards), now = () => packBathroom(session.hazards)
    let was = now()
    const { draw, setCar } = await bathroomRenderer(canvas, [savedCar()], { world: session.world, hazards })
    return {
      session, widthAt: (sample: number) => bathroom.edges[sample], shortcut: bathroom.shortcut.path, world: session.world, setCar, driver: { car, recover: session.recover, get laps() { return session.state.laps }, get missed() { return session.state.missed } },
      tick(controls: Controls) {
        drawn.note()
        was = now()
        session.tick(controls)
      },
      shown: drawn.car, follow: officeFollower(),
      get recovery() { return session.state.recoveries },
      render(view: View, _delta: number, part: number) {
        hazards.show(bathroomBetween(was, now(), part))
        draw(view, [drawn.car(part)], drawn.props(part))
      },
      timing() {
        const { time, best, last, lost } = session.frame(), skipped = session.skipped.missed
        return { time, best, last, lost, hint: skipped ? skippedWords(skipped) : undefined }
      },
    }
  },
  async garden(canvas: HTMLCanvasElement) {
    const { garden, gardenSession } = await import('./garden/garden-course.ts')
    const { gardenRenderer } = await import('./garden/garden-render.ts')
    const { gardenBetween, packGarden } = await import('./garden/garden-motion.ts')
    const { gardenSound } = await import('./garden/garden-sound.ts')
    const { officeFollower } = await import('./office/office-camera.ts')
    const { inBetween } = await import('./garage/in-between.ts')
    const session = gardenSession(), drawn = inBetween(session), { car } = session.state
    const now = () => packGarden(session.hazards.clock)
    let was = now()
    const { draw, setCar } = await gardenRenderer(canvas, [savedCar()], session)
    const hear = gardenSound(session)
    return {
      session, widthAt: (sample: number) => garden.edges[sample], shortcut: garden.shortcut.path, world: session.world, setCar, driver: { car, recover: session.recover, get laps() { return session.state.laps }, get missed() { return session.state.missed } },
      tick(controls: Controls) {
        drawn.note()
        was = now()
        session.tick(controls)
      },
      shown: drawn.car, follow: officeFollower(),
      get recovery() { return session.state.recoveries },
      render(view: View, _delta: number, part: number) {
        const clock = gardenBetween(was, now(), part)
        draw(view, [drawn.car(part)], clock)
        hear(clock, car, false)
      },
      timing() {
        const { time, best, last, lost } = session.frame(), skipped = session.skipped.missed
        return { time, best, last, lost, hint: skipped ? skippedWords(skipped) : undefined }
      },
    }
  },
  async kitchen(canvas: HTMLCanvasElement) {
    const { kitchen, kitchenSession } = await import('./kitchen/kitchen-course.ts')
    const { kitchenRenderer } = await import('./kitchen/kitchen-render.ts')
    const { kitchenBetween, packKitchen } = await import('./kitchen/kitchen-motion.ts')
    const { officeFollower } = await import('./office/office-camera.ts')
    const { inBetween } = await import('./garage/in-between.ts')
    const session = kitchenSession(), drawn = inBetween(session), { car } = session.state
    // The hazards as they are drawn, part of the way through the last step.
    const now = () => packKitchen(session.hazards.clock)
    let was = now()
    const hazards = { clock: kitchenBetween(was) }
    const { draw, setCar } = await kitchenRenderer(canvas, [savedCar()], { world: session.world, hazards })
    return {
      session, widthAt: (sample: number) => kitchen.edges[sample], shortcut: kitchen.shortcut.path, world: session.world, setCar, driver: { car, recover: session.recover, get laps() { return session.state.laps }, get missed() { return session.state.missed } },
      tick(controls: Controls) {
        drawn.note()
        was = now()
        session.tick(controls)
      },
      shown: drawn.car, follow: officeFollower(),
      get recovery() { return session.state.recoveries },
      render(view: View, _delta: number, part: number) {
        hazards.clock = kitchenBetween(was, now(), part)
        draw(view, [drawn.car(part)], drawn.props(part))
      },
      timing() {
        const { time, best, last, lost } = session.frame(), skipped = session.skipped.missed
        return { time, best, last, lost, hint: skipped ? skippedWords(skipped) : undefined }
      },
    }
  },
  async beach(canvas: HTMLCanvasElement) {
    const { beach, beachSession } = await import('./beach/beach-course.ts')
    const { beachRenderer } = await import('./beach/beach-render.ts')
    const { beachBetween, packBeach } = await import('./beach/beach-motion.ts')
    const { officeFollower } = await import('./office/office-camera.ts')
    const { inBetween } = await import('./garage/in-between.ts')
    const session = beachSession(), drawn = inBetween(session), { car } = session.state
    const now = () => packBeach(session.hazards.clock)
    let was = now()
    const { draw, setCar } = await beachRenderer(canvas, [savedCar()], session)
    return {
      session, widthAt: (sample: number) => beach.edges[sample], shortcut: undefined, world: session.world, setCar, driver: { car, recover: session.recover, get laps() { return session.state.laps }, get missed() { return session.state.missed } },
      tick(controls: Controls) {
        drawn.note()
        was = now()
        session.tick(controls)
      },
      shown: drawn.car, follow: officeFollower(),
      get recovery() { return session.state.recoveries },
      render(view: View, _delta: number, part: number) {
        draw(view, [drawn.car(part)], beachBetween(was, now(), part), { props: drawn.props(part) })
      },
      timing() {
        const { time, best, last, lost } = session.frame(), skipped = session.skipped.missed
        return { time, best, last, lost, hint: skipped ? skippedWords(skipped) : car.caught ? heldWords : undefined }
      },
    }
  },
  async living(canvas: HTMLCanvasElement) {
    const { living, livingSession } = await import('./living/living-course.ts')
    const { livingRenderer } = await import('./living/living-render.ts')
    const { livingBetween, packLiving } = await import('./living/living-motion.ts')
    const { officeFollower } = await import('./office/office-camera.ts')
    const { inBetween } = await import('./garage/in-between.ts')
    const session = livingSession(), drawn = inBetween(session), { car } = session.state
    // The hazards as they are drawn, part of the way through the last step.
    const now = () => packLiving(session.hazards.clock)
    let was = now()
    const hazards = { clock: livingBetween(was) }
    const { draw, setCar } = await livingRenderer(canvas, [savedCar()], { world: session.world, hazards })
    return {
      session, widthAt: (sample: number) => living.edges[sample], shortcut: living.shortcut.path, world: session.world, setCar, driver: { car, recover: session.recover, get laps() { return session.state.laps }, get missed() { return session.state.missed } },
      tick(controls: Controls) {
        drawn.note()
        was = now()
        session.tick(controls)
      },
      shown: drawn.car, follow: officeFollower(),
      get recovery() { return session.state.recoveries },
      render(view: View, _delta: number, part: number) {
        hazards.clock = livingBetween(was, now(), part)
        draw(view, [drawn.car(part)], drawn.props(part), { mine: 0 })
      },
      timing() {
        const { time, best, last, lost } = session.frame(), skipped = session.skipped.missed
        return { time, best, last, lost, hint: skipped ? skippedWords(skipped) : undefined }
      },
    }
  },
  async supermarket(canvas: HTMLCanvasElement) {
    const { supermarket, supermarketSession } = await import('./supermarket/supermarket-course.ts')
    const { supermarketRenderer } = await import('./supermarket/supermarket-render.ts')
    const { supermarketBetween, packSupermarket } = await import('./supermarket/supermarket-motion.ts')
    const { officeFollower } = await import('./office/office-camera.ts')
    const { inBetween } = await import('./garage/in-between.ts')
    const session = supermarketSession(), drawn = inBetween(session), { car } = session.state
    // The hazards as they are drawn, part of the way through the last step.
    const now = () => packSupermarket(session.hazards.clock)
    let was = now()
    const hazards = { clock: supermarketBetween(was) }
    const { draw, setCar } = await supermarketRenderer(canvas, [savedCar()], { world: session.world, hazards })
    return {
      session, widthAt: (sample: number) => supermarket.edges[sample], shortcut: undefined, world: session.world, setCar, driver: { car, recover: session.recover, get laps() { return session.state.laps }, get missed() { return session.state.missed } },
      tick(controls: Controls) {
        drawn.note()
        was = now()
        session.tick(controls)
      },
      shown: drawn.car, follow: officeFollower(),
      get recovery() { return session.state.recoveries },
      render(view: View, _delta: number, part: number) {
        hazards.clock = supermarketBetween(was, now(), part)
        draw(view, [drawn.car(part)], drawn.props(part))
      },
      timing() {
        const { time, best, last, lost } = session.frame(), skipped = session.skipped.missed
        return { time, best, last, lost, hint: skipped ? skippedWords(skipped) : undefined }
      },
    }
  },
  async nursery(canvas: HTMLCanvasElement) {
    const { nursery, nurserySession } = await import('./nursery/nursery-course.ts')
    const { nurseryRenderer } = await import('./nursery/nursery-render.ts')
    const { nurseryHazards } = await import('./nursery/hazards.ts')
    const { nurseryBetween, packNursery } = await import('./nursery/nursery-motion.ts')
    const { officeFollower } = await import('./office/office-camera.ts')
    const { inBetween } = await import('./garage/in-between.ts')
    // The baby has a different day every time.
    const session = nurserySession(1 + Math.floor(Math.random() * 1e9)), drawn = inBetween(session), { car } = session.state
    // The hazards as they are drawn, part of the way through the last step.
    const hazards = nurseryHazards(nursery.hazards), now = () => packNursery(session.hazards, [[0, { car }]])
    let was = now()
    const { draw, setCar } = await nurseryRenderer(canvas, [savedCar()], { world: session.world, hazards })
    return {
      session, widthAt: (sample: number) => nursery.edges[sample], shortcut: nursery.shortcut.path, world: session.world, setCar, driver: { car, recover: session.recover, get laps() { return session.state.laps }, get missed() { return session.state.missed } },
      tick(controls: Controls) {
        drawn.note()
        was = now()
        session.tick(controls)
      },
      shown: drawn.car, follow: officeFollower(),
      get recovery() { return session.state.recoveries },
      render(view: View, _delta: number, part: number) {
        const { clock, rides } = nurseryBetween(was, now(), part)
        hazards.show(clock)
        draw(view, [{ ...drawn.car(part), ride: rides[0] }], drawn.props(part))
      },
      timing() {
        const { time, best, last, lost } = session.frame(), skipped = session.skipped.missed
        return { time, best, last, lost, hint: skipped ? skippedWords(skipped) : undefined }
      },
    }
  },
  async bedroom(canvas: HTMLCanvasElement) {
    const { bedroom, bedroomSession } = await import('./bedroom/bedroom-course.ts')
    const { bedroomRenderer } = await import('./bedroom/bedroom-render.ts')
    const { bedroomHazards } = await import('./bedroom/hazards.ts')
    const { bedroomBetween, packBedroom } = await import('./bedroom/bedroom-motion.ts')
    const { officeFollower } = await import('./office/office-camera.ts')
    const { inBetween } = await import('./garage/in-between.ts')
    // Whoever is asleep has a different night every time.
    const session = bedroomSession(1 + Math.floor(Math.random() * 1e9)), drawn = inBetween(session), { car } = session.state
    // The hazards as they are drawn, part of the way through the last step.
    const hazards = bedroomHazards(bedroom.hazards), now = () => packBedroom(session.hazards.clock)
    let was = now()
    const { draw, setCar } = await bedroomRenderer(canvas, [savedCar()], { world: session.world, hazards })
    return {
      session, widthAt: (sample: number) => bedroom.edges[sample], shortcut: undefined, world: session.world, setCar, driver: { car, recover: session.recover, get laps() { return session.state.laps }, get missed() { return session.state.missed } },
      tick(controls: Controls) {
        drawn.note()
        was = now()
        session.tick(controls)
      },
      shown: drawn.car, follow: officeFollower(),
      get recovery() { return session.state.recoveries },
      render(view: View, _delta: number, part: number) {
        hazards.show(bedroomBetween(was, now(), part, bedroom.hazards.dust.length))
        draw(view, [drawn.car(part)], drawn.props(part))
      },
      timing() {
        const { time, best, last, lost } = session.frame(), skipped = session.skipped.missed
        return { time, best, last, lost, hint: skipped ? skippedWords(skipped) : undefined }
      },
    }
  },
}

export async function soloDrive(canvas: HTMLCanvasElement, track: CourseId) {
  loadingStage(20)
  // The car comes down beside the room. The track asks for it only once the room is built.
  const { model, shadow } = savedCar()
  downloadAhead(model)
  if (track === 'garage') downloadAhead(shadow)
  const adapter = await adapters[track](canvas)
  loadingStage(90)
  const { driver, tick, render, timing, setCar } = adapter
  const stuck = stuckHint(adapter.session, adapter.widthAt, track !== 'garage', adapter.shortcut)
  const followCar: typeof followGarageCar = 'follow' in adapter ? adapter.follow as typeof followGarageCar : followGarageCar
  let engine = savedCar().engine
  const license = document.createElement('link')
  license.rel = 'license'
  license.href = playCanvasLicense
  document.head.append(license)

  let firstFrame = true
  let carry = 0
  let followedCar = driver.car
  let recovery = adapter.recovery
  const view = { x: followedCar.x, y: followedCar.y, z: followedCar.z }
  function frame(input: Controls, delta: number) {
    carry += Math.min(50, delta) / 1000
    while (carry >= fixedStep) {
      tick(input)
      stuck.step(input)
      carry -= fixedStep
    }
    const car = driver.car
    const part = carry / fixedStep
    followCar(view, adapter.shown(part), delta, car !== followedCar || recovery !== adapter.recovery)
    recovery = adapter.recovery
    followedCar = car
    render(view, delta, part)
    if (firstFrame) {
      firstFrame = false
      finishLoading()
    }

    const { time, best, last, lost, hint } = timing()
    return { car, engine, world: adapter.world, laps: driver.laps, missed: driver.missed, stuck: stuck.on, time, best, last,
      // A shortcut runs far from the road, and some high above the floor, but it is part of the track.
      hint: hint ?? (lost && !stuck.onShortcut ? 'Off the course. Use Recover to get back on.' : undefined) }
  }
  return {
    reset: () => driver.recover(), frame,
    async setCar(model: GarageCarModel) {
      await setCar(0, model)
      engine = model.engine
    },
  }
}
