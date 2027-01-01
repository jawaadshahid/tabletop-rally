// The picture on the Games Room's television: a made-up racing game, playing itself. It is drawn small and rarely, and only
// while the car is near enough to see it.
import { ADDRESS_CLAMP_TO_EDGE, Color, Entity, FILTER_LINEAR, Mesh, MeshInstance, PIXELFORMAT_RGBA8, StandardMaterial, Texture } from 'playcanvas'
import type { AppBase } from 'playcanvas'

const wide = 256, high = 140, sky = 58, every = 1 / 15, seen = 2.6

/** Something else to show on it: how many points wide and high, and what draws it. */
export type Showing = { wide: number; high: number; paint(pen: CanvasRenderingContext2D): void }

export function television(app: AppBase, at: { x: number; y: number; z0: number; z1: number; halfX: number; halfY: number }, metres: number) {
  const paper = document.createElement('canvas')
  paper.width = wide
  paper.height = high
  const pen = paper.getContext('2d')!
  const block = (colour: string, x: number, y: number, w: number, h: number) => { pen.fillStyle = colour; pen.fillRect(Math.round(x), Math.round(y), Math.ceil(w), Math.ceil(h)) }

  function paint(time: number) {
    const dusk = pen.createLinearGradient(0, 0, 0, sky)
    for (const [stop, colour] of [[0, '#23245c'], [.55, '#b3487f'], [1, '#ffb066']] as const) dusk.addColorStop(stop, colour)
    pen.fillStyle = dusk
    pen.fillRect(0, 0, wide, sky)
    const bend = Math.sin(time * .35) * 1.1 + Math.sin(time * .83) * .5
    pen.fillStyle = '#ffe08a'
    pen.beginPath()
    pen.arc(wide * .62 - bend * 16, sky - 9, 13, 0, 2 * Math.PI)
    pen.fill()
    for (let k = -1; k < 12; k++) block('#3b2a5e', k * 25 - bend * 26, sky - 8 - (k * k * 7 + 5) % 15, 26, 24)
    // The road, a line of dots at a time: further lines are nearer the sky, narrower and move less.
    for (let y = sky; y < high; y++) {
      const near = (y - sky + 1) / (high - sky), depth = 1 / near, stripe = Math.floor(depth * 2.4 + time * 9) % 2 === 0
      const middle = wide / 2 + bend * 74 * (1 - near) ** 2, half = 5 + near * 104
      block(stripe ? '#2f8f5b' : '#287d50', 0, y, wide, 1)
      block(stripe ? '#e8e4d8' : '#d23f36', middle - half * 1.12, y, half * 2.24, 1)
      block(stripe ? '#494b57' : '#444652', middle - half, y, half * 2, 1)
      if (stripe) block('#f1e9cf', middle - half * .025, y, half * .05, 1)
    }
    const car = (x: number, y: number, size: number, colour: string) => {
      block('#17181d', x - 13 * size, y - 3 * size, 26 * size, 4 * size)
      block(colour, x - 12 * size, y - 9 * size, 24 * size, 7 * size)
      block(colour, x - 8 * size, y - 14 * size, 16 * size, 6 * size)
      block('#1e2b45', x - 6.5 * size, y - 13 * size, 13 * size, 4 * size)
      block('#ffd9a0', x - 11 * size, y - 7 * size, 4 * size, 2 * size)
      block('#ffd9a0', x + 7 * size, y - 7 * size, 4 * size, 2 * size)
    }
    const ahead = (Math.sin(time * .5) + 1.4) / 5
    car(wide / 2 + bend * 74 * (1 - ahead) ** 2 + ahead * 38, sky + ahead * (high - sky), .25 + ahead, '#3fa7d6')
    car(wide / 2 - 14 + Math.sin(time * 1.3) * 12 + bend * 5, high - 11, 1.5, '#f2b632')
    pen.fillStyle = '#ffffff'
    pen.font = '700 11px "Helvetica Neue", Arial, sans-serif'
    pen.fillText('LAP ' + (Math.floor(time / 20) % 3 + 1) + '/3', 8, 15)
    pen.fillText('2ND', wide - 32, 15)
  }

  const picture = new Texture(app.graphicsDevice, { name: 'Television', width: wide, height: high, format: PIXELFORMAT_RGBA8, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
    addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
  paint(0)
  picture.setSource(paper)
  const material = new StandardMaterial(), mesh = new Mesh(app.graphicsDevice), node = new Entity('Television picture', app)
  material.useLighting = material.useSkybox = false
  material.diffuse = Color.BLACK
  material.emissive = Color.WHITE
  material.emissiveMap = picture
  material.update()
  // It faces the room, towards +x; its left is at the player's end.
  const x = (at.x + at.halfX) * metres, [near, far] = [(at.y + at.halfY) * metres, (at.y - at.halfY) * metres], [low, top] = [at.z0 * metres, at.z1 * metres]
  mesh.setPositions([x, low, near, x, low, far, x, top, far, x, top, near])
  mesh.setNormals([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0])
  mesh.setUvs(0, [0, 1, 1, 1, 1, 0, 0, 0])
  mesh.setIndices([0, 1, 2, 0, 2, 3])
  mesh.update()
  node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
  app.root.addChild(node)

  let drawn = 0
  return { draw(time: number, car: { x: number; y: number }, showing?: Showing) {
    const [w, h] = showing ? [showing.wide, showing.high] : [wide, high]
    if (paper.width !== w || paper.height !== h) {
      paper.width = w
      paper.height = h
      picture.resize(w, h)
      drawn = -1
    }
    if (showing) {
      showing.paint(pen)
      picture.setSource(paper)
      return
    }
    if (Math.abs(time - drawn) < every || Math.hypot(car.x - at.x, car.y - at.y) * metres > seen) return
    drawn = time
    paint(time)
    picture.setSource(paper)
  } }
}
