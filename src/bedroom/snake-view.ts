// Draws the snake in its tank: a corn snake, sandy brown with black-edged brick-red saddles. Its body is one tube along the line that `snakeAt` gives, thick where a snake is, with a flat wedge of a head,
// and its skin is painted here, scale by scale, so that nothing has to be sent for it.
import { ADDRESS_REPEAT, CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, PIXELFORMAT_SRGBA8, StandardMaterial, Texture, Vec3 } from 'playcanvas'
import type { AppBase, GraphicsDevice } from 'playcanvas'
import type { BedroomHazards, snakeAt } from './hazards.ts'

/** How thick it is from nose to tail: how far along, in parts of a metre for the head and then of the whole; half its width and half its height, in radii. */
const head: [number, number, number][] = [[0, .17, .15], [.0025, .33, .25], [.007, .47, .34], [.013, .58, .40], [.020, .70, .45], [.027, .76, .47], [.034, .70, .46], [.042, .55, .45], [.052, .47, .44]]
const rest: [number, number][] = [[.052, .47], [.10, .60], [.20, .86], [.38, 1.04], [.56, 1.08], [.70, .92], [.82, .62], [.92, .32], [.975, .13], [1, .02]]
const sides = 18, rings = 150
/** How far back its mouth goes, in metres, and how wide it opens. */
const jaw = .021, gape = 1.05

const mixed = (a: number[], b: number[], t: number) => { const k = Math.max(0, Math.min(1, t)); return a.map((v, i) => v + (b[i] - v) * k) }

