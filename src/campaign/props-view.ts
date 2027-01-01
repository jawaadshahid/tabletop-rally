// The weights of the Garage's gym circuit (workout.ts), and the honey in the Garden (honey.ts): round things, turned from a line
// down their middle, with what is written on them painted here.
import { BLEND_NORMAL, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, Mesh, MeshInstance, PIXELFORMAT_SRGBA8, StandardMaterial, Texture } from 'playcanvas'
import type { AppBase } from 'playcanvas'
import type { Jar } from './honey.ts'
import type { Weight } from './workout.ts'

type P2 = [number, number]
const { cos, sin, hypot, max, min, PI } = Math, deg = 180 / PI
const smooth = (v: number) => { const t = max(0, min(1, v)); return t * t * (3 - 2 * t) }

function workshop(app: AppBase, metres: number, name: string) {
  const { graphicsDevice: device } = app, root = new Entity(name, app)
  app.root.addChild(root)
  /** Round about up. `line` runs up its outside: how far out, and how high. A corner that is there twice stays sharp. */
  function turned(line: P2[], sides = 40, flat = false) {
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = []
    let far = 0
    const long = line.slice(1).reduce((sum, [r, h], i) => sum + hypot(r - line[i][0], h - line[i][1]), 0)
    const slope = (i: number, j: number): P2 => { const dr = line[j][0] - line[i][0], dh = line[j][1] - line[i][1], l = hypot(dr, dh); return l ? [dh / l, -dr / l] : [0, 0] }
    for (const [i, [r, h]] of line.entries()) {
      const a = i ? slope(i - 1, i) : [0, 0], b = i < line.length - 1 ? slope(i, i + 1) : [0, 0], l = hypot(a[0] + b[0], a[1] + b[1]) || 1, n = [(a[0] + b[0]) / l, (a[1] + b[1]) / l]
      if (i) far += hypot(r - line[i - 1][0], h - line[i - 1][1])
      for (let k = 0; k <= sides; k++) for (const side of flat ? [-.5, .5] : [0]) {
        const w = k / sides * 2 * PI, facing = flat ? w + side / sides * 2 * PI : w
        positions.push(r * cos(w) * metres, h * metres, r * sin(w) * metres)
        normals.push(n[0] * cos(facing), n[1], n[0] * sin(facing))
        uvs.push(k / sides, far / long)
      }
    }
    const row = (sides + 1) * (flat ? 2 : 1)
    for (let i = 0; i < line.length - 1; i++) for (let k = 0; k < sides; k++) {
      const a = i * row + (flat ? k * 2 + 1 : k), b = flat ? a + 1 : a + 1
      indices.push(a, a + row, b, b, a + row, b + row)
    }
    const mesh = new Mesh(device)
    mesh.setPositions(positions)
    mesh.setNormals(normals)
    mesh.setUvs(0, uvs)
    mesh.setIndices(indices)
    mesh.update()
    return mesh
  }
  function painted(wide: number, high: number, paint: (pen: CanvasRenderingContext2D) => void) {
    const paper = document.createElement('canvas')
    paper.width = wide
    paper.height = high
    paint(paper.getContext('2d')!)
    const texture = new Texture(device, { name, width: wide, height: high, format: PIXELFORMAT_SRGBA8, mipmaps: true, anisotropy: 8, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR })
    texture.setSource(paper)
    return texture
  }
  function made(colour: number, more: Partial<StandardMaterial> = {}, lit = 0) {
    const material = new StandardMaterial(), c = new Color((colour >> 16 & 255) / 255, (colour >> 8 & 255) / 255, (colour & 255) / 255)
    Object.assign(material, { diffuse: c, gloss: .5, useMetalness: true, metalness: 0, cull: CULLFACE_NONE, ...more })
    if (lit) material.emissive = new Color(c.r * lit, c.g * lit, c.b * lit)
    material.update()
    return material
  }
  function put(on: Entity, mesh: Mesh, material: StandardMaterial, shadows = true) {
    const node = new Entity(name, app)
    node.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: shadows, receiveShadows: true })
    on.addChild(node)
    return node
  }
  /** A soft dark patch, for floors that nothing throws a shadow on. */
  function shade(rings: P2[], colour = [0, 0, 0]) {
    const mesh = new Mesh(device), rim = 36
    mesh.setPositions(rings.flatMap(([r]) => Array.from({ length: rim }, (_, i) => [r * cos(i / rim * 2 * PI) * metres, 0, r * sin(i / rim * 2 * PI) * metres]).flat()))
    mesh.setNormals(rings.flatMap(() => Array.from({ length: rim }, () => [0, 1, 0]).flat()))
    mesh.setColors32(rings.flatMap(([, alpha]) => Array.from({ length: rim }, () => [...colour, alpha]).flat()))
    mesh.setIndices(rings.slice(1).flatMap((_, k) => Array.from({ length: rim }, (_, i) => { const a = k * rim + i, b = k * rim + (i + 1) % rim; return [a, b, a + rim, b, b + rim, a + rim] }).flat()))
    mesh.update()
    return mesh
  }
  const dark = () => { const material = new StandardMaterial(); Object.assign(material, { useLighting: false, useSkybox: false, useFog: false, diffuse: new Color(0, 0, 0), opacity: 1, opacityVertexColor: true, opacityVertexColorChannel: 'a', blendType: BLEND_NORMAL, depthWrite: false, cull: CULLFACE_NONE }); material.update(); return material }
  return { root, turned, painted, made, put, shade, dark, device }
}

