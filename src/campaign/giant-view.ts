// Draws the Bedroom's sleeper out of bed: one skin from art/campaign/build_giant.py, bent to how giant.ts says they stand. Whatever of them
// comes between the camera and the car is left out, so that they never hide what they are after.
import { Entity, GraphNode, Mat4, Quat, Skin, Vec3 } from 'playcanvas'
import type { AppBase, MeshInstance } from 'playcanvas'
import giantUrl from '../assets/campaign/giant.bin?url&no-inline'
import paintUrl from '../assets/campaign/giant.webp?url&no-inline'
import hairUrl from '../assets/bedroom/bedroom-hair.webp?url&no-inline'
import { bodyLook, bodyMeshes, bodyPicture, readBody } from '../bedroom/sleeper-model.ts'
import { bedroom } from '../bedroom/bedroom-course.ts'
import { foldAt } from '../bedroom/sleeper.ts'
import { changeShader } from '../garage/room-light.ts'
import type { GiantBody } from './giant.ts'
import type { Spot } from './rules.ts'

const names = ['chest', 'head', 'upperArm', 'foreArm', 'hand', 'shoulder', 'fingers', 'upperArmR', 'foreArmR', 'handR', 'shoulderR', 'fingersR', 'pelvis', 'thigh', 'shin', 'foot', 'thighR', 'shinR', 'footR'] as const
const metre = 545, upperLong = .284 * metre, foreLong = .250 * metre, thighLong = .380 * metre, shinLong = .371 * metre, ankleHigh = .076 * metre, palm = 48
/** How far round the car, in units, and how near it along the way to the camera, they are left out. The last is so that a hand on it still shows. */
const clearing = 74, spares = .075

/** The line from the car to the camera; and, while they are still in bed, whatever of them is under the duvet, or a knee would show through it. */
const outOfTheWay = [{ chunk: 'opacityPS', from: 'void getOpacity() {', to: `
    uniform vec4 clearCar;
    uniform vec3 clearEye;
    uniform vec4 clearSpot;
    uniform vec4 duvetLine;
    float clearOff(vec4 of, float least) {
      vec3 way = clearEye - of.xyz, at = vPositionW - of.xyz;
      float on = dot(at, way) / dot(way, way);
      return of.w > 0.0 && on > least && on < 1.0 ? length(at - way * on) / of.w : 1.0;
    }
    void getOpacity() {
      if (vPositionW.y < duvetLine.w && dot(vPositionW.xz, duvetLine.xy) > duvetLine.z) discard;
      float clearNow = min(clearOff(clearCar, ${spares.toFixed(3)}), clearOff(clearSpot, .17));
      if (clearNow < 1.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) > smoothstep(0.62, 1.0, clearNow)) discard;` }] as const

