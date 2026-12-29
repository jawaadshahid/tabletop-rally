// Draws the snake in its tank: a corn snake, orange with dark-edged red saddles. Its body is one tube along the line that `snakeAt` gives, thick where a snake is, with a flat wedge of a head,
// and its skin is painted here, scale by scale, so that nothing has to be sent for it.
import { ADDRESS_REPEAT, CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, PIXELFORMAT_SRGBA8, StandardMaterial, Texture, Vec3 } from 'playcanvas'
import type { AppBase, GraphicsDevice } from 'playcanvas'
import type { BedroomHazards, snakeAt } from './hazards.ts'

/** How thick it is from nose to tail: how far along, in parts of a metre for the head and then of the whole; half its width and half its height, in radii. */
const head: [number, number, number][] = [[0, .16, .14], [.0025, .34, .24], [.007, .50, .34], [.013, .62, .42], [.020, .76, .47], [.027, .80, .48], [.034, .72, .46], [.042, .58, .46], [.052, .53, .48]]
const rest: [number, number][] = [[.052, .53], [.12, .70], [.24, .93], [.42, 1], [.62, .97], [.78, .78], [.90, .48], [.97, .22], [1, .04]]
const sides = 14, rings = 132

/** Its skin, once round and the whole length: the middle of the picture's height is its back. */
function skin(device: GraphicsDevice) {
  const long = 2048, round = 256, canvas = document.createElement('canvas'), ink = canvas.getContext('2d')!
  canvas.width = long
  canvas.height = round
  const cross = ink.createLinearGradient(0, 0, 0, round)
  for (const [at, c] of [[0, '#f0ddc0'], [.10, '#ecc9a0'], [.20, '#dd9455'], [.34, '#d5722f'], [.5, '#d9803a'], [.66, '#d5722f'], [.80, '#dd9455'], [.90, '#ecc9a0'], [1, '#f0ddc0']] as const) cross.addColorStop(at, c)
  ink.fillStyle = cross
  ink.fillRect(0, 0, long, round)
  let seed = 5
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  // The belly's black checks.
  for (let x = 90; x < long; x += 17) if (random() < .7) { ink.fillStyle = '#2b2320'; ink.fillRect(x, random() < .5 ? 0 : round - 15, 13, 15) }
  /** A blotch with a soft wavy edge: black round it, dark red within. */
  const blotch = (x: number, y: number, w: number, h: number) => {
    const shape = (grow: number) => { ink.beginPath(); for (let k = 0; k <= 26; k++) { const a = k * Math.PI / 13, r = 1 + .10 * Math.sin(3 * a + x) + .06 * Math.sin(5 * a + x * 2), c = Math.cos(a), s = Math.sin(a); ink.lineTo(x + (w + grow) * r * Math.sign(c) * Math.abs(c) ** .7, y + (h + grow) * r * Math.sign(s) * Math.abs(s) ** .7) } ink.fill() }
    ink.fillStyle = '#23140f'; shape(3.5)
    ink.fillStyle = '#8c2a14'; shape(0)
    ink.fillStyle = 'rgba(178,66,34,.75)'; shape(-Math.min(w, h) * .42)
  }
  for (let x = 128, k = 0; x < long - 40; k++) {
    const w = 17 * (1 - .45 * x / long) * (.85 + .3 * random())
    blotch(x, round / 2, w, 31 * (1 - .35 * x / long))
    for (const y of [round * .255, round * .745]) blotch(x + w * 1.55, y, w * .42, 9)
    x += w * 2 + 15 * (1 - .3 * x / long) + 6 * random()
  }
  // The head: a spear mark on top, and a dark band through each eye.
  ink.fillStyle = '#d9803a'
  ink.fillRect(0, round * .2, 100, round * .6)
  ink.strokeStyle = '#7c2411'
  ink.lineWidth = 8
  ink.beginPath(); ink.moveTo(104, round * .5 - 28); ink.quadraticCurveTo(66, round * .5 - 22, 44, round * .5); ink.quadraticCurveTo(66, round * .5 + 22, 104, round * .5 + 28); ink.stroke()
  ink.lineWidth = 9
  for (const y of [.27, .73]) { ink.beginPath(); ink.moveTo(14, round * (.5 + (y - .5) * .72)); ink.lineTo(74, round * y); ink.stroke() }
  // Scales: rows of small overlapping lozenges, each with a dark edge behind it and a light one in front.
  const stepX = 9, stepY = round / 27
  for (let row = 0; row < 27; row++) for (let x = (row % 2) * stepX / 2; x < long; x += stepX) {
    const y = (row + .5) * stepY, small = x < 90 ? .55 : 1
    ink.strokeStyle = 'rgba(30,12,6,.34)'
    ink.lineWidth = 1.3
    ink.beginPath(); ink.moveTo(x, y - stepY * .55 * small); ink.lineTo(x + stepX * .55 * small, y); ink.lineTo(x, y + stepY * .55 * small); ink.stroke()
    ink.strokeStyle = 'rgba(255,232,200,.20)'
    ink.beginPath(); ink.moveTo(x + 1.5, y - stepY * .3 * small); ink.lineTo(x - stepX * .35 * small, y); ink.stroke()
  }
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
  Object.assign(material, { name: 'Snake', diffuse: Color.WHITE, diffuseMap: painted.colour, normalMap: painted.relief, bumpiness: .55, useMetalness: true, metalness: 0, gloss: .66, cull: CULLFACE_NONE })
  material.normalMapTiling.set(14, 4.5)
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
