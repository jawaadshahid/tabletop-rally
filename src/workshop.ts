import Phaser from 'phaser'
import { centerline, outerWallDistance, roadHalfWidth, runoff, wallDistance } from './track.ts'
import { groundPoint, groundScale } from './isometric.ts'
import benchVise from './assets/bench-vise.png'

export function loadWorkshop(scene: Phaser.Scene) {
  scene.load.image('bench-vise', benchVise)
}

export const world = { width: 1640, height: 1200 }

type SurfacePoint = [x: number, y: number, z: number]
const tableHeight = -12
const tau = Math.PI * 2

// In the rotated canvas, moving equally along X and Y gives a vertical screen offset.
function face(ctx: CanvasRenderingContext2D, points: SurfacePoint[], colour: string) {
  ctx.beginPath()
  for (const [x, y, z] of points) ctx.lineTo(x - z, y - z)
  ctx.closePath()
  ctx.fillStyle = colour
  ctx.fill()
}

function rectangle(x: number, y: number, w: number, h: number, z: number): SurfacePoint[] {
  return [[x,y,z], [x+w,y,z], [x+w,y+h,z], [x,y+h,z]]
}

const atHeight = (points: SurfacePoint[], z: number): SurfacePoint[] => points.map(([x, y]) => [x, y, z])

function plate(ctx: CanvasRenderingContext2D, top: SurfacePoint[], base: SurfacePoint[], colours: [string, string, string]) {
  for (let i = 0; i < top.length; i++) {
    const j = (i + 1) % top.length
    if (top[j][1] - top[i][1] > top[j][0] - top[i][0]) {
      face(ctx, [base[i], base[j], top[j], top[i]], colours[i % 2 + 1])
    }
  }
  face(ctx, top, colours[0])
}

function table(ctx: CanvasRenderingContext2D) {
  const width = world.width - 76
  const height = world.height - 76
  const top = rectangle(22, 22, width, height, tableHeight)
  plate(ctx, top, atHeight(top, -40), ['#ac7850', '#573b2c', '#694734'])
  ctx.save()
  ctx.translate(-tableHeight, -tableHeight)
  ctx.beginPath()
  ctx.rect(22, 22, width, height)
  ctx.clip()

  const palette = ['#ad7953', '#bc8c62', '#a77754', '#b78660', '#a57451', '#bf9068']
  let seed = 342
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let row = 0; row < 13; row++) {
    const y = 22 + row * 93
    const join = 270 + random() * 1050
    for (const [start, end, colour] of [[22, join, palette[row % palette.length]],
      [join, world.width, palette[(row + 3) % palette.length]]] as const) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(start, y, end - start, 93)
      ctx.clip()
      const finish = ctx.createLinearGradient(0, y, 0, y + 93)
      finish.addColorStop(0, '#ecd1a64a')
      finish.addColorStop(.11, '#ffffff08')
      finish.addColorStop(.85, '#ffffff00')
      finish.addColorStop(1, '#4b2d2655')
      ctx.fillStyle = colour
      ctx.fillRect(start, y, end - start, 93)
      ctx.fillStyle = finish
      ctx.fillRect(start, y, end - start, 93)

      const knotX = start + (end - start) * (.2 + random() * .6)
      const knotY = y + 28 + random() * 36
      for (let strand = 0; strand < 135; strand++) {
        const x = start + random() * (end - start)
        const lineY = y + random() * 93
        const length = 25 + random() * 310
        const bend = (lineY - knotY) * .65 * Math.exp(-Math.abs(x - knotX) / 160)
        ctx.beginPath()
        ctx.moveTo(x, lineY)
        ctx.bezierCurveTo(x + length * .31, lineY + bend, x + length * .68, lineY - bend, x + length, lineY + (random() - .5) * 4)
        ctx.strokeStyle = ['#602d2621', '#ffe2a82a', '#7c412524'][strand % 3]
        ctx.lineWidth = .35 + random() * 1.55
        ctx.stroke()
      }
      for (let ring = 0; ring < 5; ring++) {
        ctx.beginPath()
        ctx.ellipse(knotX, knotY, 5 + ring * 9, 1 + ring * 1.8, .035, 0, tau)
        ctx.strokeStyle = ring % 2 ? '#61392932' : '#f3c79638'
        ctx.lineWidth = 1
        ctx.stroke()
      }
      ctx.restore()
    }
    ctx.fillStyle = '#4a2e27a0'
    ctx.fillRect(22, y, width, 1.4)
    ctx.fillRect(join, y, 1.2, 93)
  }
  ctx.strokeStyle = '#edc39680'
  ctx.lineWidth = 4
  ctx.strokeRect(24, 24, width - 4, height - 4)
  ctx.restore()
}