/** Its skin, once round and the whole length: the middle of the picture's height is its back. */
function skin(device: GraphicsDevice) {
  const long = 2048, round = 256, canvas = document.createElement('canvas'), ink = canvas.getContext('2d')!
  canvas.width = long
  canvas.height = round
  let seed = 5
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const rgb = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))
  // Its ground is a dull sandy tan, greyer along the back, and its belly cream. The saddles are brick red, edged with black, and reach well down its sides; between them, low down, is a smaller row.
  const back = rgb('#8d7a5f'), flank = rgb('#a07d57'), low = rgb('#b9a283'), belly = rgb('#d6ccb8'), red = rgb('#5c2618'), heart = rgb('#7b3d27'), black = rgb('#15100e'), check = rgb('#2c2622')
  const saddles: { x: number; w: number; h: number; lean: number }[] = []
  for (let x = 132; x < long + 40;) { const w = 45 * (1 - .52 * x / long) * (.86 + .28 * random()); saddles.push({ x: x + w, w, h: .265 * (.92 + .16 * random()), lean: (random() - .5) * .3 }); x += w * 2 + 34 * (1 - .35 * x / long) * (.8 + .4 * random()) }
  const wave = (x: number, y: number) => Math.sin(x * .071 + y * .19) * .5 + Math.sin(x * .19 - y * .11) * .3 + Math.sin(x * .41 + y * .37) * .2
  // Painted scale by scale: each is one colour, as a snake's are, with a dark gap behind it. That is what makes the edge of a saddle jagged.
  const rows = 29, stepX = 9.5, picture = ink.createImageData(long, round), scales = new Map<number, number[]>()
  const colourOf = (cx: number, cy: number) => {
    const v = cy / round, off = Math.abs(v - .5) * 2                     // 0 on the back, 1 under the belly
    let c = off > .80 ? belly : off > .62 ? mixed(low, belly, (off - .62) / .18) : off > .3 ? mixed(flank, low, (off - .3) / .32 * .8) : mixed(back, flank, off / .3)
    if (off > .82) { const k = Math.floor(cx / 21), side = v < .5 ? 0 : 1; if ((k * 7 + side * 3) % 5 < 2) c = check }
    for (const { x, w, h, lean } of saddles) {
      const dx = (cx - x + (v - .5) * lean * 60) / w, dy = (v - .5) / h, r = (Math.abs(dx) ** 2.6 + Math.abs(dy) ** 2.6) ** (1 / 2.6) + .07 * wave(cx * 1.7, cy)
      if (r < 1) { c = r > .78 ? black : mixed(heart, red, r / .78); break }
      if (r < 1.12) c = mixed(low, c, .45)                               // paler just outside it
      const bx = (cx - x - w - 17) / (w * .42), by = (Math.abs(v - .5) - .33) / .062, q = Math.hypot(bx, by) + .1 * wave(cx * 2, cy + 40)
      if (q < 1) { c = q > .58 ? black : red; break }
    }
    const tone = .90 + .20 * (Math.sin(cx * 12.9898 + cy * 78.233) * 43758.5453 % 1 + 1) % 1
    return c.map(p => p * tone)
  }
  for (let y = 0; y < round; y++) for (let x = 0; x < long; x++) {
    // Which lozenge a dot is in: they lie in rows, every other one half a scale along.
    const small = x < 104 ? .62 : 1, sx = stepX * small, sy = round / rows, u = x / sx, v = y / sy, a = Math.round(u + v), b = Math.round(u - v), fx = Math.abs(u + v - a), fy = Math.abs(u - v - b), key = (a + 4000) * 10000 + b + 4000
    let c = scales.get(key)
    if (!c) scales.set(key, c = colourOf((a + b) / 2 * sx, Math.max(0, Math.min(round, (a - b) / 2 * sy))))
    const rim = Math.max(fx, fy), front = (u + v - a + u - v - b) * .5, shade = (rim > .41 ? .50 : 1) * (1 + .16 * -front)
    picture.data.set([c[0] * shade, c[1] * shade, c[2] * shade, 255], (y * long + x) * 4)
  }
  ink.putImageData(picture, 0, 0)
  // The head: big plates, a spear mark on top, and a dark band through each eye.
  ink.globalAlpha = .9
  ink.fillStyle = '#8f6a48'
  ink.beginPath(); ink.ellipse(52, round / 2, 56, round * .27, 0, 0, 7); ink.fill()
  ink.globalAlpha = 1
  ink.strokeStyle = '#4a1f14'
  ink.lineWidth = 9
  ink.beginPath(); ink.moveTo(110, round * .5 - 30); ink.quadraticCurveTo(70, round * .5 - 24, 44, round * .5); ink.quadraticCurveTo(70, round * .5 + 24, 110, round * .5 + 30); ink.stroke()
  ink.lineWidth = 10
  for (const y of [.25, .75]) { ink.beginPath(); ink.moveTo(16, round * (.5 + (y - .5) * .72)); ink.lineTo(86, round * y); ink.stroke() }
  ink.strokeStyle = 'rgba(35,18,10,.5)'
  ink.lineWidth = 1.6
  for (const [ax, ay, bx, by] of [[20, .42, 20, .58], [34, .36, 34, .64], [58, .36, 58, .64], [82, .40, 82, .60], [34, .36, 58, .42], [34, .64, 58, .58], [58, .42, 82, .40], [58, .58, 82, .60], [34, .5, 20, .5], [82, .5, 104, .5]] as const) { ink.beginPath(); ink.moveTo(ax, ay * round); ink.lineTo(bx, by * round); ink.stroke() }
  const texture = (from: HTMLCanvasElement, format: number) => { const t = new Texture(device, { name: 'Snake', width: from.width, height: from.height, format, mipmaps: true, addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT, anisotropy: 8 }); t.setSource(from); return t }
  // The same scales as relief: each a little roof.
  const bumps = document.createElement('canvas'), raw = bumps.getContext('2d')!, w = 144, h = 64
  bumps.width = w; bumps.height = h
  const data = raw.createImageData(w, h)
  const high = (x: number, y: number) => { const u = x / w * 16, v = y / h * 6, r = Math.floor(v), a = u + (r % 2) * .5, fx = (a % 1 + 1) % 1 - .5, fy = v - r - .5; return Math.max(0, 1 - (Math.abs(fx) + Math.abs(fy)) * 1.25) ** .6 }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (high(x + 1, y) - high(x - 1, y)) * 1.1, dy = (high(x, y + 1) - high(x, y - 1)) * 1.1, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4
    data.data.set([(-dx / l * .5 + .5) * 255, (dy / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255, 255], i)
  }
  raw.putImageData(data, 0, 0)
  return { colour: texture(canvas, PIXELFORMAT_SRGBA8), relief: texture(bumps, PIXELFORMAT_RGBA8) }
}

