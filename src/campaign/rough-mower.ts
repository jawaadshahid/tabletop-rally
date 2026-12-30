// What the two tries at the mower chase share (mower-chase-page.ts and long-grass-page.ts): the mower itself, out of boxes, its engine,
// and the red edge the picture gets as it closes. All rough, to find out what is fun before anything is modelled or recorded.
import { BLEND_NORMAL, Color, Entity, StandardMaterial } from 'playcanvas'
import type { AppBase, Application } from 'playcanvas'
import { catchTimes } from './mower-catch.ts'

/** units behind its front edge that the mower's middle is, to turn it along the road. */
export const wheelbase = 300
/** m: the middle of the grass box behind the mower's front edge, and its top above the ground. */
export const boxBack = .77, boxTop = .33
/** A number from 0 to 1 that is always the same for the same two numbers: where each grass clipping goes. */
const chance = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v) }

/** What it flings about when it has caught a car, `t` seconds ago. */
export function clippings(app: AppBase, mower: Entity) {
  // Grass clippings, for when it has caught a car: the first out of the side of the deck as it chokes, then a puff from the grass
  // box as the car is thrown out and another as the lid shuts on it.
  const grass = [[.3, .62, .16], [.5, .76, .24]].map(([r, g, b]) => { const material = new StandardMaterial(); Object.assign(material, { useLighting: false, useSkybox: false, diffuse: Color.BLACK, emissive: new Color(r, g, b) }); material.update(); return material }), { over, pop, land } = catchTimes
  const bits = Array.from({ length: 34 }, (_, i) => {
    const bit = new Entity('Clipping', app)
    bit.addComponent('render', { type: 'box', material: grass[i % 2], castShadows: false })
    bit.setLocalScale(.05, .016, .03)
    bit.enabled = false
    mower.addChild(bit)
    const side = i < 18, born = side ? over * .5 + i / 18 * (pop - over * .5) : (i < 26 ? pop : land) + chance(i, 0) * .05
    // Out of both sides of the deck, and high enough to be seen over it.
    const out = i % 2 ? 1 : -1
    return { bit, born, from: side ? [-.3, .1, .26 * out] : [-boxBack, boxTop, 0],
      speed: side ? [chance(i, 1) - .5, 1.5 + chance(i, 2) * 1.2, (.9 + chance(i, 3) * 1.3) * out] : [chance(i, 1) * 1.4 - .7, 1.4 + chance(i, 2) * 1.3, chance(i, 3) * 1.6 - .8] }
  })
  return (t: number) => {
    for (const { bit, born, from, speed } of bits) {
      const age = t - born
      bit.enabled = age > 0 && age < .6
      if (!bit.enabled) continue
      bit.setLocalPosition(from[0] + speed[0] * age, Math.max(.008, from[1] + speed[1] * age - 3.2 * age * age), from[2] + speed[2] * age)
      bit.setLocalEulerAngles(age * 700, age * 900, 0)
    }
  }
}

/** A mower out of boxes, life size beside toy cars: deck, engine, grass box with a lid, wheels and handle. Its front edge is at its own
 *  x = 0, and its shadow lies on the road ahead of that, so the shadow reaches a car first. `metres` is how many of them a game unit is. */
export function roughMower(app: Application, metres: number) {
  const paint = (r: number, g: number, b: number, { opacity = 1, lit = true } = {}) => {
    const material = new StandardMaterial()
    material.diffuse = new Color(r, g, b)
    material.useSkybox = false
    material.gloss = .3
    // What is small or see-through is drawn flat: lighting it costs more than it shows.
    if (!lit) Object.assign(material, { useLighting: false, emissive: new Color(r, g, b) })
    if (opacity < 1) Object.assign(material, { opacity, blendType: BLEND_NORMAL, depthWrite: false })
    material.update()
    return material
  }
  const mower = new Entity('Mower', app), hinge = new Entity()
  const box = (material: StandardMaterial, size: [number, number, number], at: [number, number, number], { lean = 0, shadows = false, on = mower } = {}) => {
    const part = new Entity()
    part.addComponent('render', { type: 'box', material, castShadows: shadows })
    part.setLocalScale(...size)
    part.setLocalPosition(...at)
    part.setLocalEulerAngles(0, 0, lean)
    on.addChild(part)
    return part
  }
  const green = paint(.1, .36, .15), dark = paint(.07, .07, .08), cloth = paint(.16, .19, .16)
  // Only the three big boxes throw a shadow: each part that does is drawn a second time for the sun.
  box(green, [.62, .14, .5], [-.31, .11, 0], { shadows: true })      // deck
  box(dark, [.24, .16, .26], [-.3, .26, 0], { shadows: true })     // engine
  box(cloth, [.3, .26, .44], [-boxBack, .19, 0], { shadows: true }) // grass box
  box(paint(.95, .75, .05), [.03, .05, .5], [-.015, .03, 0])       // the edge that catches
  for (const along of [-.08, -.54]) for (const across of [-.27, .27]) box(dark, [.16, .16, .05], [along, .08, across])
  for (const across of [-.2, .2]) box(dark, [.7, .025, .025], [-.835, .475, across], { lean: 128 })
  box(dark, [.025, .025, .42], [-1.05, .75, 0])
  box(paint(0, 0, 0, { opacity: .3, lit: false }), [1.25, .004, .66], [.02, .006, 0])
  // The lid of the grass box, hinged along its back edge.
  hinge.setLocalPosition(-boxBack - .15, boxTop, 0)
  mower.addChild(hinge)
  box(paint(.22, .26, .22), [.3, .02, .44], [.15, 0, 0], { on: hinge })
  const fling = clippings(app, mower)
  let busy = false
  app.root.addChild(mower)
  return {
    place(x: number, y: number, z: number, heading: number) {
      mower.setPosition(x * metres, z * metres, y * metres)
      mower.setEulerAngles(0, -heading * 180 / Math.PI, 0)
    },
    /** `t` is how long ago it caught the car, and `lid` how far open the grass box is. With neither, everything is put away. */
    caught(t?: number, lid = 0) {
      if (t === undefined && !busy) return
      busy = t !== undefined
      hinge.setLocalEulerAngles(0, 0, lid * 105)
      fling(t ?? -1)
    },
  }
}

