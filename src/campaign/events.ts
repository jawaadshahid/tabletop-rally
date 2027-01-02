// The campaign's events, played on the phone itself: the race a room runs on the server (server/garage-race.ts) runs here, 120 steps
// a second, with the campaign's rules over it. Each room has a race, a task and a boss. No drawing, so that a test can drive them.
import { towClock } from './finish-place.ts'
import { pave } from './paving.ts'
import { aiDriver } from '../../server/ai-driver.ts'
import { lightBooks } from '../garage/loose-books.ts'
import { giant } from './giant.ts'
import type { Giant } from './giant.ts'
import { bathroomRace } from '../../server/bathroom-race.ts'
import { beachRace } from '../../server/beach-race.ts'
import { beach } from '../beach/beach-course.ts'
import { gamesRace } from '../../server/games-race.ts'
import type { HockeyMatch } from '../../server/games-race.ts'
import { track as shed } from '../garage/garage-course.ts'
import { garageRace, trackRace } from '../../server/garage-race.ts'
import { gardenRace } from '../../server/garden-race.ts'
import { kitchenRace } from '../../server/kitchen-race.ts'
import { livingRace } from '../../server/living-race.ts'
import { officeRace } from '../../server/office-race.ts'
import { supermarketRace } from '../../server/supermarket-race.ts'
import { garden } from '../garden/garden-course.ts'
import { gardenUnstick } from '../garden/unstick.ts'
import { bathroom } from '../bathroom/bathroom-course.ts'
import { packBathroom } from '../bathroom/bathroom-motion.ts'
import { bathroomHazards } from '../bathroom/hazards.ts'
import { bedroom } from '../bedroom/bedroom-course.ts'
import { bedroomHazards } from '../bedroom/hazards.ts'
import { bedroomRescue } from '../bedroom/rescue.ts'
import { fixedStep } from '../driving.ts'
import type { Controls } from '../driving.ts'
import type { GarageCar, GarageTrack, LooseProp } from '../garage/garage-physics.ts'
import { officeHazards } from '../office/hazards.ts'
import { officeLedges } from '../office/ledges.ts'
import { office } from '../office/office-course.ts'
import { packOffice } from '../office/office-motion.ts'
import { officeUnstick } from '../office/unstick.ts'
import { nurseryHazards } from '../nursery/hazards.ts'
import { nursery } from '../nursery/nursery-course.ts'
import { nurseryRescue } from '../nursery/rescue.ts'
import { bubbleDrift, carriedAlong } from './layouts/nursery.ts'
import { awakeBaby } from './awake-baby.ts'
import { babyBoss, goneFromCrib } from './baby-boss.ts'
import type { BabyBoss } from './baby-boss.ts'
import { boardedBeach, boardedGarden, boardedKitchen, boardedRaces, boardedSupermarket, roaming } from './boarded-rooms.ts'
import { helpedStars, hidesTicket } from './house.ts'
import type { EventId } from './house.ts'
import type { GarageWorld } from '../garage/garage-physics.ts'
import { layPads, padSurfaces } from './lava-boss.ts'
import { studyLayouts } from './layouts.ts'
import { roomLayouts } from './room-layouts.ts'
import { solidRows } from './rows.ts'
import { circuit } from './layouts/garage.ts'
import { shoppingSpots } from './layouts/supermarket.ts'
import type { Layout } from './layouts.ts'
import { onBoards } from './on-boards.ts'
import { paperFeed, paperStart } from './paper-feed.ts'
import { down, roomRules, starts } from './rules.ts'
import type { Hit, Outcome, Played, Rule, Thing } from './rules.ts'
import type { CourseId } from '../route.ts'

