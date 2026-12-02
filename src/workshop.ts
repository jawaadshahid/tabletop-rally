import Phaser from 'phaser'
import { centerline, roadHalfWidth, wallDistance } from './track.ts'

export const world = { width: 1640, height: 1200 }

export function drawWorkshop(scene: Phaser.Scene) {
  const texture = scene.textures.createCanvas('workshop', world.width, world.height)!
  const ctx = texture.context
  const wood = ['#a66e4c', '#b78055', '#ac7350', '#bf8960', '#af7650']
  let seed = 342
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let row = 0; row < 15; row++) {
    const y = row * 80
    ctx.fillStyle = wood[row % wood.length]
    ctx.fillRect(0, y, world.width, 80)
    ctx.fillStyle = '#59342265'
    ctx.fillRect(0, y, world.width, 3)
    for (let grain = 0; grain < 80; grain++) {
      ctx.fillStyle = grain % 2 ? '#45221b14' : '#ffe4a326'
      ctx.fillRect(random() * world.width, y + random() * 79, 20 + random() * 180, 1)
    }
  }

  ctx.save()
  ctx.translate(8, 12)
  strokeTrack('#492f25', (wallDistance + 4) * 2)
  ctx.restore()
  strokeTrack('#efd196', wallDistance * 2)
  strokeTrack('#594e43', (wallDistance - 4) * 2)
  strokeTrack('#74645b', (roadHalfWidth + 12) * 2)
  strokeTrack('#f1dac0', (roadHalfWidth + 3) * 2)
  strokeTrack('#383d3e', roadHalfWidth * 2)
  strokeTrack('#dfd2ba45', 2, [16, 26])

  for (let row = 0; row < 12; row++) {
    for (let column = 0; column < 4; column++) {
      ctx.fillStyle = (row + column) % 2 ? '#e8dcc4' : '#22292a'
      ctx.fillRect(696 + column * 8, 237 + row * 8, 8, 8)
    }
  }

  ctx.save()
  ctx.translate(815, 613)
  ctx.rotate(-0.10)
  ctx.fillStyle = '#30212455'
  ctx.fillRect(-218, -116, 452, 252)
  ctx.fillStyle = '#304f49'
  ctx.fillRect(-226, -126, 452, 252)
  ctx.strokeStyle = '#a5c3a75e'
  ctx.lineWidth = 1
  for (let x = -210; x <= 210; x += 20) {
    ctx.beginPath()
    ctx.moveTo(x, -110)
    ctx.lineTo(x, 110)
    ctx.stroke()
  }
  for (let y = -110; y <= 110; y += 20) {
    ctx.beginPath()
    ctx.moveTo(-210, y)
    ctx.lineTo(210, y)
    ctx.stroke()
  }
  ctx.fillStyle = '#ebdfb8'
  ctx.textAlign = 'center'
  ctx.font = 'bold 44px system-ui'
  ctx.fillText('WORKSHOP', 0, 1)
  ctx.font = 'bold 17px system-ui'
  ctx.fillText('T A B L E T O P   R A L L Y', 0, 33)
  ctx.restore()

  // Spare washers and pencils give the circuit a tabletop scale.
  for (const [x, y, radius] of [[105, 340, 28], [1500, 790, 36], [1120, 650, 24], [490, 675, 29]]) {
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.arc(x, y, radius * 0.48, 0, Math.PI * 2, true)
    ctx.fillStyle = '#bac3bf'
    ctx.fill()
    ctx.strokeStyle = '#5d6056'
    ctx.lineWidth = 3
    ctx.stroke()
  }
  ctx.save()
  ctx.translate(610, 1082)
  ctx.rotate(0.09)
  ctx.fillStyle = '#f1ad48'
  ctx.fillRect(0, 0, 270, 18)
  ctx.fillStyle = '#c57537'
  ctx.fillRect(0, 13, 270, 5)
  ctx.fillStyle = '#efd4ac'
  ctx.beginPath()
  ctx.moveTo(270, 0)
  ctx.lineTo(303, 9)
  ctx.lineTo(270, 18)
  ctx.fill()
  ctx.fillStyle = '#343435'
  ctx.beginPath()
  ctx.moveTo(292, 6)
  ctx.lineTo(303, 9)
  ctx.lineTo(292, 12)
  ctx.fill()
  ctx.restore()

  texture.refresh()
  return scene.add.image(0, 0, 'workshop').setOrigin(0)

  function strokeTrack(color: string, width: number, dash: number[] = []) {
    ctx.beginPath()
    for (const point of centerline) ctx.lineTo(point.x, point.y)
    ctx.closePath()
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.lineJoin = 'round'
    ctx.setLineDash(dash)
    ctx.stroke()
    ctx.setLineDash([])
  }
}

export function drawCar(scene: Phaser.Scene, body = 0xffa948, rear = 0xe06d3a) {
  const car = scene.add.graphics()
  car.fillStyle(0x161819, 0.45).fillRoundedRect(-18, -9, 40, 25, 6)
  car.fillStyle(0x15191b)
  for (const x of [-14, 8]) {
    for (const y of [-12, 7]) car.fillRoundedRect(x, y, 9, 5, 2)
  }
  car.fillStyle(body).fillRoundedRect(-19, -9, 38, 18, 5)
  car.fillStyle(rear).fillRoundedRect(-18, -8, 9, 16, 3)
  car.fillStyle(0x26383c).fillRoundedRect(-8, -7, 14, 14, 3)
  car.fillStyle(0x83adb2).fillRoundedRect(1, -6, 4, 12, 2)
  car.fillStyle(0xffefb8).fillRect(15, -6, 3, 4).fillRect(15, 2, 3, 4)
  car.fillStyle(0xff4843).fillRect(-18, -6, 3, 4).fillRect(-18, 2, 3, 4)
  return car
}
