// Draws the rooms from the Bathroom on. Each is drawn as it is online: from what its race says of itself, by the renderer that online rooms use.
import { Application } from 'playcanvas'
import type { RenderComponent } from 'playcanvas'
import type { roomModels } from '../driver-models.ts'
import type { GarageCarModel } from '../garage/cars.ts'
import { garageCars } from '../garage/cars.ts'
import type { GarageCar } from '../garage/garage-physics.ts'
import type { BuiltRoom, CampaignEvent, DirectRoom } from './events.ts'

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
export function leaning() {
  let x = 0, y = 0
  return (car: { x: number; y: number }, threat: { x: number; y: number } | undefined, delta: number) => {
    const dx = threat ? threat.x - car.x : 0, dy = threat ? threat.y - car.y : 0, far = Math.hypot(dx, dy), wish = threat && far < 900 ? Math.min(190, far * .5) / Math.max(1, far) : 0, ease = 1 - Math.exp(-delta / 350)
    x += (dx * wish - x) * ease
    y += (dy * wish - y) * ease
    return [x, y]
  }
}

/** What each room's model marks its race's road with: tape, paint, lines drawn in the sand. */
const roadMarks: Partial<Record<string, string[]>> = { beach: ['drawn', 'chalk'], garden: ['paint', 'chalk'], garage: ['Masking tape'] }
/** The tape and arrows on a room's floor mark the road of its race. An event on a road of its own (layouts.ts) is drawn without them. */
export function showRaceRoad(app: { root: { findComponents(kind: string): unknown[] } }, room: string, shown: boolean) {
  const marks = roadMarks[room] ?? ['tape']
  for (const render of app.root.findComponents('render') as RenderComponent[]) for (const instance of render.meshInstances ?? []) if (marks.includes(instance.material?.name ?? '')) instance.visible = shown
}

export async function roomView(canvas: HTMLCanvasElement, room: HostedRoom, first: GarageCarModel[]) {
  // The renderer reads this again whenever a car changes.
  const colours = first.map(car => car.tint), models = first.map(car => garageCars.findIndex(({ id }) => id === car.id)), painted = [...models]
  const create = await renderers[room]()
  canvas.id ||= 'campaign-room'
  const draw = await create(canvas, colours), app = Application.getApplication(canvas.id)!
  const lean = leaning()
  let round = 0, state: CampaignEvent['run']['state'], props: Frame['desk'] extends infer D ? D extends { props: infer P } ? P : never : never
  /** Everything as it was one step ago. */
  function note(game: CampaignEvent) {
    state = game.run.state
    props = game.race.propChanges() as typeof props
  }
  return {
    app, world: draw.world, note,
    setCar(i: number, car: GarageCarModel) {
      const index = garageCars.findIndex(({ id }) => id === car.id)
      colours[i] = car.tint
      if (index === painted[i]) return
      models[i] = painted[i] = index
    },
    begin(game: CampaignEvent) {
      round++
      note(game)
      showRaceRoad(app, room, !game.own)
    },
    /** `part` is how far this picture is from the last step but one to the last. `jolt` is how far the picture is knocked aside this
     *  instant, in units, when something has hit the car. */
    draw(game: CampaignEvent, poses: Pose[], part: number, delta: number, recovery: number, threat?: { x: number; y: number }, still?: { x: number; y: number; z: number }, jolt = 0) {
      const me = poses[0]!, [x, y] = lean(me, threat, delta)
      // The picture follows this instead of the car itself.
      poses = [...poses, { ...me, x: me.x + x + jolt, y: me.y + y + jolt }]
      const cars = poses.map(car => car && { ...car })
      const desk = { models: models.map((index, slot) => [slot, index]), garage: state, nextGarage: game.run.state, props, nextProps: game.race.propChanges(), progress: part, round,
        cars: poses.map((car, i) => car && { ...car, recovery: i && i < 4 ? 0 : recovery }) }
      draw({ cars, desk, camera: still } as unknown as Frame, 4, delta)
    },
  }
}
