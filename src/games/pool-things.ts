// The pool table's moving things: sixteen balls, each painted once, that really roll, and the cue. art/games/build_games_art.py
// makes the table itself and the wooden triangle that nine of these balls stand in.
import {
  ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, BLEND_NORMAL, Color, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, Quat, StandardMaterial, Texture, Vec3,
} from 'playcanvas'
import type { AppBase } from 'playcanvas'

const cream = '#f6f1e3'
const colours = ['#f0bb14', '#1c3f9c', '#cc2a1c', '#56277f', '#e8691a', '#17683c', '#74161f', '#15161a']

/** Ball `n`'s picture, wrapped round it: 0 is the cue ball, 9 to 15 have a stripe. */
function ballPicture(app: AppBase, n: number) {
  const paper = document.createElement('canvas'), wide = paper.width = 512, high = paper.height = 256, pen = paper.getContext('2d')!
  const colour = n ? colours[(n - 1) % 8] : cream
  pen.fillStyle = n > 8 ? cream : colour
  pen.fillRect(0, 0, wide, high)
  if (n > 8) {
    pen.fillStyle = colour
    pen.fillRect(0, high * .29, wide, high * .42)
  }
  // The number on both sides, or the cue ball's small red dots.
  for (const x of n ? [.25, .75] : [.125, .375, .625, .875]) {
    pen.fillStyle = n ? cream : '#c8281e'
    pen.beginPath()
    pen.arc(wide * x, high / 2, n ? 35 : 9, 0, 2 * Math.PI)
    pen.fill()
    if (!n) continue
    pen.fillStyle = '#17181c'
    pen.font = `700 ${n > 9 ? 38 : 45}px "Helvetica Neue", Arial, sans-serif`
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    pen.fillText(String(n), wide * x, high / 2 + 3)
    if (n === 6 || n === 9) pen.fillRect(wide * x - 11, high / 2 + 20, 22, 4)
  }
  const texture = new Texture(app.graphicsDevice, { name: 'Ball ' + n, width: wide, height: high, format: PIXELFORMAT_RGBA8, mipmaps: true, anisotropy: 8, addressU: ADDRESS_REPEAT, addressV: ADDRESS_CLAMP_TO_EDGE })
  texture.setSource(paper)
  return texture
}

/** A round thing about its own x axis, from [how far along, radius] in metres. */
function lathe(app: AppBase, profile: [number, number][], sides = 16) {
  const positions: number[] = [], normals: number[] = [], indices: number[] = []
  profile.slice(1).forEach(([x1, r1], k) => {
    const [x0, r0] = profile[k], long = Math.hypot(x1 - x0, r1 - r0) || 1, first = positions.length / 3
    for (let i = 0; i <= sides; i++) {
      const a = i * 2 * Math.PI / sides, [c, s] = [Math.cos(a), Math.sin(a)]
      for (const [x, r] of [[x0, r0], [x1, r1]]) {
        positions.push(x, r * c, r * s)
        normals.push(-(r1 - r0) / long, (x1 - x0) / long * c, (x1 - x0) / long * s)
      }
      if (i < sides) { const at = first + 2 * i; indices.push(at, at + 2, at + 1, at + 1, at + 2, at + 3) }
    }
  })
  const mesh = new Mesh(app.graphicsDevice)
  mesh.setPositions(positions)
  mesh.setNormals(normals)
  mesh.setIndices(indices)
  mesh.update()
  return mesh
}

type Tools = {
  app: AppBase; metres: number
  /** Shows a mesh made here in `node`, fading with group `g`. */
  show: (node: Entity, mesh: Mesh, material: StandardMaterial, g: string) => void
}

