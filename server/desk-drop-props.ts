import { AppBase, AppOptions, CollisionComponentSystem, Entity, NullGraphicsDevice,
  Quat, RigidBodyComponentSystem, Vec3 } from 'playcanvas'
import Ammo from 'sync-ammo/dist/ammo.module.js'
import { surfaces } from '../src/desk-drop-lab-physics.ts'
import type { LabCar } from '../src/desk-drop-lab-physics.ts'
import type { PropPose } from '../src/desk-drop-playtest-protocol.ts'
import { fixedStep } from '../src/driving.ts'

Object.assign(globalThis, { Ammo })

const units = 100
const degrees = 180 / Math.PI
const solid = 1
const movable = 2
const driver = 4

export function createPropWorld() {
  const canvas = { width: 1, height: 1 } as HTMLCanvasElement
  const options = new AppOptions()
  options.graphicsDevice = new NullGraphicsDevice(canvas)
  options.componentSystems = [RigidBodyComponentSystem, CollisionComponentSystem]
  const app = new AppBase(canvas)
  app.init(options)
  app.start()
  const bodies = app.systems.rigidbody!
  bodies.gravity.set(0, -12.5, 0)
  bodies.fixedTimeStep = fixedStep

  function box(name: string, centre: Vec3, half: Vec3, type: 'static' | 'dynamic' | 'kinematic',
    group: number, mask: number, slope = 0) {
    const node = new Entity(name, app)
    node.setPosition(centre.mulScalar(1 / units))
    node.setEulerAngles(0, 0, slope * degrees)
    node.addComponent('collision', { type: 'box', halfExtents: half.mulScalar(1 / units) })
    node.addComponent('rigidbody', { type, group, mask, mass: .25, friction: .65, restitution: .12,
      linearDamping: .35, angularDamping: .4 })
    app.root.addChild(node)
    return node
  }
  box('Floor', new Vec3(250, -10, 0), new Vec3(1800, 10, 1300), 'static', solid, movable)
  for (const { x0, x1, y0, y1, height, rise, kind } of surfaces) {
    const thickness = kind === 'ruler' || kind === 'ramp' ? 3 : 14
    const slope = Math.atan2(rise, x1 - x0)
    box(kind, new Vec3((x0 + x1) / 2, height + rise / 2 - thickness / 2, (y0 + y1) / 2),
      new Vec3(Math.hypot(x1 - x0, rise) / 2, thickness / 2, (y1 - y0) / 2), 'static', solid, movable, slope)
  }
  const spawn = new Vec3(1.86, 1.61, -.37)
  const book = box('Movable book', spawn.clone().mulScalar(units), new Vec3(24, 5, 16), 'dynamic', movable, solid | driver)
  const props = [0, 1].map(index =>
    box('Driver ' + index, new Vec3(-1200, 0, 0), new Vec3(19, 6, 10), 'kinematic', driver, movable))
  const local = new Vec3(), zero = new Vec3()
  const yaw = new Quat(), pitch = new Quat(), roll = new Quat()

  return {
    step(cars: readonly (LabCar | undefined)[]) {
      props.forEach((node, index) => {
        const car = cars[index]
        node.enabled = !!car && car.phase !== 'crashed'
        if (!car) return
        node.setPosition(local.set(car.x, car.z + 6, car.y).mulScalar(1 / units))
        yaw.setFromAxisAngle(Vec3.UP, -car.heading * degrees)
        pitch.setFromAxisAngle(Vec3.FORWARD, -car.pitch * degrees)
        roll.setFromAxisAngle(Vec3.RIGHT, car.roll * degrees)
        node.setRotation(yaw.mul(pitch).mul(roll))
      })
      app.update(fixedStep)
    },
    reset() {
      book.rigidbody!.teleport(spawn, Quat.IDENTITY)
      book.rigidbody!.linearVelocity = zero
      book.rigidbody!.angularVelocity = zero
    },
    pose(): PropPose {
      const p = book.getPosition(), q = book.getRotation()
      return [p.x * units, p.y * units, p.z * units, q.x, q.y, q.z, q.w]
    },
    destroy() { app.destroy() },
  }
}
