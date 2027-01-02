// Draws the rooms from the Bathroom on. Each is drawn as it is online: from what its race says of itself, by the renderer that online rooms use.
import { Application, INDEXFORMAT_UINT32, SEMANTIC_POSITION, SEMANTIC_TEXCOORD1, Vec3 } from 'playcanvas'
import type { Entity, MeshInstance, RenderComponent, StandardMaterial, Texture } from 'playcanvas'
import type { roomModels } from '../driver-models.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import { garageCars } from '../garage/cars.ts'
import type { GarageCar } from '../garage/garage-physics.ts'
import type { BuiltRoom, CampaignEvent, DirectRoom } from './events.ts'
import { vacuumView } from './vacuum-view.ts'

type RoomDraw = ReturnType<typeof roomModels>
type Frame = Parameters<RoomDraw>[0]
export type HostedRoom = Exclude<BuiltRoom, DirectRoom>
const renderers: Record<HostedRoom, () => Promise<(canvas: HTMLCanvasElement, colours: number[]) => Promise<RoomDraw>>> = {
  bathroom: async () => (await import('../bathroom/bathroom-room-render.ts')).bathroomRoomRenderer,
  desk: async () => (await import('../office/office-room-render.ts')).officeRoomRenderer,
  games: async () => (await import('../games/games-room-render.ts')).gamesRoomRenderer,
  living: async () => (await import('../living/living-room-render.ts')).livingRoomRenderer,
  kitchen: async () => (await import('../kitchen/kitchen-room-render.ts')).kitchenRoomRenderer,
  garage: async () => (await import('../garage/garage-room-render.ts')).garageRoomRenderer,
  garden: async () => (await import('../garden/garden-room-render.ts')).gardenRoomRenderer,
  supermarket: async () => (await import('../supermarket/supermarket-room-render.ts')).supermarketRoomRenderer,
  beach: async () => (await import('../beach/beach-room-render.ts')).beachRoomRenderer,
}
type Pose = GarageCar | undefined

/** How far the picture is moved from the car towards whatever is after it, so that it is seen coming. */
/** How far the picture may lean off the car: under a third of the way to the nearest edge of the screen. A phone held upright shows
 *  little to either side, and a lean made for a wide screen put the car at the very edge of it. */
const room = () => { const wide = innerWidth / Math.max(1, innerHeight), high = Math.min(455 / wide, 650 / 1.5); return .3 * Math.min(high, high * wide) }
export function leaning() {
  let x = 0, y = 0
  return (car: { x: number; y: number }, threat: { x: number; y: number } | undefined, delta: number) => {
    const dx = threat ? threat.x - car.x : 0, dy = threat ? threat.y - car.y : 0, far = Math.hypot(dx, dy), wish = threat && far < 900 ? Math.min(190, room(), far * .5) / Math.max(1, far) : 0, ease = 1 - Math.exp(-delta / 350)
    x += (dx * wish - x) * ease
    y += (dy * wish - y) * ease
    return [x, y]
  }
}

/** The pool table without the race's ramp on it: the ramp's planks and rails are hidden, and its shadow, which is baked into the
 *  room's picture of where the sun arrives (games-render.ts), is painted out of the top of the table round where it stood. `bare`
 *  false puts both back. */