export type BuiltRoom = CourseId
/** The first two rooms are drawn from their own hazards. The others are drawn as a room online is, from what the race says of itself. */
export type DirectRoom = 'bedroom' | 'nursery'
type Collect = { what: string; clock: number; each?: number; count: number; stars: number[]; /** How many earn a star after three losses in a row. */ eased: number; offs: number[]; /** Only the next two are lit. */ ordered?: boolean; /** One that is driven past is crossed off, and the list moves on. */ passes?: boolean; /** How far round the road each lies, 0 to 1, where they are not spread evenly. */ along?: readonly number[] }
export const rules = {
  /** s before "go", and for somebody who is trying the same thing again straight away. */
  countdown: 3, again: 2,
  /** Two laps, at about a minute each: this is played standing at a bus stop. */
  laps: 2,
  /** The rivals, and how quick each is: 1 never lifts (ai-driver.ts). The first is the room's own, the second always Ace. */
  rivals: {
    bedroom: [{ name: 'Button', pace: .83 }, { name: 'Ace', pace: .92 }, { name: 'Pip', pace: .75 }],
    nursery: [{ name: 'Wobble', pace: .87 }, { name: 'Ace', pace: .95 }, { name: 'Pip', pace: .78 }],
    bathroom: [{ name: 'Socks', pace: .87 }, { name: 'Ace', pace: .95 }, { name: 'Pip', pace: .78 }],
    desk: [{ name: 'Scuff', pace: .87 }, { name: 'Ace', pace: .95 }, { name: 'Pip', pace: .78 }],
    games: [{ name: 'Domino', pace: .88 }, { name: 'Ace', pace: .95 }, { name: 'Pip', pace: .79 }],
    living: [{ name: 'Teacup', pace: .87 }, { name: 'Ace', pace: .92 }, { name: 'Pip', pace: .79 }],
    kitchen: [{ name: 'Crumbs', pace: .89 }, { name: 'Ace', pace: .96 }, { name: 'Pip', pace: .8 }],
    garage: [{ name: 'Dusty', pace: .89 }, { name: 'Ace', pace: .96 }, { name: 'Pip', pace: .8 }],
    garden: [{ name: 'Sprout', pace: .9 }, { name: 'Ace', pace: .97 }, { name: 'Pip', pace: .8 }],
    supermarket: [{ name: 'Trundle', pace: .85 }, { name: 'Ace', pace: .91 }, { name: 'Pip', pace: .78 }],
    beach: [{ name: 'Sandy', pace: .88 }, { name: 'Ace', pace: .96 }, { name: 'Pip', pace: .8 }],
  } as Record<BuiltRoom, { name: string; pace: number }[]>,
  /** How near a car's middle has to come to a thing to collect it, in units, and what that gives the boost meter. */
  reach: 34, charge: .25,
  /** Bubble trouble: s to pop them in, how many there are, and how many earn one, two and three stars. */
  /** A bubble on a road of the task's own holds the car that pops it, as the machine's do in the race but not for as long: for how many s, how fast it drifts on in units a second, how high, and how much of its speed the car has back when let go. */
  held: { for: .5, drifts: 190, high: 18, keeps: 1 },
  bubbles: { what: 'bubble', clock: 73, count: 30, stars: [21, 25, 30], eased: 16, offs: [-40, 36, -32, 40, -36] } as Collect,
  /** The paper round: the pieces of a photo of last summer (torn-photo.ts). They ride the paper to the shredder (paper-feed.ts), so `clock` is only the longest it can last. */
  photos: { what: 'piece', clock: 150, count: 8, stars: [4, 6, 8], eased: 3, offs: [] } as Collect,
  /** The shopping list: twelve things in the order of the list, each where the shop keeps it (layouts/supermarket.ts), and one clock for the lot. Only the next two can be had; one that is driven past is crossed off (shopping.ts). */
  shopping: { what: 'item', clock: 58, each: 0, count: shoppingSpots.length, stars: [8, 11, 12], eased: 6, offs: shoppingSpots.map(spot => spot.off), along: shoppingSpots.map(spot => spot.along), ordered: true, passes: true } as Collect,
  /** Shells all the way round the beach, a couple of seconds for each. Where each lies is the trail's own business (layouts/beach.ts). */
  shells: { what: 'shell', clock: 13, each: 2.1, count: 24, stars: [8, 16, 24], eased: 5, offs: [54, -54, 50, -52, 48, -50], ordered: true } as Collect,
  /** The baby on the first lap: this many hits by a toy or a hand and no more, or `eased` once it has won three times running. The rest of it is in baby-boss.ts. */
  baby: { grabs: 2, eased: 4 },
  /** The sleeping giant: they wake when the noise reaches 1. Driving into something at `loudest` units/s is worth all of it, and on the
   *  bed `onBed` times that, and into something soft (a foam dart, a pillow, the snake) `soft` times; ramps and landings are free, since nobody can help those. On the bed a car is silent up to `tiptoe` units/s and
   *  makes `engine` a second for each 100 above it. Noise dies down slowly by itself. On the last lap the alarm rings from the time the car
   *  is under the bed until it reaches the phone. `eased` is what all noise is multiplied by after three losses. The loudest it may have
   *  been for three stars and two. */
  sleeper: { loudest: 1300, least: 90, soft: .2, onBed: 1.6, tiptoe: 270, engine: .085, fades: .006, alarm: .04, eased: .7, quiet: [.6, .8] },
}

export type Pickup = { sample: number; off: number; x: number; y: number; z: number; taken: boolean; shown: boolean; /** Where the car is, while this bubble has it. */ carrying?: { x: number; y: number; z: number } }
export type Result = Outcome
export type Moment = Played | 'gulp' | 'spit' | 'shot' | `chain${number}` | 'puck' | 'puckHard' | 'puckRail' | 'goalOurs' | 'goalTheirs' | 'dud' | 'good' | 'warn' | 'bang' | 'smash' | 'ticket' | 'take' | 'grab' | 'go' | 'beep' | 'lap' | 'alarm' | 'snooze' | 'stir' | 'giggle' | 'knock' | 'clunk' | 'yawn' | 'awake' | 'stomp' | 'slam' | 'close'

/** Nothing more to drive on, but there being something is what takes the Living Room's loose books off its floor (living-race.ts): they lie under the strings. */
const noBooks = [{ kind: 'wood', grip: 1, noRecover: false, tris: [] }]
const wrap = (value: number, n: number) => ((value % n) + n) % n
const plural = (count: number, one: string) => count + ' ' + one + (count === 1 ? '' : 's')
type Pose = (sample: number) => { x: number; y: number; z: number; heading: number }