export async function giantView(app: AppBase, metres: number) {
  const picture = async (url: string) => createImageBitmap(await (await fetch(url)).blob())
  const [file, paint, hair] = await Promise.all([fetch(giantUrl).then(got => got.arrayBuffer()), picture(paintUrl), picture(hairUrl)])
  const device = app.graphicsDevice, { rest, looks } = readBody(file, names), root = new Entity('Giant', app)
  app.root.addChild(root)
  const bones = names.map(name => { const node = new GraphNode(name); root.addChild(node); return node }), bone = Object.fromEntries(names.map((name, i) => [name, bones[i]])) as Record<typeof names[number], GraphNode>
  const skin = new Skin(device, rest.map(([x, y, z]) => new Mat4().setTranslate(-x, -z, y)), [...names])
  const painted = bodyPicture(device, paint), hairs = bodyPicture(device, hair)
  const instances: MeshInstance[] = bodyMeshes(device, looks, skin, bones, look => { const m = bodyLook(look, painted, hairs); changeShader(device, m, outOfTheWay); m.update(); return m })
  root.addComponent('render', { castShadows: true, meshInstances: instances })
  root.enabled = false

  // All of this is in the engine's axes: x, z up, and the plan's y.
  const to = ({ x, y, z }: Spot, v = new Vec3()) => v.set(x, z, y), aim = ([x, y, z]: readonly number[]) => new Vec3(x, z, y).normalize()
  const mat = new Mat4(), quat = new Quat()
  const put = (node: GraphNode, at: Vec3, x: Vec3, y: Vec3, z: Vec3) => {
    mat.data.set([x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, 0, 0, 0, 1])
    node.setPosition(at.x * metres, at.y * metres, at.z * metres)
    node.setRotation(quat.setFromMat4(mat))
  }
  /** `v` made square to `along`. */
  const square = (v: Vec3, along: Vec3, or = Vec3.UP) => {
    const out = v.clone().sub(along.clone().mulScalar(v.dot(along)))
    return (out.length() < 1e-3 ? or.clone().sub(along.clone().mulScalar(or.dot(along))) : out).normalize()
  }
  /** Down the body, and the way that part of it faces. */
  const trunk = (node: GraphNode, at: Vec3, along: Vec3, front: Vec3) => { const face = square(front, along); put(node, at, along, face, new Vec3().cross(along, face)) }
  /** An arm runs out to its own side from the shoulder. */
  const armed = (node: GraphNode, at: Vec3, along: Vec3, outside: Vec3, left: boolean) => {
    const up = square(outside, along)
    if (left) put(node, at, new Vec3().cross(along, up), up, along.clone().mulScalar(-1))
    else put(node, at, new Vec3().cross(up, along), up, along)
  }
  /** Where the joint between two bones goes, and the end if they cannot reach that far. */
  const bent = (from: Vec3, end: Vec3, a: number, b: number, pole: Vec3) => {
    const way = end.clone().sub(from), long = Math.max(20, Math.min(way.length(), (a + b) * .995))
    way.normalize()
    const on = Math.max(-a, Math.min(a, (long * long + a * a - b * b) / (2 * long))), off = Math.sqrt(Math.max(0, a * a - on * on)), side = square(pole, way)
    return { middle: from.clone().add(way.clone().mulScalar(on)).add(side.clone().mulScalar(off)), end: from.clone().add(way.clone().mulScalar(long)), side }
  }

  return {
    /** Draws one picture with them in it, so that everything the graphics card needs for them is ready. */
    warm() {
      for (const instance of instances) { instance.setParameter('duvetLine', [0, 0, 0, -1e3]); instance.setParameter('clearCar', [0, 0, 0, 0]); instance.setParameter('clearEye', [0, 0, 0]); instance.setParameter('clearSpot', [0, 0, 0, 0]) }
      root.enabled = true
      app.render()
      root.enabled = false
    },
    draw(body: GiantBody | undefined, car: Spot, eye: { x: number; y: number; z: number }, held: boolean, spot?: Spot, under?: { open: number; hem: number }) {
      root.enabled = !!body
      if (!body) return
      const { grip, flat } = body, hips = to(body.hips), down = aim(body.down), front = square(aim(body.front), down)
      const straight = new Vec3(0, -1, 0)
      // Their hips hang between their back and their legs, so that they bend at the waist and not like a board.
      const standing = Math.max(0, Math.min(1, -down.y * 1.2 + .15)), low = new Vec3().lerp(down, straight, .42 * (1 - Math.abs(standing * 2 - 1) * .3) * Number(down.y < -.05)).normalize(), lowFront = square(front, low)
      trunk(bone.pelvis, hips, low, lowFront)
      const chest = hips.clone().sub(low.clone().mulScalar(.19 * metre)).sub(down.clone().mulScalar(.24 * metre))
      trunk(bone.chest, chest, down, front)
      const left = new Vec3().cross(down, front).mulScalar(-1)

      // Their head: up out of the shoulders, and turned to what they are after as far as a neck goes.
      const neck = chest.clone().sub(down.clone().mulScalar((rest[0][0] - rest[1][0]) * metre)).add(front.clone().mulScalar((rest[1][2] - rest[0][2]) * metre))
      const gaze = to(body.gaze).sub(neck).normalize(), face = gaze.dot(front) < -.2 ? front.clone() : new Vec3().lerp(front, gaze, .82).normalize()
      trunk(bone.head, neck, square(new Vec3().lerp(down, straight, .45), face, down), face)

      for (const [n, end] of (['', 'R'] as const).entries()) {
        const side = n ? -1 : 1, isLeft = !n, out = left.clone().mulScalar(side)
        const shoulder = chest.clone().sub(down.clone().mulScalar(.098 * metre)).add(out.clone().mulScalar(.168 * metre))
        // The wrist is back from the palm, along the way the arm comes from.
        const spot = to(body.hands[n]), from = spot.clone().sub(shoulder), level = new Vec3(from.x, 0, from.z).normalize(), lies = flat[n]
        const point = new Vec3().lerp(from.normalize(), level.add(new Vec3(0, -.12, 0)), .35 + .6 * lies).normalize()
        const wrist = spot.clone().sub(point.clone().mulScalar(palm)).add(new Vec3(0, 20 * lies, 0))
        const pole = out.clone().add(new Vec3(0, .55, 0)).sub(front.clone().mulScalar(.45)), arm = bent(shoulder, wrist, upperLong, foreLong, pole)
        const upper = arm.middle.clone().sub(shoulder).normalize(), fore = arm.end.clone().sub(arm.middle).normalize()
        armed(bone[`upperArm${end}`], shoulder, upper, arm.side, isLeft)
        armed(bone[`foreArm${end}`], arm.middle, fore, new Vec3().lerp(arm.side, Vec3.UP, .5), isLeft)
        bone[`shoulder${end}`].setPosition(bone[`upperArm${end}`].getPosition())
        bone[`shoulder${end}`].setRotation(new Quat().slerp(bone.chest.getRotation(), bone[`upperArm${end}`].getRotation(), .5))
        const back = square(Vec3.UP, point, out)
        armed(bone[`hand${end}`], arm.end, point, back, isLeft)
        const curl = grip[n] * 1.25, knuckles = arm.end.clone().add(point.clone().mulScalar(.083 * metre)), bend = (v: Vec3, w: Vec3) => v.clone().mulScalar(Math.cos(curl)).add(w.clone().mulScalar(Math.sin(curl)))
        armed(bone[`fingers${end}`], knuckles, bend(point, back.clone().mulScalar(-1)), bend(back, point), isLeft)

        const sole = body.feet[n], ankle = to(sole).add(new Vec3(0, ankleHigh, 0)), hip = hips.clone().add(new Vec3().cross(low, lowFront).mulScalar(-side * .088 * metre)), ahead = new Vec3(Math.cos(sole.heading), 0, Math.sin(sole.heading))
        const leg = bent(hip, ankle, thighLong, shinLong, lowFront.clone().add(out.clone().mulScalar(.18)))
        trunk(bone[`thigh${end}`], hip, leg.middle.clone().sub(hip).normalize(), leg.side)
        const shin = leg.end.clone().sub(leg.middle).normalize()
        trunk(bone[`shin${end}`], leg.middle, shin, leg.side)
        // Flat on the floor; and in bed it lies along the leg, toes up.
        const upright = Math.max(0, Math.min(1, (-shin.y - .25) / .35)), foot = new Vec3().lerp(shin, straight, upright).normalize()
        trunk(bone[`foot${end}`], leg.end, foot, new Vec3().lerp(new Vec3(0, 1, 0), ahead, upright))
      }
      const clear = [car.x * metres, (car.z + 8) * metres, car.y * metres, held ? 0 : clearing * metres], from = [eye.x, eye.y, eye.z], over = spot ? [spot.x * metres, spot.z * metres, spot.y * metres, clearing * metres] : [0, 0, 0, 0]
      const line = [0, 0, 0, -1e3]
      if (under) {
        const { bed, sleeper } = bedroom.hazards, { s, n } = foldAt(sleeper, under.hem, under.open, 0, 0)
        line.splice(0, 4, n[0], n[1], s * metres, (bed.z + 200) * metres)
      }
            // Not their hands: those are on top of it.
      for (const [i, instance] of instances.entries()) { instance.setParameter('duvetLine', looks[i].look === 'skin' ? [0, 0, 0, -1e3] : line); instance.setParameter('clearCar', clear); instance.setParameter('clearEye', from); instance.setParameter('clearSpot', over) }
    },
  }
}