const rampShade = { x: [2.2, 3.12], z: [-2.2, -1.5], over: .775, soft: .1 }
const asBaked = new Map<Texture, Uint8Array>()
let tableBare = false
async function bareTable(app: { root: { findComponents(kind: string): unknown[] } }, bare: boolean) {
  if (bare === tableBare) return
  const table = (app.root.findComponents('render') as RenderComponent[]).filter(render => render.entity.name === 'room.pool' || render.entity.name === 'room.ramps')
  for (const render of table) for (const instance of render.meshInstances ?? []) if (render.entity.name === 'room.ramps' || ['timber', 'satin', 'matte'].includes(instance.material?.name ?? '')) instance.visible = !bare
  tableBare = bare
  // The two pictures the room is lit by: where the sun arrives, and the light from everywhere else.
  const cloth = table[0]?.meshInstances?.find(instance => instance.material?.name === 'baize')?.material as StandardMaterial | undefined
  const pictures = [(cloth?.getParameter('gamesShade') as { data?: Texture } | undefined)?.data, cloth?.lightMap].filter(Boolean) as Texture[]
  // Each is read back once, as it was sent.
  for (const texture of pictures) if (!asBaked.has(texture)) {
    if (!bare) return
    asBaked.set(texture, new Uint8Array(await texture.read(0, 0, texture.width, texture.height)))
  }
  if (bare !== tableBare) return
  const { x: [x0, x1], z: [z0, z1], over, soft } = rampShade, edge = (v: number, a: number, b: number) => Math.max(0, Math.min(1, (v - a) / soft, (b - v) / soft)), spot = new Vec3()
  // The top of the table round the ramp, each corner with where it is in the pictures; and some cloth out in the open, to go by.
  type Corner = { x: number; y: number; z: number; u: number; v: number }
  const faces: Corner[][] = [], open: Corner[][] = []
  if (bare) for (const render of table) for (const instance of render.meshInstances ?? []) {
    const mesh = instance.mesh, at: number[] = [], uv: number[] = [], order: number[] = [], where = instance.node.getWorldTransform()
    // The race's tape is still there as this is done, and is not what the light falls on.
    if (!instance.visible || !mesh || instance.material?.name === 'tape') continue
    mesh.getPositions(at); mesh.getUvs(1, uv); mesh.getIndices(order)
    const whole = (name: string) => mesh.vertexBuffer.format.elements.some(e => e.name === name && e.normalize) ? 1 / 65535 : 1, scale = whole(SEMANTIC_POSITION), fine = whole(SEMANTIC_TEXCOORD1)
    const corner = (i: number): Corner => { const { x, y, z } = where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(scale)); return { x, y, z, u: uv[2 * i] * fine, v: uv[2 * i + 1] * fine } }
    for (let k = 0; k < order.length; k += 3) {
      const face = [corner(order[k]), corner(order[k + 1]), corner(order[k + 2])]
      if (face.some(c => c.y < over)) continue
      if (Math.max(...face.map(c => c.x)) > x0 && Math.min(...face.map(c => c.x)) < x1 && Math.max(...face.map(c => c.z)) > z0 && Math.min(...face.map(c => c.z)) < z1) faces.push(face)
      if (instance.material?.name === 'baize') open.push(face)
    }
  }
  for (const texture of pictures) {
    const { width, height } = texture, was = asBaked.get(texture)!, data = was.slice(), step = was.length / (width * height), colours = Math.min(3, step)
    // What the cloth beside the ramp's shadow is lit by is what the cloth under it is given.
    const beside: number[][] = [[], [], []]
    const each = (face: Corner[], found: (i: number, x: number, z: number) => void) => {
      const [a, b, c] = face.map(corner => ({ ...corner, u: corner.u * width, v: corner.v * height })), area = (b.u - a.u) * (c.v - a.v) - (c.u - a.u) * (b.v - a.v)
      if (Math.abs(area) < 1e-6) return
      for (let row = Math.max(0, Math.floor(Math.min(a.v, b.v, c.v) - 1)); row <= Math.min(height - 1, Math.ceil(Math.max(a.v, b.v, c.v) + 1)); row++) for (let col = Math.max(0, Math.floor(Math.min(a.u, b.u, c.u) - 1)); col <= Math.min(width - 1, Math.ceil(Math.max(a.u, b.u, c.u) + 1)); col++) {
        const u = col + .5, v = row + .5, wb = ((u - a.u) * (c.v - a.v) - (c.u - a.u) * (v - a.v)) / area, wc = ((b.u - a.u) * (v - a.v) - (u - a.u) * (b.v - a.v)) / area, wa = 1 - wb - wc, slack = -.6 / Math.sqrt(Math.abs(area))
        if (wa >= slack && wb >= slack && wc >= slack) found(step * (row * width + col), wa * a.x + wb * b.x + wc * c.x, wa * a.z + wb * b.z + wc * c.z)
      }
    }
    for (const face of open) each(face, (i, x, z) => { if (x > x0 - .3 && x < x0 - .06 && z > z0 + .1 && z < z1 - .25) for (let k = 0; k < colours; k++) beside[k].push(was[i + k]) })
    const sunny = beside.slice(0, colours).map(all => all.sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0)
    for (const face of faces) each(face, (i, x, z) => {
      const by = edge(x, x0, x1) * edge(z, z0, z1)
      for (let k = 0; k < colours; k++) data[i + k] = Math.max(data[i + k], Math.round(was[i + k] + (Math.max(sunny[k], was[i + k]) - was[i + k]) * by))
    })
    const canvas = document.createElement('canvas'), image = new ImageData(width, height)
    Object.assign(canvas, { width, height })
    for (let i = 0; i < width * height; i++) for (let k = 0; k < 4; k++) image.data[4 * i + k] = step === 4 ? data[4 * i + k] : k < 3 ? data[i * step] : 255
    canvas.getContext('2d')!.putImageData(image, 0, 0)
    texture.setSource(canvas)
    // Sent off now, while the loading screen is up, and not with the first picture.
    texture.upload()
  }
}

