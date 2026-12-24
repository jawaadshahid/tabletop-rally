// The laptop on the start line: cars drive across its keyboard, and its screen shows the start, the lap time and the result.
// art/office/build-office.mjs places it.
import { ADDRESS_CLAMP_TO_EDGE, Color, CULLFACE_NONE, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, StandardMaterial, Texture } from 'playcanvas'
import type { Application } from 'playcanvas'
import { office } from './office-course.ts'
import type { officeSession } from './office-course.ts'

type State = ReturnType<typeof officeSession>['state']
type Page = { top: string; big: string; below: string; colour: string; back: string }
const resultFor = 4, goFor = 1.2                 // s

export const clock = (seconds: number) => {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}

/** What the screen says. */
export function laptopPage({ laps, time, last, best, missed }: Pick<State, 'laps' | 'time' | 'last' | 'best' | 'missed'>): Page {
  if (!laps && !time) return { top: 'HOME OFFICE', big: 'START', below: 'Drive when you are ready', colour: '#7dffa8', back: '#0c2b1b' }
  if (!laps && time < goFor) return { top: 'HOME OFFICE', big: 'GO!', below: 'Lap 1', colour: '#0c2b1b', back: '#5dff93' }
  if (missed) return { top: 'NO LAP', big: clock(time), below: 'Missed ' + missed, colour: '#ffd9d3', back: '#7a1c12' }
  if (laps && last !== undefined && time < resultFor) {
    const fastest = laps > 1 && last === best
    return { top: 'LAP ' + laps + ' FINISHED', big: clock(last), below: fastest ? 'NEW BEST!' : 'Best ' + clock(best ?? last), colour: '#1c1503', back: fastest ? '#ffd23f' : '#ffffff' }
  }
  return { top: 'LAP ' + (laps + 1), big: clock(time), below: best === undefined ? '' : 'Best ' + clock(best), colour: '#ffffff', back: '#10233f' }
}

/** A lit screen that shows a canvas. Its corners go round from the bottom left, in the engine's own space. */
export function litPicture(app: Application, name: string, canvas: HTMLCanvasElement, corners: number[][], facing: number[]) {
  const texture = new Texture(app.graphicsDevice, { width: canvas.width, height: canvas.height, format: PIXELFORMAT_RGBA8, mipmaps: true, anisotropy: 4, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
  const material = new StandardMaterial()
  material.useLighting = material.useSkybox = false
  material.diffuse = Color.BLACK
  material.emissive = Color.WHITE
  material.emissiveMap = texture
  material.cull = CULLFACE_NONE
  material.update()
  const mesh = new Mesh(app.graphicsDevice)
  mesh.setPositions(corners.flat())
  mesh.setNormals(corners.flatMap(() => facing))
  mesh.setUvs(0, [0, 1, 1, 1, 1, 0, 0, 0])
  mesh.setIndices([0, 1, 2, 0, 2, 3])
  mesh.update()
  const node = new Entity(name, app)
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
  app.root.addChild(node)
  return { node, refresh: () => texture.setSource(canvas) }
}

export function laptopScreen(app: Application, metres: number) {
  const { x0, x1, y, z, high, lean } = office.laptop, wide = 512, tall = Math.round(wide * high / (x1 - x0))
  const canvas = document.createElement('canvas')
  canvas.width = wide
  canvas.height = tall
  const paper = canvas.getContext('2d')!
  // The lid leans back from its hinge; the picture lies just in front of it, inside its rim.
  const rim = 6, up = Math.sin(lean), back = Math.cos(lean), corner = (x: number, along: number) => [x * metres, (z + along * up + .6 * back) * metres, (y - along * back + .6 * up) * metres]
  const { node, refresh } = litPicture(app, 'Laptop picture', canvas, [corner(x0 + rim, rim), corner(x1 - rim, rim), corner(x1 - rim, high - rim), corner(x0 + rim, high - rim)], [0, back, up])

  let drawn = ''
  function show(page: Page) {
    const key = Object.values(page).join('|')
    if (key === drawn) return
    drawn = key
    paper.fillStyle = page.back
    paper.fillRect(0, 0, wide, tall)
    paper.fillStyle = page.colour
    paper.textAlign = 'center'
    paper.textBaseline = 'middle'
    const line = (text: string, at: number, size: number, style: string) => {
      paper.font = `${style} ${tall * size}px system-ui, sans-serif`
      paper.fillText(text, wide / 2, tall * at, wide * .94)
    }
    // The big line is nearest the road: a phone's view cuts off the top of the screen first.
    line(page.top, .13, .15, '800')
    line(page.below, .31, .15, '700')
    line(page.big, .69, .6, 'italic 900')
    refresh()
  }
  return { node, show }
}
