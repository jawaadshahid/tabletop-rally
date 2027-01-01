// What moves in the home gym: the treadmill's belt, the kettlebell on its rope, the vacuum's lamp and dust, and the robot vacuum.
import { Color, Entity, Mesh, MeshInstance, StandardMaterial } from 'playcanvas'
import type { AppBase, RenderComponent } from 'playcanvas'
import { beltSpeed, gymCycle, kettlebellAt, robotAt, vacuumAt } from './gym.ts'
import type { GarageGym, RogueRobot } from './gym.ts'
import { castShade, castShadow } from './contact-shadow.ts'
import { plain, softDot } from './washer-spray.ts'

const motes = 420, dustLife = .75     // seconds a mote takes from the edge of the reach to the nozzle
const hash = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s) }
const materialsOf = (node: Entity) => (node.findComponents('render') as RenderComponent[])
  .flatMap(render => (render.meshInstances ?? []).map(instance => instance.material as StandardMaterial))

/** Finds the gym's parts among the loose props. `materials` are the ones the light has to follow. */
export function gymScene(app: AppBase, gym: GarageGym, props: Entity, scale: number, toSun: readonly number[]) {
  const { treadmill, kettlebell, vacuum, robot } = gym
  const find = (name: string) => props.findByName(name) as Entity | null
  const belt = find(treadmill.name), bell = find(kettlebell.name), lamp = find(vacuum.name)
  const cleaner = find(robot.name), brush = find(robot.brush.name)
  belt?.setPosition(treadmill.x * scale, treadmill.z * scale, treadmill.y * scale)
  bell?.setPosition(kettlebell.x * scale, kettlebell.z * scale, kettlebell.y * scale)
  lamp?.setPosition(vacuum.x * scale, vacuum.z * scale, vacuum.y * scale)
  const beltMaterials = belt ? materialsOf(belt) : [], lampMaterials = lamp ? materialsOf(lamp) : []
  for (const material of lampMaterials) material.emissive = new Color(1, .3, .01)
  const signal = cleaner ? materialsOf(cleaner).filter(material => material.name === 'Robot vacuum light') : []
  const steady = new Color(.04, .55, 1), turning = new Color(1, .42, 0), angry = new Color(1, .02, .01)

  // Nothing real-time falls on the baked floor, so a round thing's shadow is a disc that fades out past its rim.
  // `rings`: how far out (in radii) and how dark there.
  const roundShadow = (name: string, radius: number, rings: number[][], [r, g, b] = [0, 0, 0]) => {
    const shade = new Mesh(app.graphicsDevice), rim = 40
    shade.setPositions(rings.flatMap(([r]) => Array.from({ length: rim }, (_, i) => {
      const w = 2 * Math.PI * i / rim, out = r * radius * scale
      return [out * Math.cos(w), 0, out * Math.sin(w)]
    }).flat()))
    shade.setColors32(rings.flatMap(([, alpha]) => Array.from({ length: rim }, () => [r, g, b, alpha]).flat()))
    shade.setIndices(rings.slice(1).flatMap((_, k) => Array.from({ length: rim }, (_, i) => {
      const a = k * rim + i, b = k * rim + (i + 1) % rim
      return [a, b, a + rim, b, b + rim, a + rim]
    }).flat()))
    shade.update()
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(shade, plain(name))], castShadows: false })
    app.root.addChild(node)
    return node
  }
  const shadeNode = roundShadow('Robot shadow', robot.radius, [[0, 205], [.92, 205], [1.02, 135], [1.14, 50], [1.32, 0]])
  // Both throw a shadow away from the window, as the cars do. The kettlebell swings just clear of the floor: there is a soft
  // dark patch under it, and its shadow is a ball's, drawn out along the floor.
  const fall = [-toSun[0] / toSun[1], -toSun[2] / toSun[1]] as const
  const robotCast = castShadow(app, 'Robot cast', { halfX: robot.radius, halfY: robot.radius, round: robot.radius }, robot.height, fall, scale)
  const bellUnder = roundShadow('Kettlebell contact', kettlebell.radius, [[0, 150], [.35, 135], [.7, 80], [1.05, 30], [1.6, 0]])
  const bellShade = roundShadow('Kettlebell shadow', kettlebell.radius, [[0, castShade], [.92, castShade], [1, castShade / 2], [1.08, 0]])
  bellShade.setLocalScale(1 / toSun[1], 1, 1)
  bellShade.setEulerAngles(0, -Math.atan2(fall[1], fall[0]) * 180 / Math.PI, 0)
  bellShade.enabled = bellUnder.enabled = !!bell
  shadeNode.enabled = robotCast.node.enabled = !!cleaner
  // The red of its light on the floor round it, when it has gone rogue.
  const alarm = roundShadow('Robot alarm', robot.radius, [[0, 0], [.9, 170], [1.15, 120], [1.6, 50], [2.3, 0]], [255, 26, 10])
  alarm.enabled = false

  const cloud = new Mesh(app.graphicsDevice)
  cloud.clear(true, false, motes * 6)
  const positions = new Float32Array(motes * 18), colours = new Uint8Array(motes * 24)
  cloud.setPositions(positions)
  cloud.setColors32(colours)
  cloud.setUvs(0, Array.from({ length: motes }, () => [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]).flat())
  cloud.update()
  const dust = plain('Vacuum dust')
  dust.opacityMap = softDot(app)
  dust.opacityMapChannel = 'a'
  dust.update()
  const dustNode = new Entity('Vacuum dust', app)
  dustNode.addComponent('render', { meshInstances: [new MeshInstance(cloud, dust)], castShadows: false })
  dustNode.render!.meshInstances[0].cull = false
  dustNode.enabled = false
  app.root.addChild(dustNode)

  let run = 0, lit = -1, blink = -1
  /** `delta` is in milliseconds; the belt stands still while the game does. */
  function draw(clock: number, delta: number, rogue?: RogueRobot, quicker = 0) {
    run = (run + (beltSpeed + quicker) * delta / 1000 / treadmill.tile) % 1
    for (const material of beltMaterials) {
      material.diffuseMapOffset.x = material.normalMapOffset.x = material.glossMapOffset.x = run
      material.metalnessMapOffset.x = material.aoMapOffset.x = run
      material.update()
    }
    const { lean, x: bellX, y: bellY, height } = kettlebellAt(kettlebell, clock)
    const middle = height + kettlebell.radius
    bellShade.setPosition((bellX + fall[0] * middle) * scale, .0028, (bellY + fall[1] * middle) * scale)
    bellUnder.setPosition(bellX * scale, .0026, bellY * scale)
    bell?.setLocalEulerAngles(0, 0, lean * 180 / Math.PI)

    // The lamp blinks fast before the pull, then stays on.
    const { warning, pull } = vacuumAt(clock)
    const glow = pull || warning && Math.floor(clock * 8) % 2 === 0 ? 1.3 : 0
    if (glow !== lit) {
      lit = glow
      for (const material of lampMaterials) {
        material.emissiveIntensity = Math.max(.001, glow)      // never 0: see warm-up.ts
        material.update()
      }
    }
    // The robot. Its light is steady while it drives, and blinks amber while it turns: watch which way it settles.
    const { x, y, heading, turning: turns } = rogue ? { ...rogue, turning: false } : robotAt(robot, clock), z = rogue?.z ?? 0, tilt = (rogue?.pitch ?? 0) * 180 / Math.PI
    const cos = Math.cos(heading), sin = Math.sin(heading), { ahead, right } = robot.brush
    cleaner?.setPosition(x * scale, z * scale, y * scale)
    cleaner?.setEulerAngles(0, -heading * 180 / Math.PI, 0)
    cleaner?.rotateLocal(0, 0, tilt)
    brush?.setPosition((x + ahead * cos - right * sin) * scale, (z + ahead * Math.sin(rogue?.pitch ?? 0)) * scale, (y + ahead * sin + right * cos) * scale)
    brush?.setEulerAngles(0, clock * (rogue ? 2100 : 900) % 360, 0)
    shadeNode.setPosition(x * scale, z * scale + .0025, y * scale)
    for (const node of [shadeNode, alarm]) { node.setEulerAngles(0, -heading * 180 / Math.PI, 0); node.rotateLocal(0, 0, tilt) }
    robotCast.lay(x, y, z + 1.2, heading)
    robotCast.node.enabled = !!cleaner && Math.abs(tilt) < 4
    alarm.enabled = !!cleaner && !!rogue?.lit
    if (rogue?.lit) { alarm.setPosition(x * scale, z * scale + .004, y * scale); alarm.setLocalScale(.8 + .2 * rogue.lit, 1, .8 + .2 * rogue.lit) }
    const shine = rogue ? 10 + rogue.lit : !turns ? 2 : Math.floor(clock * 6) % 2
    if (shine !== blink) {
      blink = shine
      for (const material of signal) {
        material.emissive = rogue ? angry : turns ? turning : steady
        material.emissiveIntensity = rogue ? .001 + 1.1 * rogue.lit : shine ? .75 : .001
        material.update()
      }
    }

    // A little dust creeps along the floor as a warning; then it streams in.
    const strength = Math.max(pull, warning ? .3 : 0)
    dustNode.enabled = strength > 0
    if (!strength) return
    const [mx, my] = vacuum.mouth
    for (let i = 0; i < motes; i++) {
      const cycle = clock / dustLife * (pull ? 1 : .45) + hash(i, 1), age = cycle - Math.floor(cycle)
      const n = i + 7 * Math.floor(cycle) % Math.ceil(gymCycle / dustLife)
      // The nozzle faces the hairpin (-y is the way into the vacuum), so dust comes from a wide fan in front of it.
      const angle = Math.PI * (.08 + .84 * hash(n, 2)), out = vacuum.reach * (.45 + .5 * hash(n, 3)) * (1 - age ** 1.6)
      const x = (mx + Math.cos(angle) * out) * scale, y = (my + Math.sin(angle) * out) * scale
      const haze = i % 4 === 0       // among the specks, soft wisps
      const long = haze ? .034 + .03 * age : (.0016 + .0062 * age) * (.5 + .7 * hash(n, 4)), wide = haze ? .024 : .0010 + .0010 * hash(n, 5)
      const cos = Math.cos(angle), sin = Math.sin(angle), level = .005 + .012 * hash(n, 6)
      const alpha = (haze ? 24 : 120) * strength * Math.min(1, age * 5, (1 - age) * 6)
      for (const [k, [u, v]] of [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]].entries()) {
        positions.set([x + u * long * cos - v * wide * sin, level, y + u * long * sin + v * wide * cos], (i * 6 + k) * 3)
        colours.set([124, 113, 95, alpha], (i * 6 + k) * 4)
      }
    }
    cloud.setPositions(positions)
    cloud.setColors32(colours)
    cloud.update()
  }
  return { draw, materials: [belt, bell, lamp, cleaner, brush].flatMap(node => node ? materialsOf(node) : []) }
}