const railPath = centerline.map((point, i) => {
  const previous = centerline.at(i - 1)!
  const next = centerline[(i + 1) % centerline.length]
  const dx = next.x - previous.x, dy = next.y - previous.y
  const length = Math.hypot(dx, dy)
  return { ...point, nx: -dy / length, ny: dx / length }
})

function track(ctx: CanvasRenderingContext2D, openRunoff: boolean) {
  function stroke(colour: string | CanvasPattern, radius: number, z: number, dash: number[] = []) {
    ctx.beginPath()
    for (const { x, y } of centerline) ctx.lineTo(x - z, y - z)
    ctx.closePath()
    ctx.strokeStyle = colour
    ctx.lineWidth = radius * 2
    ctx.lineJoin = 'round'
    ctx.setLineDash(dash)
    ctx.stroke()
    ctx.setLineDash([])
  }

  stroke('#2e211b28', wallDistance + 11, tableHeight - 4)
  stroke('#382c2580', wallDistance + 5, tableHeight)
  for (let height = tableHeight; height < 0; height += 2) {
    stroke(height < -6 ? '#473831' : '#685349', wallDistance + 1, height)
  }
  stroke('#86735f', wallDistance + 1, 0)
  stroke('#594d45', wallDistance - 9, 0)
  const aggregate = document.createElement('canvas')
  aggregate.width = 128
  aggregate.height = 128
  const surface = aggregate.getContext('2d')!
  surface.fillStyle = '#303739'
  surface.fillRect(0, 0, 128, 128)
  let grit = 371
  for (let i = 0; i < 1950; i++) {
    grit = (Math.imul(grit, 1664525) + 1013904223) >>> 0
    surface.fillStyle = i % 2 ? '#a1aeb117' : '#1015182b'
    surface.fillRect(grit >>> 25, (grit >>> 13) & 127, 1 + (grit & 1), 1)
  }
  stroke(ctx.createPattern(aggregate, 'repeat')!, roadHalfWidth + 2, 0)
  stroke('#e6d5b292', .8, .04, [14, 28])

  for (const side of [-1, 1]) {
    const point = (i: number, distance: number, z: number): SurfacePoint => {
      const { x, y, nx, ny } = railPath[i % railPath.length]
      return [x + nx * distance * side, y + ny * distance * side, z]
    }
    for (let i = 0; i < railPath.length; i++) {
      const open = openRunoff && side === -1 && i >= runoff.start && i < runoff.end
      const edge = (sample: number) => (open ? outerWallDistance(sample) : wallDistance) - 1
      if (open) {
        // The wood starts at the painted edge and meets the bumper at the back of the apron.
        face(ctx, [point(i, roadHalfWidth + 2, 0), point(i + 1, roadHalfWidth + 2, 0),
          point(i + 1, edge(i + 1), 0), point(i, edge(i), 0)], '#ac805a')
        for (const position of [.22, .48, .74]) {
          const grain = (sample: number) => roadHalfWidth + 2 + (edge(sample) - roadHalfWidth - 2) * position
          face(ctx, [point(i, grain(i), .02), point(i + 1, grain(i + 1), .02),
            point(i + 1, grain(i + 1) + 1, .02), point(i, grain(i) + 1, .02)], '#714d354d')
        }
      }
      const rail = [point(i, edge(i) - 6, 7), point(i + 1, edge(i + 1) - 6, 7),
        point(i + 1, edge(i + 1), 7), point(i, edge(i), 7)]
      plate(ctx, rail, atHeight(rail, 0), [i % 4 === 0 ? '#b9a184' : '#a88d72', '#695343', '#785d47'])
      if (open) {
        face(ctx, [point(i, roadHalfWidth - 2, .05), point(i + 1, roadHalfWidth - 2, .05),
          point(i + 1, roadHalfWidth + 3, .05), point(i, roadHalfWidth + 3, .05)], '#eee0bf')
        continue
      }
      const kerb = [point(i, roadHalfWidth - 1, 1.8), point(i + 1, roadHalfWidth - 1, 1.8),
        point(i + 1, roadHalfWidth + 9, 1.8), point(i, roadHalfWidth + 9, 1.8)]
      plate(ctx, kerb, atHeight(kerb, 0), [Math.floor(i / 2) % 2 ? '#d9c7a3' : '#a55542', '#59463e', '#725446'])
    }
  }

  for (let row = 0; row < 12; row++) {
    for (let column = 0; column < 4; column++) {
      face(ctx, rectangle(696 + column * 8, 237 + row * 8, 8, 8, .06),
        (row + column) % 2 ? '#e9dec7' : '#20292c')
    }
  }
}

