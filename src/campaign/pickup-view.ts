// What the campaign's tasks have you collect, over the road: bubbles, stars that glow in the dark, the pieces of a torn photo, and shells. Each has a ring on the road under
// it to steer for. One that has been taken swells and is gone. `alarm` is a pulsing ring round the phone while it has to be reached.
import { ADDRESS_CLAMP_TO_EDGE, BLEND_NONE, BLEND_NORMAL, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, Mesh, MeshInstance, PIXELFORMAT_SRGBA8, StandardMaterial, Texture } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { Pickup } from './events.ts'
import { cameraPitch } from '../isometric.ts'
import { groceries } from './shopping.ts'
import { photo, pieces } from './torn-photo.ts'
import type { Tear } from './torn-photo.ts'

const size = 58, high = 34, goneIn = .18
export function pickupView(app: AppBase, metres: number, kind: 'bubble' | 'star' | 'photo' | 'shell' | 'grocery', picture?: HTMLImageElement) {
  const skin = (colour: Color, opacity: number) => {
    const material = new StandardMaterial()
    Object.assign(material, { useLighting: false, useFog: false, useSkybox: false, diffuse: new Color(0, 0, 0), emissive: colour, opacity, blendType: BLEND_NORMAL, depthWrite: false, cull: CULLFACE_NONE })
    material.update()
    return material
  }
  const star = kind === 'star', film = star ? skin(new Color(.75, 1, .45), .95) : skin(new Color(.55, .86, 1), .42), shine = skin(new Color(1, 1, 1), .92)
  const mark = star ? skin(new Color(.6, 1, .35), .5) : skin(new Color(.5, .9, 1), .5), warning = skin(new Color(1, .62, .1), .55)
  const part = (parent: Entity, type: 'sphere' | 'cylinder' | 'box' | 'cone', material: StandardMaterial, scale: [number, number, number], at: [number, number, number] = [0, 0, 0]) => {
    const node = new Entity('Pickup ' + type, app)
    node.addComponent('render', { type, material, castShadows: false, receiveShadows: false })
    node.setLocalScale(...scale)
    node.setLocalPosition(...at)
    parent.addChild(node)
    return node
  }
  /** A five-pointed star, tilted back to face the camera above. */
  const mesh = new Mesh(app.graphicsDevice), rim = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? .24 : .55, a = Math.PI / 2 + i * Math.PI / 5; return [r * Math.cos(a), r * Math.sin(a), 0] })
  mesh.setPositions([0, 0, .1, 0, 0, -.1, ...rim.flat()])
  mesh.setNormals(Array.from({ length: 12 }, () => [0, 0, 1]).flat())
  mesh.setIndices(rim.flatMap((_, i) => { const a = 2 + i, b = 2 + (i + 1) % 10; return [0, a, b, 1, b, a] }))
  mesh.update()
  // Shells: a scallop's fan, a cockle and a whelk, in colours that show on sand. The first two are a fan of ribs from the hinge, every
  // other rib pale; the whelk is its whorls, one on top of another, and its mouth.
  const shell = kind === 'shell', halo = skin(new Color(1, .97, .7), .55)
  function fan(spread: number, ribs: number, hinge: number, reach: number, dip: number, pale: boolean) {
    const made = new Mesh(app.graphicsDevice), spots: number[] = [0, hinge, pale ? .03 : 0], indices: number[] = [], fine = 6
    for (let j = 0; j <= ribs * fine; j++) {
      const t = j / (ribs * fine), a = Math.PI / 2 + spread * (t - .5), within = (j % fine) / fine, r = reach * (1 - dip * (1 - Math.sin(Math.PI * within))) * (.9 + .1 * Math.sin(Math.PI * t))
      spots.push(r * Math.cos(a), hinge + r * Math.sin(a), (pale ? .03 : 0) + .1 * Math.sin(Math.PI * t))
      // The pale ones are only the middle of every other rib.
      if (j && (!pale || Math.floor((j - 1) / fine) % 2 === 0 && (j - 1) % fine > 0 && (j - 1) % fine < fine - 1)) indices.push(0, j, j + 1)
    }
    made.setPositions(spots)
    made.setNormals(spots.map((_, k) => k % 3 === 2 ? 1 : 0))
    made.setIndices(indices)
    made.update()
    return made
  }
  const shells = !shell ? [] : [
    // A scallop: coral, with its two ears at the hinge.
    (body: Entity) => {
      const dark = skin(new Color(1, .33, .2), 1), light = skin(new Color(1, .86, .7), 1)
      body.addComponent('render', { meshInstances: [new MeshInstance(fan(2.3, 9, -.46, 1, .1, false), dark), new MeshInstance(fan(2.3, 9, -.46, 1, .1, true), light)], castShadows: false, receiveShadows: false })
      part(body, 'sphere', dark, [.5, .16, .05], [0, -.44, 0])
    },
    // A whelk: violet whorls, each smaller than the last, a pale band round each, and its mouth.
    (body: Entity) => {
      const dark = skin(new Color(.56, .3, .95), 1), light = skin(new Color(.97, .9, 1), 1), mouth = skin(new Color(1, .62, .5), 1)
      ;[[.66, .52, -.2, 0], [.5, .38, .14, .03], [.34, .27, .38, .05], [.2, .18, .56, .06]].forEach(([wide, tall, up, over]) => { part(body, 'sphere', dark, [wide, tall, wide * .8], [over, up, 0]); part(body, 'sphere', light, [wide * 1.03, tall * .28, wide * .83], [over, up + tall * .2, 0]) })
      part(body, 'sphere', mouth, [.3, .42, .2], [-.14, -.24, .2])
      part(body, 'cone', dark, [.2, .3, .2], [.02, -.52, 0]).setLocalEulerAngles(0, 0, 180)
    },
    // A cockle: round, sea blue, ribbed all the way round to its hinge.
    (body: Entity) => {
      const dark = skin(new Color(.1, .56, .95), 1), light = skin(new Color(.9, .97, 1), 1)
      body.addComponent('render', { meshInstances: [new MeshInstance(fan(4.4, 12, -.2, .62, .07, false), dark), new MeshInstance(fan(4.4, 12, -.2, .62, .07, true), light)], castShadows: false, receiveShadows: false })
      part(body, 'sphere', dark, [.3, .22, .06], [0, -.26, 0])
    },
  ]
  if (shell) for (const material of [mark]) { material.emissive = new Color(1, .93, .55); material.opacity = .34; material.update() }
  // A piece of the photo is a sheet of card, a little curled, with the torn paper white round its edge.
  const torn = kind === 'photo', print = skin(new Color(1, 1, 1), 1), card = skin(new Color(1, .985, .95), 1)
  if (torn && picture) {
    for (const material of [print, card]) Object.assign(material, { blendType: BLEND_NONE, depthWrite: true })
    print.emissiveMap = new Texture(app.graphicsDevice, { name: 'Torn photo', width: picture.naturalWidth, height: picture.naturalHeight, format: PIXELFORMAT_SRGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE })
    print.emissiveMap.setSource(picture)
    print.update()
    card.update()
  }
  /** One piece as a fan from its middle, 1 wide. `out` is how far its edge is pushed out, and `up` lifts it off what lies under it. */
  function sheet({ edge, x, y }: { edge: Tear[]; x: number; y: number }, out: number, up: number) {
    const each = photo.across / photo.wide, spots = [[x, y] as Tear, ...edge.map(([a, b]): Tear => { const l = Math.hypot(a - x, b - y); return [a + (a - x) / l * out, b + (b - y) / l * out] })], sheet = new Mesh(app.graphicsDevice)
    sheet.setPositions(spots.flatMap(([a, b]) => { const u = (a - x) * each, v = (y - b) * each; return [u, v, up + .16 * u * u + .10 * u * v] }))
    sheet.setNormals(spots.flatMap(() => [0, 0, 1]))
    sheet.setUvs(0, spots.flatMap(([a, b]) => [a / photo.wide, b / photo.high]))
    sheet.setIndices(edge.flatMap((_, i) => [0, 1 + i, 1 + (i + 1) % edge.length]))
    sheet.update()
    return sheet
  }
  // The shopping: each thing on the list out of a few plain shapes, in its own colours (shopping.ts), and a warm ring under the next one.
  const shop = kind === 'grocery', paints = new Map<number, StandardMaterial>(), nextMark = skin(new Color(1, .6, .04), .7)
  const paint = (colour: number) => {
    if (!paints.has(colour)) { const material = skin(new Color((colour >> 16 & 255) / 255, (colour >> 8 & 255) / 255, (colour & 255) / 255), 1); Object.assign(material, { blendType: BLEND_NONE, depthWrite: true }); material.update(); paints.set(colour, material) }
    return paints.get(colour)!
  }
  // A bubble is the Nursery machine's (nursery-render.ts): a film with almost nothing to see in it, a white edge that faces the camera,
  // the pink and blue-green of a soap film inside that, and the window in it.
  const soap = skin(new Color(.75, .9, .96), .16), edge = skin(new Color(1, 1, 1), .55), pink = skin(new Color(1, .56, .82), .26), teal = skin(new Color(.5, .9, .95), .2)
  // Two directions square to the camera's, in the scene's own axes, and the way to it.
  const lean = Math.cos(cameraPitch) * Math.SQRT1_2, rise = Math.sin(cameraPitch), level = Math.hypot(lean, lean), across = [-lean / level, 0, lean / level], upward = [-rise * lean / level, level, -rise * lean / level], toward = [lean, rise, lean]
  const facing = (a: number, d: number) => [0, 1, 2].map(k => d * (Math.cos(a) * across[k] + Math.sin(a) * upward[k]))
  const sparkAt = (a: number, d: number, out: number) => facing(a, d).map((at, k) => at + toward[k] * out) as [number, number, number]
  // Inside each, a small yellow star that glows: it is what there is to steer for, in place of a mark on the floor.
  const gold = skin(new Color(1, .86, .2), 1), glow = skin(new Color(1, .9, .35), .22), stars: Entity[] = [], bubble = kind === 'bubble'
  function hoop(inner: number, outer: number) {
    const made = new Mesh(app.graphicsDevice), spots: number[] = [], indices: number[] = []
    for (let i = 0; i <= 32; i++) { const a = i * Math.PI / 16; spots.push(...facing(a, inner), ...facing(a, outer)); if (i) indices.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1) }
    made.setPositions(spots)
    made.setNormals(spots.map((_, k) => toward[k % 3]))
    made.setIndices(indices)
    made.update()
    return made
  }
  const root = new Entity('Pickups', app)
  app.root.addChild(root)
  const ring = part(root, 'cylinder', warning, [1, .002, 1])
  ring.enabled = false
  const nodes: { root: Entity; ball: Entity; ring: Entity; next?: Entity; gone: number; let?: { x: number; y: number; z: number } }[] = []
  return (pickups: readonly Pickup[], seconds: number, alarm?: { x: number; y: number; z: number }) => {
    ring.enabled = !!alarm
    if (alarm) {
      const wide = (120 + 60 * Math.abs(Math.sin(seconds * 6))) * metres
      ring.setLocalPosition(alarm.x * metres, (alarm.z + 10) * metres, alarm.y * metres)
      ring.setLocalScale(wide, .002, wide)
    }
    while (nodes.length < pickups.length) {
      const own = new Entity('Pickup', app), ball = new Entity('Pickup body', app)
      root.addChild(own)
      own.addChild(ball)
      if (shell) shells[nodes.length % shells.length](ball)
      else if (star) ball.addComponent('render', { meshInstances: [new MeshInstance(mesh, film)], castShadows: false, receiveShadows: false })
      else if (shop) for (const { shape, colour, size, at, turn } of groceries[nodes.length % groceries.length].parts) { const made = part(ball, shape, paint(colour), size, at); if (turn) made.setLocalEulerAngles(...turn) }
      else if (torn) ball.addComponent('render', { meshInstances: [new MeshInstance(sheet(pieces[nodes.length % pieces.length], 9, -.012), card), new MeshInstance(sheet(pieces[nodes.length % pieces.length], 0, .012), print)], castShadows: false, receiveShadows: false })
      else { part(ball, 'sphere', soap, [1, 1, 1]); ball.addComponent('render', { meshInstances: [new MeshInstance(hoop(.478, .5), edge), new MeshInstance(hoop(.448, .478), pink), new MeshInstance(hoop(.413, .448), teal)], castShadows: false, receiveShadows: false }); part(ball, 'sphere', shine, [.13, .075, .075], sparkAt(2.2, .3, .27)); part(ball, 'sphere', shine, [.05, .05, .05], sparkAt(5.4, .31, .25)); const inside = new Entity('Pickup star', app); inside.addComponent('render', { meshInstances: [new MeshInstance(mesh, gold)], castShadows: false, receiveShadows: false }); inside.setLocalScale(.62, .62, .62); inside.setLocalEulerAngles(-70, 45, 0); ball.addChild(inside); part(inside, 'sphere', glow, [.84, .84, .84]); stars.push(inside) }
      nodes.push({ root: own, ball, ring: part(own, 'cylinder', shop ? nextMark : mark, [size * 1.1 * metres, .002, size * 1.1 * metres], [0, 1.5 * metres, 0]), gone: -1,
        // The one to go for next has a brighter ring round it that beats.
        next: shell ? part(own, 'cylinder', halo, [1, .002, 1], [0, 1.8 * metres, 0]) : undefined })
    }
    const first = shell ? pickups.findIndex(pickup => pickup.shown && !pickup.taken) : -1
    // Of the shopping only the next thing on the list has a ring under it; what was driven past is gone, and the rest wait their turn.
    const next = shop ? pickups.findIndex(pickup => pickup.shown && !pickup.taken) : -1
    nodes.forEach((node, i) => {
      const pickup = pickups[i]
      // A bubble that has the car in it is not gone yet: it goes when it lets the car out.
      const carrying = bubble ? pickup?.carrying : undefined
      if (!pickup?.taken || carrying) node.gone = -1
      else if (node.gone < 0) node.gone = seconds
      const burst = node.gone < 0 ? 0 : (seconds - node.gone) / goneIn
      node.root.enabled = !!pickup && (pickup.taken ? burst < 1 : shop ? next >= 0 && i >= next : pickup.shown)
      if (!node.root.enabled) return
      if (shop) {
        // The next one is bigger, turns and bobs; the others stand still on the road.
        const mine = i === next, big = metres * (mine ? 1.45 + .07 * Math.sin(seconds * 6) : 1.05) * (1 + burst * .6), pulse = size * metres * (1.75 + .3 * Math.sin(seconds * 6))
        node.root.setLocalPosition(pickup.x * metres, pickup.z * metres, pickup.y * metres)
        node.ball.setLocalPosition(0, (mine ? 16 + 5 * Math.sin(seconds * 3) : 3) * metres + burst * 40 * metres, 0)
        node.ball.setLocalScale(big, big * (1 - burst * .5), big)
        node.ball.setLocalEulerAngles(0, mine ? 45 + 28 * Math.sin(seconds * 1.6) : 45, 0)
        node.ring.enabled = mine && !burst
        node.ring.setLocalScale(pulse, .002, pulse)
        return
      }
      const wide = size * metres * (shell ? 1.55 : star ? 1.25 : torn ? 1.7 : 1) * (1 + burst * .7 + .04 * Math.sin(seconds * 3 + i))
      if (node.next) {
        node.next.enabled = i === first && !burst
        const beat = (1.5 + .35 * Math.abs(Math.sin(seconds * 5))) * size * metres
        node.next.setLocalScale(beat, .002, beat)
      }
      // A bubble pops where it let the car out, not where it was met.
      if (carrying) node.let = { ...carrying }
      if (!pickup.taken) node.let = undefined
      const at = bubble && node.let ? node.let : pickup
      node.root.setLocalPosition(at.x * metres, at.z * metres, at.y * metres)
      node.ball.setLocalPosition(0, (node.let ? 7 : high + 5 * Math.sin(seconds * 2 + i * 1.3)) * metres, 0)
      node.ball.setLocalScale(wide, wide * (1 - burst * .5), wide)
      if (torn) node.ball.setLocalEulerAngles(-62 + 5 * Math.sin(seconds * 1.7 + i), 45 + 9 * Math.sin(seconds * 1.3 + i * 2), 0)
      // Rocking a little.
      if (star) node.ball.setLocalEulerAngles(-72, 45 + 16 * Math.sin(seconds * 2.4 + i), 0)
      // Standing up, facing whoever looks down on it, and nodding.
      if (shell) node.ball.setLocalEulerAngles(-58 + 5 * Math.sin(seconds * 2.1 + i), 45 + 12 * Math.sin(seconds * 1.7 + i * 2), 0)
      node.ring.enabled = !burst && !bubble
      if (bubble && stars[i]) stars[i].enabled = !pickup.taken
      if (carrying) { const big = size * metres * 1.25 * (1 + .03 * Math.sin(seconds * 9)); node.root.setLocalPosition(carrying.x * metres, carrying.z * metres, carrying.y * metres); node.ball.setLocalPosition(0, 7 * metres, 0); node.ball.setLocalScale(big, big, big) }
      else if (bubble && node.let) node.ball.setLocalScale(wide * 1.25, wide * 1.25 * (1 - burst * .5), wide * 1.25)
      if (bubble && stars[i]) { const beat = .62 * (1 + .12 * Math.sin(seconds * 5 + i)); stars[i].setLocalScale(beat, beat, beat); stars[i].setLocalEulerAngles(-70, 45 + 14 * Math.sin(seconds * 2.2 + i), 0) }
    })
  }
}