type Corners = { x: number; y: number; z: number }[]
type Scene = { root: { findComponents(kind: string): unknown[]; findByName(name: string): unknown } }
/** Takes something out of a room whose furniture is all one model, and puts it back: its triangles are found by where they stand, in metres
 *  in the scene's own axes, there and in what throws the room's shade, and drawn with no size. `piece` is told of each finish it is made of,
 *  and which corners of that one's mesh make up its triangles. */
export function partOfRoom(app: Scene, its: (corners: Corners) => boolean, piece?: (of: MeshInstance, corners: number[]) => void) {
  const spot = new Vec3(), swaps: ((shown: boolean) => void)[] = []
  for (const render of app.root.findComponents('render') as RenderComponent[]) for (const instance of render.meshInstances ?? []) {
    const { mesh, node } = instance
    if (!mesh) continue
    const where = node.getWorldTransform(), at: number[] = []
    if (render.entity.name === 'room.') {
      const order: number[] = [], whole = mesh.vertexBuffer.format.elements.some(e => e.name === SEMANTIC_POSITION && e.normalize) ? 1 / 65535 : 1
      mesh.getPositions(at); mesh.getIndices(order)
      const corner = (i: number) => { const { x, y, z } = where.transformPoint(spot.set(at[3 * i], at[3 * i + 1], at[3 * i + 2]).mulScalar(whole)); return { x, y, z } }
      const found: number[] = []
      for (let k = 0; k < order.length; k += 3) if (its([corner(order[k]), corner(order[k + 1]), corner(order[k + 2])])) found.push(k)
      if (!found.length) continue
      piece?.(instance, found.flatMap(k => order.slice(k, k + 3)))
      const buffer = mesh.indexBuffer[0]
      swaps.push(shown => {
        const kept = buffer.lock(), Whole = buffer.getFormat() === INDEXFORMAT_UINT32 ? Uint32Array : Uint16Array, into = ArrayBuffer.isView(kept) ? new Whole(kept.buffer as ArrayBuffer, kept.byteOffset, order.length) : new Whole(kept)
        for (const k of found) for (let j = 0; j < 3; j++) into[k + j] = order[shown ? k + j : k]
        buffer.unlock()
      })
    } else if (render.entity.name === 'Room shadows') {
      mesh.getPositions(at)
      const without = at.slice()
      let some = false
      for (let i = 0; i < at.length; i += 9) if (its([0, 3, 6].map(k => ({ x: at[i + k], y: at[i + k + 1], z: at[i + k + 2] })))) { some = true; for (let k = 3; k < 9; k++) without[i + k] = at[i + k % 3] }
      if (some) swaps.push(shown => { mesh.setPositions(shown ? at : without); mesh.update() })
    }
  }
  return (shown: boolean) => swaps.forEach(swap => swap(shown))
}

/** The Nursery without its race's bubble machine, whose bubbles are not blown in the bubble task (events.ts). The machine is part of the
 *  room's one model; its hoop is a thing of its own. `box` is where it stands, in metres in the scene's own axes. `shown` puts all of it back. */
type Bounds = { x: [number, number]; y: [number, number]; z: [number, number] }
const machines = new WeakMap<object, (shown: boolean) => void>()
export function showBubbleMachine(app: Scene, box: Bounds, shown: boolean) {
  if (!machines.has(app)) {
    // As it was built until it first has to go.
    if (shown) return
    /** Is a triangle the machine's: all of it where that stands, and not lying on the floor? */
    const machine = partOfRoom(app, corners => corners.every(({ x, y, z }) => x > box.x[0] && x < box.x[1] && y > box.y[0] - .004 && y < box.y[1] && z > box.z[0] && z < box.z[1]) && corners.some(({ y }) => y > box.y[0] + .002))
    const hoop = app.root.findByName('Hoop') as { enabled: boolean } | null
    machines.set(app, shown => { machine(shown); if (hoop) hoop.enabled = shown })
  }
  machines.get(app)!(shown)
}

/** What each room's model marks its race's road with: tape, paint. The Beach's marks are in with its sand and shells (sand-road.ts). */
const roadMarks: Partial<Record<string, string[]>> = { beach: [], garden: ['paint', 'chalk'], garage: ['Masking tape'] }
/** The tape and arrows on a room's floor mark the road of its race. An event on a road of its own (layouts.ts) is drawn without them. */
export function showRaceRoad(app: { root: { findComponents(kind: string): unknown[] } }, room: string, shown: boolean) {
  const marks = roadMarks[room] ?? ['tape']
  for (const render of app.root.findComponents('render') as RenderComponent[]) for (const instance of render.meshInstances ?? []) if (marks.includes(instance.material?.name ?? '')) instance.visible = shown
}