function cuttingMat(ctx: CanvasRenderingContext2D) {
  const x = 612, y = 508, w = 408, h = 212, height = -6
  const top = rectangle(x, y, w, h, height)
  face(ctx, rectangle(x + 5, y + 5, w, h, tableHeight), '#27232251')
  plate(ctx, top, atHeight(top, tableHeight), ['#365c58', '#193734', '#244440'])
  ctx.save()
  ctx.translate(-height, -height)
  ctx.strokeStyle = '#90b7aa6c'
  ctx.lineWidth = 1
  ctx.strokeRect(x + 14, y + 14, w - 28, h - 28)
  ctx.beginPath()
  for (let offset = 24; offset < w - 14; offset += 20) {
    ctx.moveTo(x + offset, y + 14)
    ctx.lineTo(x + offset, y + h - 14)
  }
  for (let offset = 24; offset < h - 14; offset += 20) {
    ctx.moveTo(x + 14, y + offset)
    ctx.lineTo(x + w - 14, y + offset)
  }
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.fillStyle = '#f0e4c8'
  ctx.font = 'bold 38px system-ui'
  ctx.fillText('WORKSHOP', x + w / 2, y + 111)
  ctx.font = 'bold 16px system-ui'
  ctx.fillText('T A B L E T O P   R A L L Y', x + w / 2, y + 140)
  ctx.restore()
}

function washer(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  const inner = radius * .49
  const top = tableHeight + 5
  const edge = (angle: number, r: number, z: number): SurfacePoint =>
    [x + Math.cos(angle) * r, y + Math.sin(angle) * r, z]
  ctx.fillStyle = '#28201770'
  ctx.beginPath()
  ctx.arc(x - tableHeight + 4, y - tableHeight + 4, radius, 0, tau)
  ctx.arc(x - tableHeight + 4, y - tableHeight + 4, inner, 0, tau, true)
  ctx.fill()
  for (let i = 0; i < 32; i++) {
    const a = i * tau / 32, b = (i + 1) * tau / 32
    const angle = (a + b) / 2
    const visibleOutside = Math.cos(angle) + Math.sin(angle) > 0
    const wall = visibleOutside ? radius : inner
    face(ctx, [edge(a, wall, tableHeight), edge(b, wall, tableHeight),
      edge(b, wall, top), edge(a, wall, top)], visibleOutside ? '#636e70' : '#515a5b')
  }
  for (let i = 0; i < 32; i++) {
    const a = i * tau / 32, b = (i + 1) * tau / 32
    const shade = i < 14 ? '#acb9b8' : i < 21 ? '#d2ddda' : '#bfcac7'
    face(ctx, [edge(a, inner, top), edge(b, inner, top), edge(b, radius, top), edge(a, radius, top)], shade)
  }
}

function pencil(ctx: CanvasRenderingContext2D) {
  const start = 610, end = 873, y = 1085, axis = tableHeight + 8
  const cross = (x: number, i: number, radius: number): SurfacePoint => {
    const angle = i * tau / 6
    return [x, y + Math.cos(angle) * radius, axis + Math.sin(angle) * radius]
  }
  face(ctx, rectangle(start + 4, y - 4, end - start + 32, 17, tableHeight), '#3a261a50')
  for (const [i, colour] of [[0, '#b66f34'], [1, '#e7ad59'], [2, '#fbc877']] as const) {
    face(ctx, [cross(start, i, 8), cross(end, i, 8),
      cross(end, i + 1, 8), cross(start, i + 1, 8)], colour)
    face(ctx, [cross(end, i, 8), cross(897, i, 2),
      cross(897, i + 1, 2), cross(end, i + 1, 8)], i === 1 ? '#efd4aa' : '#d2ad82')
    face(ctx, [cross(897, i, 2), [907, y, axis], cross(897, i + 1, 2)], '#34373b')
    face(ctx, [cross(start, i, 8), cross(start + 18, i, 8),
      cross(start + 18, i + 1, 8), cross(start, i + 1, 8)], i === 1 ? '#cf9b89' : '#ab7669')
  }
}

export function workshopSurface(scene: Phaser.Scene, openRunoff = false) {
  const key = openRunoff ? 'workshop-runoff' : 'workshop'
  if (scene.textures.exists(key)) return key
  const texture = scene.textures.createCanvas(key, world.width, world.height)!
  const ctx = texture.context
  table(ctx)
  cuttingMat(ctx)
  pencil(ctx)
  for (const [x, y, radius] of [[105, 340, 28], [1500, 790, 36], [1120, 650, 24], [490, 675, 29]]) {
    washer(ctx, x, y, radius)
  }
  track(ctx, openRunoff)
  texture.refresh()
  return key
}

export function drawWorkshop(scene: Phaser.Scene) {
  const vise = groundPoint(837 - tableHeight, 110 - tableHeight)
  scene.add.image(vise.x, vise.y, 'bench-vise').setOrigin(0.5, 70 / 120)
    .setScale(1 / 1.6, 1 / (1.6 * groundScale)).setDepth(1 + vise.y / 10000)
  return scene.add.image(0, 0, workshopSurface(scene)).setOrigin(0)
}