/** A line with its corners rounded off, for something to be turned from. */
function rounded(line: P2[], by: number): P2[] {
  return line.flatMap((at, i) => {
    if (!i || i === line.length - 1) return [at]
    const before = line[i - 1], after = line[i + 1], cut = (to: P2): P2 => { const l = hypot(to[0] - at[0], to[1] - at[1]), k = min(by, l * .45) / l; return [at[0] + (to[0] - at[0]) * k, at[1] + (to[1] - at[1]) * k] }
    const a = cut(before), b = cut(after)
    return [0, .25, .5, .75, 1].map((t): P2 => [(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * at[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * at[1] + t * t * b[1]])
  })
}

export function weightsView(app: AppBase, metres: number) {
  const { root, turned, painted, made, put, shade, dark } = workshop(app, metres, 'Weights')
  // A rubber hex dumbbell with a knurled steel handle, and bumper plates like the ones by the jump.
  const head = turned(rounded([[0, 0], [19, 0], [23.5, 4], [23.5, 26], [19, 30], [0, 30]], 1.6), 6, true), collar = turned(rounded([[0, -2], [10, -2], [10, 3], [0, 3]], 1), 28)
  const grip = turned(Array.from({ length: 25 }, (_, i): P2 => [7.2 + 1.3 * Math.exp(-(((i - 12) / 7) ** 2)), i / 24 * 56 - 28]), 24)
  const knurl = painted(256, 256, pen => { pen.fillStyle = '#d6d9dd'; pen.fillRect(0, 0, 256, 256); pen.strokeStyle = 'rgba(40,44,52,.55)'; pen.lineWidth = 2; for (let k = -256; k < 512; k += 9) { pen.beginPath(); pen.moveTo(k, 28); pen.lineTo(k + 200, 228); pen.moveTo(k + 200, 28); pen.lineTo(k, 228); pen.stroke() } })
  const rubber = made(0x25272b, { gloss: .38 }), steel = made(0xc9ced6, { gloss: .82, metalness: .75 }), handle = made(0xffffff, { gloss: .7, metalness: .55, diffuseMap: knurl })
  const kilos = painted(256, 256, pen => { pen.clearRect(0, 0, 256, 256); pen.fillStyle = '#eef0f2'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.font = '900 118px system-ui, sans-serif'; pen.fillText('10', 128, 112); pen.font = '800 44px system-ui, sans-serif'; pen.fillText('KG', 128, 190) })
  const number = made(0xffffff, { diffuseMap: kilos, opacityMap: kilos, opacityMapChannel: 'a', blendType: BLEND_NORMAL, depthWrite: false, gloss: .3 }), square = new Mesh(app.graphicsDevice)
  square.setPositions([-13, 0, -13, 13, 0, -13, 13, 0, 13, -13, 0, 13].map(v => v * metres))
  square.setNormals([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0])
  square.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1])
  square.setIndices([0, 2, 1, 0, 3, 2])
  square.update()
  const plate = turned(rounded([[9, -5], [15, -5], [16, -3.4], [28, -3.4], [30, -6.4], [38, -6.4], [40, -4.6], [40, 4.6], [38, 6.4], [30, 6.4], [28, 3.4], [16, 3.4], [15, 5], [9, 5], [9, -5]], 1), 56), hub = turned(rounded([[6, -5.6], [12, -5.6], [12, 5.6], [6, 5.6], [6, -5.6]], .6), 32)
  const paints = [0xc4252b, 0xe3b51e, 0x1f9aa0, 0xe9e7e1].map(colour => made(colour, { gloss: .5 }))
  const blot = shade([[0, 150], [.5, 130], [.8, 70], [1.15, 0]]), black = dark()
  const kinds = ['dumbbell', 'plate', 'rack', 'bell', 'mat'] as const, pools = Object.fromEntries(kinds.map(kind => [kind, []])) as unknown as Record<Weight['kind'], Entity[]>
  // A kettlebell with a painted band, on a rope that goes up out of the picture as the race's own does; a power rack that stands either
  // side of the road, with a bar across it that is loaded from end to end; and a round rubber mat with a ring on it to drive over.
  const ball = turned(rounded([[0, 0], [15, 0], [25, 8], [30, 24], [26, 42], [14, 54], [0, 56]], 9), 40), band = turned([[30.2, 19], [30.7, 24], [30.2, 29]], 40), line = turned([[2.4, 0], [2.4, 560]], 10)
  const loop = new Mesh(app.graphicsDevice), loopSpots: number[] = [], loopNormals: number[] = [], loopOrder: number[] = []
  for (let i = 0; i <= 20; i++) for (let k = 0; k <= 10; k++) {
    // Its handle: a half ring, thick as a finger.
    const a = i / 20 * PI, w = k / 10 * 2 * PI, out = 15 + 4.4 * cos(w)
    loopSpots.push(out * cos(a) * metres, (50 + 1.25 * out * sin(a)) * metres, 4.4 * sin(w) * metres)
    loopNormals.push(cos(w) * cos(a), cos(w) * sin(a), sin(w))
    if (i && k) { const p = i * 11 + k; loopOrder.push(p - 12, p - 11, p - 1, p - 11, p, p - 1) }
  }
  loop.setPositions(loopSpots); loop.setNormals(loopNormals); loop.setIndices(loopOrder); loop.update()
  const iron = made(0x2a2c31, { gloss: .55, metalness: .3 }), twine = made(0xb08a52, { gloss: .1 }), frame = made(0xd9722e, { gloss: .55 }, .15)
  const post = turned([[0, 0], [9.5, 0], [9.5, 4], [5, 5], [5, 150], [0, 150]], 4, true), rod = turned([[0, -96], [4.2, -96], [4.2, 96], [0, 96]], 20)
  const target = (ring: string, middle: string) => painted(256, 256, pen => {
    pen.fillStyle = '#23252a'; pen.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 700; i++) { pen.fillStyle = i % 2 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.2)'; pen.fillRect(i * 97 % 256, i * 57 % 251, 3, 3) }
    pen.strokeStyle = ring; pen.lineWidth = 17; pen.beginPath(); pen.arc(128, 128, 92, 0, 7); pen.stroke()
    pen.fillStyle = middle; pen.beginPath(); pen.arc(128, 128, 34, 0, 7); pen.fill()
  })
  const pad = turned([[36, 0], [36, 3], [35, 3.6]], 40), top = new Mesh(app.graphicsDevice), rim = Array.from({ length: 41 }, (_, i) => i / 40 * 2 * PI)
  top.setPositions([0, 0, 0, ...rim.flatMap(a => [35 * cos(a) * metres, 0, 35 * sin(a) * metres])])
  top.setNormals([0, 1, 0, ...rim.flatMap(() => [0, 1, 0])])
  top.setUvs(0, [.5, .5, ...rim.flatMap(a => [.5 + .5 * cos(a), .5 + .5 * sin(a)])])
  top.setIndices(rim.slice(1).flatMap((_, i) => [0, i + 2, i + 1]))
  top.update()
  // Gold until it has been driven over, and then put out.
  const faces = [['#ffc83d', '#ffc83d'], ['#4b4f57', '#34373d']].map(([ring, middle]) => { const map = target(ring, middle); return made(0xffffff, { diffuseMap: map, emissiveMap: map, emissive: new Color(.55, .55, .55), gloss: .2 }) })
  function build(kind: Weight['kind']) {
    const node = new Entity(kind, app), body = new Entity('body', app)
    root.addChild(node)
    node.addChild(body)
    if (kind === 'dumbbell') {
      // It lies across the belt: along its own z.
      put(body, grip, handle).setLocalEulerAngles(90, 0, 0)
      for (const side of [-1, 1]) { const end = put(body, head, rubber); end.setLocalEulerAngles(side * 90, 0, 0); end.setLocalPosition(0, 0, side * 24 * metres); const ring = put(body, collar, steel); ring.setLocalEulerAngles(90, 0, 0); ring.setLocalPosition(0, 0, side * 23 * metres)
        const mark = put(body, square, number, false); mark.setLocalPosition(0, 20.75 * metres, side * 39 * metres); mark.setLocalEulerAngles(0, -90, 0) }
    } else if (kind === 'bell') {
      put(body, ball, iron); put(body, loop, steel); put(body, band, paints[0], false)
      put(body, line, twine, false).setLocalPosition(0, 66 * metres, 0)
    } else if (kind === 'mat') {
      put(body, pad, rubber, false); put(body, top, faces[0], false).setLocalPosition(0, 3.7 * metres, 0)
      return node
    } else if (kind === 'rack') {
      // The bar lies across the road, which is along the rack's own x.
      put(body, rod, steel).setLocalEulerAngles(90, 0, 0)
      for (const [i, side] of [-54, -32, -10.7, 10.7, 32, 54].entries()) put(body, plate, paints[[0, 1, 2, 2, 1, 0][i]]).setLocalPosition(0, 0, side * metres)
      for (const end of body.children.slice(1)) end.setLocalEulerAngles(90, 0, 0)
      for (const side of [-86, 86]) { const leg = put(node, post, frame); leg.setLocalPosition(0, 0, side * metres); leg.setLocalEulerAngles(0, 45, 0) }
    } else { put(body, plate, paints[0]).setLocalEulerAngles(90, 0, 0); put(body, hub, steel).setLocalEulerAngles(90, 0, 0) }
    const under = put(node, blot, black, false)
    under.setLocalScale(...({ dumbbell: [30, 1, 62], plate: [30, 1, 13], rack: [34, 1, 76], bell: [27, 1, 27], mat: [1, 1, 1] }[kind] as [number, number, number]))
    return node
  }
  return (weights: readonly Weight[] | undefined) => {
    const used = Object.fromEntries(kinds.map(kind => [kind, 0])) as Record<Weight['kind'], number>
    for (const { kind, look, x, y, z, heading, turn, tip, lift = 0 } of weights ?? []) {
      const node = pools[kind][used[kind]] ??= build(kind), [body, under] = kind === 'rack' ? [node.children[0], node.children.at(-1)] as Entity[] : node.children as Entity[]
      used[kind]++
      node.enabled = true
      node.setLocalPosition(x * metres, z * metres, y * metres)
      // A kettlebell swings across the road, which is its own x.
      node.setLocalEulerAngles(0, -heading * deg - (kind === 'bell' ? 90 : 0), 0)
      if (kind === 'mat') { (body.children[1] as Entity).render!.meshInstances[0].material = faces[look]; continue }
      if (kind === 'bell') { body.setLocalEulerAngles(0, 0, tip * deg); (body.children[2] as Entity).render!.meshInstances[0].material = paints[look % 4]; continue }
      if (kind === 'rack') { body.setLocalPosition(0, (40 + lift) * metres, 0); under.setLocalPosition(0, .8 * metres, 0); continue }
      body.setLocalPosition(0, (kind === 'plate' ? 40 : 20.6) * metres, 0)
      // A hex one lies on a flat. The other rolls back the way it is carried.
      body.setLocalEulerAngles(tip * 40, 0, kind === 'plate' ? turn * deg : 0)
      under.setLocalPosition(0, .8 * metres, 0)
      under.enabled = !tip
      if (kind === 'plate') (body.children[0] as Entity).render!.meshInstances[0].material = paints[look % 4]
    }
    for (const kind of kinds) for (let i = used[kind]; i < pools[kind].length; i++) pools[kind][i].enabled = false
  }
}