/** The Living Room's own camera only ever looks across the room one way. This brings it round to stand on any side of what it looks at, as far off and as
 *  high up as it was: `angle` as in a SharedView, or nothing for the race's own view. */
function turning(app: { root: { findByName(name: string): unknown } }) {
  const camera = app.root.findByName('Camera') as Entity, usual = camera.lookAt.bind(camera)
  let angle: number | undefined
  camera.lookAt = ((...args: Parameters<typeof usual>) => {
    const [at] = args as unknown[]
    if (angle !== undefined && at instanceof Vec3) {
      const from = camera.getPosition(), level = Math.hypot(from.x - at.x, from.z - at.z)
      camera.setPosition(at.x + Math.cos(angle) * level, from.y, at.z + Math.sin(angle) * level)
    }
    usual(...args)
  }) as typeof camera.lookAt
  return (to?: number) => { angle = to }
}

export async function roomView(canvas: HTMLCanvasElement, room: HostedRoom, first: GarageCarModel[]) {
  // The renderer reads this again whenever a car changes.
  const colours = first.map(car => car.tint), models = first.map(car => garageCars.findIndex(({ id }) => id === car.id)), painted = [...models]
  const create = await renderers[room]()
  canvas.id ||= 'campaign-room'
  const draw = await create(canvas, colours), app = Application.getApplication(canvas.id)!
  const lean = leaning(), turn = room === 'living' ? turning(app) : undefined, swallows = room === 'garage' ? vacuumView(app) : undefined
  // The Kitchen's race has a shortcut, which its other two events are shown without.
  let shortcut: ((shown: boolean) => void) | undefined
  /** What marks the Beach's race in its sand, which its other two events are shown without. */
  let marks: ((shown: boolean) => void) | undefined
  let round = 0, state: CampaignEvent['run']['state'], props: Frame['desk'] extends infer D ? D extends { props: infer P } ? P : never : never
  /** Everything as it was one step ago. */
  function note(game: CampaignEvent) {
    state = game.run.state
    props = game.race.propChanges() as typeof props
  }
  /** Fetches the cars there are to be, if they are not here yet: unpacking one holds the picture up. */
  async function cars() {
    // Once more, for one that was asked for while another was on its way in its place.
    for (let go = 0; go < 2; go++) { draw.syncModels({ desk: { models: models.map((index, slot) => [slot, index]) } } as unknown as Frame); await draw.settled() }
  }
  void cars()
  return {
    app, world: draw.world, note,
    setCar(i: number, car: GarageCarModel) {
      const index = garageCars.findIndex(({ id }) => id === car.id)
      colours[i] = car.tint
      if (index === painted[i]) return
      models[i] = painted[i] = index
    },
    /** Whatever has to be ready before `begin`, while the loading screen is still up. */
    async prepare(event: CampaignEvent['event']) {
      if (room === 'kitchen' && event !== 'race') shortcut ??= await (await import('./no-shortcut.ts')).shortcutView(app)
      if (room === 'beach' && event !== 'race') marks ??= (await import('./sand-road.ts')).raceMarks(app)
      // On the pool table the boss has no road at all: neither the race's tape and arrows nor its wooden ramps.
      if (room === 'games') await bareTable(app, event === 'boss')
      await cars()
    },
    begin(game: CampaignEvent) {
      round++
      note(game)
      showRaceRoad(app, room, !game.own && !tableBare)
      shortcut?.(!game.own)
      marks?.(!game.own)
    },
    /** `part` is how far this picture is from the last step but one to the last. `jolt` is how far the picture is knocked aside this
     *  instant, in units, when something has hit the car. */
    draw(game: CampaignEvent, poses: Pose[], part: number, delta: number, recovery: number, threat?: { x: number; y: number }, still?: { x: number; y: number; z: number; boundary?: { width: number; angle?: number } }, jolt = 0) {
      turn?.(still?.boundary?.angle)
      swallows?.(game.rule?.swallow?.())
      const me = poses[0]!, [x, y] = lean(me, threat, delta)
      // The picture follows this instead of the car itself.
      poses = [...poses, { ...me, x: me.x + x + jolt, y: me.y + y + jolt }]
      const cars = poses.map(car => car && { ...car })
      const desk = { models: models.map((index, slot) => [slot, index]), garage: state, nextGarage: game.run.state, props, nextProps: game.race.propChanges(), progress: part, round,
        cars: poses.map((car, i) => car && { ...car, recovery: i && i < 4 ? 0 : recovery - (game.rule?.spat?.() ?? 0) }) }
      draw({ cars, desk, camera: still } as unknown as Frame, 4, delta)
    },
  }
}