export function poolThings({ app, metres, show }: Tools) {
  const sides = 32, rows = 18, positions: number[] = [], uvs: number[] = [], indices: number[] = []
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= sides; j++) {
    const up = Math.PI * i / rows, round = 2 * Math.PI * j / sides
    positions.push(Math.sin(up) * Math.cos(round), Math.cos(up), -Math.sin(up) * Math.sin(round))
    uvs.push(j / sides, i / rows)
    if (i < rows && j < sides) { const at = i * (sides + 1) + j; indices.push(at, at + sides + 1, at + 1, at + 1, at + sides + 1, at + sides + 2) }
  }
  const sphere = new Mesh(app.graphicsDevice)
  sphere.setPositions(positions)
  sphere.setNormals(positions)
  sphere.setUvs(0, uvs)
  sphere.setIndices(indices)
  sphere.update()

  /** Ball `n`, `radius` in the game's units. Its first turn is its own, so that no two show the same side. */
  function ball(n: number, radius: number) {
    const node = new Entity('Ball ' + n, app), inner = new Entity('Ball ' + n, app), material = new StandardMaterial()
    material.diffuseMap = ballPicture(app, n)
    material.useMetalness = true
    material.metalness = 0
    material.gloss = .93
    material.update()
    app.root.addChild(node)
    node.addChild(inner)
    inner.setLocalScale(radius * metres, radius * metres, radius * metres)
    inner.setLocalEulerAngles(62 + n * 13 % 40, 45 + (n * 37) % 70 - 35, n * 53 % 50 - 25)
    show(inner, sphere, material, 'pool')
    const step = new Quat(), axle = new Vec3()
    let was: [number, number] | undefined
    return { node, /** Turns it by however far it has come. */ roll(x: number, y: number) {
      if (was) {
        const dx = x - was[0], dy = y - was[1], far = Math.hypot(dx, dy)
        // A new rack puts it somewhere else: that is not rolling.
        if (far > .01 && far < radius * 3) inner.setRotation(step.setFromAxisAngle(axle.set(dy / far, 0, -dx / far), far / radius * 180 / Math.PI).mul(inner.getRotation()))
      }
      was = [x, y]
    } }
  }

  /** The cue, its tip at the entity's own place and its butt towards -x: a short one, as rooms with little space have. */
  function cue() {
    const node = new Entity('Cue', app)
    app.root.addChild(node)
    const part = (colour: string, gloss: number, metalness: number, ...profile: [number, number][]) => {
      const material = new StandardMaterial(), child = new Entity('Cue', app)
      material.diffuse = new Color().fromString(colour)
      material.useMetalness = true
      material.metalness = metalness
      material.gloss = gloss
      material.update()
      node.addChild(child)
      show(child, lathe(app, profile.map(([x, r]) => [-x, r])), material, 'pool')
    }
    part('#3d7fae', .1, 0, [0, 0], [.0012, .0045], [.006, .0061])
    part('#f3eee0', .8, 0, [.006, .0062], [.028, .0064])
    part('#e6c187', .72, 0, [.028, .0064], [.40, .0098])
    part('#d9b264', .8, 1, [.40, .0104], [.409, .0104])
    part('#6d2417', .86, 0, [.409, .0103], [.50, .0114])
    part('#e6c187', .8, 0, [.50, .0115], [.506, .0115])
    part('#1b1c20', .25, 0, [.506, .0117], [.63, .0130])
    part('#e6c187', .8, 0, [.63, .0131], [.636, .0131])
    part('#6d2417', .86, 0, [.636, .0131], [.775, .0146])
    part('#17181b', .3, 0, [.775, .0149], [.796, .0149], [.80, .0125], [.8001, 0])
    return node
  }

  /** Lamplight that comes up under something about to happen: soft inside, a clear ring or square round it. */
  function glow(radius: number, square = false) {
    const paper = document.createElement('canvas'), size = paper.width = paper.height = 256, pen = paper.getContext('2d')!, light = pen.createRadialGradient(128, 128, 0, 128, 128, 128)
    if (square) {
      pen.filter = 'blur(5px)'
      pen.fillStyle = 'rgba(255,255,255,.45)'
      pen.fillRect(34, 34, 188, 188)
      pen.strokeStyle = '#fff'
      pen.lineWidth = 16
      pen.strokeRect(34, 34, 188, 188)
    } else for (const [at, strength] of [[0, .55], [.62, .42], [.80, .50], [.86, 1], [.92, 1], [1, 0]]) light.addColorStop(at, `rgba(255,255,255,${strength})`)
    if (!square) {
      pen.fillStyle = light
      pen.fillRect(0, 0, size, size)
    }
    const texture = new Texture(app.graphicsDevice, { name: 'Break warning', width: size, height: size, format: PIXELFORMAT_RGBA8, mipmaps: true, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
    texture.setSource(paper)
    const material = new StandardMaterial(), mesh = new Mesh(app.graphicsDevice), node = new Entity('Break warning', app), r = radius * metres
    material.useLighting = material.useSkybox = false
    material.diffuse = Color.BLACK
    material.emissive = new Color(1, .72, .16)
    material.opacityMap = texture
    material.opacityMapChannel = 'a'
    material.blendType = BLEND_NORMAL
    material.depthWrite = false
    material.update()
    mesh.setPositions([-r, 0, -r, r, 0, -r, r, 0, r, -r, 0, r])
    mesh.setNormals([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0])
    mesh.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1])
    mesh.setIndices([0, 2, 1, 0, 3, 2])
    mesh.update()
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false })
    app.root.addChild(node)
    return node
  }
  return { ball, cue, glow }
}