export function honeyView(app: AppBase, metres: number) {
  const { root, turned, painted, made, put, shade, dark, device } = workshop(app, metres, 'Honey')
  const glass = turned(rounded([[0, 0], [20, 0], [23, 3], [23, 36], [18, 43], [18, 46], [0, 46]], 3), 44), lid = turned(rounded([[0, 45], [20, 45], [20, 54], [0, 54]], 1.6), 44), cloth = turned([[0, 55.4], [16, 55.4], [20.4, 54.6], [21.6, 51], [24.5, 46], [27, 44.6]], 44), string = turned([[21, 49], [22.4, 49.6], [22.4, 50.8], [21, 51.4]], 32)
  const label = turned([[23.5, 9], [23.5, 31]], 44), comb = turned([[0, 47], [15, 47]], 24)
  const written = painted(1024, 128, pen => {
    pen.fillStyle = '#f6ecd2'; pen.fillRect(0, 0, 1024, 128)
    pen.strokeStyle = '#9a5b12'; pen.lineWidth = 5; pen.strokeRect(-9, 7, 1042, 114)
    pen.fillStyle = '#6d3b08'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.font = '900 66px Georgia, serif'
    // The picture goes up the jar, so it is painted upside down.
    for (const at of [128, 384, 640, 896]) { pen.save(); pen.translate(at, 66); pen.scale(-1, -1); pen.fillText('Honey', 0, 0); pen.restore() }
  })
  const gingham = painted(512, 256, pen => { pen.fillStyle = '#fbf6ec'; pen.fillRect(0, 0, 512, 256); pen.fillStyle = 'rgba(205,40,48,.55)'; for (let k = 0; k < 512; k += 32) pen.fillRect(k, 0, 16, 256); for (let k = 0; k < 256; k += 40) pen.fillRect(0, k, 512, 20) })
  const amber = made(0xd98306, { gloss: .96 }, .34), brass = made(0xcfa648, { gloss: .8, metalness: .7 }), paper = made(0xffffff, { diffuseMap: written, gloss: .25 }), checked = made(0xffffff, { diffuseMap: gingham, gloss: .12 }), twine = made(0xb08a52, { gloss: .1 }), wax = made(0xe9a01c, { gloss: .9 }, .25)
  // Honey is thick: nothing shows through it, it stands up off the ground, and it is darker where it is thin at its edge.
  const runny = made(0xd07c06, { gloss: .98 }, .26), edge = made(0x8f4d05, { gloss: .9 }, .2), blot = shade([[0, 120], [.7, 100], [1, 40], [1.35, 0]]), black = dark()
  // What runs out: a fat pool with a rounded edge that is never the same all the way round, higher in the middle.
  const pools = [0, 1, 2].map(k => {
    const mesh = new Mesh(device), rings = [[0, 3.1], [.35, 3.05], [.62, 2.85], [.8, 2.5], [.91, 1.9], [.97, 1.1], [1, .1]], around = 72, positions: number[] = [], normals: number[] = [], indices: number[] = []
    const rim = (w: number) => 1 + .13 * sin(w * 3 + k * 2) + .08 * sin(w * 5 + k) + .05 * sin(w * 8 + k * 3)
    for (const [i, [out, up]] of rings.entries()) for (let j = 0; j < around; j++) {
      const w = j / around * 2 * PI, r = out * rim(w), a = rings[max(0, i - 1)], b = rings[min(rings.length - 1, i + 1)], steep = (a[1] - b[1]) / ((b[0] - a[0]) * 52 || 1), l = hypot(1, steep)
      positions.push(r * cos(w) * metres, up * metres, r * sin(w) * metres)
      normals.push(steep * cos(w) / l, 1 / l, steep * sin(w) / l)
      if (i) { const p = (i - 1) * around + j, q = (i - 1) * around + (j + 1) % around; indices.push(p, q, p + around, q, q + around, p + around) }
    }
    mesh.setPositions(positions)
    mesh.setNormals(normals)
    mesh.setIndices(indices)
    mesh.update()
    return mesh
  })
  const drawn: { node: Entity; jar: Entity; top: Entity; pool: Entity; stream: Entity; skirt: Entity; under: Entity }[] = []
  function build(k: number) {
    const node = new Entity('Jar', app), jar = new Entity('jar', app), top = new Entity('top', app)
    root.addChild(node)
    for (const each of [jar, top]) node.addChild(each)
    put(jar, glass, amber)
    put(jar, label, paper, false)
    put(jar, comb, wax, false)
    put(top, lid, brass)
    put(top, cloth, checked)
    put(top, string, twine, false)
    const pool = put(node, pools[k % 3], runny, false), stream = put(node, pools[(k + 1) % 3], runny, false), skirt = put(node, pools[k % 3], edge, false), under = put(node, blot, black, false)
    under.setLocalScale(27, 1, 27)
    return { node, jar, top, pool, stream, skirt, under }
  }
  return (jars: readonly Jar[] | undefined) => {
    root.enabled = !!jars
    jars?.forEach(({ id, x, y, z, since, way, hard, eaten }, i) => {
      const { node, jar, top, pool, stream, skirt, under } = drawn[i] ??= build(id), t = max(0, since), over = since < 0 ? 0 : min(1, t / .26), fallen = over * over, skid = min(70, hard * .13) * (1 - Math.exp(-t * 5))
      node.setLocalPosition(x * metres, z * metres, y * metres)
      node.setLocalEulerAngles(0, -way * deg, 0)
      // It goes over the way the car was going, slides a little, and rocks once or twice on its side.
      const tipped = fallen * 90 + (since > .26 ? 5 * sin((t - .26) * 17) * Math.exp(-(t - .26) * 5) : 0)
      jar.setLocalEulerAngles(0, 0, -tipped)
      jar.rotateLocal(0, 24 * fallen, 0)
      jar.setLocalPosition(skid * metres, 23 * fallen * metres, 0)
      // The lid comes off and rolls away.
      const loose = max(0, t - .14), hop = max(0, 95 * loose - 260 * loose * loose), gone = 34 * (1 - Math.exp(-loose * 3.2))
      top.setLocalEulerAngles(0, 0, -tipped)
      if (loose) { top.setLocalPosition((skid + gone) * metres, (8 + hop) * metres, 92 * (1 - Math.exp(-loose * 2.5)) * metres); top.setLocalEulerAngles(min(1, loose * 2.4) * 168, loose < 1 ? 200 * loose : 200, 0) } else top.setLocalPosition(skid * metres, 23 * fallen * metres, 0)
      if (loose) top.translateLocal(0, -50 * metres, 0)
      // It glugs out of the mouth in a thick tongue, and that slowly sinks into a pool that takes its time to spread.
      const glug = smooth((t - .2) / 1.3), ran = smooth((t - .5) / 6) * .75 + glug * .25, left = 1 - .35 * eaten, wide = (16 + 30 * ran) * left
      pool.enabled = stream.enabled = skirt.enabled = glug > 0
      pool.setLocalScale(wide * 1.12 * glug || .01, (3.4 - 1.2 * ran) * glug * left || .01, wide * glug || .01)
      pool.setLocalPosition((skid + 50 + 16 * ran) * metres, .9 * metres, 0)
      skirt.setLocalScale(wide * 1.12 * glug + 2.5 || .01, .55, wide * glug + 2.5 || .01)
      skirt.setLocalPosition((skid + 50 + 16 * ran) * metres, .8 * metres, 0)
      stream.setLocalScale(22 * glug || .01, (2.6 - .8 * ran) * glug || .01, 9 + 3 * glug)
      stream.setLocalPosition((skid + 40) * metres, 1.2 * metres, 1.5 * metres)
      under.enabled = true
      under.setLocalPosition((skid + 22 * fallen) * metres, .7 * metres, 0)
    })
  }
}
