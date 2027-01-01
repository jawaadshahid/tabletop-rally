// What being burnt does to a car, to look at and to hear: the Kitchen's hob does it (hazards.ts), and so does the lava in the campaign's
// Living Room (../campaign/lava-view.ts). None of it touches how a car drives.
import { Color, Quat, Vec3 } from 'playcanvas'
import type { AppBase, StandardMaterial } from 'playcanvas'
import type { hazardSounds } from '../audio.ts'
import { cameraPitch } from '../isometric.ts'
import { soft } from './fire.ts'

/** Turns what lies flat to face the camera. */
export const facing = new Quat().setFromDirections(Vec3.UP, new Vec3(Math.cos(cameraPitch) * Math.SQRT1_2, Math.sin(cameraPitch), Math.cos(cameraPitch) * Math.SQRT1_2))
/** Always the same number for the same two, 0 to 1. */
export const scattered = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v) }

/** s from clean to quite burnt. */
export const burnsIn = 1.15
/** Toasts a car's paint, 0 to 1: golden, brown, then burnt, though never so black that it is lost on the black hob. Whatever else it is made of only darkens.
 *  `colours` are what it is made of when it is clean. `soot`, 1 to 0, is how much of that has yet to come off a car that drives on. */
export function toastPaint(painted: readonly StandardMaterial[], colours: readonly Color[], done: number, soot = 1) {
  const brown = Math.min(1, done / .35), black = Math.max(0, (done - .55) / .45), dim = 1 - .45 * brown * (1 - black) - .7 * black
  for (const [k, material] of painted.entries()) {
    const was = colours[k], paint = material.name === 'Paint'
    const tone = (from: number, crust: number, burnt: number) => from + ((paint ? (from + (crust - from) * brown) * (1 - black) + burnt * black : from * dim) - from) * soot
    material.diffuse = new Color(tone(was.r, .86, .27), tone(was.g, .52, .15), tone(was.b, .20, .085))
    material.reflectivity = 1 - .75 * done * soot                // soot does not shine
    material.update()
  }
}

/** Smoke, as off burnt toast, curls up off each car that is toasted, thicker the blacker it gets. `cooked` is how far each is, 0 to 1.
 *  `drawBucket` is for a room where it has to be drawn after something else that is see-through. */
export function toastSmoke(app: AppBase, metres: number, drawBucket?: number) {
  const { make } = soft(app, 'puff', '#aaa39b', metres), smoke = Array.from({ length: 14 }, (_, i) => make('Smoke ' + i, 17, 17))
  if (drawBucket !== undefined) for (const node of smoke) node.render!.meshInstances[0].drawBucket = drawBucket
  return (time: number, cooked: readonly { x: number; y: number; z: number; done: number }[]) => {
    for (const [i, node] of smoke.entries()) {
      const car = cooked.length ? cooked[i % cooked.length] : undefined, on = (time * .95 + i / smoke.length) % 1
      node.enabled = !!car && car.done > .12
      if (!car || !node.enabled) continue
      const a = i * 2.4, out = 9 * scattered(i, 3), size = .3 + 1.2 * on
      node.setPosition((car.x + out * Math.cos(a) + 16 * on * Math.sin(4 * on + time * 1.3 + i * .4)) * metres, (car.z + 14 + 130 * on) * metres, (car.y + out * Math.sin(a)) * metres)
      node.setRotation(facing)
      node.rotateLocal(0, i * 71 + 90 * on, 0)
      node.setLocalScale(size, size, size)
      node.render!.meshInstances[0].setParameter('material_opacity', .34 * Math.min(1, 1.6 * car.done) * Math.min(1, 6 * on, 1.5 * (1 - on)))
    }
  }
}

type Point = { x: number; y: number }
/** A car that is toasted goes up with a whoof, and then sizzles for as long as it is `cooked`. To be called every frame for car `i`. */
export function toastSounds(sound: ReturnType<typeof hazardSounds>, i: number, cooked: boolean, time: number, view: Point, car: Point = view) {
  sound('burnt' + i, cooked, view, car, 620, 90, .55, true)
  sound('sizzle' + i, cooked && time % .18 < .18 / 2, view, car, 6800, 4300, .15, true)
}