export function snakeView(app: AppBase, spec: BedroomHazards['snake'], metres: number) {
  const device = app.graphicsDevice, painted = skin(device), material = new StandardMaterial()
  Object.assign(material, { name: 'Snake', diffuse: Color.WHITE, diffuseMap: painted.colour, normalMap: painted.relief, bumpiness: .9, useMetalness: true, metalness: 0, gloss: .46, cull: CULLFACE_NONE })
  material.normalMapTiling.set(13.5, 4.83)
  material.update()
  const plain = (c: string, gloss: number) => { const m = new StandardMaterial(); Object.assign(m, { diffuse: new Color().fromString(c), gloss, useMetalness: true, metalness: 0, cull: CULLFACE_NONE }); m.update(); return m }
  // Where each ring is along it, and how wide and high: closer together at the head.
  const long = spec.long * metres, girth: { d: number; w: number; h: number }[] = []
  for (let i = 0; i < rings; i++) {
    const near = 24, d = i < near ? .052 * (i / near) ** 1.25 : .052 + (long - .052) * ((i - near) / (rings - 1 - near))
    if (d < .052) {
      let k = 0
      while (k < head.length - 2 && head[k + 1][0] < d) k++
      const [a, b] = [head[k], head[k + 1]], raw = (d - a[0]) / (b[0] - a[0]), t = raw * raw * (3 - 2 * raw) * .5 + raw * .5
      girth.push({ d, w: a[1] + (b[1] - a[1]) * t, h: a[2] + (b[2] - a[2]) * t })
    } else {
      const u = Math.max(.052, d / long)
      let k = 0
      while (k < rest.length - 2 && rest[k + 1][0] < u) k++
      const [a, b] = [rest[k], rest[k + 1]], t = (u - a[0]) / (b[0] - a[0]), r = a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t)
      girth.push({ d, w: r, h: r * .9 })
    }
  }
  const across = sides + 1, positions = new Float32Array(rings * across * 3), normals = new Float32Array(rings * across * 3), uvs = new Float32Array(rings * across * 2), order: number[] = []
  for (let i = 0; i < rings; i++) for (let k = 0; k < across; k++) {
    // The head has the first tenth of the picture to itself, or it would have next to none.
    const d = girth[i].d
    uvs.set([d < .052 ? d / .052 * .05 : .05 + .95 * (d - .052) / (long - .052), k / sides], (i * across + k) * 2)
    if (i && k) { const q = i * across + k; order.push(q, q - 1, q - across, q - 1, q - across - 1, q - across) }
  }
  const mesh = new Mesh(device)
  mesh.clear(true, false, rings * across, order.length)
  mesh.setIndices(order)
  mesh.setUvs(0, uvs)
  mesh.setPositions(positions)
  mesh.setNormals(normals)
  mesh.update()
  const node = new Entity('Snake', app), instance = new MeshInstance(mesh, material)
  node.addComponent('render', { meshInstances: [instance], castShadows: true })
  app.root.addChild(node)
  const bead = (name: string, look: StandardMaterial, scale: number) => { const e = new Entity(name, app); e.addComponent('render', { type: 'sphere', material: look, castShadows: false }); e.setLocalScale(scale, scale, scale); app.root.addChild(e); return e }
  const ring = plain('#c9581f', .8), pupil = plain('#0b0808', .95), eyes = [-1, 1].map(side => ({ side, iris: bead('Snake eye', ring, .0050), black: bead('Snake pupil', pupil, .0042) }))
  // Its mouth, when it strikes: a lower jaw that drops, pink inside, and two rows of small teeth above.
  const flesh = plain('#b9606a', .7), under = plain('#cdb491', .45), ivory = plain('#efe6d2', .7), mouth = new Entity('Snake mouth', app), chin = new Entity('Snake jaw', app)
  const part = (parent: Entity, type: 'sphere' | 'cone', look: StandardMaterial, at: [number, number, number], size: [number, number, number]) => { const e = new Entity('Snake mouth', app); e.addComponent('render', { type, material: look, castShadows: false }); e.setLocalPosition(...at); e.setLocalScale(...size); parent.addChild(e); return e }
  const wideHead = .76 * spec.radius * metres
  part(chin, 'sphere', under, [jaw * .5, -.0012, 0], [jaw * 1.12, .0052, wideHead * 1.62])
  part(chin, 'sphere', flesh, [jaw * .5, .0008, 0], [jaw * 1.02, .0040, wideHead * 1.42])
  part(mouth, 'sphere', flesh, [jaw * .48, .0004, 0], [jaw * 1.0, .0050, wideHead * 1.36])
  for (const z of [-1, 1]) for (const [x, tall] of [[.86, .0046], [.62, .0034], [.40, .0028]]) part(mouth, 'cone', ivory, [jaw * x, -.0022 - tall / 2, z * wideHead * (.62 - .28 * x)], [.0012, tall, .0012]).setLocalEulerAngles(180, 0, 0)
  mouth.addChild(chin)
  app.root.addChild(mouth)
  // Its tongue: a thin ribbon that forks.
  const tongueMesh = new Mesh(device), tongueLine = [[0, 0], [.012, 0], [.020, .0045], [.012, 0], [.020, -.0045]]
  {
    const at: number[] = [], to: number[] = []
    for (const [a, b] of [[0, 1], [1, 2], [3, 4]]) {
      const [ax, az] = tongueLine[a], [bx, bz] = tongueLine[b], l = Math.hypot(bx - ax, bz - az), sx = -(bz - az) / l * .0009, sz = (bx - ax) / l * .0009, first = at.length / 3
      at.push(ax + sx, 0, az + sz, ax - sx, 0, az - sz, bx + sx * .5, 0, bz + sz * .5, bx - sx * .5, 0, bz - sz * .5)
      to.push(first, first + 1, first + 2, first + 1, first + 3, first + 2)
    }
    tongueMesh.setPositions(at)
    tongueMesh.setNormals(at.map((_, i) => i % 3 === 1 ? 1 : 0))
    tongueMesh.setIndices(to)
    tongueMesh.update()
  }
  const tongue = new Entity('Snake tongue', app)
  tongue.addComponent('render', { meshInstances: [new MeshInstance(tongueMesh, plain('#7a1420', .5))], castShadows: false })
  app.root.addChild(tongue)

  const spots: Vec3[] = Array.from({ length: rings }, () => new Vec3()), ahead = new Vec3(), side = new Vec3(), up = new Vec3(), out = new Vec3(), floor = .011
  function draw(now: ReturnType<typeof snakeAt>, time: number) {
    const { body } = now, far = [0]
    for (let i = 1; i < body.length; i++) far.push(far[i - 1] + Math.hypot(body[i].x - body[i - 1].x, body[i].y - body[i - 1].y, body[i].z - body[i - 1].z))
    const whole = far.at(-1)!, radius = spec.radius * metres
    for (let i = 0, k = 0; i < rings; i++) {
      const want = girth[i].d / long * whole
      while (k < body.length - 2 && far[k + 1] < want) k++
      const t = (want - far[k]) / (far[k + 1] - far[k] || 1), [p, a, b, q] = [body[Math.max(0, k - 1)], body[k], body[k + 1], body[Math.min(body.length - 1, k + 2)]]
      const curve = (p: number, a: number, b: number, q: number) => .5 * (2 * a + (b - p) * t + (2 * p - 5 * a + 4 * b - q) * t * t + (3 * a - p - 3 * b + q) * t ** 3)
      // It breathes, and lies on the bark, not in it: higher at the sides, where that is banked up.
      const bank = Math.max(0, Math.abs(curve(p.y, a.y, b.y, q.y) - spec.lane) * metres - .15) * .10, breath = 1 + .03 * Math.sin(time * 1.6 - i * .05)
      spots[i].set(curve(p.x, a.x, b.x, q.x) * metres, curve(p.z, a.z, b.z, q.z) * metres + girth[i].h * radius * breath * .86 + Math.min(floor, bank) + .002, curve(p.y, a.y, b.y, q.y) * metres)
    }
    for (let i = 0; i < rings; i++) {
      ahead.sub2(spots[Math.max(0, i - 1)], spots[Math.min(rings - 1, i + 1)]).normalize()        // towards the nose
      side.cross(ahead, Vec3.UP).normalize()
      up.cross(side, ahead)
      const { w, h } = girth[i]
      for (let k = 0; k < across; k++) {
        // From its belly round by one side, over its back and down the other.
        const a = -Math.PI / 2 + 2 * Math.PI * k / sides, c = Math.cos(a), s = Math.sin(a), flat = s < 0 ? .72 : 1, n = (i * across + k) * 3
        out.copy(side).mulScalar(c * w * radius)
        positions[n] = spots[i].x + out.x + up.x * s * h * radius * flat
        positions[n + 1] = spots[i].y + out.y + up.y * s * h * radius * flat
        positions[n + 2] = spots[i].z + out.z + up.z * s * h * radius * flat
        const nx = side.x * c / w + up.x * s / h, ny = side.y * c / w + up.y * s / h, nz = side.z * c / w + up.z * s / h, l = Math.hypot(nx, ny, nz) || 1
        normals[n] = nx / l; normals[n + 1] = ny / l; normals[n + 2] = nz / l
      }
    }
    mesh.setPositions(positions)
    mesh.setNormals(normals)
    mesh.update()
    const eye = 11, { w, h } = girth[eye]
    ahead.sub2(spots[eye - 3], spots[eye + 3]).normalize()
    side.cross(ahead, Vec3.UP).normalize()
    up.cross(side, ahead)
    for (const { side: s, iris, black } of eyes) {
      out.copy(spots[eye]).add(new Vec3().copy(side).mulScalar(s * w * radius * .80)).add(new Vec3().copy(up).mulScalar(h * radius * .46))
      iris.setPosition(out)
      black.setPosition(out.add(new Vec3().copy(side).mulScalar(s * .0006)).add(new Vec3().copy(up).mulScalar(.0003)))
    }
    // It opens its mouth on the way out and shuts it on what it has hit.
    const open = Math.max(now.warns ? .22 * now.coil : 0, now.struck ? Math.min(1, now.strike * 1.6) : now.strike * .5)
    mouth.enabled = open > .02
    if (mouth.enabled) {
      const root = spots[eye + 2], turn = Math.atan2(ahead.z, ahead.x), tip = Math.asin(Math.max(-1, Math.min(1, ahead.y)))
      mouth.setPosition(root.x, root.y - h * radius * .45, root.z)
      mouth.setEulerAngles(0, -turn * 180 / Math.PI, tip * 180 / Math.PI + 10 * open)
      chin.setLocalEulerAngles(0, 0, -open * gape * 57.3)
    }
    // A flick now and then, and fast when it is about to strike.
    const flick = now.warns ? Math.sin(time * 26) : Math.sin(time * 9) * (Math.sin(time * .9) > .72 ? 1 : -1), showing = now.strike < .3 && flick > 0
    tongue.enabled = showing
    if (showing) {
      tongue.setPosition(spots[0].x, spots[0].y - .001, spots[0].z)
      tongue.setEulerAngles(0, -Math.atan2(ahead.z, ahead.x) * 180 / Math.PI, 12 * Math.sin(time * 40))
      tongue.setLocalScale(.4 + .6 * flick, 1, 1)
    }
  }
  return { node, draw }
}
