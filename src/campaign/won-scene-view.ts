// Draws the scene that follows the Games Room's boss (won-scene.ts). Nothing is fetched for them: they are made of what that
// room has already, and of a few plain shapes and small pictures drawn here. All of it is made while the loading screen is up (warm.ts).
import { Color, Entity, Mat4, Quat, StandardMaterial, Vec3 } from 'playcanvas'
import type { AppBase, RenderComponent } from 'playcanvas'
import type { Shot } from '../track-camera.ts'
import type { Spot, Thing } from './rules.ts'
import { blackBall, gamesShot, remote, set } from './won-scene.ts'
import type { WonRoom } from './won-scene.ts'

const { cos, sin, min } = Math
type Scene = {
  /** Everything as it is before the scene. */
  reset(): void
  /** All that it ever shows, for the picture that is drawn behind the loading screen. */
  all(): void
  /** `last` is where the last ball went down, or where the vacuum is, and `start` how the room was seen just then. Gives back how the television is to be seen, in the Games Room. */
  draw(t: number, upright: boolean, last: Spot, start: Shot): { from: Shot; near: number } | undefined
  /** Plain things of it, drawn with the event's own (thing-view.ts). */
  things(t: number): Thing[]
}

/** How the room is being seen now. */
export function seenNow(app: AppBase, metres: number): Shot {
  const { entity, fov } = (app.root.findComponent('camera') as unknown as { entity: Entity; fov: number }), at = entity.getPosition(), way = entity.forward, far = 1200
  return { eye: [at.x / metres, at.z / metres, at.y / metres], look: [at.x / metres + way.x * far, at.z / metres + way.z * far, at.y / metres + way.y * far], fov }
}

function gamesScene(app: AppBase, metres: number): Scene {
  // The table's own black, once more: the renderer has put that one away.
  const black = (app.root.findByName('Ball 8') as Entity).clone() as Entity, turn = new Quat(), axle = new Vec3(), facing = new Quat(), up = new Vec3(0, 1, 0), aim = new Mat4()
  black.name = 'The last ball'
  // Down on the floor, under the table's edge, hardly any light reaches it: there it would be a dark hole with no number on it.
  for (const render of black.findComponents('render') as RenderComponent[]) for (const instance of render.meshInstances) {
    const lit = (instance.material as StandardMaterial).clone()
    lit.emissiveMap = lit.diffuseMap
    lit.emissive = new Color(.45, .45, .45)
    lit.update()
    instance.material = lit
  }
  black.enabled = false
  app.root.addChild(black)
  return {
    reset() { black.enabled = false },
    all() { /* drawOnce (warm.ts) switches it on. */ },
    draw(t, upright, last, start) {
      const at = blackBall(t, last), seen = gamesShot(t, upright, start), way = Math.atan2(remote.y - last.y, remote.x - last.x)
      // It spins end over end, with its number to the camera as it comes down on the remote: a black ball alone is only a dark disc there.
      const then = blackBall(set.lands, last), [ex, ey, ez] = gamesShot(set.lands, upright, start).from.eye
      facing.setFromMat4(aim.setLookAt(Vec3.ZERO, axle.set(ex - then.x, ez - then.z, ey - then.y), up))
      black.enabled = true
      black.setPosition(at.x * metres, at.z * metres, at.y * metres)
      black.children[0]!.setLocalRotation(turn.setFromAxisAngle(axle.set(sin(way), 0, -cos(way)), 157 * (min(t, 2.5) - set.lands)).mul(facing))
      return seen
    },
    things: t => [{ kind: t >= set.on ? 'remoteOn' : 'remote', ...remote }],
  }
}

/** For the room that has one (won-scene.ts). Made with the room, before the first drive. */
export const wonView = (app: AppBase, metres: number, _room: WonRoom) => gamesScene(app, metres)