/** Things to collect all the way round the lap, each on one side of the road or the other, so that there is a line to find. */
export function lay(pose: Pose, n: number, start: number, count: number, offs: number[], along?: readonly number[]): Pickup[] {
  return Array.from({ length: count }, (_, i) => {
    const sample = wrap(start + (along ? along[i] * n : 45 + i * (n - 90) / Math.max(1, count - 1)), n), off = offs[i % offs.length], { x, y, z, heading } = pose(sample)
    return { sample, off, x: x - Math.sin(heading) * off, y: y + Math.cos(heading) * off, z, taken: false, shown: true }
  })
}

type Coming = () => { side: string; eta: number }
/** What a room brings: its track, and its hazards run for whoever is in this try. */
const direct = {
  bedroom: {
    track: bedroom.track as GarageTrack, edges: bedroom.edges,
    run(scene: Scene, seed: number, _hunted?: Coming, loose = false) {
      // With the snake out, its tank is empty.
      const { snake } = bedroom.hazards, spec = loose ? { ...bedroom.hazards, snake: { ...snake, path: snake.path.map(([x, y]) => [x + 1e5, y] as typeof snake.path[number]) } } : bedroom.hazards
      const hazards = bedroomHazards(spec, seed, scene.world, scene.course)
      return { bedroom: hazards, nursery: undefined, step: hazards.step, rescue(session: Session) { hazards.follow(session); return bedroomRescue(session) }, riding: (_car: GarageCar): string | undefined => undefined }
    },
  },
  nursery: {
    track: nursery.track as GarageTrack, edges: nursery.edges,
    run(scene: Scene, seed: number, hunted?: Coming, _loose = false, escaped = () => false) {
      const awake = hunted && awakeBaby(nursery.hazards.baby, hunted), hazards = nurseryHazards(nursery.hazards, seed, scene.world, awake && (clock => escaped() ? goneFromCrib : awake(clock.lulls)))
      return { bedroom: undefined, nursery: hazards, step: hazards.step, rescue: (session: Session) => nurseryRescue(session, sample => nursery.edges[sample]), riding: (car: GarageCar): string | undefined => hazards.carried(car)?.by }
    },
  },
}
/** Every other room is the race that its server runs, but for the Bathroom, whose rules ask about its water, and the Study with its cat on the loose. */
const hosted: Record<Exclude<BuiltRoom, DirectRoom>, (seed: number) => ReturnType<typeof trackRace>> = {
  bathroom: bathroomRace, desk: officeRace, games: gamesRace, living: livingRace, kitchen: () => kitchenRace(), garage: garageRace, garden: seed => gardenRace(undefined, seed), supermarket: supermarketRace, beach: beachRace,
}
/** The Garage without the robot vacuum on its round: it is after the player, or has been put away for the gym circuit. */
const robotless = { ...shed, gym: shed.gym && { ...shed.gym, robot: { ...shed.gym.robot, height: -1 } } }
/** The Study's cat during the paper round: on the floor in the middle of it with its yarn, looking up at whoever goes by in front of it. */
const catSits = { x: -640, y: 318, z: 0, heading: -Math.PI / 2, lift: 0 }, none: Thing[] = []
const collects: Partial<Record<BuiltRoom, Collect>> = { nursery: rules.bubbles, desk: rules.photos, supermarket: rules.shopping, beach: rules.shells }
/** How many earn a star after three losses in a row is each one's `eased`, and there is this much more time for them. */
const longer = 1.2
export const collecting = (room: BuiltRoom, help = false): Collect | undefined => { const spec = collects[room]; return spec && help ? { ...spec, stars: [spec.eased, ...spec.stars.slice(1)], clock: spec.clock * longer, each: spec.each && spec.each * longer } : spec }
type Extras = NonNullable<Parameters<typeof trackRace>[1]>
type Scene = Parameters<Extras>[0]
type Session = Parameters<ReturnType<Extras>['driver']>[0]

const { bed, phone } = bedroom.hazards
/** Is this car up on the bed? */
export const onBed = (car: { x: number; y: number; z: number }) => car.z > bed.z - 30 && car.x > bed.x0 && car.x < bed.x1 && car.y > bed.y0 && car.y < bed.y1

