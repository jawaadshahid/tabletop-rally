// Draws the end of the lawn where the finale's halves meet (finish-place.ts): the mown stripe going on past the banner and running out on the
// gravel, and the banner. Both pages have it from here, the run (long-grass-render.ts) and the Garden (thing-view.ts), so it is the same in both.
import { Color, Entity, Mesh, MeshInstance, StandardMaterial } from 'playcanvas'
import type { AppBase, RenderComponent } from 'playcanvas'
import { finish, inGarden } from './finish-place.ts'
import type { Place } from './finish-place.ts'
import { lawn } from './long-grass.ts'
import { wildGrass } from './wild-grass.ts'

const { min, max, sin } = Math
/** The two greens of a lawn that is mown one way and then the other. */
export const mownGreens = { pale: [.92, 1, .74], deep: [.62, .74, .5] }
/** units a picture of the lawn is wide, and how high over the ground it lies. */
const tile = 215, lies = 1.2

/** `put` is where a spot of the Garden is in this scene, `from` how far past the banner it begins, and `looks` the scene's own mown grass,
 *  chalk and plants. */
export function finishView(app: AppBase, metres: number, { put = (at: Place) => at, from = 0, mown, chalk, leafy }: { put?: (at: Place) => Place; from?: number; mown: StandardMaterial; chalk: StandardMaterial; leafy: StandardMaterial }) {
  const root = new Entity('End of the lawn', app), { half } = finish
  app.root.addChild(root)
  let seed = 29
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const add = (mesh: Mesh, of: StandardMaterial, takes = true) => { const node = new Entity('Lawn', app); node.addComponent('render', { meshInstances: [new MeshInstance(mesh, of)], castShadows: false, receiveShadows: takes }); root.addChild(node) }
  const at = (d: number, side: number) => { const spot = inGarden(d, side), { x, y } = put(spot); return { x, y, u: spot.x / tile, v: spot.y / tile } }
  function sheet() {
    const spots: number[] = [], uvs: number[] = [], tints: number[] = [], order: number[] = []
    return {
      /** Four corners, each units past the banner, to the side, and its colour. */
      piece(corners: [number, number, number[]][], z: number) {
        const first = spots.length / 3
        for (const [d, side, tint] of corners) { const { x, y, u, v } = at(d, side); spots.push(x * metres, z * metres, y * metres); uvs.push(u, v); tints.push(...tint, 1) }
        order.push(first, first + 1, first + 2, first + 1, first + 3, first + 2)
      },
      mesh() {
        const mesh = new Mesh(app.graphicsDevice)
        mesh.setPositions(spots)
        mesh.setNormals(spots.map((_, i) => Number(i % 3 === 1)))
        mesh.setUvs(0, uvs)
        mesh.setColors(tints)
        mesh.setIndices(order)
        mesh.update()
        return mesh
      },
    }
  }
  // It ends unevenly, where the mower lost the edge of it.
  const ends = (side: number) => finish.lawn + 9 * sin(side * .06 + 1) + 6 * sin(side * .17)
  const grass = sheet(), lines = sheet(), step = 20, across = 16
  for (let d = from; d < finish.lawn + 20; d += step) {
    const green = Math.floor((d + 1200) / 120) % 2 ? mownGreens.pale : mownGreens.deep
    for (let k = 0; k < across; k++) {
      const a = -half + k * 2 * half / across, b = a + 2 * half / across, dim = (side: number) => { const k = 1 - .4 * max(0, Math.abs(side) / half - .75) / .25; return green.map(v => v * k) }
      const [a1, b1] = [a, b].map(side => min(d + step, ends(side)))
      if (a1 > d || b1 > d) grass.piece([[d, a, dim(a)], [d, b, dim(b)], [max(d, a1), a, dim(a)], [max(d, b1), b, dim(b)]], lies)
    }
  }
  for (const side of [-1, 1]) for (let d = from; d < finish.lawn - 24; d += 48) if (random() > .06) { const worn = .62 + .2 * random(), y = side * (half - 12), c = [worn, worn, worn]; lines.piece([[d, y - 2.4, c], [d, y + 2.4, c], [d + 48, y - 2.4, c], [d + 48, y + 2.4, c]], lies + .5) }
  add(grass.mesh(), mown)
  add(lines.mesh(), chalk)
  const { growth, greens } = wildGrass(app, metres, random), blades = growth(), long = finish.lawn - from
  const blade = (d: number, side: number, high: number) => { const { x, y } = at(d, side); blades.blade(x, y, high, 2 + 1.4 * random(), greens[Math.floor(random() * greens.length)], .6 + .3 * random(), undefined, 2) }
  for (let i = 0; i < 1.3 * long; i++) blade(from + random() * long, (i % 2 ? 1 : -1) * (half + 5 - 13 * random() ** 2), 7 + 12 * random())
  // Thickest where it runs out, with tufts on by themselves in the gravel.
  for (let i = 0; i < 620; i++) { const side = (random() * 2 - 1) * half; blade(ends(side) + 3 - 15 * random() ** 2, side, 5 + 9 * random()) }
  for (let i = 0; i < 22; i++) { const side = (random() * 2 - 1) * half, d = ends(side) + 8 + 46 * random() ** 1.6; for (let k = 0; k < 9; k++) blade(d + 6 * random(), side + 6 * random(), 5 + 8 * random()) }
  add(blades.mesh(), leafy, false)

  // The chequered banner over the end of the last stripe. The mower comes straight through it.
  const banner = new Entity('Banner', app), stands = put(inGarden(0)), wide = lawn.half + 14
  const plain = (r: number, g: number, b: number) => { const made = new StandardMaterial(); Object.assign(made, { useSkybox: false, gloss: .35, specular: new Color(.03, .03, .03), diffuse: new Color(r * .8, g * .8, b * .8) }); made.update(); return made }
  const wood = plain(.79, .67, .49), white = plain(.95, .92, .82), ink = plain(.11, .09, .07)
  const part = (of: StandardMaterial, type: 'box' | 'cylinder', [thick, broad, high]: number[], [, side, z]: number[]) => {
    const node = new Entity(type, app)
    node.addComponent('render', { type, material: of, castShadows: true, receiveShadows: true })
    node.setLocalScale(thick * metres, high * metres, broad * metres)
    node.setLocalPosition(0, z * metres, side * metres)
    banner.addChild(node)
  }
  banner.setLocalPosition(stands.x * metres, 0, stands.y * metres)
  root.addChild(banner)
  for (const side of [-1, 1]) part(wood, 'cylinder', [7, 7, 136], [0, side * wide, 68])
  for (let i = 0; i < 12; i++) for (let row = 0; row < 3; row++) part((i + row) % 2 ? ink : white, 'box', [3, wide / 6, 13], [0, (i - 5.5) * wide / 6, 100 + row * 13])
  return {
    root,
    /** How far over the banner is, from standing at 0 to flat on the grass at 1. */
    knock(k: number) { banner.setLocalEulerAngles(0, -stands.heading * 180 / Math.PI, 0); banner.rotateLocal(0, 0, -87 * k) },
  }
}
/** The same with the Garden's own grass and plants, for a scene that is the Garden. */
export function finishInGarden(app: AppBase, metres: number) {
  const all = (app.root.findComponents('render') as RenderComponent[]).flatMap(render => render.meshInstances ?? []), theirs = (name: string) => all.find(({ material }) => material?.name === name)?.material as StandardMaterial | undefined
  const made = (more: object) => { const material = new StandardMaterial(); Object.assign(material, { useSkybox: false, gloss: .2, specular: new Color(.03, .03, .03), diffuseVertexColor: true, ...more }); material.update(); return material }
  const leafy = (app.root.findByName('Tufts') as Entity | null)?.render?.meshInstances[0]?.material as StandardMaterial | undefined
  if (!leafy) return
  // As far back as the slide's foot, which is out of the picture.
  const { root, knock } = finishView(app, metres, { from: -316, mown: made({ diffuseMap: theirs('mown')?.diffuseMap ?? null }), chalk: made({}), leafy })
  knock(1)
  return root
}