/** Its engine, made here since there is no recording yet: a low two-stroke with a rattle on top, loud enough in the middle of what a
 *  phone's speaker plays. `level` is 0 to 1. Nothing sounds before the first key or touch. */
export function roughEngine() {
  let made: { context: AudioContext; out: GainNode; pitch: OscillatorNode[] } | undefined
  const wake = () => {
    if (made) return void made.context.resume()
    const context = new AudioContext(), out = context.createGain(), beat = context.createGain(), putter = context.createOscillator()
    out.gain.value = 0
    out.connect(context.destination)
    beat.connect(out)
    // The engine's firing chops everything: that is what makes it a motor and not a hum.
    putter.frequency.value = 24
    const depth = context.createGain()
    depth.gain.value = .45
    putter.connect(depth).connect(beat.gain)
    beat.gain.value = .55
    const pitch = [[58, 'sawtooth', .5], [116, 'square', .22], [470, 'sawtooth', .13], [940, 'square', .05]].map(([hz, type, level]) => {
      const voice = context.createOscillator(), gain = context.createGain()
      voice.type = type as OscillatorType
      voice.frequency.value = hz as number
      gain.gain.value = level as number
      voice.connect(gain).connect(beat)
      voice.start()
      return voice
    })
    putter.start()
    made = { context, out, pitch }
  }
  addEventListener('keydown', wake)
  addEventListener('pointerdown', wake)
  const base = [58, 116, 470, 940]
  const on = () => document.getElementById('garden-sound')?.getAttribute('aria-pressed') !== 'false'
  return {
    run(level: number, revs: number) {
      if (!made) return
      made.out.gain.setTargetAtTime(on() ? level * .5 : 0, made.context.currentTime, .08)
      made.pitch.forEach((voice, i) => voice.frequency.setTargetAtTime(base[i] * revs, made!.context.currentTime, .15))
    },
    /** One short note that slides from one pitch to another: the thump of the catch, the car coming out, the lid shutting. */
    note(from: number, to: number, seconds: number, type: OscillatorType = 'sine', level = .5) {
      if (!made || !on()) return
      const { context } = made, voice = context.createOscillator(), gain = context.createGain(), now = context.currentTime
      voice.type = type
      voice.frequency.setValueAtTime(from, now)
      voice.frequency.exponentialRampToValueAtTime(to, now + seconds)
      gain.gain.setValueAtTime(level, now)
      gain.gain.exponentialRampToValueAtTime(.001, now + seconds)
      voice.connect(gain).connect(context.destination)
      voice.start(now)
      voice.stop(now + seconds)
    },
  }
}

/** The red edge of the picture. It is four strips and not one sheet over the whole picture, so a phone has less to blend over the game,
 *  and it is taken away altogether at 0. It is only touched when it has changed enough to see. */
export function dangerEdge() {
  const edge = document.createElement('div')
  Object.assign(edge.style, { position: 'fixed', inset: '0', zIndex: '4', pointerEvents: 'none', display: 'none', willChange: 'opacity' })
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const strip = document.createElement('div'), flat = side === 'top' || side === 'bottom'
    Object.assign(strip.style, { position: 'absolute', [side]: '0', [flat ? 'left' : 'top']: '0', [flat ? 'width' : 'height']: '100%', [flat ? 'height' : 'width']: '11vmin',
      background: `linear-gradient(to ${ { top: 'bottom', right: 'left', bottom: 'top', left: 'right' }[side] }, rgba(214,40,24,.8), rgba(214,40,24,0))` })
    edge.append(strip)
  }
  document.body.append(edge)
  let shown = 0
  return (red: number) => {
    if (Math.abs(red - shown) <= .03 && !red === !shown) return
    shown = red
    edge.style.display = red ? '' : 'none'
    edge.style.opacity = red.toFixed(2)
  }
}