/** One try. Call `step` 120 times a second. `help` is for a driver who has lost three times running. */
/** `again` is for somebody who has just lost this and is straight back in: the countdown is shorter. */
export function campaignEvent(room: BuiltRoom, event: EventId, { seed = 1, help: asked = false, ticket = false, again = false, from: carried }: { seed?: number; help?: boolean; ticket?: boolean; again?: boolean; from?: Result['from'] } = {}) {
  const drawn = room === 'bedroom' || room === 'nursery' ? room : undefined, boss = event !== 'boss' ? undefined : room === 'nursery' ? 'baby' : room === 'bedroom' ? 'sleeper' : 'room'
  // The tasks and bosses have an easier way through, which costs a star. A race gives a star for finishing it, so nobody is ever held up by one.
  const help = asked && event !== 'race'
  let hazards: ReturnType<(typeof direct)[DirectRoom]['run']> | undefined, props: LooseProp[] = [], water: ReturnType<typeof bathroomHazards> | undefined, tot: BabyBoss | undefined, support: Scene['world']['support'] | undefined, rule: Rule | undefined
  /** The side of the crib the car gets to next, and in how long. */
  const coming: Coming = () => {
    const { car, sample } = race.driver(0), speed = Math.max(180, Math.hypot(car.vx, car.vy)), per = race.course.length / n
    return sides.map(({ side, sample: there }) => ({ side, eta: wrap(there - sample, n) * per / speed })).reduce((a, b) => a.eta < b.eta ? a : b)
  }
  // The pool table's game is there from the outset, so that the race clears the table for it before anything is seen.
  const air: HockeyMatch | undefined = room === 'games' && event !== 'race' ? boss ? { pool: { cue: { x: 0, y: 0, heading: 0, pull: 0, shown: false }, balls: [] } } : {} : undefined
  const pads = room === 'living' && event === 'boss' ? layPads(seed) : undefined
  let triangles: GarageWorld['triangles'] = [], idle = 0
  /** Puts the car down on the road just there, if it can stand there: for the Garage's vacuum. */
  let putDown: ((sample: number) => boolean) | undefined
  const watching = () => {
    const { car } = race.driver(0), left = Math.atan2(car.y - catSits.y, car.x - catSits.x) - catSits.heading, bearing = Math.atan2(Math.sin(left), Math.cos(left)), sees = Math.abs(bearing) < 1.5
    return { spot: 0, mood: sees ? 'watch' as const : 'play' as const, since: idle += fixedStep, bearing: sees ? bearing : 0, at: catSits, ball: { x: catSits.x + 62, y: catSits.y - 40, z: 0 } }
  }
  const round = room === 'desk' && event === 'task' ? studyLayouts.paperRound() : undefined, study = round ?? (room === 'desk' && boss ? studyLayouts.catArena() : undefined)
  // Any other room with a road of its own for this (room-layouts.ts): its race is run on that road, with everything else in the room as it is.
  const route = study || event === 'race' ? undefined : roomLayouts[room]?.[event]?.(seed), paved = route && pave(route.track, route.things, room)
  // What stands in the rows beside it is as solid as it is drawn (rows.ts).
  const routed = route && paved && { ...route, track: { ...route.track, colliders: solidRows(route.track.colliders, paved.paving) } }, layout: Layout | undefined = study ?? routed
  /** Puts a car that has come off the raised parts of an event's own road back on them (on-boards.ts). */
  let boards: ReturnType<typeof onBoards> | undefined
  const aboard = (session: Session, how: Parameters<typeof onBoards>[1] = {}) => boards = onBoards(session, { edges: routed!.edges, ...how })
  /** The same on a room's own road, where a car that is off it may also find its own way back: helped as in the room's race, and off the boards as well.
   *  The rivals, who join before the player, are only helped as in the room's race: a race is no harder for what it does. */
  let rivalsJoined = 0
  const afloor = (edges: readonly number[] | undefined, own: Parameters<typeof roaming>[2] = officeUnstick, more?: Parameters<typeof roaming>[3], mine = own) => (session: Session): { step(controls: Controls): unknown; since?: number } =>
    event === 'race' && rivalsJoined < rules.rivals[room].length && ++rivalsJoined ? own(session) : boards = roaming(room, edges, mine, more)(session)
  const race = drawn ? trackRace(routed?.track ?? direct[drawn].track, scene => {
    props = scene.props
    const run = hazards = direct[drawn].run(scene, seed, boss === 'baby' ? () => coming() : undefined, room === 'bedroom' && event === 'task', () => !!tot?.escaped)
    support = scene.world.support
    return { step: cars => run.step(cars), driver: routed && room === 'nursery' && !boss ? session => aboard(session) : afloor(direct[drawn].edges, run.rescue, { chased: room === 'bedroom' && event === 'task', over: () => !!awake }), clear: () => true, moving: true, state: () => ({}) }
  }, sample => (routed?.edges ?? direct[drawn].edges)[sample])
    : room === 'bathroom' ? trackRace(routed?.track ?? bathroom.track, scene => {
      const run = water = bathroomHazards(bathroom.hazards, scene.world)
      support = scene.world.support
      return { step: cars => run.step(cars, scene.props), clear: () => true, moving: true, state: () => ({ bathroom: packBathroom(run) }),
        // The race leaves crashed cars out of what the hazards are given.
        driver(session) { const unstick = routed ? aboard(session, { chased: !!boss }) : afloor(bathroom.edges)(session), { car } = session.state; return { step(controls) { if (car.phase === 'crashed') run.gone(car); unstick.step(controls) } } } }
    }, sample => (routed?.edges ?? bathroom.edges)[sample])
    : study ? trackRace(study.track, scene => {
      // The Study routed out again for its task and for its boss (layouts.ts). In the cat's arena nothing else in the room moves.
      const run = officeHazards(office.hazards, scene.world), ledges = officeLedges(office.shapes), shove = lightBooks(study.track, scene.world), still = !!boss
      return { step(cars) { shove(cars); ledges.step(cars, scene.props); if (!still) run.step(cars) }, clear: () => true, moving: true, state: () => ({ office: packOffice({ clock: run.clock, cat: rule?.cat ?? watching() }) }),
        driver(session) {
          const unstick = officeUnstick(session), { car } = session.state
          return { step(controls) {
            // A car that has come down on the floor beside the paper, high above it, is not left to find that out: back it goes (paper-feed.ts).
            paper?.hold(session, down(car) && !!study.fallen?.(car))
            // A car that is keeping its place against the paper is getting nowhere, and is not stuck.
            if (!paper?.carried()) unstick.step(controls)
          } }
        } }
    }, sample => study.edges[sample])
    : routed && room === 'kitchen'
      // Not once the egg is on the floor or in the pan: then the car stands still, and that is looked at.
      ? boardedKitchen(routed, session => aboard(session, { over: () => (rule?.egg?.().state ?? 'riding') !== 'riding' })) : routed && room === 'garden' ? boardedGarden(seed, routed, session => aboard(session, { chased: true, carried: true })) : boss && room === 'garden' ? boardedGarden(seed, garden, afloor(garden.edges, gardenUnstick, { chased: true }), towClock) : routed && room === 'supermarket' ? boardedSupermarket(seed, routed, session => aboard(session, { chased: !!boss })) : room === 'beach'
      // Its race is on the beach's own road, with others in it. Each car that comes off the ramp, the groyne or the rocks there is put back too.
      ? routed ? boardedBeach(seed, routed, session => aboard(session)) : boardedBeach(seed, beach, session => onBoards(session, { edges: beach.edges }))
    : room === 'garage' && routed && !boss ? trackRace({ ...routed.track, gym: robotless.gym }, () => ({
      // Knocked off the boards of the gym circuit, a car is put back on them (on-boards.ts).
      step() {}, clear: () => true, moving: true, state: () => ({}), driver: session => onBoards(session, { clear: circuit.beam.bells.map(([x, y]) => ({ x, y, z: circuit.beam.high })) }),
    }), sample => routed.edges[sample])
    // So is one that comes off the boards of the vacuum's road. What the vacuum makes of that is in rules.ts.
    : room === 'garage' && boss ? trackRace(routed ? { ...routed.track, gym: robotless.gym } : robotless, () => ({ step() {}, clear: () => true, moving: true, state: () => ({}), driver: session => { putDown = sample => session.recoverNear(sample, 1); return onBoards(session, { chased: true, waits: true }) } }), routed && (sample => routed.edges[sample])) : air ? gamesRace(seed, air) : room === 'living' && event === 'task' ? livingRace(seed, true, noBooks) : pads ? livingRace(seed, false, padSurfaces(pads), world => { triangles = world.triangles }) : event === 'race' && room in boardedRaces ? boardedRaces[room as keyof typeof boardedRaces](seed, afloor) : hosted[room as Exclude<BuiltRoom, DirectRoom>](seed)
  const { n, finishSample } = race.course
  const sides = room !== 'nursery' ? [] : [...new Set(nursery.hazards.baby.spots.map(spot => spot.side))].map(side => {
    const here = nursery.hazards.baby.spots.filter(spot => spot.side === side), { grab } = here[Math.floor(here.length / 2)]
    return { side, sample: race.course.locate(grab.x, grab.y, grab.z).sample }
  })
  const rivals = event === 'race' ? rules.rivals[room].map((rival, i) => ({ ...rival, slot: i + 1, mind: aiDriver(race.course, seed * 10 + i, rival.pace), home: 0 })) : []
  // The player starts at the back, with everyone to pass.
  if (event === 'race') { for (const { slot } of rivals) race.join(slot, undefined, slot - 1); race.join(0, undefined, 3) }
  // The paper round starts out on the paper, facing the way it comes from.
  else if (round) race.join(0, { ...paperStart(), nextGate: 0 }, 1)
  else {
    const from = starts[`${room}/${event}`], { course } = race
    // The finale goes on from the very spot where its first part ended (finish-place.ts), on the bees' stretch, where no round of the race starts again.
    race.join(0, from === undefined ? undefined : room === 'garden' && boss ? { ...course.pose(from), nextGate: course.gates.filter(gate => course.ahead(gate.sample) < course.ahead(from)).length } : race.restartNear(from, 1))
  }
  // The Garage's own race helps nobody but the player here (boarded-rooms.ts), and a rival has no Recover button to press. Lying for ever on the mower's handle, past
  // the jump, one sets the blade off again and again, and that throws whoever comes over the jump off it. So rivals are helped as in the other rooms.
  const helpers = new Map(room !== 'garage' ? [] : rivals.map(({ slot }) => { const { car, recover } = race.driver(slot); return [slot, officeUnstick({ state: { car }, course: race.course, recover } as Session)] }))
  const me = race.driver(0), task = collecting(room, help) ?? rules.bubbles, ordered = !!task.ordered, high = room === 'nursery' ? 45 : 80
  /** The pieces the car has, in the order it took them: the shredder takes the last one back with the car. */
  const has: number[] = []
  let warned = false
  const paper = round && paperFeed({ course: race.course, car: me.car, count: task.count, seed, lost() { run.moments.push('dud') }, close() { tell('close') }, bump() { run.moments.push('bang') },
    shredded() {
      run.moments.push('smash')
      const back = has.pop()
      if (back === undefined) return
      pickups[back].shown = false
      run.taken--
      // Said once: it is the one thing here that cannot be seen happening.
      if (!warned) { warned = true; run.said = { text: 'The shredder took a piece back.', seconds: 2.6 } }
    } })
  // A road of a room's own may say where its things lie (layouts/beach.ts).
  const pickups = event !== 'task' || !collects[room] ? [] : paper ? paper.pickups : (routed as { pickups?: Pickup[] } | undefined)?.pickups ?? lay(race.course.pose, n, finishSample, task.count, task.offs, task.along)
  // One of the nine pieces of the holiday ticket is at the edge of the road in every room of the house, until it is found: the road of its race, so not where an event has one of its own.
  const hidden = ticket && !layout ? hidesTicket[room] : undefined, piece = hidden && lay(race.course.pose, n, hidden[0], 1, [hidden[1]])[0]
  const run = {
    phase: 'countdown' as 'countdown' | 'running' | 'done', left: again ? rules.again : rules.countdown, time: 0,
    /** s left of a task. */
    clock: task.clock, taken: 0,
    /** The most grabs there may be, and how many there have been. */
    allowed: help ? rules.baby.eased : rules.baby.grabs, grabs: 0,
    /** How near the sleeper is to waking, 0 to 1, the loudest it has been, and whether the last lap's alarm is ringing. */
    noise: 0, loudest: 0, alarm: 'waiting' as 'waiting' | 'ringing' | 'stopped',
    result: undefined as Result | undefined,
    /** Near misses in a boss: each fills the boost meter (near-miss.ts). */
    close: 0,
    /** Something to tell the player, and for how many seconds. */
    said: undefined as { text: string; seconds: number } | undefined, found: false,
    state: race.garageState(),
    /** What has happened since they were last read, for the sounds, and what each car has run into. */
    moments: [] as Moment[], heard: [] as NonNullable<ReturnType<typeof race.garageState>['hits']>,
  }
  // Bubble trouble on its own road (layouts/nursery.ts): the bubbles drift, and what carries a car lets it go the way that road goes.
  const afloat = routed && room === 'nursery' ? { drift: bubbleDrift(pickups, race.course.pose, sample => routed.edges[sample % n]), face: carriedAlong(race.course) } : undefined
  afloat?.drift(0)
  if (afloat) hazards!.nursery!.clock.popped.fill(true)
  /** The bubble that has the car, if one does: for how long, from where on the road and how far to its side, and how fast it was going. */
  let held: { t: number; sample: number; off: number; z: number; speed: number; turned: number } | undefined
  let carrier: Pickup | undefined
  function float(car: GarageCar) {
    const h = held!, { for: long, drifts, high, keeps } = rules.held, t = h.t += fixedStep, ease = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c) }
    if (car.phase === 'crashed') { if (carrier) carrier.carrying = undefined; held = carrier = undefined; return }
    const now = wrap(h.sample + drifts * t / per, n), { x, y, heading } = race.course.pose(now), ground = Math.max(h.z, routed!.track.points[Math.round(now) % n][2]), done = t >= long, speed = done ? Math.max(drifts, h.speed * keeps) : drifts
    const facing = h.turned + Math.atan2(Math.sin(heading - h.turned), Math.cos(heading - h.turned)) * ease(t / .3), z = ground + high * ease(t / .2) + 2 * Math.sin(t * 9)
    Object.assign(car, { x: x - Math.sin(heading) * h.off, y: y + Math.cos(heading) * h.off, z, heading: facing, roll: done ? 0 : .12 * Math.sin(t * 8), pitch: 0, vx: speed * Math.cos(facing), vy: speed * Math.sin(facing), vz: 0, turn: 0, phase: 'jump', airborneFor: 0, pitchAtTakeoff: 0, peak: z, launchKind: 'bubble' })
    // The bubble that was popped is the one that has the car, until it lets go (pickup-view.ts).
    if (carrier) carrier.carrying = done ? undefined : { x: car.x, y: car.y, z: car.z }
    if (done) held = carrier = undefined
  }
  const tell = (name: Moment) => { if (name === 'close') run.close++; run.moments.push(name) }
  // How far the player has come by the road, in units, however the lap is counted. Going back counts backwards.
  const per = race.course.length / n, from = me.sample
  let came = 0, before = from
  rule = event === 'race' || collects[room] && event === 'task' ? undefined : roomRules[`${room}/${event}`]?.({
    race, seed, ease: help, again, from: carried, per, water: () => run.state.water, support, bathroom: water, air, pads: pads && { pads, triangles },
    along: () => came * per, place: units => race.course.pose(wrap(from + units / per, n)), lap: () => Math.max(0, Math.floor((came * per + 60) / race.course.length)),
    moment: tell, say: (text, seconds = 2) => { run.said = { text, seconds } }, putDown: units => !!putDown?.(wrap(from + units / per, n)), putBack: () => boards?.since ?? Infinity,
  })
  if (rule?.opens) run.left = 0
  // What a rule sets out on the air hockey or the pool table is there to see before the first step.
  if (air && rule) run.state = race.garageState()
  if (boss === 'baby') rule = tot = babyBoss({
    race, seed, ease: help, sides, allowed: run.allowed, strikes: () => run.grabs, strike: () => { run.grabs++ },
    napping: () => { const { clock, baby } = hazards!.nursery!; return baby().actAt(clock.time).act.kind === 'nap' },
    lull: () => { const { clock } = hazards!.nursery!, last = clock.lulls.at(-1); return last === undefined ? undefined : clock.time - last },
    moment: tell, say: (text, seconds = 2) => { run.said = { text, seconds } },
  })
  // What the room is drawn from was noted before there were any rules: note it again, so that the countdown shows the Study's cat and its yarn
  // where the rules have put them.
  if (layout && rule) run.state = race.garageState()
  if (rule?.rogue) run.state.rogue = rule.rogue()
  let riding: string | undefined, laps = 0, stirred = false, upTo = 0
  // The next two glow stars are lit. Taking the second gives up the first.
  const show = () => { if (ordered) pickups.forEach((pickup, i) => { pickup.shown = i >= upTo && i < upTo + 2 }) }
  show()

  /** How far a car has come, in laps. The grid is behind the line. */
  function far(slot: number) {
    const { laps, gate, sample } = race.driver(slot), ahead = wrap(sample - finishSample, n) / n
    return laps + (gate === 0 && ahead > .5 ? ahead - 1 : ahead)
  }
  const position = () => 1 + rivals.filter(({ slot, home }) => home || far(slot) > far(0)).length
  /** How much of it is done, 0 to 1, for whoever is told that they lost. Nobody loses a race, so it has none. */
  const done = () => event === 'race' ? undefined : collects[room] && event === 'task' ? Math.min(1, run.taken / task.stars[0]) : rule ? rule.done?.()
    // Once they are up it is the way to the line that counts.
    : boss === 'sleeper' ? Math.max(0, Math.min(1, far(0) / rules.laps)) : undefined

  function finish(stars: number, line: string, from?: Result['from'], ending?: Result['ending']) {
    run.phase = 'done'
    run.result = { stars: help ? Math.min(helpedStars, stars) : stars, line, from, ending }
  }
  function judge() {
    const over = rule?.outcome()
    if (over) finish(over.stars, over.line, over.from, over.ending)
    if (rule) return
    if (event === 'race') {
      if (me.laps < rules.laps) return
      const [own, ace] = rivals, { name } = own
      finish(1 + Number(!own.home) + Number(!ace.home), !own.home && !ace.home ? `You beat ${name} and Ace!` : !own.home ? `You beat ${name}. Ace got away.`
        : !ace.home ? `You beat Ace, but not ${name}.` : `You came ${position() === 3 ? 'third' : 'last'}. ${name} is still ahead of you.`)
    } else if (event === 'task') {
      if (pickups.some(pickup => !pickup.taken) && upTo < task.count && run.clock > 0) return
      const stars = task.stars.filter(least => run.taken >= least).length, one = task.what
      finish(stars, stars === 3 ? paper ? 'Every piece saved!' : `Every ${one}, with ${run.clock.toFixed(1)} s to spare!` : stars ? plural(run.taken, one) + '.' : `${plural(run.taken, one)}. You need ${task.stars[0]}.`)
    } else if (awake) { const how = awake.outcome(); if (how) finish(how.stars, how.line) }
    else if (me.laps >= rules.laps) {
      const stars = 3 - rules.sleeper.quiet.filter(most => run.loudest > most).length
      finish(stars, stars === 3 ? 'Silent as a sock. Still snoring!' : stars === 2 ? 'They stirred, and slept on.' : 'That was close. One eye was open.')
    }
  }
  /** The sleeping giant's rules: what makes noise, and the alarm on the last lap. */
  function listen(car: GarageCar, hit?: (typeof run.heard)[number]) {
    const { loudest, least, soft: hushed, onBed: louder, tiptoe, engine, fades, alarm, eased } = rules.sleeper, here = onBed(car)
    let noise = 0
    if (hit && hit[1] !== 'bump' && hit[1] !== 'landing' && hit[2] > least) noise += hit[2] / loudest * (here ? louder : 1) * (hit[1] === 'soft' ? hushed : 1)
    if (here) noise += engine * Math.max(0, Math.hypot(car.vx, car.vy) - tiptoe) / 100 * fixedStep
    if (run.alarm === 'waiting' && me.laps === rules.laps - 1 && wrap(me.sample - alarmFrom, n) < 60) { run.alarm = 'ringing'; run.moments.push('alarm') }
    if (run.alarm === 'ringing') {
      noise += alarm * fixedStep
      if (here && Math.hypot(car.x - phone.x, car.y - phone.y) < 95) { run.alarm = 'stopped'; run.moments.push('snooze') }
    }
    run.noise = Math.max(0, Math.min(1, run.noise + noise * (help ? eased : 1) - fades * fixedStep))
    run.loudest = Math.max(run.loudest, run.noise)
    if (run.noise >= 1) return wake()
    if (run.noise > .6 !== stirred) { stirred = !stirred; if (stirred) run.moments.push('stir') }
  }
  /** They get up and come for the car, and that is that. */
  let awake: Giant | undefined
  function wake() {
    run.alarm = 'stopped'
    run.moments.push('awake')
    awake = giant({ car: me.car, support, hem: hazards!.bedroom!.duvet.hem, moment: tell })
  }
  const alarmFrom = room === 'bedroom' ? race.course.locate((bed.x0 + bed.x1) / 2 - 300, -1160, 0).sample : 0

  function step(controls: Controls) {
    if (run.phase === 'done') return
    if (run.phase === 'countdown') {
      const before = Math.ceil(run.left)
      run.left -= fixedStep
      if (run.left > 0) { if (Math.ceil(run.left) < before) run.moments.push('beep'); return }
      run.phase = 'running'
      if (!rule?.opens) run.moments.push('go')
    }
    if (tot?.scene) return tot.film()
    if (awake) {
      awake.step()
      hazards!.bedroom!.rise(awake.leaving)
      if (awake.scene) return judge()
    }
    run.time += fixedStep
    const racing = rivals.filter(rival => !rival.home), cars = [0, ...racing.map(({ slot }) => slot)].map(slot => race.driver(slot).car)
    const theirs = racing.map(({ slot, mind }) => ({ slot, controls: mind.drive(race.driver(slot), cars.filter(car => car !== race.driver(slot).car)) }))
    race.step([{ slot: 0, controls: rule?.before?.(controls) ?? controls }, ...theirs], true, true)
    for (const { slot, controls } of theirs) helpers.get(slot)?.step(controls)
    for (const rival of racing) if (race.driver(rival.slot).laps >= rules.laps && me.laps < rules.laps) rival.home = run.time
    // Lying under the road that it has come off, it is as far on as it was up there, whatever other stretch of it is down here.
    const sample = boards?.fell ?? me.sample, moved = wrap(sample - before, n)
    came += moved > n / 2 ? moved - n : moved
    before = sample
    if (me.laps > laps) { laps = me.laps; run.moments.push('lap') }

    const { car } = me, by = hazards?.riding(car), { hits } = run.state = race.garageState()
    // Ones nobody has read yet are kept, but not for ever.
    if (hits) run.heard = [...run.heard, ...hits].slice(-12)
    if (by === 'hand' && by !== riding) { run.grabs++; run.moments.push('grab') }
    if (afloat && (by || riding)) afloat.face(car)
    if (held) float(car)
    // The machine's own bubbles are not blown while the task's are out: two kinds would be one too many.
    if (afloat) hazards!.nursery!.clock.popped.fill(true)
    afloat?.drift(run.time)
    riding = by
    if (boss === 'sleeper' && !awake) listen(car, hits?.find(([slot]) => slot === 0))
    rule?.step((hits ?? []) as unknown as Hit[])
    if (rule?.rogue) run.state.rogue = rule.rogue()
    if (rule?.belt) run.state.belt = rule.belt()
    if (piece && !run.found && car.phase !== 'crashed' && Math.abs(car.z - piece.z) < 60 && Math.hypot(car.x - piece.x, car.y - piece.y) < 42) { run.found = true; run.moments.push('ticket') }
    paper?.step()
    if (event === 'task') run.clock = Math.max(0, run.clock - fixedStep)
    // The shopping list moves on from whatever has been driven past.
    if (task.passes && pickups[upTo] && !pickups[upTo].taken && wrap(sample - pickups[upTo].sample - 9, n) < n / 3) { upTo++; run.moments.push('dud'); show() }
    for (const [i, pickup] of pickups.entries()) {
      if (pickup.taken || !pickup.shown || car.phase === 'crashed' || Math.abs(car.z - pickup.z) > high || Math.hypot(car.x - pickup.x, car.y - pickup.y) > rules.reach + (ordered ? 8 : 0)) continue
      pickup.taken = true
      run.taken++
      has.push(i)
      if (ordered) { run.clock += task.each! * (i + 1 - upTo); upTo = i + 1 }
      car.charge = Math.min(1, (car.charge ?? 1) + rules.charge)
      if (afloat && !held && !by) { carrier = pickup; const at = race.course.locate(car.x, car.y, car.z).sample, { x, y, heading } = race.course.pose(at); held = { t: 0, sample: at, off: (car.y - y) * Math.cos(heading) - (car.x - x) * Math.sin(heading), z: car.z, speed: Math.hypot(car.vx, car.vy), turned: car.heading } }
      run.moments.push('take')
      show()
      break
    }
    judge()
  }
  /** Every car still on the track, by slot. */
  const cars = (): (GarageCar | undefined)[] => [me.car, ...[1, 2, 3].map(slot => rivals.find(rival => rival.slot === slot && !rival.home) && race.driver(slot).car)]
  /** The next thing on the road to collect. */
  const next = () => pickups.filter(pickup => pickup.shown && !pickup.taken).map(pickup => ({ ...pickup, ahead: wrap(pickup.sample - me.sample + 6, n) })).sort((a, b) => a.ahead - b.ahead)[0] ?? rule?.goal?.()
  /** What the event has laid out in the room, and whatever of that moves. */
  // A room's own road is drawn in one piece (paving.ts); the Study's are paper and fences, and stay as they are.
  const own: Thing[] | undefined = paved && [...paved.rest, { kind: 'road', x: 0, y: 0, z: 0, heading: 0, road: paved.paving }]
  const laid = (): Thing[] => layout ? paper ? [...layout.things, ...paper.things()] : own ?? layout.things : none
  return { get giant() { return awake }, /** Is the car in a bubble of the task's own? */ get floating() { return !!held }, room, event, boss, rule, tot, piece, next, run, race, hazards, props, pickups, rivals, me, task, step, cars, position, far, done, laid, paper, /** Is it on a road of its own (layouts.ts)? */ own: !!layout }
}
export type CampaignEvent = ReturnType<typeof campaignEvent>
